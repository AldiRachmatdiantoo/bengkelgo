import { AppError } from '../../../common/errors/AppError';
import type {
  CreateInvoiceInput,
  CreateInvoiceResult,
  ParsedWebhookEvent,
  PaymentProvider,
  VerifyWebhookInput,
} from './types';

/**
 * Default manual QRIS payment provider.
 * Preserves the existing static QRIS + payment proof upload flow without external gateway calls.
 */
export class ManualQrisProvider implements PaymentProvider {
  readonly code = 'MANUAL_QRIS' as const;
  readonly environment = null;

  async createInvoice(input: CreateInvoiceInput): Promise<CreateInvoiceResult> {
    return {
      provider: this.code,
      providerRef: input.orderNumber,
      paymentUrl: null,
      paymentChannel: 'MANUAL_QRIS',
      expiredAt: null,
    };
  }

  verifyWebhookSignature(_input: VerifyWebhookInput): boolean {
    return false;
  }

  parseWebhook(_payload: unknown): ParsedWebhookEvent {
    throw AppError.badRequest('Manual QRIS provider does not accept webhooks', 'WEBHOOK_NOT_SUPPORTED');
  }
}
