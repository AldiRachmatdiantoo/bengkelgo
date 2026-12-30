import { db, withTransaction, type TxClient } from '../../common/db/transaction';
import { audit, setActor, SYSTEM, type ActorRole } from '../../common/db/actor';
import { notificationService as notif } from '../notification/notification.service';
import { AppError } from '../../common/errors/AppError';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { AllowedImageMime } from '../../common/middlewares/upload';
import type { UserRole } from '../../common/utils/jwt';
import { deleteStored, saveImage } from '../../common/utils/storage';
import { workshopRepository } from '../workshop/workshop.repository';
import { paymentRepository, type PaymentRow } from './payment.repository';
import { calculateBill, quoteMethods, type PaymentMethodCode } from './payment.fees';
import { getDokuProvider, getPaymentProvider, type ParsedWebhookEvent } from './providers';
import { emailOrderAfterCommit } from '../order/order.email';
import { walletService } from '../wallet/wallet.service';

const PAYABLE_ORDER_STATUSES = ['CONFIRMED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED'];
const CHECKOUT_REUSE_BUFFER_MS = 2 * 60_000;
const AUTO_SYNC_COOLDOWN_MS = 10_000;
const lastAutoSyncAt = new Map<string, number>();

function markSynced(orderId: string, now = Date.now()) {
  if (lastAutoSyncAt.size > 500) {
    for (const [k, t] of lastAutoSyncAt) {
      if (now - t >= AUTO_SYNC_COOLDOWN_MS) lastAutoSyncAt.delete(k);
    }
  }
  lastAutoSyncAt.set(orderId, now);
}

const gatewayEnabled = () => getPaymentProvider().code === 'DOKU';
/** What the customer pays: the workshop's price plus the fees on the bill. */
const totalOf = (p: Pick<PaymentRow, 'amount' | 'gateway_fee' | 'admin_fee'>) => Number(p.amount) + Number(p.gateway_fee) + Number(p.admin_fee);
const canStillPay = (p: PaymentRow) => (p.status === 'UNPAID' || p.status === 'REJECTED') && Number(p.amount) > 0;

const view = (p: PaymentRow) => ({
  order_id: p.order_id,
  order_number: p.order_number,
  amount: p.amount,
  payment_method: p.payment_method,
  gateway_fee: p.gateway_fee,
  admin_fee: p.admin_fee,
  total_amount: totalOf(p),
  gateway_env: p.gateway_env,
  /** Every payment method with its exact bill, while the order can still be paid. */
  methods: gatewayEnabled() && canStillPay(p) ? quoteMethods(Number(p.amount)) : [],
  status: p.status,
  has_proof: Boolean(p.proof_path),
  has_qris: Boolean(p.qris_image_path),
  uploaded_at: p.uploaded_at,
  verified_at: p.verified_at,
  rejection_reason: p.rejection_reason,
  refunded_at: p.refunded_at,
  refund_note: p.refund_note,
  invoice_number: p.invoice_number,
  payer_reference: p.payer_reference,
  payer_name: p.payer_name,
  provider: p.provider,
  provider_ref: p.provider_ref,
  payment_url: p.payment_url,
  payment_channel: p.payment_channel,
  expired_at: p.expired_at,
  gateway_enabled: gatewayEnabled(),
});

/** BOLA guard: customer of the order, owner of the assigned workshop, or admin. */
async function loadAuthorized(user: { id: string; role: UserRole }, orderId: string) {
  const p = await paymentRepository.find(db, orderId);
  if (!p) throw AppError.notFound('Payment not found');
  if (user.role === 'ADMIN' || p.customer_id === user.id) return p;
  if (user.role === 'WORKSHOP_OWNER' && p.workshop_id) {
    const w = await workshopRepository.findByOwner(db, user.id);
    if (w?.id === p.workshop_id) return p;
  }
  throw AppError.notFound('Payment not found');
}

/**
 * Idempotently applies a verified DOKU status event (from either incoming webhook or active status check)
 * inside an open transaction holding FOR UPDATE on the transaction row.
 */
async function applyDokuEvent(tx: TxClient, p: PaymentRow, event: ParsedWebhookEvent, source: 'webhook' | 'status_sync') {
  const paidInvoice = await paymentRepository.findInvoice(tx, event.providerRef);

  if (p.status === 'VERIFIED' || p.status === 'REFUNDED') {
    // A second checkout of the same order was paid as well: that money has to go back, so tell the admins once.
    if (event.status === 'PAID' && event.providerRef !== p.provider_ref && (await paymentRepository.markInvoicePaid(tx, event.providerRef))) {
      await audit(tx, SYSTEM, {
        action: 'PAYMENT_DUPLICATE',
        entity: 'order',
        entityId: p.order_id,
        details: { provider_ref: event.providerRef, settled_ref: p.provider_ref, amount: event.amount, source },
      });
      await notif.notifyAdmins(tx, {
        type: 'PAYMENT_NEEDS_REFUND',
        title: `Pembayaran ganda untuk ${p.order_number}`,
        body: `${event.amount === null ? 'Pembayaran kedua' : notif.rupiah(event.amount)} · ${event.providerRef}. Dana perlu dikembalikan ke pelanggan.`,
        link: '/admin/payouts',
      });
    }
    return {
      received: true,
      idempotent: true,
      order_id: p.order_id,
      status: p.status,
      invoice_number: p.invoice_number,
    };
  }

  if (event.status === 'PAID') {
    // Match against the bill of the invoice that was paid, and make sure the order still costs the same.
    const expected = Math.round(paidInvoice ? totalOf(paidInvoice) : totalOf(p));
    const priceChanged = paidInvoice !== null && Math.round(Number(paidInvoice.amount)) !== Math.round(Number(p.amount));
    if (priceChanged || (event.amount !== null && Math.round(event.amount) !== expected)) {
      logger.warn(
        { orderId: p.order_id, providerRef: event.providerRef, expectedAmount: expected, orderAmount: Number(p.amount), gatewayAmount: event.amount, source },
        'DOKU payment amount mismatch',
      );
      throw AppError.badRequest('Webhook amount does not match transaction amount', 'AMOUNT_MISMATCH');
    }

    const invoice = p.invoice_number ?? (await paymentRepository.nextInvoiceNumber(tx));
    if (paidInvoice) {
      await paymentRepository.useInvoice(tx, p.order_id, paidInvoice);
      await paymentRepository.markInvoicePaid(tx, paidInvoice.provider_ref);
    }
    const bill = paidInvoice ?? p;
    const total = totalOf(bill);
    await paymentRepository.applyGatewayWebhook(tx, p.order_id, {
      provider: event.provider,
      providerRef: event.providerRef,
      paymentChannel: event.paymentChannel,
      webhookPayload: event.rawPayload,
      markVerified: true,
      invoiceNumber: invoice,
    });
    // The split: only the workshop's share enters its escrow. The admin and DOKU fees never touch its balance.
    await walletService.recordEscrowHold(tx, {
      workshopId: p.workshop_id,
      orderId: p.order_id,
      amount: Number(p.amount),
      note: invoice ? `Pembayaran DOKU (${invoice})` : 'Pembayaran DOKU',
    });
    await audit(tx, SYSTEM, {
      action: 'PAYMENT_VERIFIED',
      entity: 'order',
      entityId: p.order_id,
      details: {
        provider: event.provider,
        provider_ref: event.providerRef,
        payment_channel: event.paymentChannel,
        amount: p.amount,
        admin_fee: bill.admin_fee,
        gateway_fee: bill.gateway_fee,
        total,
        gateway_env: bill.gateway_env,
        invoice_number: invoice,
        source,
      },
    });
    await notif.notifyOrder(tx, p.order_id, 'CUSTOMER', {
      type: 'PAYMENT_VERIFIED',
      title: 'Pembayaran lunas',
      body: `${notif.rupiah(total)} · ${invoice}`,
    });
    if (p.order_status === 'CANCELLED') {
      await notif.notifyAdmins(tx, {
        type: 'PAYMENT_NEEDS_REFUND',
        title: `Pembayaran masuk untuk pesanan batal ${p.order_number}`,
        body: `${notif.rupiah(total)} · ${event.providerRef}. Dana perlu dikembalikan ke pelanggan.`,
        link: '/admin/payouts',
      });
    }
    await notif.notifyOrder(tx, p.order_id, 'OWNER', {
      type: 'PAYMENT_VERIFIED',
      title: 'Pembayaran diterima (DOKU)',
      body: `${notif.rupiah(p.amount)} · ${invoice}`,
    });
    await emailOrderAfterCommit(tx, p.order_id, 'payment_verified');
    return {
      received: true,
      idempotent: false,
      order_id: p.order_id,
      status: 'VERIFIED' as const,
      invoice_number: invoice,
    };
  }

  await paymentRepository.applyGatewayWebhook(tx, p.order_id, {
    provider: event.provider,
    providerRef: event.providerRef,
    paymentChannel: event.paymentChannel,
    webhookPayload: event.rawPayload,
    markVerified: false,
    invoiceNumber: p.invoice_number,
  });
  if (source === 'webhook') {
    await audit(tx, SYSTEM, {
      action: 'PAYMENT_WEBHOOK_RECEIVED',
      entity: 'order',
      entityId: p.order_id,
      details: {
        provider: event.provider,
        provider_ref: event.providerRef,
        webhook_status: event.status,
        payment_channel: event.paymentChannel,
      },
    });
  }
  return {
    received: true,
    idempotent: false,
    order_id: p.order_id,
    status: p.status,
    invoice_number: p.invoice_number,
  };
}

async function syncOrderFromDoku(p: PaymentRow): Promise<PaymentRow> {
  if (p.status === 'VERIFIED' || p.status === 'REFUNDED') return p;
  if (p.provider !== 'DOKU' || !p.provider_ref || !env.dokuEnabled) return p;

  // The customer may have paid an earlier link after switching methods, so every open invoice is checked.
  const doku = getDokuProvider();
  const refs = await paymentRepository.openInvoiceRefs(db, p.order_id, doku.environment);
  let event: ParsedWebhookEvent | null = null;
  for (const ref of refs) {
    const e = await doku.checkStatus(ref);
    if (e && (e.status === 'PAID' || ref === p.provider_ref)) event = e;
    if (e?.status === 'PAID') break;
  }
  if (!event) return p;
  const found = event;

  return withTransaction(async (tx) => {
    await setActor(tx, SYSTEM);
    const locked = await paymentRepository.findForUpdate(tx, p.order_id);
    if (!locked) return p;
    await applyDokuEvent(tx, locked, found, 'status_sync');
    return (await paymentRepository.find(tx, p.order_id)) ?? locked;
  });
}

export const paymentService = {
  /** Bill estimate per payment method for a workshop price (public). */
  quote(amount: number) {
    return { amount: Math.round(amount), gateway_enabled: gatewayEnabled(), methods: gatewayEnabled() ? quoteMethods(amount) : [] };
  },

  async get(user: { id: string; role: UserRole }, orderId: string) {
    let p = await loadAuthorized(user, orderId);
    // Lightweight throttled status sync on GET so delayed/missed webhooks still settle automatically.
    if (!env.isTest && p.provider === 'DOKU' && p.provider_ref && p.status === 'UNPAID' && env.dokuEnabled) {
      const now = Date.now();
      const last = lastAutoSyncAt.get(orderId) ?? 0;
      if (now - last >= AUTO_SYNC_COOLDOWN_MS) {
        markSynced(orderId, now);
        try {
          p = await syncOrderFromDoku(p);
        } catch (err) {
          logger.warn({ err, orderId, providerRef: p.provider_ref }, 'Background DOKU status sync failed');
        }
      }
    }
    return view(p);
  },

  /** Explicit status sync against DOKU Check Status API (callable by customer, workshop owner, or admin). */
  async syncStatus(user: { id: string; role: UserRole }, orderId: string) {
    const p = await loadAuthorized(user, orderId);
    markSynced(orderId);
    const updated = await syncOrderFromDoku(p);
    return view(updated);
  },

  /** PBI-401: static QRIS image of the workshop assigned to the order. */
  async qrisFile(user: { id: string; role: UserRole }, orderId: string) {
    const p = await loadAuthorized(user, orderId);
    if (!p.qris_image_path) throw AppError.notFound('Workshop has not uploaded a QRIS code yet', 'QRIS_NOT_AVAILABLE');
    return p.qris_image_path;
  },

  async proofFile(user: { id: string; role: UserRole }, orderId: string) {
    const p = await loadAuthorized(user, orderId);
    if (!p.proof_path) throw AppError.notFound('No payment proof uploaded', 'PROOF_NOT_FOUND');
    return p.proof_path;
  },

  /**
   * Create (or reuse an active) DOKU Checkout session for an order, for exactly the bill of the chosen method.
   * When `PAYMENT_PROVIDER=manual`, returns the current payment state without external calls.
   */
  async createCheckout(customerId: string, orderId: string, method: PaymentMethodCode, role: ActorRole = 'CUSTOMER') {
    const p = await paymentRepository.find(db, orderId);
    if (!p || p.customer_id !== customerId) throw AppError.notFound('Payment not found');
    if (!PAYABLE_ORDER_STATUSES.includes(p.order_status)) {
      throw AppError.conflict(`Order in status ${p.order_status} cannot be paid yet`, 'ORDER_NOT_PAYABLE');
    }
    if (p.status === 'VERIFIED') throw AppError.conflict('Payment is already verified', 'ALREADY_VERIFIED');
    if (p.status === 'REFUNDED') throw AppError.conflict('Payment is already refunded', 'ALREADY_REFUNDED');
    if (p.status === 'PENDING_VERIFICATION') {
      throw AppError.conflict('The uploaded payment proof is still being checked', 'PAYMENT_PENDING_VERIFICATION');
    }
    if (Number(p.amount) <= 0) {
      throw AppError.conflict('Order amount has not been set by the workshop yet', 'AMOUNT_NOT_SET');
    }

    const provider = getPaymentProvider();
    if (provider.code !== 'DOKU' || !provider.environment) {
      return view(p);
    }

    const bill = calculateBill(Number(p.amount), method);
    const gatewayEnv = provider.environment;
    const reusable = await paymentRepository.findReusableInvoice(db, {
      orderId,
      method,
      amount: bill.amount,
      gatewayFee: bill.gateway_fee,
      adminFee: bill.admin_fee,
      gatewayEnv,
      validUntil: new Date(Date.now() + CHECKOUT_REUSE_BUFFER_MS),
    });

    const invoiceNumber = p.provider_ref
      ? `${p.order_number}-${Date.now().toString(36).slice(-6).toUpperCase()}`
      : p.order_number;

    const appUrl = env.APP_URL.replace(/\/+$/, '');
    const invoice = reusable ? null : await provider.createInvoice({
      orderId: p.order_id,
      orderNumber: p.order_number,
      invoiceNumber,
      amount: bill.total,
      paymentMethod: method,
      customerId: p.customer_id,
      customerName: p.customer_name,
      customerEmail: p.customer_email,
      customerPhone: p.customer_phone,
      callbackUrl: `${appUrl}/orders/${p.order_id}`,
      cancelUrl: `${appUrl}/orders/${p.order_id}/pay`,
      expiresInMinutes: 60,
    });

    return withTransaction(async (tx) => {
      const actor = { id: customerId, role };
      await setActor(tx, actor);
      const locked = await paymentRepository.findForUpdate(tx, orderId);
      if (!locked || locked.customer_id !== customerId) throw AppError.notFound('Payment not found');
      if (locked.status === 'VERIFIED' || locked.status === 'REFUNDED') {
        return view(locked);
      }
      if (Math.round(Number(locked.amount)) !== bill.amount) {
        throw AppError.conflict('The workshop changed the price; check the new bill and try again', 'AMOUNT_CHANGED');
      }

      const row =
        reusable ??
        (await paymentRepository.insertInvoice(tx, {
          provider_ref: invoice!.providerRef ?? invoiceNumber,
          order_id: orderId,
          payment_method: method,
          amount: bill.amount,
          gateway_fee: bill.gateway_fee,
          admin_fee: bill.admin_fee,
          gateway_env: gatewayEnv,
          payment_url: invoice!.paymentUrl,
          expired_at: invoice!.expiredAt?.toISOString() ?? null,
        }));
      await paymentRepository.useInvoice(tx, orderId, row);

      if (!reusable) {
        await audit(tx, actor, {
          action: 'PAYMENT_CHECKOUT_CREATED',
          entity: 'order',
          entityId: orderId,
          details: {
            provider: 'DOKU',
            provider_ref: row.provider_ref,
            payment_method: method,
            ...bill,
            gateway_env: gatewayEnv,
            expired_at: row.expired_at,
          },
        });
      }

      const updated = await paymentRepository.find(tx, orderId);
      return view(updated ?? locked);
    });
  },

  /** PBI-401 / FR-PAY-01: file already validated (type via magic bytes, size < 2MB) by middleware. */
  async uploadProof(
    customerId: string,
    orderId: string,
    file: { buffer: Buffer; mimetype: string },
    payer: { payerReference?: string; payerName?: string } = {},
    role: ActorRole = 'CUSTOMER',
  ) {
    if (gatewayEnabled()) {
      throw AppError.conflict('Manual payment proofs are closed; pay through DOKU Checkout', 'GATEWAY_PAYMENT_ONLY');
    }
    const key = await saveImage('proofs', file.buffer, file.mimetype as AllowedImageMime);
    let previous: string | null = null;
    try {
      const result = await withTransaction(async (tx) => {
        await setActor(tx, { id: customerId, role });
        const p = await paymentRepository.findForUpdate(tx, orderId);
        if (!p || p.customer_id !== customerId) throw AppError.notFound('Payment not found');
        if (!PAYABLE_ORDER_STATUSES.includes(p.order_status)) {
          throw AppError.conflict(`Order in status ${p.order_status} cannot be paid yet`, 'ORDER_NOT_PAYABLE');
        }
        if (p.status === 'VERIFIED') throw AppError.conflict('Payment is already verified', 'ALREADY_VERIFIED');
        if (p.provider === 'DOKU') {
          throw AppError.conflict('This order uses DOKU Checkout; manual payment proof upload is disabled', 'GATEWAY_PAYMENT_ONLY');
        }
        if (p.amount <= 0) throw AppError.conflict('Order amount has not been set by the workshop yet', 'AMOUNT_NOT_SET');
        previous = p.proof_path;
        await paymentRepository.saveProof(tx, orderId, { path: key, mime: file.mimetype, payerReference: payer.payerReference ?? null, payerName: payer.payerName ?? null });
        await notif.notifyOrder(tx, orderId, 'OWNER', { type: 'PAYMENT_PROOF', title: 'Bukti bayar masuk dari {customer}', body: notif.rupiah(p.amount) });
        return {
          ...view(p),
          status: 'PENDING_VERIFICATION',
          has_proof: true,
          rejection_reason: null,
          payer_reference: payer.payerReference ?? null,
          payer_name: payer.payerName ?? null,
        };
      });
      await deleteStored(previous);
      return result;
    } catch (err) {
      await deleteStored(key); // never leave orphaned files behind a rolled-back transaction
      throw err;
    }
  },

  /** PBI-402: workshop owner approves or rejects the uploaded proof. */
  async verify(ownerId: string, orderId: string, input: { approve: boolean; reason?: string }) {
    const workshop = await workshopRepository.findByOwner(db, ownerId);
    return withTransaction(async (tx) => {
      const actor = { id: ownerId, role: 'WORKSHOP_OWNER' as const };
      await setActor(tx, actor);
      const p = await paymentRepository.findForUpdate(tx, orderId);
      // Only the owner of the workshop assigned to this order may verify (BOLA).
      if (!p || !workshop || p.workshop_id !== workshop.id) throw AppError.notFound('Payment not found');
      if (p.provider === 'DOKU') {
        throw AppError.conflict('DOKU payments are verified automatically by the payment gateway', 'GATEWAY_PAYMENT_ONLY');
      }
      if (p.status !== 'PENDING_VERIFICATION') throw AppError.conflict(`Payment is ${p.status}, nothing to verify`, 'INVALID_PAYMENT_STATE');
      if (!input.approve && !input.reason) throw AppError.badRequest('reason is required when rejecting', 'REASON_REQUIRED');
      const status = input.approve ? 'VERIFIED' : 'REJECTED';
      const invoice = input.approve && !p.invoice_number ? await paymentRepository.nextInvoiceNumber(tx) : p.invoice_number;
      await paymentRepository.setVerification(tx, orderId, { status, verifiedBy: ownerId, reason: input.approve ? null : input.reason ?? null, invoiceNumber: invoice });
      if (input.approve) {
        await walletService.recordEscrowHold(tx, {
          workshopId: p.workshop_id,
          orderId,
          amount: Number(p.amount),
          note: invoice ? `Pembayaran terverifikasi (${invoice})` : 'Pembayaran terverifikasi',
        });
      }
      await audit(tx, actor, {
        action: input.approve ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED',
        entity: 'order',
        entityId: orderId,
        details: { amount: p.amount, invoice_number: invoice, reason: input.approve ? null : input.reason, payer_reference: p.payer_reference },
      });
      await notif.notifyOrder(tx, orderId, 'CUSTOMER', input.approve
        ? { type: 'PAYMENT_VERIFIED', title: 'Pembayaran lunas', body: `${notif.rupiah(p.amount)} · ${invoice}` }
        : { type: 'PAYMENT_REJECTED', title: 'Bukti bayar ditolak', body: input.reason ?? null });
      if (input.approve) await emailOrderAfterCommit(tx, orderId, 'payment_verified');
      return { order_id: orderId, status, rejection_reason: input.approve ? null : input.reason, invoice_number: invoice };
    });
  },

  /** DOKU Jokul / Checkout webhook: verify HMAC-SHA256 signature, log payload, and idempotently update payment status. */
  async handleDokuWebhook(input: {
    headers: Record<string, string | string[] | undefined>;
    rawBody: string | Buffer;
    requestTarget: string;
    body: unknown;
  }) {
    const provider = getDokuProvider();
    const isValid = provider.verifyWebhookSignature({
      headers: input.headers,
      rawBody: input.rawBody,
      requestTarget: input.requestTarget,
    });
    if (!isValid) {
      logger.warn({ requestTarget: input.requestTarget }, 'Rejected DOKU webhook with invalid signature');
      throw AppError.unauthorized('Invalid DOKU webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const event = provider.parseWebhook(input.body);
    logger.info(
      {
        provider: event.provider,
        providerRef: event.providerRef,
        status: event.status,
        paymentChannel: event.paymentChannel,
        amount: event.amount,
      },
      'Received verified DOKU webhook',
    );

    return withTransaction(async (tx) => {
      await setActor(tx, SYSTEM);
      const p = await paymentRepository.findByRefForUpdate(tx, event.providerRef);
      if (!p) {
        logger.warn({ providerRef: event.providerRef }, 'DOKU webhook references unknown transaction');
        throw AppError.notFound('Transaction not found for webhook reference', 'TRANSACTION_NOT_FOUND');
      }

      return applyDokuEvent(tx, p, event, 'webhook');
    });
  },
};
