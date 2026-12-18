import { walletService } from '../features/wallet/wallet.service';

/**
 * Releases escrowed funds to workshop available balances for COMPLETED orders
 * that have passed the 24-hour confirmation window without customer complaint.
 */
export async function releaseDueEscrows(olderThanHours = 24, batchSize = 50) {
  return walletService.autoReleaseDueOrders(olderThanHours, batchSize);
}
