-- =====================================================================
-- 013_escrow_and_gateway.sql : Escrow, Workshop Wallet, Payouts & DOKU Gateway
-- Changes:
--   - transactions               : gateway metadata (provider, provider_ref, payment_url, payment_channel, expired_at, webhook_payload)
--   - workshops                  : payout bank account columns (bank_name, bank_account_number, bank_account_holder)
--   - workshop_payouts           : withdrawal requests processed by admin
--   - workshop_wallet_transactions : append-only ledger for escrow & wallet movements
-- =====================================================================

-- ---------- Gateway columns on transactions ----------
ALTER TABLE transactions
  ADD COLUMN provider        VARCHAR(20) NOT NULL DEFAULT 'MANUAL_QRIS',
  ADD COLUMN provider_ref    VARCHAR(100),
  ADD COLUMN payment_url     TEXT,
  ADD COLUMN payment_channel VARCHAR(40),
  ADD COLUMN expired_at      TIMESTAMPTZ,
  ADD COLUMN webhook_payload JSONB;

CREATE INDEX idx_transactions_provider_ref
  ON transactions(provider_ref)
  WHERE provider_ref IS NOT NULL;

-- ---------- Bank account columns on workshops ----------
ALTER TABLE workshops
  ADD COLUMN bank_name           VARCHAR(60),
  ADD COLUMN bank_account_number VARCHAR(40),
  ADD COLUMN bank_account_holder VARCHAR(100);

-- ---------- Enums for wallet & payouts ----------
CREATE TYPE payout_status AS ENUM ('PENDING', 'PAID', 'REJECTED');

CREATE TYPE wallet_tx_type AS ENUM (
  'ESCROW_HOLD',
  'ESCROW_RELEASE',
  'PLATFORM_FEE',
  'PAYOUT_REQUEST',
  'PAYOUT_PAID',
  'PAYOUT_REFUND',
  'ORDER_REFUND'
);

-- ---------- Workshop payouts ----------
CREATE TABLE workshop_payouts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id         UUID NOT NULL REFERENCES workshops(id) ON DELETE RESTRICT,
  amount              NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  bank_name           VARCHAR(60) NOT NULL,
  bank_account_number VARCHAR(40) NOT NULL,
  bank_account_holder VARCHAR(100) NOT NULL,
  status              payout_status NOT NULL DEFAULT 'PENDING',
  proof_path          TEXT,
  note                TEXT,
  processed_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  processed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workshop_payouts_workshop_id ON workshop_payouts(workshop_id, created_at DESC);
CREATE INDEX idx_workshop_payouts_status      ON workshop_payouts(status);

-- ---------- Workshop wallet ledger ----------
CREATE TABLE workshop_wallet_transactions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE RESTRICT,
  order_id    UUID REFERENCES orders(id) ON DELETE SET NULL,
  payout_id   UUID REFERENCES workshop_payouts(id) ON DELETE SET NULL,
  type        wallet_tx_type NOT NULL,
  amount      NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_wallet_tx_workshop_id ON workshop_wallet_transactions(workshop_id, created_at DESC);
CREATE INDEX idx_wallet_tx_order_id    ON workshop_wallet_transactions(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX idx_wallet_tx_payout_id   ON workshop_wallet_transactions(payout_id) WHERE payout_id IS NOT NULL;

-- Idempotency guards: an order can only hold and release escrow once.
CREATE UNIQUE INDEX uq_wallet_tx_escrow_hold_order
  ON workshop_wallet_transactions(order_id)
  WHERE type = 'ESCROW_HOLD' AND order_id IS NOT NULL;

CREATE UNIQUE INDEX uq_wallet_tx_escrow_release_order
  ON workshop_wallet_transactions(order_id)
  WHERE type = 'ESCROW_RELEASE' AND order_id IS NOT NULL;
