import crypto from 'crypto';
import request from 'supertest';
import { createApp } from '../../src/app';
import { memoryStore } from '../../src/common/middlewares/rateLimiter';
import {
  DokuProvider,
  ManualQrisProvider,
  computeDokuDigest,
  generateDokuSignature,
  getPaymentProvider,
} from '../../src/features/payment/providers';

const CLIENT_ID = 'BRN-0200-1234567890';
const SECRET_KEY = 'SK-test-secret-key-for-doku-hmac-sha256';
const TARGET = '/api/v1/payments/webhooks/doku';

const samplePayload = {
  service: { id: 'VIRTUAL_ACCOUNT' },
  acquirer: { id: 'BCA' },
  channel: { id: 'VIRTUAL_ACCOUNT_BCA' },
  order: {
    invoice_number: 'ORD-20261218-000001',
    amount: 150000,
  },
  transaction: {
    status: 'SUCCESS',
    date: '2026-12-18T07:45:00Z',
    original_request_id: 'req-001',
  },
};

describe('PaymentProvider adapters & DOKU HMAC-SHA256 signature', () => {
  const doku = new DokuProvider({
    env: 'sandbox',
    clientId: CLIENT_ID,
    secretKey: SECRET_KEY,
  });

  const rawBody = JSON.stringify(samplePayload);
  const requestId = '550e8400-e29b-41d4-a716-446655440000';
  const requestTimestamp = '2026-12-18T07:45:00Z';

  it('computes SHA-256 Base64 digest and HMAC-SHA256 signature per DOKU Jokul spec', () => {
    const expectedDigest = crypto.createHash('sha256').update(rawBody).digest('base64');
    expect(computeDokuDigest(rawBody)).toBe(expectedDigest);

    const component = [
      `Client-Id:${CLIENT_ID}`,
      `Request-Id:${requestId}`,
      `Request-Timestamp:${requestTimestamp}`,
      `Request-Target:${TARGET}`,
      `Digest:${expectedDigest}`,
    ].join('\n');
    const expectedSig = `HMACSHA256=${crypto.createHmac('sha256', SECRET_KEY).update(component).digest('base64')}`;

    const actualSig = generateDokuSignature({
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      requestId,
      requestTimestamp,
      requestTarget: TARGET,
      rawBody,
    });
    expect(actualSig).toBe(expectedSig);
  });

  it('verifies a valid DOKU webhook signature (with and without Digest header)', () => {
    const digest = computeDokuDigest(rawBody);
    const signature = generateDokuSignature({
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      requestId,
      requestTimestamp,
      requestTarget: TARGET,
      rawBody,
    });

    expect(
      doku.verifyWebhookSignature({
        headers: {
          'Client-Id': CLIENT_ID,
          'Request-Id': requestId,
          'Request-Timestamp': requestTimestamp,
          Signature: signature,
        },
        rawBody,
        requestTarget: TARGET,
      }),
    ).toBe(true);

    // Also valid when lowercase headers & Digest: SHA-256=<base64> are sent
    expect(
      doku.verifyWebhookSignature({
        headers: {
          'client-id': CLIENT_ID,
          'request-id': requestId,
          'request-timestamp': requestTimestamp,
          digest: `SHA-256=${digest}`,
          signature,
        },
        rawBody: Buffer.from(rawBody, 'utf8'),
        requestTarget: TARGET,
      }),
    ).toBe(true);
  });

  it('rejects tampered body, wrong secret, wrong client-id, wrong target, or missing headers', () => {
    const validSignature = generateDokuSignature({
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      requestId,
      requestTimestamp,
      requestTarget: TARGET,
      rawBody,
    });
    const baseHeaders = {
      'client-id': CLIENT_ID,
      'request-id': requestId,
      'request-timestamp': requestTimestamp,
      signature: validSignature,
    };

    // Tampered amount in body
    expect(
      doku.verifyWebhookSignature({
        headers: baseHeaders,
        rawBody: rawBody.replace('150000', '1000'),
        requestTarget: TARGET,
      }),
    ).toBe(false);

    // Wrong request target
    expect(
      doku.verifyWebhookSignature({
        headers: baseHeaders,
        rawBody,
        requestTarget: '/api/v1/payments/webhooks/other',
      }),
    ).toBe(false);

    // Wrong Client-Id
    expect(
      doku.verifyWebhookSignature({
        headers: { ...baseHeaders, 'client-id': 'BRN-WRONG' },
        rawBody,
        requestTarget: TARGET,
      }),
    ).toBe(false);

    // Wrong Digest header
    expect(
      doku.verifyWebhookSignature({
        headers: { ...baseHeaders, digest: 'SHA-256=invalid-digest' },
        rawBody,
        requestTarget: TARGET,
      }),
    ).toBe(false);

    // Missing Signature header
    expect(
      doku.verifyWebhookSignature({
        headers: {
          'client-id': CLIENT_ID,
          'request-id': requestId,
          'request-timestamp': requestTimestamp,
        },
        rawBody,
        requestTarget: TARGET,
      }),
    ).toBe(false);

    // Provider with unconfigured secret must reject
    const unconfigured = new DokuProvider({ env: 'sandbox', clientId: '', secretKey: '' });
    expect(
      unconfigured.verifyWebhookSignature({
        headers: baseHeaders,
        rawBody,
        requestTarget: TARGET,
      }),
    ).toBe(false);
  });

  it('parses DOKU webhook payloads into normalized events', () => {
    const parsed = doku.parseWebhook(samplePayload);
    expect(parsed).toEqual({
      provider: 'DOKU',
      providerRef: 'ORD-20261218-000001',
      status: 'PAID',
      amount: 150000,
      paymentChannel: 'VIRTUAL_ACCOUNT_BCA',
      paidAt: '2026-12-18T07:45:00Z',
      rawPayload: samplePayload,
    });

    expect(
      doku.parseWebhook({
        order: { invoice_number: 'ORD-2', amount: '75000' },
        transaction: { status: 'EXPIRED' },
      }),
    ).toMatchObject({
      providerRef: 'ORD-2',
      status: 'EXPIRED',
      amount: 75000,
      paymentChannel: null,
    });

    expect(() => doku.parseWebhook({ transaction: { status: 'SUCCESS' } })).toThrow(/invoice_number/i);
  });

  it('defaults to ManualQrisProvider when PAYMENT_PROVIDER=manual', async () => {
    const active = getPaymentProvider();
    expect(active).toBeInstanceOf(ManualQrisProvider);
    expect(active.code).toBe('MANUAL_QRIS');

    const invoice = await active.createInvoice({
      orderId: '00000000-0000-0000-0000-000000000001',
      orderNumber: 'ORD-20261218-000001',
      amount: 100000,
    });
    expect(invoice).toEqual({
      provider: 'MANUAL_QRIS',
      providerRef: 'ORD-20261218-000001',
      paymentUrl: null,
      paymentChannel: 'MANUAL_QRIS',
      expiredAt: null,
    });
    expect(active.verifyWebhookSignature({ headers: {}, rawBody: '{}', requestTarget: TARGET })).toBe(false);
  });

  it('creates a DOKU Checkout invoice with valid HMAC-SHA256 headers and parses payment_url + expired_at', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          message: ['SUCCESS'],
          response: {
            order: {
              amount: '150000',
              invoice_number: 'BK-20261218-000001',
              currency: 'IDR',
            },
            payment: {
              payment_due_date: 60,
              token_id: 'tok-abc-123',
              url: 'https://jokul.doku.com/checkout/link/test-checkout-token',
              expired_datetime: '2026-12-18T09:00:00Z',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const provider = new DokuProvider({
      env: 'sandbox',
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      fetchImpl: mockFetch,
    });

    const result = await provider.createInvoice({
      orderId: '00000000-0000-0000-0000-000000000001',
      orderNumber: 'BK-20261218-000001',
      amount: 150000,
      customerId: 'cust-1',
      customerName: 'Budi Santoso',
      customerEmail: 'budi@example.com',
      customerPhone: '08123456789',
      callbackUrl: 'http://localhost:5173/orders/00000000-0000-0000-0000-000000000001',
      cancelUrl: 'http://localhost:5173/orders/00000000-0000-0000-0000-000000000001/pay',
      expiresInMinutes: 60,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api-sandbox.doku.com/checkout/v1/payment');
    expect(calls[0].init?.method).toBe('POST');

    const headers = calls[0].init?.headers as Record<string, string>;
    const bodyStr = String(calls[0].init?.body ?? '');
    const parsedBody = JSON.parse(bodyStr);

    expect(headers['Client-Id']).toBe(CLIENT_ID);
    expect(headers['Request-Id']).toBeTruthy();
    expect(headers['Request-Timestamp']).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(headers.Signature).toBe(
      generateDokuSignature({
        clientId: CLIENT_ID,
        secretKey: SECRET_KEY,
        requestId: headers['Request-Id'],
        requestTimestamp: headers['Request-Timestamp'],
        requestTarget: '/checkout/v1/payment',
        rawBody: bodyStr,
      }),
    );
    expect(parsedBody).toMatchObject({
      order: {
        amount: 150000,
        invoice_number: 'BK-20261218-000001',
        currency: 'IDR',
        callback_url: 'http://localhost:5173/orders/00000000-0000-0000-0000-000000000001',
        callback_url_cancel: 'http://localhost:5173/orders/00000000-0000-0000-0000-000000000001/pay',
      },
      payment: { payment_due_date: 60 },
      customer: {
        id: 'cust-1',
        name: 'Budi Santoso',
        email: 'budi@example.com',
        phone: '08123456789',
      },
    });

    expect(result).toEqual({
      provider: 'DOKU',
      providerRef: 'BK-20261218-000001',
      paymentUrl: 'https://jokul.doku.com/checkout/link/test-checkout-token',
      paymentChannel: null,
      expiredAt: new Date('2026-12-18T09:00:00Z'),
    });
  });

  it('rejects createInvoice on missing credentials or DOKU API error responses', async () => {
    const unconfigured = new DokuProvider({ env: 'sandbox', clientId: '', secretKey: '' });
    await expect(
      unconfigured.createInvoice({
        orderId: '00000000-0000-0000-0000-000000000001',
        orderNumber: 'BK-1',
        amount: 50000,
      }),
    ).rejects.toMatchObject({ code: 'DOKU_NOT_CONFIGURED' });

    const errorProvider = new DokuProvider({
      env: 'sandbox',
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'Invalid Client-Id' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    await expect(
      errorProvider.createInvoice({
        orderId: '00000000-0000-0000-0000-000000000001',
        orderNumber: 'BK-2',
        amount: 50000,
      }),
    ).rejects.toMatchObject({ statusCode: 502, code: 'DOKU_CHECKOUT_ERROR', message: 'Invalid Client-Id' });
  });

  it('checkStatus signs GET /orders/v1/status/{invoice} without Digest and parses SUCCESS / EXPIRED / 404', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const statusProvider = new DokuProvider({
      env: 'sandbox',
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(
          JSON.stringify({
            order: { invoice_number: 'BK-20261218-000005', amount: 10000, status: 'ORDER_GENERATED' },
            transaction: { status: 'SUCCESS', date: '2026-12-18T10:15:00Z', channel: 'QRIS' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const paid = await statusProvider.checkStatus('BK-20261218-000005');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api-sandbox.doku.com/orders/v1/status/BK-20261218-000005');
    expect(calls[0].init?.method).toBe('GET');

    const headers = calls[0].init?.headers as Record<string, string>;
    const expectedSig = generateDokuSignature({
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      requestId: headers['Request-Id'],
      requestTimestamp: headers['Request-Timestamp'],
      requestTarget: '/orders/v1/status/BK-20261218-000005',
    });
    expect(headers.Signature).toBe(expectedSig);
    expect(paid).toMatchObject({
      provider: 'DOKU',
      providerRef: 'BK-20261218-000005',
      status: 'PAID',
      amount: 10000,
      paymentChannel: 'QRIS',
      paidAt: '2026-12-18T10:15:00Z',
    });

    const expiredProvider = new DokuProvider({
      env: 'sandbox',
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            order: { invoice_number: 'BK-20261218-000006', amount: 10000, status: 'ORDER_EXPIRED' },
            transaction: { status: null },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    expect((await expiredProvider.checkStatus('BK-20261218-000006'))?.status).toBe('EXPIRED');

    const notFoundProvider = new DokuProvider({
      env: 'sandbox',
      clientId: CLIENT_ID,
      secretKey: SECRET_KEY,
      fetchImpl: async () => new Response('', { status: 404 }),
    });
    expect(await notFoundProvider.checkStatus('BK-UNKNOWN')).toBeNull();
  });
});

describe('POST /api/v1/payments/webhooks/doku route', () => {
  const app = createApp();

  beforeEach(() => memoryStore.reset());

  it('is reachable without JWT and rejects unsigned/invalid requests with 401 INVALID_WEBHOOK_SIGNATURE', async () => {
    const res = await request(app).post(TARGET).send(samplePayload);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({
      success: false,
      error: { code: 'INVALID_WEBHOOK_SIGNATURE' },
    });
  });
});
