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
    let lastSent: unknown = null;
    const futureExpiry = new Date(Date.now() + 60 * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const mockFetch: typeof fetch = async (_url, init) => {
      checkoutApiCalls += 1;
      const sent = JSON.parse(String(init?.body ?? '{}')) as { order?: { invoice_number?: string; amount?: number } };
      lastSent = sent;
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

    // The bill is visible before paying: service + admin fee + DOKU fee = total
    const before = await request(app).get(`${API}/payments/${orderId}`).set(customer.auth).expect(200);
    const qrisBill = before.body.data.methods.find((m: { code: string }) => m.code === 'QRIS');
    expect(qrisBill).toMatchObject({ amount: 120000, admin_fee: 2000 });
    expect(qrisBill.total).toBe(120000 + 2000 + qrisBill.gateway_fee);
    const total = qrisBill.total as number;

    // A payment method has to be chosen, because it decides the DOKU fee
    await request(app).post(`${API}/payments/${orderId}/checkout`).set(customer.auth).send({}).expect(400);

    // 2. Customer creates DOKU Checkout session
    const checkoutRes = await request(app)
      .post(`${API}/payments/${orderId}/checkout`)
      .set(customer.auth)
      .send({ payment_method: 'QRIS' })
      .expect(200);

    expect(checkoutApiCalls).toBe(1);
    expect(lastSent).toMatchObject({ order: { amount: total }, payment: { payment_method_types: ['QRIS'] } });
    expect(checkoutRes.body.data).toMatchObject({
      order_id: orderId,
      provider: 'DOKU',
      provider_ref: orderNumber,
      payment_url: `https://jokul.doku.com/checkout/link/${orderNumber}`,
      status: 'UNPAID',
      payment_method: 'QRIS',
      total_amount: total,
      gateway_env: 'sandbox',
    });
    expect(checkoutRes.body.data.expired_at).toBeTruthy();

    // Calling checkout again reuses the active payment_url without calling DOKU again
    const checkoutReuse = await request(app)
      .post(`${API}/payments/${orderId}/checkout`)
      .set(customer.auth)
      .send({ payment_method: 'QRIS' })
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
      order: { invoice_number: orderNumber, amount: total },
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

    // Automatic split: the workshop's escrow only gets its own share, the fees stay on the bill
    const paymentAfterWebhook = await request(app).get(`${API}/payments/${orderId}`).set(customer.auth).expect(200);
    expect(paymentAfterWebhook.body.data.status).toBe('VERIFIED');
    expect(paymentAfterWebhook.body.data.payment_channel).toBe('QRIS');
    expect(paymentAfterWebhook.body.data).toMatchObject({ amount: 120000, admin_fee: 2000, gateway_fee: qrisBill.gateway_fee, total_amount: total, methods: [] });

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

    // 6. Sandbox money is visible but can never be withdrawn
    expect(walletReleased.body.data.withdrawable_balance).toBe(0);
    await request(app)
      .put(`${API}/workshops/me/bank-account`)
      .set(ws.owner.auth)
      .send({ bank_name: 'BCA', bank_account_number: '1234567890', bank_account_holder: 'Bengkel DOKU Jaya' })
      .expect(200);
    const blocked = await request(app).post(`${API}/workshops/me/payouts`).set(ws.owner.auth).send({ amount: 50000 }).expect(409);
    expect(blocked.body.error.code).toBe('SANDBOX_BALANCE');

    // 7. The same order paid in production can be withdrawn after the admin approves, up to the workshop's share
    const admin = await createUser('ADMIN');
    await pool.query(`UPDATE transactions SET gateway_env = 'production' WHERE order_id = $1`, [orderId]);
    const payout = await request(app).post(`${API}/workshops/me/payouts`).set(ws.owner.auth).send({ amount: 120000 }).expect(201);
    const list = await request(app).get(`${API}/admin/payouts`).set(admin.auth).expect(200);
    expect(list.body.data.summary).toMatchObject({ total_admin_fee: 2000, total_gateway_fee: qrisBill.gateway_fee });
    await request(app).post(`${API}/admin/payouts/${payout.body.data.id}/approve`).set(admin.auth).send({}).expect(200);
  });

  it('settles whichever checkout was paid after switching methods, and flags a second payment once', async () => {
    const doku = new DokuProvider({
      env: 'sandbox',
      clientId: TEST_CLIENT_ID,
      secretKey: TEST_SECRET_KEY,
      fetchImpl: (async (_url: unknown, init?: RequestInit) => {
        const { order } = JSON.parse(String(init?.body)) as { order: { invoice_number: string; amount: number } };
        return new Response(
          JSON.stringify({ response: { order, payment: { url: `https://doku.test/${order.invoice_number}`, expired_datetime: new Date(Date.now() + 3_600_000).toISOString() } } }),
          { status: 200 },
        );
      }) as typeof fetch,
    });
    jest.spyOn(providers, 'getPaymentProvider').mockReturnValue(doku);
    jest.spyOn(providers, 'getDokuProvider').mockReturnValue(doku);

    const ws = await createWorkshop({ lat: ORIGIN.lat, lng: ORIGIN.lng, price: 200000 });
    const customer = await createUser('CUSTOMER');
    const admin = await createUser('ADMIN');
    const booking = await request(app)
      .post(`${API}/booking`)
      .set(customer.auth)
      .send({ workshop_id: ws.workshopId, service_id: ws.serviceId, booking_date: tomorrow(), time_slot: '11:00' })
      .expect(201);
    const orderId = booking.body.data.id as string;

    const open = async (payment_method: string) =>
      (await request(app).post(`${API}/payments/${orderId}/checkout`).set(customer.auth).send({ payment_method }).expect(200)).body.data;
    const qris = await open('QRIS');
    const bca = await open('VIRTUAL_ACCOUNT_BCA');
    expect(bca.provider_ref).not.toBe(qris.provider_ref);
    expect(bca.total_amount).toBe(200000 + 2000 + 4995); // Rp4.500 + 11% VAT
    expect((await open('QRIS')).provider_ref).toBe(qris.provider_ref); // switching back reuses the open link
    await open('VIRTUAL_ACCOUNT_BCA');

    const hook = (ref: string, amount: number, id: string) => {
      const raw = JSON.stringify({ order: { invoice_number: ref, amount }, transaction: { status: 'SUCCESS' }, channel: { id: 'X' } });
      const headers = { clientId: TEST_CLIENT_ID, requestId: id, requestTimestamp: '2026-12-18T08:10:00Z' };
      const Signature = generateDokuSignature({ ...headers, secretKey: TEST_SECRET_KEY, requestTarget: WEBHOOK_PATH, rawBody: raw });
      return request(app)
        .post(WEBHOOK_PATH)
        .set({ 'Content-Type': 'application/json', 'Client-Id': headers.clientId, 'Request-Id': id, 'Request-Timestamp': headers.requestTimestamp, Signature })
        .send(raw);
    };

    // An amount that does not match the paid invoice's own bill is refused
    expect((await hook(qris.provider_ref, bca.total_amount, 'w0').expect(400)).body.error.code).toBe('AMOUNT_MISMATCH');

    // The older QRIS link is paid although BCA is the current one: the QRIS bill is what gets recorded
    await hook(qris.provider_ref, qris.total_amount, 'w1').expect(200);
    const paid = await request(app).get(`${API}/payments/${orderId}`).set(customer.auth).expect(200);
    expect(paid.body.data).toMatchObject({ status: 'VERIFIED', payment_method: 'QRIS', total_amount: qris.total_amount, gateway_fee: qris.gateway_fee });
    const wallet = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(wallet.body.data.escrow_balance).toBe(200000);

    // Paying the BCA link too must not credit the workshop twice; the admins are told once
    await hook(bca.provider_ref, bca.total_amount, 'w2').expect(200);
    await hook(bca.provider_ref, bca.total_amount, 'w3').expect(200);
    const { rows } = await pool.query(`SELECT title FROM notifications WHERE user_id = $1 AND type = 'PAYMENT_NEEDS_REFUND'`, [admin.id]);
    expect(rows).toHaveLength(1);
    const after = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(after.body.data.escrow_balance).toBe(200000);
  });
});
