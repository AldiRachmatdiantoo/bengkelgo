import { env } from '../../config/env';

/**
 * The bill: what the customer pays on top of the workshop's price.
 *
 *   total = workshop amount (service + spare parts) + admin fee + DOKU fee
 *
 * Rates are DOKU's published prices (https://www.doku.com/pricing, checked 30 December 2026), which exclude VAT.
 * If DOKU gives this merchant account its own rates, change them here.
 */
export const DOKU_FEE_VAT = 0.11;
const QRIS_SMALL_LIMIT = 100_000;
const QRIS_SMALL_FEE = 1_000;

type FeeRule = { kind: 'flat'; fee: number } | { kind: 'percent'; rate: number } | { kind: 'qris'; rate: number };

export interface PaymentMethod {
  /** Our code; also DOKU's `payment.payment_method_types` value. */
  code: string;
  label: string;
  description: string;
  rule: FeeRule;
}

export const PAYMENT_METHODS = [
  { code: 'QRIS', label: 'QRIS', description: 'Scan dari m-banking atau e-wallet apa pun', rule: { kind: 'qris', rate: 0.007 } },
  { code: 'VIRTUAL_ACCOUNT_BCA', label: 'Transfer VA BCA', description: 'Nomor virtual account BCA', rule: { kind: 'flat', fee: 4_500 } },
  { code: 'VIRTUAL_ACCOUNT_BANK_MANDIRI', label: 'Transfer VA Mandiri', description: 'Nomor virtual account Mandiri', rule: { kind: 'flat', fee: 4_000 } },
  { code: 'VIRTUAL_ACCOUNT_BRI', label: 'Transfer VA BRI', description: 'Nomor virtual account BRI', rule: { kind: 'flat', fee: 4_000 } },
  { code: 'VIRTUAL_ACCOUNT_BNI', label: 'Transfer VA BNI', description: 'Nomor virtual account BNI', rule: { kind: 'flat', fee: 4_000 } },
  { code: 'EMONEY_DANA', label: 'DANA', description: 'Bayar dari saldo DANA', rule: { kind: 'percent', rate: 0.015 } },
] as const satisfies readonly PaymentMethod[];

export type PaymentMethodCode = (typeof PAYMENT_METHODS)[number]['code'];
export const PAYMENT_METHOD_CODES = PAYMENT_METHODS.map((m) => m.code) as [PaymentMethodCode, ...PaymentMethodCode[]];

export interface Bill {
  amount: number;
  admin_fee: number;
  gateway_fee: number;
  total: number;
}

/** DOKU takes its percentage from the whole payment, so the total is grossed up until the fee is fully covered. */
const percentFee = (net: number, rate: number) => Math.ceil(net / (1 - rate * (1 + DOKU_FEE_VAT))) - net;

function gatewayFee(net: number, rule: FeeRule): number {
  if (rule.kind === 'flat') return Math.ceil(rule.fee * (1 + DOKU_FEE_VAT));
  const fee = percentFee(net, rule.rate);
  // QRIS up to Rp100.000 has a fixed processing fee instead of a percentage.
  if (rule.kind === 'qris' && net + fee <= QRIS_SMALL_LIMIT) return Math.ceil(QRIS_SMALL_FEE * (1 + DOKU_FEE_VAT));
  return fee;
}

export function calculateBill(workshopAmount: number, method: PaymentMethodCode, adminFee = env.ADMIN_FEE): Bill {
  const amount = Math.round(workshopAmount);
  const net = amount + adminFee;
  const fee = gatewayFee(net, PAYMENT_METHODS.find((m) => m.code === method)!.rule);
  return { amount, admin_fee: adminFee, gateway_fee: fee, total: net + fee };
}

/** Every method with its own bill, for the payment picker. */
export const quoteMethods = (workshopAmount: number) =>
  PAYMENT_METHODS.map(({ code, label, description }) => ({ code, label, description, ...calculateBill(workshopAmount, code) }));
