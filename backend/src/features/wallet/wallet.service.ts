import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { db, withTransaction, type TxClient } from '../../common/db/transaction';
import { audit, setActor, SYSTEM, type Actor, type ActorRole } from '../../common/db/actor';
import { AppError } from '../../common/errors/AppError';
import type { AllowedImageMime } from '../../common/middlewares/upload';
import { deleteStored, saveImage } from '../../common/utils/storage';
import { notificationService as notif } from '../notification/notification.service';
import { orderRepository } from '../order/order.repository';
import { paymentRepository } from '../payment/payment.repository';
import { workshopRepository } from '../workshop/workshop.repository';
import {
  walletRepository as repo,
  type AdminPayoutRow,
  type WorkshopPayoutRow,
} from './wallet.repository';
import type {
  ApprovePayoutInput,
  BankAccountInput,
  CreatePayoutInput,
  ListPayoutsQuery,
  RejectPayoutInput,
  WalletQuery,
} from './wallet.schema';

const payoutView = (p: WorkshopPayoutRow) => ({
  id: p.id,
  workshop_id: p.workshop_id,
  amount: p.amount,
  bank_name: p.bank_name,
  bank_account_number: p.bank_account_number,
  bank_account_holder: p.bank_account_holder,
  status: p.status,
  gateway_env: p.gateway_env,
  has_proof: Boolean(p.proof_path),
  note: p.note,
  processed_by: p.processed_by,
  processed_at: p.processed_at,
  created_at: p.created_at,
});

const adminPayoutView = (p: AdminPayoutRow) => ({
  ...payoutView(p),
  workshop_name: p.workshop_name,
  owner_id: p.owner_id,
  owner_name: p.owner_name,
  owner_phone: p.owner_phone,
  processed_by_name: p.processed_by_name,
});

async function ownedWorkshop(ownerId: string) {
  const w = await workshopRepository.findByOwner(db, ownerId);
  if (!w) throw AppError.notFound('You have no registered workshop', 'WORKSHOP_NOT_FOUND');
  return w;
}

export const walletService = {
  /**
   * Idempotently records ESCROW_HOLD when a payment becomes VERIFIED (manual or DOKU webhook).
   * Safe to call inside the payment verification transaction.
   */
  async recordEscrowHold(
    tx: TxClient,
    input: { workshopId: string | null; orderId: string; amount: number; note?: string | null },
  ) {
    if (!input.workshopId || input.amount <= 0) return { created: false, transaction: null };
    const row = await repo.insertEscrowHold(tx, {
      workshopId: input.workshopId,
      orderId: input.orderId,
      amount: input.amount,
      note: input.note ?? 'Dana pembayaran ditahan di escrow',
    });
    return { created: Boolean(row), transaction: row };
  },

  /**
   * Reverses an unreleased ESCROW_HOLD when a paid order is cancelled & refunded.
   */
  async recordOrderRefund(
    tx: TxClient,
    input: { workshopId: string | null; orderId: string; amount: number; note?: string | null },
  ) {
    if (!input.workshopId || input.amount <= 0) return { created: false, transaction: null };
    const hold = await repo.findOrderLedgerByType(tx, input.orderId, 'ESCROW_HOLD');
    if (!hold) return { created: false, transaction: null };
    const released = await repo.findOrderLedgerByType(tx, input.orderId, 'ESCROW_RELEASE');
    if (released) return { created: false, transaction: null };
    const alreadyRefunded = await repo.findOrderLedgerByType(tx, input.orderId, 'ORDER_REFUND');
    if (alreadyRefunded) return { created: false, transaction: alreadyRefunded };
    const row = await repo.insertTx(tx, {
      workshopId: input.workshopId,
      orderId: input.orderId,
      type: 'ORDER_REFUND',
      amount: hold.amount,
      note: input.note ?? 'Pengembalian dana pesanan dibatalkan',
    });
    return { created: true, transaction: row };
  },

  /**
   * Releases escrowed funds for a COMPLETED + VERIFIED order to the workshop's available balance,
   * deducting PLATFORM_FEE if PLATFORM_FEE_PERCENT > 0. Idempotent per order_id.
   */
  async releaseEscrowForOrder(
    tx: TxClient,
    orderId: string,
    opts: { actor: Actor; reason: 'CUSTOMER_CONFIRMED' | 'AUTO_COMPLETE'; feePercent?: number },
  ) {
    const order = await orderRepository.findByIdForUpdate(tx, orderId);
    if (!order || !order.workshop_id) throw AppError.notFound('Order not found');
    if (order.status !== 'COMPLETED') {
      throw AppError.conflict(`Order must be COMPLETED before releasing escrow (currently ${order.status})`, 'ORDER_NOT_COMPLETED');
    }

    const payment = await paymentRepository.findForUpdate(tx, orderId);
    if (!payment || payment.status !== 'VERIFIED') {
      throw AppError.conflict('Payment must be VERIFIED before releasing escrow', 'PAYMENT_NOT_VERIFIED');
    }

    const refunded = await repo.findOrderLedgerByType(tx, orderId, 'ORDER_REFUND');
    if (refunded) {
      throw AppError.conflict('Order payment has already been refunded', 'ORDER_REFUNDED');
    }

    // Ensure ESCROW_HOLD exists (backfills safely for any pre-escrow verified order).
    let hold = await repo.findOrderLedgerByType(tx, orderId, 'ESCROW_HOLD');
    if (!hold) {
      hold = await repo.insertEscrowHold(tx, {
        workshopId: order.workshop_id,
        orderId,
        amount: Number(payment.amount),
        note: 'Dana pembayaran ditahan di escrow',
      });
    }
    const grossAmount = hold ? Number(hold.amount) : Number(payment.amount);

    const releaseNote =
      opts.reason === 'AUTO_COMPLETE'
        ? 'Pelepasan dana escrow otomatis'
        : 'Pelepasan dana escrow (dikonfirmasi pelanggan)';

    const releaseRow = await repo.insertEscrowRelease(tx, {
      workshopId: order.workshop_id,
      orderId,
      amount: grossAmount,
      note: releaseNote,
    });

    if (!releaseRow) {
      const existingFee = await repo.findOrderLedgerByType(tx, orderId, 'PLATFORM_FEE');
      const fee = existingFee ? Number(existingFee.amount) : 0;
      return {
        order_id: orderId,
        released: false,
        already_released: true,
        gross_amount: grossAmount,
        platform_fee: fee,
        net_amount: grossAmount - fee,
      };
    }

    const feePercent = opts.feePercent ?? env.PLATFORM_FEE_PERCENT;
    const platformFee = feePercent > 0 ? Math.round((grossAmount * feePercent) / 100) : 0;
    if (platformFee > 0) {
      await repo.insertTx(tx, {
        workshopId: order.workshop_id,
        orderId,
        type: 'PLATFORM_FEE',
        amount: platformFee,
        note: `Biaya layanan platform (${feePercent}%)`,
      });
    }

    const netAmount = grossAmount - platformFee;
    await audit(tx, opts.actor, {
      action: opts.reason === 'AUTO_COMPLETE' ? 'ESCROW_AUTO_RELEASED' : 'ESCROW_RELEASED',
      entity: 'order',
      entityId: orderId,
      details: {
        workshop_id: order.workshop_id,
        gross_amount: grossAmount,
        platform_fee: platformFee,
        net_amount: netAmount,
        reason: opts.reason,
      },
    });

    await notif.notifyOrder(tx, orderId, 'OWNER', {
      type: 'ESCROW_RELEASED',
      title: 'Dana masuk Saldo Siap Tarik',
      body: notif.rupiah(netAmount),
    });

    return {
      order_id: orderId,
      released: true,
      already_released: false,
      gross_amount: grossAmount,
      platform_fee: platformFee,
      net_amount: netAmount,
    };
  },

  /** Customer confirms service is completed satisfactorily -> immediately releases escrow to workshop. */
  async confirmCompleteByCustomer(customerId: string, orderId: string, role: ActorRole = 'CUSTOMER') {
    return withTransaction(async (tx) => {
      const actor: Actor = { id: customerId, role };
      await setActor(tx, actor);
      const order = await orderRepository.findByIdForUpdate(tx, orderId);
      if (!order || order.customer_id !== customerId) throw AppError.notFound('Order not found');
      return this.releaseEscrowForOrder(tx, orderId, { actor, reason: 'CUSTOMER_CONFIRMED' });
    });
  },

  /** Cron worker, only scheduled when ESCROW_AUTO_RELEASE_HOURS > 0: releases escrow the customer never confirmed. */
  async autoReleaseDueOrders(olderThanHours = 24, batchSize = 50) {
    const orderIds = await repo.findOrdersEligibleForAutoRelease(db, { olderThanHours, limit: batchSize });
    let released = 0;
    let skipped = 0;
    let failed = 0;

    for (const orderId of orderIds) {
      try {
        const res = await withTransaction(async (tx) => {
          await setActor(tx, SYSTEM);
          return this.releaseEscrowForOrder(tx, orderId, { actor: SYSTEM, reason: 'AUTO_COMPLETE' });
        });
        if (res.released) released++;
        else skipped++;
      } catch (err) {
        failed++;
        logger.error({ err, orderId }, 'Auto-release escrow failed for order');
      }
    }

    return { checked: orderIds.length, released, skipped, failed };
  },

  // ---------- Workshop Owner API ----------

  async getOwnerWallet(ownerId: string, q: WalletQuery) {
    const w = await ownedWorkshop(ownerId);
    const [balances, withdrawable, transactions] = await Promise.all([
      repo.getWorkshopBalances(db, w.id),
      repo.getWithdrawable(db, w.id),
      repo.listWorkshopTransactions(db, w.id, { limit: q.limit, offset: (q.page - 1) * q.limit }),
    ]);
    return {
      escrow_balance: balances.escrow_balance,
      available_balance: balances.available_balance,
      withdrawable_balance: Math.min(withdrawable, balances.available_balance),
      pending_payout_balance: balances.pending_payout_balance,
      total_withdrawn: balances.total_withdrawn,
      total_platform_fee: balances.total_platform_fee,
      bank_account: {
        bank_name: w.bank_name,
        bank_account_number: w.bank_account_number,
        bank_account_holder: w.bank_account_holder,
      },
      transactions,
    };
  },

  async updateBankAccount(ownerId: string, input: BankAccountInput) {
    const w = await ownedWorkshop(ownerId);
    return withTransaction(async (tx) => {
      const actor: Actor = { id: ownerId, role: 'WORKSHOP_OWNER' };
      await setActor(tx, actor);
      const updated = await repo.updateWorkshopBankAccount(tx, w.id, input);
      await audit(tx, actor, {
        action: 'BANK_ACCOUNT_UPDATED',
        entity: 'workshop',
        entityId: w.id,
        details: {
          bank_name: updated.bank_name,
          bank_account_holder: updated.bank_account_holder,
        },
      });
      return updated;
    });
  },

  async listOwnerPayouts(ownerId: string, q: ListPayoutsQuery) {
    const w = await ownedWorkshop(ownerId);
    const rows = await repo.listWorkshopPayouts(db, w.id, {
      status: q.status,
      limit: q.limit,
      offset: (q.page - 1) * q.limit,
    });
    return rows.map(payoutView);
  },

  async requestPayout(ownerId: string, input: CreatePayoutInput) {
    const w = await ownedWorkshop(ownerId);
    const amount = Math.round(input.amount * 100) / 100;

    return withTransaction(async (tx) => {
      const actor: Actor = { id: ownerId, role: 'WORKSHOP_OWNER' };
      await setActor(tx, actor);

      const locked = await repo.lockWorkshopForPayout(tx, w.id);
      if (!locked) throw AppError.notFound('You have no registered workshop', 'WORKSHOP_NOT_FOUND');

      if (!locked.bank_name || !locked.bank_account_number || !locked.bank_account_holder) {
        throw AppError.badRequest(
          'Lengkapi rekening bank pencairan terlebih dahulu sebelum mengajukan tarik saldo',
          'BANK_ACCOUNT_REQUIRED',
        );
      }

      const balances = await repo.getWorkshopBalances(tx, locked.id);
      if (amount > balances.available_balance) {
        throw AppError.conflict('Saldo siap tarik tidak mencukupi', 'INSUFFICIENT_BALANCE');
      }
      if (amount > (await repo.getWithdrawable(tx, locked.id))) {
        throw AppError.conflict('Saldo dari pembayaran uji coba (sandbox) tidak bisa ditarik', 'SANDBOX_BALANCE');
      }

      const payout = await repo.insertPayout(tx, {
        workshopId: locked.id,
        amount,
        bank_name: locked.bank_name,
        bank_account_number: locked.bank_account_number,
        bank_account_holder: locked.bank_account_holder,
        note: input.note ?? null,
      });

      await repo.insertTx(tx, {
        workshopId: locked.id,
        payoutId: payout.id,
        type: 'PAYOUT_REQUEST',
        amount,
        note: input.note ?? `Pengajuan tarik saldo ke ${locked.bank_name}`,
      });

      await audit(tx, actor, {
        action: 'PAYOUT_REQUESTED',
        entity: 'payout',
        entityId: payout.id,
        details: {
          workshop_id: locked.id,
          amount,
          bank_name: locked.bank_name,
          bank_account_number: locked.bank_account_number,
        },
      });

      await notif.notifyAdmins(tx, {
        type: 'PAYOUT_REQUESTED',
        title: `Pengajuan tarik saldo dari ${locked.name}`,
        body: `${notif.rupiah(amount)} · ${locked.bank_name}`,
        link: '/admin/payouts',
      });

      return {
        ...payoutView(payout),
        available_balance: balances.available_balance - amount,
      };
    });
  },

  async getOwnerPayoutProof(ownerId: string, payoutId: string) {
    const w = await ownedWorkshop(ownerId);
    const payout = await repo.findPayoutById(db, payoutId);
    if (!payout || payout.workshop_id !== w.id) throw AppError.notFound('Payout not found');
    if (!payout.proof_path) throw AppError.notFound('No transfer proof uploaded', 'PROOF_NOT_FOUND');
    return payout.proof_path;
  },

  // ---------- Admin Payout API ----------

  async listAdminPayouts(q: ListPayoutsQuery) {
    const [summary, rows] = await Promise.all([
      repo.getPlatformBalances(db),
      repo.listAdminPayouts(db, {
        status: q.status,
        limit: q.limit,
        offset: (q.page - 1) * q.limit,
      }),
    ]);
    return {
      summary,
      items: rows.map(adminPayoutView),
    };
  },

  async approvePayout(
    adminId: string,
    payoutId: string,
    input: ApprovePayoutInput,
    file?: { buffer: Buffer; mimetype: string },
  ) {
    const proofKey = file ? await saveImage('proofs', file.buffer, file.mimetype as AllowedImageMime) : null;
    try {
      return await withTransaction(async (tx) => {
        const actor: Actor = { id: adminId, role: 'ADMIN' };
        await setActor(tx, actor);

        const payout = await repo.findPayoutForUpdate(tx, payoutId);
        if (!payout) throw AppError.notFound('Payout not found');
        if (payout.status !== 'PENDING') {
          throw AppError.conflict(`Payout is already ${payout.status}`, 'INVALID_PAYOUT_STATE');
        }
        if (payout.gateway_env !== 'production') {
          throw AppError.conflict('This payout comes from test (sandbox) payments; reject it instead', 'SANDBOX_PAYOUT');
        }

        const updated = await repo.markPayoutProcessed(tx, payoutId, {
          status: 'PAID',
          proofPath: proofKey,
          note: input.note ?? null,
          processedBy: adminId,
        });

        await repo.insertTx(tx, {
          workshopId: payout.workshop_id,
          payoutId: payout.id,
          type: 'PAYOUT_PAID',
          amount: Number(payout.amount),
          note: input.note ?? `Pencairan ditransfer ke ${payout.bank_name}`,
        });

        await audit(tx, actor, {
          action: 'PAYOUT_APPROVED',
          entity: 'payout',
          entityId: payout.id,
          details: {
            workshop_id: payout.workshop_id,
            amount: payout.amount,
            has_proof: Boolean(proofKey),
            note: input.note ?? null,
          },
        });

        await notif.notify(tx, [payout.owner_id], {
          type: 'PAYOUT_PAID',
          title: 'Pencairan saldo berhasil ditransfer',
          body: `${notif.rupiah(payout.amount)} ke ${payout.bank_name} (${payout.bank_account_number})`,
          link: '/owner',
        });

        return payoutView(updated);
      });
    } catch (err) {
      await deleteStored(proofKey);
      throw err;
    }
  },

  async rejectPayout(adminId: string, payoutId: string, input: RejectPayoutInput) {
    return withTransaction(async (tx) => {
      const actor: Actor = { id: adminId, role: 'ADMIN' };
      await setActor(tx, actor);

      const payout = await repo.findPayoutForUpdate(tx, payoutId);
      if (!payout) throw AppError.notFound('Payout not found');
      if (payout.status !== 'PENDING') {
        throw AppError.conflict(`Payout is already ${payout.status}`, 'INVALID_PAYOUT_STATE');
      }

      const updated = await repo.markPayoutProcessed(tx, payoutId, {
        status: 'REJECTED',
        note: input.reason,
        processedBy: adminId,
      });

      await repo.insertTx(tx, {
        workshopId: payout.workshop_id,
        payoutId: payout.id,
        type: 'PAYOUT_REFUND',
        amount: Number(payout.amount),
        note: `Pengajuan tarik saldo ditolak: ${input.reason}`,
      });

      await audit(tx, actor, {
        action: 'PAYOUT_REJECTED',
        entity: 'payout',
        entityId: payout.id,
        details: {
          workshop_id: payout.workshop_id,
          amount: payout.amount,
          reason: input.reason,
        },
      });

      await notif.notify(tx, [payout.owner_id], {
        type: 'PAYOUT_REJECTED',
        title: 'Pengajuan tarik saldo ditolak',
        body: `${notif.rupiah(payout.amount)} · ${input.reason}`,
        link: '/owner',
      });

      return payoutView(updated);
    });
  },

  async getAdminPayoutProof(payoutId: string) {
    const payout = await repo.findPayoutById(db, payoutId);
    if (!payout) throw AppError.notFound('Payout not found');
    if (!payout.proof_path) throw AppError.notFound('No transfer proof uploaded', 'PROOF_NOT_FOUND');
    return payout.proof_path;
  },
};
