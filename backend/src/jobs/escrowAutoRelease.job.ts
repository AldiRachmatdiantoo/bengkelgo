import { walletService } from '../features/wallet/wallet.service';

/**
 * Releases escrowed funds to workshop available balances for COMPLETED orders
 * that have passed the confirmation window. Only scheduled when ESCROW_AUTO_RELEASE_HOURS > 0.
 */
export async function releaseDueEscrows(olderThanHours = 24, batchSize = 50) {
  return walletService.autoReleaseDueOrders(olderThanHours, batchSize);
}
