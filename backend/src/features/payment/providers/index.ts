import { env } from '../../../config/env';
import { DokuProvider } from './doku.provider';
import { ManualQrisProvider } from './manual.provider';
import type { PaymentProvider } from './types';

export * from './types';
export { ManualQrisProvider } from './manual.provider';
export { DokuProvider, computeDokuDigest, generateDokuSignature } from './doku.provider';

const manualProvider = new ManualQrisProvider();
const dokuProvider = new DokuProvider({
  env: env.DOKU_ENV,
  clientId: env.DOKU_CLIENT_ID,
  secretKey: env.DOKU_SECRET_KEY,
});

/** Returns the active PaymentProvider configured by `env.PAYMENT_PROVIDER`. */
export function getPaymentProvider(): PaymentProvider {
  return env.PAYMENT_PROVIDER === 'doku' ? dokuProvider : manualProvider;
}

/** Returns the DOKU provider instance (used by the DOKU webhook handler regardless of default provider). */
export function getDokuProvider(): DokuProvider {
  return dokuProvider;
}
