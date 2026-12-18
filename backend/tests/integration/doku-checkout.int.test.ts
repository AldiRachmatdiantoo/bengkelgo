import request from 'supertest';
import { createApp } from '../../src/app';
import { pool } from '../../src/config/database';
import { memoryStore } from '../../src/common/middlewares/rateLimiter';
import * as providers from '../../src/features/payment/providers';
import { DokuProvider, generateDokuSignature } from '../../src/features/payment/providers';
import { API, createUser, createWorkshop, describeDb, ORIGIN, resetDb, tomorrow } from './helpers';

const app = createApp();

const TEST_CLIENT_ID = 'BRN-0200-SANDBOX-TEST';
const TEST_SECRET_KEY = 'SK-sandbox-secret-key-for-e2e-checkout';
const WEBHOOK_PATH = `${API}/payments/webhooks/doku`;

describeDb('DOKU Checkout -> Webhook -> Escrow Hold -> Confirm Complete -> Dompet Mitra (integration)', () => {
  beforeAll(() => resetDb());
  beforeEach(() => memoryStore.reset());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => pool.end());

  it('creates DOKU Checkout payment_url, verifies webhook into ESCROW_HOLD, and releases to Saldo Siap Tarik', async () => {
    let checkoutApiCalls = 0;
    const futureExpiry = new Date(Date.now() + 60 * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const mockFetch: typeof fetch = async (_url, init) => {
      checkoutApiCalls += 1;
      const sent = JSON.parse(String(init?.body ?? '{}')) as { order?: { invoice_number?: string; amount?: number } };
      const invoiceNumber = sent.order?.invoice_number ?? 'BK-FALLBACK';
      return new Response(
        JSON.stringify({
          message: ['SUCCESS'],
          response: {
            order: {
              amount: String(sent.order?.amount ?? 0),
              invoice_number: invoiceNumber,
              currency: 'IDR',
            },
            payment: {
              payment_due_date: 60,
              url: `https://jokul.doku.com/checkout/link/${invoiceNumber}`,
              expired_datetime: futureExpiry,
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const testDoku = new DokuProvider({
      env: 'sandbox',
      clientId: TEST_CLIENT_ID,
      secretKey: TEST_SECRET_KEY,
      fetchImpl: mockFetch,
    });
    jest.spyOn(providers, 'getPaymentProvider').mockReturnValue(testDoku);
    jest.spyOn(providers, 'getDokuProvider').mockReturnValue(testDoku);

    const ws = await createWorkshop({ lat: ORIGIN.lat, lng: ORIGIN.lng, name: 'Bengkel DOKU Jaya', maxSlot: 3, price: 120000 });
    const customer = await createUser('CUSTOMER', 'Siti Pelanggan');

    // 1. Customer books a service
    const bookingRes = await request(app)
      .post(`${API}/booking`)
      .set(customer.auth)
      .send({
        workshop_id: ws.workshopId,
        service_id: ws.serviceId,
        booking_date: tomorrow(),
        time_slot: '10:00',
      })
      .expect(201);

    const orderId = bookingRes.body.data.id as string;
    const orderNumber = bookingRes.body.data.order_number as string;

    // 2. Customer creates DOKU Checkout session
    const checkoutRes = await request(app)
      .post(`${API}/payments/${orderId}/checkout`)
      .set(customer.auth)
      .expect(200);

    expect(checkoutApiCalls).toBe(1);
    expect(checkoutRes.body.data).toMatchObject({
      order_id: orderId,
      provider: 'DOKU',
      provider_ref: orderNumber,
      payment_url: `https://jokul.doku.com/checkout/link/${orderNumber}`,
      status: 'UNPAID',
    });
    expect(checkoutRes.body.data.expired_at).toBeTruthy();

    // Calling checkout again reuses the active payment_url without calling DOKU again
    const checkoutReuse = await request(app)
      .post(`${API}/payments/${orderId}/checkout`)
      .set(customer.auth)
      .expect(200);
    expect(checkoutApiCalls).toBe(1);
    expect(checkoutReuse.body.data.payment_url).toBe(`https://jokul.doku.com/checkout/link/${orderNumber}`);

    // Order detail exposes payment.provider and payment.payment_url
    const orderBeforePay = await request(app).get(`${API}/orders/${orderId}`).set(customer.auth).expect(200);
    expect(orderBeforePay.body.data.payment).toMatchObject({
      provider: 'DOKU',
      provider_ref: orderNumber,
      payment_url: `https://jokul.doku.com/checkout/link/${orderNumber}`,
      status: 'UNPAID',
    });

    // 3. Unsigned webhook is rejected
    const webhookPayload = {
      service: { id: 'QRIS' },
      channel: { id: 'QRIS' },
      order: { invoice_number: orderNumber, amount: 120000 },
      transaction: { status: 'SUCCESS', date: new Date().toISOString() },
    };
    const rawWebhook = JSON.stringify(webhookPayload);

    await request(app)
      .post(WEBHOOK_PATH)
      .set('Content-Type', 'application/json')
      .send(rawWebhook)
      .expect(401);

    // 4. Properly signed DOKU webhook settles payment -> VERIFIED + ESCROW_HOLD
    const reqId = 'e2e-doku-webhook-001';
    const reqTimestamp = '2026-12-18T08:10:00Z';
    const sig = generateDokuSignature({
      clientId: TEST_CLIENT_ID,
      secretKey: TEST_SECRET_KEY,
      requestId: reqId,
      requestTimestamp: reqTimestamp,
      requestTarget: WEBHOOK_PATH,
      rawBody: rawWebhook,
    });

    const webhookRes = await request(app)
      .post(WEBHOOK_PATH)
      .set('Content-Type', 'application/json')
      .set('Client-Id', TEST_CLIENT_ID)
      .set('Request-Id', reqId)
      .set('Request-Timestamp', reqTimestamp)
      .set('Signature', sig)
      .send(rawWebhook)
      .expect(200);

    expect(webhookRes.body.data).toMatchObject({
      received: true,
      idempotent: false,
      order_id: orderId,
      status: 'VERIFIED',
    });
    expect(webhookRes.body.data.invoice_number).toMatch(/^INV-/);

    // Duplicate webhook is idempotent
    const dupWebhookRes = await request(app)
      .post(WEBHOOK_PATH)
      .set('Content-Type', 'application/json')
      .set('Client-Id', TEST_CLIENT_ID)
      .set('Request-Id', reqId)
      .set('Request-Timestamp', reqTimestamp)
      .set('Signature', sig)
      .send(rawWebhook)
      .expect(200);
    expect(dupWebhookRes.body.data.idempotent).toBe(true);

    // Verify payment is VERIFIED and wallet has ESCROW_HOLD = 120000
    const paymentAfterWebhook = await request(app).get(`${API}/payments/${orderId}`).set(customer.auth).expect(200);
    expect(paymentAfterWebhook.body.data.status).toBe('VERIFIED');
    expect(paymentAfterWebhook.body.data.payment_channel).toBe('QRIS');

    const walletHold = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletHold.body.data.escrow_balance).toBe(120000);
    expect(walletHold.body.data.available_balance).toBe(0);
    expect(walletHold.body.data.transactions).toHaveLength(1);
    expect(walletHold.body.data.transactions[0].type).toBe('ESCROW_HOLD');

    // 5. Workshop completes service & customer confirms -> ESCROW_RELEASE to Saldo Siap Tarik
    await request(app).patch(`${API}/orders/${orderId}/status`).set(ws.owner.auth).send({ status: 'IN_PROGRESS' }).expect(200);
    await request(app).patch(`${API}/orders/${orderId}/status`).set(ws.owner.auth).send({ status: 'COMPLETED' }).expect(200);

    const confirmRes = await request(app)
      .post(`${API}/orders/${orderId}/confirm-complete`)
      .set(customer.auth)
      .expect(200);
    expect(confirmRes.body.data).toMatchObject({
      order_id: orderId,
      released: true,
      already_released: false,
      net_amount: 120000,
    });

    const walletReleased = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletReleased.body.data.escrow_balance).toBe(0);
    expect(walletReleased.body.data.available_balance).toBe(120000);
  });
});
