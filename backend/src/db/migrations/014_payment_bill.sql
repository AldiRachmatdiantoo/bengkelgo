-- =====================================================================
-- 014_payment_bill.sql : itemised bill and gateway environment
--   - transactions.amount stays the workshop's share (service + spare parts); the fees the customer pays on top
--     are stored next to it, so total paid = amount + gateway_fee + admin_fee
--   - payment_invoices : every DOKU checkout ever opened for an order, with the bill it was opened for. A customer
--     may switch payment method and still pay an older link, so a payment is always matched to its own invoice.
--   - gateway_env : sandbox money is test money and can never be paid out
-- =====================================================================

ALTER TABLE transactions
  ADD COLUMN payment_method VARCHAR(40),
  ADD COLUMN gateway_fee    NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (gateway_fee >= 0),
  ADD COLUMN admin_fee      NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (admin_fee >= 0),
  ADD COLUMN gateway_env    VARCHAR(12) CHECK (gateway_env IN ('sandbox', 'production'));

CREATE TABLE payment_invoices (
  provider_ref   VARCHAR(100) PRIMARY KEY,
  order_id       UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_method VARCHAR(40),
  amount         NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  gateway_fee    NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (gateway_fee >= 0),
  admin_fee      NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (admin_fee >= 0),
  gateway_env    VARCHAR(12) NOT NULL CHECK (gateway_env IN ('sandbox', 'production')),
  payment_url    TEXT,
  expired_at     TIMESTAMPTZ,
  paid_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_payment_invoices_order ON payment_invoices(order_id, created_at DESC);

-- DOKU has only been used in sandbox mode up to this migration.
UPDATE transactions SET gateway_env = 'sandbox' WHERE provider = 'DOKU';

INSERT INTO payment_invoices (provider_ref, order_id, amount, gateway_env, payment_url, expired_at, paid_at)
SELECT DISTINCT ON (provider_ref) provider_ref, order_id, amount, 'sandbox', payment_url, expired_at,
       CASE WHEN status IN ('VERIFIED', 'REFUNDED') THEN COALESCE(verified_at, NOW()) END
FROM transactions
WHERE provider = 'DOKU' AND provider_ref IS NOT NULL AND amount > 0
ORDER BY provider_ref, updated_at DESC;

-- Payouts requested so far came from test (or manually verified) balances.
ALTER TABLE workshop_payouts
  ADD COLUMN gateway_env VARCHAR(12) NOT NULL DEFAULT 'production' CHECK (gateway_env IN ('sandbox', 'production'));
UPDATE workshop_payouts SET gateway_env = 'sandbox';
