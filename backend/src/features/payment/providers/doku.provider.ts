import crypto from 'crypto';
import { AppError } from '../../../common/errors/AppError';
import type {
  CreateInvoiceInput,
  CreateInvoiceResult,
  GatewayEnv,
  ParsedWebhookEvent,
  PaymentProvider,
  VerifyWebhookInput,
  WebhookPaymentStatus,
} from './types';

export interface DokuProviderConfig {
  env: 'sandbox' | 'production';
  clientId: string;
  secretKey: string;
  /** Optional custom fetch implementation (primarily for unit tests). */
  fetchImpl?: typeof fetch;
}

const DOKU_CHECKOUT_PATH = '/checkout/v1/payment';
const DOKU_STATUS_PATH_PREFIX = '/orders/v1/status';
const DOKU_REQUEST_TIMEOUT_MS = 15_000;

const DOKU_BASE_URL: Record<DokuProviderConfig['env'], string> = {
  sandbox: 'https://api-sandbox.doku.com',
  production: 'https://api.doku.com',
};

function parseDokuExpiry(expiredDatetime: unknown, expiredDate: unknown, fallbackMinutes: number): Date {
  if (typeof expiredDatetime === 'string' && expiredDatetime.trim()) {
    const parsed = new Date(expiredDatetime.trim());
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (typeof expiredDate === 'string' && /^\d{14}$/.test(expiredDate.trim())) {
    const s = expiredDate.trim();
    const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}Z`;
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date(Date.now() + fallbackMinutes * 60_000);
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      return Array.isArray(value) ? value[0] : value;
    }
  }
  return undefined;
}

/**
 * Compute Base64-encoded SHA-256 digest of a raw JSON body per DOKU Jokul / Checkout spec.
 */
export function computeDokuDigest(rawBody: string | Buffer): string {
  return crypto.createHash('sha256').update(rawBody).digest('base64');
}

/**
 * Build the DOKU signature component string and compute `HMACSHA256=<base64>`.
 * Spec:
 *   Client-Id:<clientId>\n
 *   Request-Id:<requestId>\n
 *   Request-Timestamp:<requestTimestamp>\n
 *   Request-Target:<requestTarget>\n
 *   Digest:<digest>
 */
export function generateDokuSignature(params: {
  clientId: string;
  secretKey: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  rawBody?: string | Buffer;
  digest?: string;
}): string {
  const digest = params.digest ?? (params.rawBody !== undefined ? computeDokuDigest(params.rawBody) : undefined);
  const lines = [
    `Client-Id:${params.clientId}`,
    `Request-Id:${params.requestId}`,
    `Request-Timestamp:${params.requestTimestamp}`,
    `Request-Target:${params.requestTarget}`,
  ];
  if (digest !== undefined) {
    lines.push(`Digest:${digest}`);
  }
  const component = lines.join('\n');
  const hmac = crypto.createHmac('sha256', params.secretKey).update(component).digest('base64');
  return `HMACSHA256=${hmac}`;
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function mapDokuStatus(rawStatus: unknown): WebhookPaymentStatus {
  const s = String(rawStatus ?? '').trim().toUpperCase();
  if (s === 'SUCCESS' || s === 'PAID' || s === 'SETTLED') return 'PAID';
  if (s === 'EXPIRED') return 'EXPIRED';
  if (s === 'FAILED' || s === 'CANCELLED' || s === 'CANCELED') return 'FAILED';
  return 'PENDING';
}

/**
 * DOKU Jokul / Checkout payment provider adapter.
 * Implements Checkout v1 invoice creation (`POST /checkout/v1/payment`),
 * HMAC-SHA256 signature generation/verification, and webhook parsing.
 */
export class DokuProvider implements PaymentProvider {
  readonly code = 'DOKU' as const;
  readonly environment: GatewayEnv;
  readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: DokuProviderConfig) {
    this.environment = config.env;
    this.baseUrl = DOKU_BASE_URL[config.env];
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
    if (!this.config.clientId || !this.config.secretKey) {
      throw AppError.unprocessable(
        'DOKU credentials (DOKU_CLIENT_ID / DOKU_SECRET_KEY) are not configured',
        'DOKU_NOT_CONFIGURED',
      );
    }

    const roundedAmount = Math.round(input.amount);
    if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
      throw AppError.badRequest('Payment amount must be greater than zero', 'INVALID_AMOUNT');
    }

    const dueMinutes = Math.max(1, Math.round(input.expiresInMinutes ?? 60));
    const invoiceNumber = (input.invoiceNumber ?? input.orderNumber).trim();
    const requestId = crypto.randomUUID();
    const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    const orderPayload: Record<string, unknown> = {
      amount: roundedAmount,
      invoice_number: invoiceNumber,
      currency: 'IDR',
      language: 'ID',
      auto_redirect: true,
    };
    if (input.callbackUrl) orderPayload.callback_url = input.callbackUrl;
    if (input.cancelUrl) orderPayload.callback_url_cancel = input.cancelUrl;

    const customer: Record<string, string> = {};
    if (input.customerId?.trim()) customer.id = input.customerId.trim();
    if (input.customerName?.trim()) customer.name = input.customerName.trim().slice(0, 100);
    if (input.customerEmail?.trim()) customer.email = input.customerEmail.trim();
    if (input.customerPhone?.trim()) customer.phone = input.customerPhone.trim();

    const payload: Record<string, unknown> = {
      order: orderPayload,
      payment: {
        payment_due_date: dueMinutes,
        ...(input.paymentMethod ? { payment_method_types: [input.paymentMethod] } : {}),
      },
    };
    if (Object.keys(customer).length > 0) {
      payload.customer = customer;
    }

    const rawBody = JSON.stringify(payload);
    const signature = generateDokuSignature({
      clientId: this.config.clientId,
      secretKey: this.config.secretKey,
      requestId,
      requestTimestamp,
      requestTarget: DOKU_CHECKOUT_PATH,
      rawBody,
    });

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${DOKU_CHECKOUT_PATH}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Client-Id': this.config.clientId,
          'Request-Id': requestId,
          'Request-Timestamp': requestTimestamp,
          Signature: signature,
        },
        body: rawBody,
        signal: AbortSignal.timeout(DOKU_REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error calling DOKU Checkout API';
      throw new AppError(502, 'DOKU_NETWORK_ERROR', `Failed to reach DOKU Checkout API: ${msg}`);
    }

    let data: Record<string, unknown> | null = null;
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }

    if (!res.ok) {
      const errObj = data?.error && typeof data.error === 'object' ? (data.error as Record<string, unknown>) : null;
      const errMsg =
        (typeof errObj?.message === 'string' && errObj.message) ||
        (Array.isArray(data?.message) && typeof data.message[0] === 'string' && data.message[0]) ||
        (typeof data?.message === 'string' && data.message) ||
        `DOKU Checkout API returned HTTP ${res.status}`;
      throw new AppError(502, 'DOKU_CHECKOUT_ERROR', errMsg, { status: res.status, body: data });
    }

    const responseObj =
      data?.response && typeof data.response === 'object' ? (data.response as Record<string, unknown>) : null;
    const paymentObj =
      responseObj?.payment && typeof responseObj.payment === 'object'
        ? (responseObj.payment as Record<string, unknown>)
        : null;
    const respOrderObj =
      responseObj?.order && typeof responseObj.order === 'object'
        ? (responseObj.order as Record<string, unknown>)
        : null;

    const paymentUrl = typeof paymentObj?.url === 'string' ? paymentObj.url.trim() : '';
    if (!paymentUrl) {
      throw new AppError(502, 'DOKU_INVALID_RESPONSE', 'DOKU Checkout response is missing payment.url', { body: data });
    }

    const providerRef =
      (typeof respOrderObj?.invoice_number === 'string' && respOrderObj.invoice_number.trim()) || invoiceNumber;
    const expiredAt = parseDokuExpiry(paymentObj?.expired_datetime, paymentObj?.expired_date, dueMinutes);

    return {
      provider: this.code,
      providerRef,
      paymentUrl,
      paymentChannel: null,
      expiredAt,
    };
  }

  verifyWebhookSignature(input: VerifyWebhookInput): boolean {
    if (!this.config.clientId || !this.config.secretKey) return false;

    const clientId = readHeader(input.headers, 'client-id');
    const requestId = readHeader(input.headers, 'request-id');
    const requestTimestamp = readHeader(input.headers, 'request-timestamp');
    const signature = readHeader(input.headers, 'signature');
    const digestHeader = readHeader(input.headers, 'digest');

    if (!clientId || !requestId || !requestTimestamp || !signature) return false;
    if (!timingSafeCompare(clientId, this.config.clientId)) return false;
    if (!signature.startsWith('HMACSHA256=')) return false;

    const computedDigest = computeDokuDigest(input.rawBody);
    if (digestHeader) {
      const normalizedHeader = digestHeader.startsWith('SHA-256=')
        ? digestHeader.slice('SHA-256='.length)
        : digestHeader;
      if (!timingSafeCompare(normalizedHeader, computedDigest)) return false;
    }

    const expectedSignature = generateDokuSignature({
      clientId: this.config.clientId,
      secretKey: this.config.secretKey,
      requestId,
      requestTimestamp,
      requestTarget: input.requestTarget,
      digest: computedDigest,
    });

    return timingSafeCompare(signature, expectedSignature);
  }

  parseWebhook(payload: unknown): ParsedWebhookEvent {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw AppError.badRequest('Invalid DOKU webhook payload', 'INVALID_WEBHOOK_PAYLOAD');
    }

    const body = payload as Record<string, unknown>;
    const order = (body.order && typeof body.order === 'object' ? body.order : {}) as Record<string, unknown>;
    const tx = (body.transaction && typeof body.transaction === 'object' ? body.transaction : {}) as Record<string, unknown>;
    const channel = (body.channel && typeof body.channel === 'object' ? body.channel : {}) as Record<string, unknown>;
    const service = (body.service && typeof body.service === 'object' ? body.service : {}) as Record<string, unknown>;

    const providerRef = typeof order.invoice_number === 'string' ? order.invoice_number.trim() : '';
    if (!providerRef) {
      throw AppError.badRequest('DOKU webhook payload is missing order.invoice_number', 'INVALID_WEBHOOK_PAYLOAD');
    }

    const rawAmount = order.amount;
    const parsedAmount =
      typeof rawAmount === 'number' && Number.isFinite(rawAmount)
        ? rawAmount
        : typeof rawAmount === 'string' && rawAmount.trim() !== '' && Number.isFinite(Number(rawAmount))
          ? Number(rawAmount)
          : null;

    const paymentChannel =
      (typeof channel.id === 'string' && channel.id.trim()) ||
      (typeof service.id === 'string' && service.id.trim()) ||
      null;

    const paidAt = typeof tx.date === 'string' && tx.date.trim() ? tx.date.trim() : null;

    return {
      provider: this.code,
      providerRef,
      status: mapDokuStatus(tx.status),
      amount: parsedAmount,
      paymentChannel,
      paidAt,
      rawPayload: body,
    };
  }

  /**
   * Query DOKU Check Status API (`GET /orders/v1/status/{invoice_number}`).
   * Uses the GET signature format (no JSON body / no Digest line).
   * Returns null when DOKU responds 404 (order not yet recorded on gateway).
   */
  async checkStatus(invoiceNumber: string): Promise<ParsedWebhookEvent | null> {
    if (!this.config.clientId || !this.config.secretKey) {
      throw AppError.unprocessable(
        'DOKU credentials (DOKU_CLIENT_ID / DOKU_SECRET_KEY) are not configured',
        'DOKU_NOT_CONFIGURED',
      );
    }

    const ref = invoiceNumber.trim();
    if (!ref) return null;

    const requestTarget = `${DOKU_STATUS_PATH_PREFIX}/${encodeURIComponent(ref)}`;
    const requestId = crypto.randomUUID();
    const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const signature = generateDokuSignature({
      clientId: this.config.clientId,
      secretKey: this.config.secretKey,
      requestId,
      requestTimestamp,
      requestTarget,
    });

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${requestTarget}`, {
        method: 'GET',
        headers: {
          'Client-Id': this.config.clientId,
          'Request-Id': requestId,
          'Request-Timestamp': requestTimestamp,
          Signature: signature,
        },
        signal: AbortSignal.timeout(DOKU_REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error calling DOKU Check Status API';
      throw new AppError(502, 'DOKU_NETWORK_ERROR', `Failed to reach DOKU Check Status API: ${msg}`);
    }

    if (res.status === 404) return null;

    let data: Record<string, unknown> | null = null;
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }

    if (!res.ok || !data || typeof data !== 'object') {
      const errObj = data?.error && typeof data.error === 'object' ? (data.error as Record<string, unknown>) : null;
      const errMsg =
        (typeof errObj?.message === 'string' && errObj.message) ||
        (typeof data?.message === 'string' && data.message) ||
        `DOKU Check Status API returned HTTP ${res.status}`;
      throw new AppError(502, 'DOKU_STATUS_ERROR', errMsg, { status: res.status, body: data });
    }

    const order = (data.order && typeof data.order === 'object' ? data.order : {}) as Record<string, unknown>;
    const tx = (data.transaction && typeof data.transaction === 'object' ? data.transaction : {}) as Record<string, unknown>;
    const channel = (data.channel && typeof data.channel === 'object' ? data.channel : {}) as Record<string, unknown>;
    const service = (data.service && typeof data.service === 'object' ? data.service : {}) as Record<string, unknown>;
    const acquirer = (data.acquirer && typeof data.acquirer === 'object' ? data.acquirer : {}) as Record<string, unknown>;

    const providerRef = (typeof order.invoice_number === 'string' && order.invoice_number.trim()) || ref;
    const rawAmount = order.amount;
    const parsedAmount =
      typeof rawAmount === 'number' && Number.isFinite(rawAmount)
        ? rawAmount
        : typeof rawAmount === 'string' && rawAmount.trim() !== '' && Number.isFinite(Number(rawAmount))
          ? Number(rawAmount)
          : null;

    let status = mapDokuStatus(tx.status);
    if (status === 'PENDING' && String(order.status ?? '').trim().toUpperCase() === 'ORDER_EXPIRED') {
      status = 'EXPIRED';
    }

    const paymentChannel =
      (typeof channel.id === 'string' && channel.id.trim()) ||
      (typeof tx.channel === 'string' && tx.channel.trim()) ||
      (typeof service.id === 'string' && service.id.trim()) ||
      (typeof acquirer.id === 'string' && acquirer.id.trim()) ||
      null;

    const paidAt = typeof tx.date === 'string' && tx.date.trim() ? tx.date.trim() : null;

    return {
      provider: this.code,
      providerRef,
      status,
      amount: parsedAmount,
      paymentChannel,
      paidAt,
      rawPayload: data,
    };
  }
}
