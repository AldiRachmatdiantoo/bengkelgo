import type { Queryable } from '../../common/db/transaction';
import type { PayoutStatus } from './wallet.schema';

export type WalletTxType =
  | 'ESCROW_HOLD'
  | 'ESCROW_RELEASE'
  | 'PLATFORM_FEE'
  | 'PAYOUT_REQUEST'
  | 'PAYOUT_PAID'
  | 'PAYOUT_REFUND'
  | 'ORDER_REFUND';

export interface WalletTxRow {
  id: string;
  workshop_id: string;
  order_id: string | null;
  order_number?: string | null;
  payout_id: string | null;
  type: WalletTxType;
  amount: number;
  note: string | null;
  created_at: string;
}

export interface WalletBalances {
  escrow_balance: number;
  available_balance: number;
  pending_payout_balance: number;
  total_withdrawn: number;
  total_platform_fee: number;
}

export interface PlatformWalletSummary {
  total_escrow_balance: number;
  total_available_balance: number;
  total_pending_payout_balance: number;
  total_withdrawn: number;
  total_platform_fee: number;
  /** Admin and DOKU fees customers paid on settled orders. */
  total_admin_fee: number;
  total_gateway_fee: number;
  /** Part of total_available_balance backed by real (production) payments. */
  total_withdrawable_balance: number;
  pending_count: number;
}

export interface BankAccountInfo {
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
}

export interface LockedWorkshopPayoutInfo extends BankAccountInfo {
  id: string;
  owner_id: string;
  name: string;
}

export interface WorkshopPayoutRow {
  gateway_env: 'sandbox' | 'production';
  id: string;
  workshop_id: string;
  amount: number;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder: string;
  status: PayoutStatus;
  proof_path: string | null;
  note: string | null;
  processed_by: string | null;
  processed_at: string | null;
  created_at: string;
}

export interface AdminPayoutRow extends WorkshopPayoutRow {
  workshop_name: string;
  owner_id: string;
  owner_name: string;
  owner_phone: string | null;
  processed_by_name: string | null;
}

const BALANCE_AGG_SQL = `
  COALESCE(SUM(amount) FILTER (WHERE type = 'ESCROW_HOLD'), 0)::float8
    - COALESCE(SUM(amount) FILTER (WHERE type = 'ESCROW_RELEASE'), 0)::float8
    - COALESCE(SUM(amount) FILTER (WHERE type = 'ORDER_REFUND'), 0)::float8 AS escrow_balance,
  COALESCE(SUM(amount) FILTER (WHERE type = 'ESCROW_RELEASE'), 0)::float8
    - COALESCE(SUM(amount) FILTER (WHERE type = 'PLATFORM_FEE'), 0)::float8
    - COALESCE(SUM(amount) FILTER (WHERE type = 'PAYOUT_REQUEST'), 0)::float8
    + COALESCE(SUM(amount) FILTER (WHERE type = 'PAYOUT_REFUND'), 0)::float8 AS available_balance,
  COALESCE(SUM(amount) FILTER (WHERE type = 'PAYOUT_REQUEST'), 0)::float8
    - COALESCE(SUM(amount) FILTER (WHERE type = 'PAYOUT_PAID'), 0)::float8
    - COALESCE(SUM(amount) FILTER (WHERE type = 'PAYOUT_REFUND'), 0)::float8 AS pending_payout_balance,
  COALESCE(SUM(amount) FILTER (WHERE type = 'PAYOUT_PAID'), 0)::float8 AS total_withdrawn,
  COALESCE(SUM(amount) FILTER (WHERE type = 'PLATFORM_FEE'), 0)::float8 AS total_platform_fee
`;

/**
 * Money that may really be paid out: released earnings of orders paid through DOKU in production, minus the payouts
 * requested against them. Sandbox payments are test money, and manual proofs never passed through the platform.
 */
const withdrawableSql = (where: string) => `
  SELECT GREATEST(0, COALESCE(SUM(CASE
           WHEN wt.type = 'ESCROW_RELEASE' AND t.gateway_env = 'production' THEN wt.amount
           WHEN wt.type = 'PLATFORM_FEE'   AND t.gateway_env = 'production' THEN -wt.amount
           WHEN wt.type = 'PAYOUT_REQUEST' AND wp.gateway_env = 'production' THEN -wt.amount
           WHEN wt.type = 'PAYOUT_REFUND'  AND wp.gateway_env = 'production' THEN wt.amount
           ELSE 0 END), 0))::float8 AS withdrawable
  FROM workshop_wallet_transactions wt
  LEFT JOIN transactions t ON t.order_id = wt.order_id
  LEFT JOIN workshop_payouts wp ON wp.id = wt.payout_id
  ${where}`;

export const walletRepository = {
  async getWithdrawable(q: Queryable, workshopId: string): Promise<number> {
    const { rows } = await q.query<{ withdrawable: number }>(withdrawableSql('WHERE wt.workshop_id = $1'), [workshopId]);
    return rows[0].withdrawable;
  },

  /** Idempotent: uq_wallet_tx_escrow_hold_order guarantees at most one ESCROW_HOLD per order. */
  async insertEscrowHold(
    q: Queryable,
    tx: { workshopId: string; orderId: string; amount: number; note?: string | null },
  ): Promise<WalletTxRow | null> {
    const { rows } = await q.query<WalletTxRow>(
      `INSERT INTO workshop_wallet_transactions (workshop_id, order_id, type, amount, note)
       VALUES ($1, $2, 'ESCROW_HOLD', $3, $4)
       ON CONFLICT (order_id) WHERE type = 'ESCROW_HOLD' AND order_id IS NOT NULL DO NOTHING
       RETURNING id, workshop_id, order_id, payout_id, type, amount::float8 AS amount, note, created_at`,
      [tx.workshopId, tx.orderId, tx.amount, tx.note ?? null],
    );
    return rows[0] ?? null;
  },

  /** Idempotent: uq_wallet_tx_escrow_release_order guarantees at most one ESCROW_RELEASE per order. */
  async insertEscrowRelease(
    q: Queryable,
    tx: { workshopId: string; orderId: string; amount: number; note?: string | null },
  ): Promise<WalletTxRow | null> {
    const { rows } = await q.query<WalletTxRow>(
      `INSERT INTO workshop_wallet_transactions (workshop_id, order_id, type, amount, note)
       VALUES ($1, $2, 'ESCROW_RELEASE', $3, $4)
       ON CONFLICT (order_id) WHERE type = 'ESCROW_RELEASE' AND order_id IS NOT NULL DO NOTHING
       RETURNING id, workshop_id, order_id, payout_id, type, amount::float8 AS amount, note, created_at`,
      [tx.workshopId, tx.orderId, tx.amount, tx.note ?? null],
    );
    return rows[0] ?? null;
  },

  async insertTx(
    q: Queryable,
    tx: {
      workshopId: string;
      orderId?: string | null;
      payoutId?: string | null;
      type: WalletTxType;
      amount: number;
      note?: string | null;
    },
  ): Promise<WalletTxRow> {
    const { rows } = await q.query<WalletTxRow>(
      `INSERT INTO workshop_wallet_transactions (workshop_id, order_id, payout_id, type, amount, note)
       VALUES ($1, $2, $3, $4::wallet_tx_type, $5, $6)
       RETURNING id, workshop_id, order_id, payout_id, type, amount::float8 AS amount, note, created_at`,
      [tx.workshopId, tx.orderId ?? null, tx.payoutId ?? null, tx.type, tx.amount, tx.note ?? null],
    );
    return rows[0];
  },

  async findOrderLedgerByType(q: Queryable, orderId: string, type: WalletTxType): Promise<WalletTxRow | null> {
    const { rows } = await q.query<WalletTxRow>(
      `SELECT id, workshop_id, order_id, payout_id, type, amount::float8 AS amount, note, created_at
       FROM workshop_wallet_transactions
       WHERE order_id = $1 AND type = $2::wallet_tx_type
       LIMIT 1`,
      [orderId, type],
    );
    return rows[0] ?? null;
  },

  async getWorkshopBalances(q: Queryable, workshopId: string): Promise<WalletBalances> {
    const { rows } = await q.query<WalletBalances>(
      `SELECT ${BALANCE_AGG_SQL}
       FROM workshop_wallet_transactions
       WHERE workshop_id = $1`,
      [workshopId],
    );
    return rows[0];
  },

  async getPlatformBalances(q: Queryable): Promise<PlatformWalletSummary> {
    const { rows } = await q.query<{
      escrow_balance: number;
      available_balance: number;
      pending_payout_balance: number;
      total_withdrawn: number;
      total_platform_fee: number;
      pending_count: number;
    }>(
      `SELECT ${BALANCE_AGG_SQL},
              (SELECT COUNT(*)::int FROM workshop_payouts WHERE status = 'PENDING') AS pending_count
       FROM workshop_wallet_transactions`,
    );
    const r = rows[0];
    const [fees, real] = await Promise.all([
      q.query<{ admin_fee: number; gateway_fee: number }>(
        `SELECT COALESCE(SUM(admin_fee), 0)::float8 AS admin_fee, COALESCE(SUM(gateway_fee), 0)::float8 AS gateway_fee
         FROM transactions WHERE status = 'VERIFIED'`,
      ),
      q.query<{ withdrawable: number }>(withdrawableSql('')),
    ]);
    return {
      total_admin_fee: fees.rows[0].admin_fee,
      total_gateway_fee: fees.rows[0].gateway_fee,
      total_withdrawable_balance: real.rows[0].withdrawable,
      total_escrow_balance: r.escrow_balance,
      total_available_balance: r.available_balance,
      total_pending_payout_balance: r.pending_payout_balance,
      total_withdrawn: r.total_withdrawn,
      total_platform_fee: r.total_platform_fee,
      pending_count: r.pending_count,
    };
  },

  async listWorkshopTransactions(
    q: Queryable,
    workshopId: string,
    p: { limit: number; offset: number },
  ): Promise<WalletTxRow[]> {
    const { rows } = await q.query<WalletTxRow>(
      `SELECT wt.id, wt.workshop_id, wt.order_id, o.order_number, wt.payout_id, wt.type,
              wt.amount::float8 AS amount, wt.note, wt.created_at
       FROM workshop_wallet_transactions wt
       LEFT JOIN orders o ON o.id = wt.order_id
       WHERE wt.workshop_id = $1
       ORDER BY wt.created_at DESC, wt.id DESC
       LIMIT $2 OFFSET $3`,
      [workshopId, p.limit, p.offset],
    );
    return rows;
  },

  async updateWorkshopBankAccount(
    q: Queryable,
    workshopId: string,
    bank: { bank_name: string; bank_account_number: string; bank_account_holder: string },
  ): Promise<BankAccountInfo> {
    const { rows } = await q.query<BankAccountInfo>(
      `UPDATE workshops
       SET bank_name = $2,
           bank_account_number = $3,
           bank_account_holder = $4,
           updated_at = NOW()
       WHERE id = $1
       RETURNING bank_name, bank_account_number, bank_account_holder`,
      [workshopId, bank.bank_name, bank.bank_account_number, bank.bank_account_holder],
    );
    return rows[0];
  },

  /** Serializes concurrent payout requests for the same workshop so available_balance cannot go negative. */
  async lockWorkshopForPayout(q: Queryable, workshopId: string): Promise<LockedWorkshopPayoutInfo | null> {
    const { rows } = await q.query<LockedWorkshopPayoutInfo>(
      `SELECT id, owner_id, name, bank_name, bank_account_number, bank_account_holder
       FROM workshops
       WHERE id = $1
       FOR UPDATE`,
      [workshopId],
    );
    return rows[0] ?? null;
  },

  async insertPayout(
    q: Queryable,
    p: {
      workshopId: string;
      amount: number;
      bank_name: string;
      bank_account_number: string;
      bank_account_holder: string;
      note?: string | null;
    },
  ): Promise<WorkshopPayoutRow> {
    const { rows } = await q.query<WorkshopPayoutRow>(
      `INSERT INTO workshop_payouts (workshop_id, amount, bank_name, bank_account_number, bank_account_holder, note)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, gateway_env, workshop_id, amount::float8 AS amount, bank_name, bank_account_number, bank_account_holder,
                 status, proof_path, note, processed_by, processed_at, created_at`,
      [p.workshopId, p.amount, p.bank_name, p.bank_account_number, p.bank_account_holder, p.note ?? null],
    );
    return rows[0];
  },

  async listWorkshopPayouts(
    q: Queryable,
    workshopId: string,
    p: { status?: PayoutStatus; limit: number; offset: number },
  ): Promise<WorkshopPayoutRow[]> {
    const { rows } = await q.query<WorkshopPayoutRow>(
      `SELECT id, gateway_env, workshop_id, amount::float8 AS amount, bank_name, bank_account_number, bank_account_holder,
              status, proof_path, note, processed_by, processed_at, created_at
       FROM workshop_payouts
       WHERE workshop_id = $1 AND ($2::payout_status IS NULL OR status = $2)
       ORDER BY created_at DESC
       LIMIT $3 OFFSET $4`,
      [workshopId, p.status ?? null, p.limit, p.offset],
    );
    return rows;
  },

  async listAdminPayouts(
    q: Queryable,
    p: { status?: PayoutStatus; limit: number; offset: number },
  ): Promise<AdminPayoutRow[]> {
    const { rows } = await q.query<AdminPayoutRow>(
      `SELECT wp.id, wp.gateway_env, wp.workshop_id, wp.amount::float8 AS amount, wp.bank_name, wp.bank_account_number,
              wp.bank_account_holder, wp.status, wp.proof_path, wp.note, wp.processed_by, wp.processed_at, wp.created_at,
              w.name AS workshop_name, w.owner_id, u.name AS owner_name, u.phone AS owner_phone,
              adm.name AS processed_by_name
       FROM workshop_payouts wp
       JOIN workshops w ON w.id = wp.workshop_id
       JOIN users u ON u.id = w.owner_id
       LEFT JOIN users adm ON adm.id = wp.processed_by
       WHERE ($1::payout_status IS NULL OR wp.status = $1)
       ORDER BY CASE WHEN wp.status = 'PENDING' THEN 0 ELSE 1 END, wp.created_at DESC
       LIMIT $2 OFFSET $3`,
      [p.status ?? null, p.limit, p.offset],
    );
    return rows;
  },

  async findPayoutById(q: Queryable, id: string): Promise<AdminPayoutRow | null> {
    const { rows } = await q.query<AdminPayoutRow>(
      `SELECT wp.id, wp.gateway_env, wp.workshop_id, wp.amount::float8 AS amount, wp.bank_name, wp.bank_account_number,
              wp.bank_account_holder, wp.status, wp.proof_path, wp.note, wp.processed_by, wp.processed_at, wp.created_at,
              w.name AS workshop_name, w.owner_id, u.name AS owner_name, u.phone AS owner_phone,
              adm.name AS processed_by_name
       FROM workshop_payouts wp
       JOIN workshops w ON w.id = wp.workshop_id
       JOIN users u ON u.id = w.owner_id
       LEFT JOIN users adm ON adm.id = wp.processed_by
       WHERE wp.id = $1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findPayoutForUpdate(q: Queryable, id: string): Promise<AdminPayoutRow | null> {
    const { rows } = await q.query<AdminPayoutRow>(
      `SELECT wp.id, wp.gateway_env, wp.workshop_id, wp.amount::float8 AS amount, wp.bank_name, wp.bank_account_number,
              wp.bank_account_holder, wp.status, wp.proof_path, wp.note, wp.processed_by, wp.processed_at, wp.created_at,
              w.name AS workshop_name, w.owner_id, u.name AS owner_name, u.phone AS owner_phone,
              adm.name AS processed_by_name
       FROM workshop_payouts wp
       JOIN workshops w ON w.id = wp.workshop_id
       JOIN users u ON u.id = w.owner_id
       LEFT JOIN users adm ON adm.id = wp.processed_by
       WHERE wp.id = $1
       FOR UPDATE OF wp`,
      [id],
    );
    return rows[0] ?? null;
  },

  async markPayoutProcessed(
    q: Queryable,
    id: string,
    p: { status: 'PAID' | 'REJECTED'; proofPath?: string | null; note?: string | null; processedBy: string },
  ): Promise<WorkshopPayoutRow> {
    const { rows } = await q.query<WorkshopPayoutRow>(
      `UPDATE workshop_payouts
       SET status = $2::payout_status,
           proof_path = COALESCE($3, proof_path),
           note = COALESCE($4, note),
           processed_by = $5,
           processed_at = NOW()
       WHERE id = $1
       RETURNING id, gateway_env, workshop_id, amount::float8 AS amount, bank_name, bank_account_number, bank_account_holder,
                 status, proof_path, note, processed_by, processed_at, created_at`,
      [id, p.status, p.proofPath ?? null, p.note ?? null, p.processedBy],
    );
    return rows[0];
  },

  /** Orders COMPLETED with VERIFIED payment & ESCROW_HOLD that are past the auto-release window without release/refund. */
  async findOrdersEligibleForAutoRelease(
    q: Queryable,
    opts: { olderThanHours: number; limit: number },
  ): Promise<string[]> {
    const { rows } = await q.query<{ id: string }>(
      `SELECT o.id
       FROM orders o
       JOIN transactions t ON t.order_id = o.id
       JOIN workshop_wallet_transactions hold
         ON hold.order_id = o.id AND hold.type = 'ESCROW_HOLD'
       WHERE o.status = 'COMPLETED'
         AND o.completed_at IS NOT NULL
         AND t.status = 'VERIFIED'
         AND GREATEST(o.completed_at, COALESCE(t.verified_at, o.completed_at)) <= NOW() - ($1::numeric * INTERVAL '1 hour')
         AND NOT EXISTS (
           SELECT 1 FROM workshop_wallet_transactions rel
           WHERE rel.order_id = o.id AND rel.type IN ('ESCROW_RELEASE', 'ORDER_REFUND')
         )
       ORDER BY o.completed_at ASC
       LIMIT $2`,
      [opts.olderThanHours, opts.limit],
    );
    return rows.map((r) => r.id);
  },
};
