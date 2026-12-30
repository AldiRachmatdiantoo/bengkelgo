import { z } from 'zod';
import { safeText } from '../../common/middlewares/validate';
import { PAYMENT_METHOD_CODES } from './payment.fees';

export const verifySchema = z.object({ approve: z.boolean(), reason: safeText(500).optional() });
// multipart text fields; the payer's own references help the workshop match the transfer in its mutation list
export const uploadSchema = z.object({
  order_id: z.uuid(),
  payer_reference: safeText(64).pipe(z.string().min(3)).optional(),
  payer_name: safeText(100).pipe(z.string().min(2)).optional(),
});

// The method decides the DOKU fee, so it is chosen (and the bill shown) before the checkout opens.
export const checkoutSchema = z.object({ payment_method: z.enum(PAYMENT_METHOD_CODES) });
export const quoteQuery = z.object({ amount: z.coerce.number().positive().max(1_000_000_000) });

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type QuoteQuery = z.infer<typeof quoteQuery>;
export type VerifyInput = z.infer<typeof verifySchema>;
export type UploadProofInput = z.infer<typeof uploadSchema>;
