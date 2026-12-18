export type PaymentProviderCode = 'MANUAL_QRIS' | 'DOKU';

export interface CreateInvoiceInput {
  orderId: string;
  orderNumber: string;
  /** Optional override for the gateway invoice number (defaults to orderNumber). */
  invoiceNumber?: string;
  amount: number;
  customerId?: string;
  customerName?: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  callbackUrl?: string;
  cancelUrl?: string;
  expiresInMinutes?: number;
}

export interface CreateInvoiceResult {
  provider: PaymentProviderCode;
  providerRef: string | null;
  paymentUrl: string | null;
  paymentChannel: string | null;
  expiredAt: Date | null;
}

export interface VerifyWebhookInput {
  headers: Record<string, string | string[] | undefined>;
  rawBody: string | Buffer;
  /** Request target path (without host or query string), e.g. `/api/v1/payments/webhooks/doku`. */
  requestTarget: string;
}

export type WebhookPaymentStatus = 'PAID' | 'FAILED' | 'EXPIRED' | 'PENDING';

export interface ParsedWebhookEvent {
  provider: PaymentProviderCode;
  providerRef: string;
  status: WebhookPaymentStatus;
  amount: number | null;
  paymentChannel: string | null;
  paidAt: string | null;
  rawPayload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly code: PaymentProviderCode;
  createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult>;
  verifyWebhookSignature(input: VerifyWebhookInput): boolean;
  parseWebhook(payload: unknown): ParsedWebhookEvent;
  /** Optional active status check against the payment gateway (fallback when webhooks are delayed/unreachable). */
  checkStatus?(invoiceNumber: string): Promise<ParsedWebhookEvent | null>;
}
