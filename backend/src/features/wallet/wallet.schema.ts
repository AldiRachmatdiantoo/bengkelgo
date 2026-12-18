import { z } from 'zod';
import { pagination } from '../../common/middlewares/validate';

export const PAYOUT_STATUSES = ['PENDING', 'PAID', 'REJECTED'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const walletQuery = pagination;
export type WalletQuery = z.infer<typeof walletQuery>;

export const bankAccountSchema = z.object({
  bank_name: z.string().trim().min(2, 'Nama bank minimal 2 karakter').max(60),
  bank_account_number: z
    .string()
    .trim()
    .min(5, 'Nomor rekening minimal 5 karakter')
    .max(40)
    .regex(/^[0-9\s-]+$/, 'Nomor rekening hanya boleh berisi angka, spasi, atau tanda hubung'),
  bank_account_holder: z.string().trim().min(2, 'Nama pemilik rekening minimal 2 karakter').max(100),
});
export type BankAccountInput = z.infer<typeof bankAccountSchema>;

export const createPayoutSchema = z.object({
  amount: z.coerce.number().finite().positive('Nominal penarikan harus lebih dari 0'),
  note: z.string().trim().max(300).optional(),
});
export type CreatePayoutInput = z.infer<typeof createPayoutSchema>;

export const listPayoutsQuery = pagination.extend({
  status: z.enum(PAYOUT_STATUSES).optional(),
});
export type ListPayoutsQuery = z.infer<typeof listPayoutsQuery>;

export const approvePayoutSchema = z.object({
  note: z.string().trim().max(500).optional(),
});
export type ApprovePayoutInput = z.infer<typeof approvePayoutSchema>;

export const rejectPayoutSchema = z.object({
  reason: z.string().trim().min(3, 'Alasan penolakan minimal 3 karakter').max(500),
});
export type RejectPayoutInput = z.infer<typeof rejectPayoutSchema>;
