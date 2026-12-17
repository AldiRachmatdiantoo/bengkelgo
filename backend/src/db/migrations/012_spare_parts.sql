-- =====================================================================
-- 012_spare_parts.sql : Spare Parts Catalog (Opsi 1 - Sekalian Pasang)
-- Tables:
--   - spare_part_templates : master list of common spare parts (admin-curated)
--   - workshop_spare_parts : per-workshop spare part catalog (Tersedia / Habis)
--   - booking_spare_parts  : immutable price/name snapshot attached to booking orders
-- =====================================================================

CREATE TYPE spare_part_category AS ENUM (
  'OLI',
  'AKI',
  'BAN',
  'REM',
  'BUSI',
  'FILTER',
  'LAINNYA'
);

CREATE TYPE spare_part_vehicle_type AS ENUM (
  'MOTOR',
  'MOBIL',
  'BOTH'
);

CREATE TABLE spare_part_templates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(150) NOT NULL,
  category        spare_part_category NOT NULL,
  vehicle_type    spare_part_vehicle_type NOT NULL,
  suggested_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (suggested_price >= 0),
  description     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_spare_part_templates_name_vehicle UNIQUE (name, vehicle_type)
);

CREATE TABLE workshop_spare_parts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id  UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  template_id  UUID REFERENCES spare_part_templates(id) ON DELETE SET NULL,
  name         VARCHAR(150) NOT NULL,
  category     spare_part_category NOT NULL,
  vehicle_type spare_part_vehicle_type NOT NULL,
  price        NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE booking_spare_parts (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id               UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  workshop_spare_part_id UUID REFERENCES workshop_spare_parts(id) ON DELETE SET NULL,
  name                   VARCHAR(150) NOT NULL,
  price                  NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workshop_spare_parts_workshop_id ON workshop_spare_parts(workshop_id);
CREATE INDEX idx_workshop_spare_parts_category    ON workshop_spare_parts(category);
CREATE INDEX idx_workshop_spare_parts_available   ON workshop_spare_parts(workshop_id, is_available);
CREATE INDEX idx_booking_spare_parts_order_id     ON booking_spare_parts(order_id);

-- ---------- Initial Master Templates (14 common spare parts) ----------
INSERT INTO spare_part_templates (name, category, vehicle_type, suggested_price, description) VALUES
  ('Oli AHM MPX2 0.8L', 'OLI', 'MOTOR', 58000, 'Oli mesin standar motor matic Honda 10W-30.'),
  ('Oli Yamalube Matic 0.8L', 'OLI', 'MOTOR', 55000, 'Oli mesin motor matic Yamaha 20W-40.'),
  ('Oli Shell Helix HX7 10W-40 (4L)', 'OLI', 'MOBIL', 340000, 'Oli mesin mobil semi-sintetik 4 liter.'),
  ('Oli Pertamina Fastron Techno 10W-40 (4L)', 'OLI', 'MOBIL', 310000, 'Oli mesin mobil sintetik 4 liter untuk pemakaian harian.'),
  ('Aki GS Astra GTZ5S MF', 'AKI', 'MOTOR', 235000, 'Aki kering bebas perawatan untuk motor bebek & matic.'),
  ('Aki GS Astra NS40ZL MF', 'AKI', 'MOBIL', 850000, 'Aki kering mobil 12V 35Ah untuk LCGC & MPV kompak.'),
  ('Ban IRC NR73 80/90-14 Tubeless', 'BAN', 'MOTOR', 215000, 'Ban tubeless harian untuk motor matic ring 14.'),
  ('Ban Dunlop Enasave EC300+ 185/65 R15', 'BAN', 'MOBIL', 780000, 'Ban mobil hemat bahan bakar ukuran MPV standar.'),
  ('Kampas Rem Depan Motor (Aspira/Original)', 'REM', 'MOTOR', 65000, 'Kampas rem cakram depan motor matic & bebek.'),
  ('Kampas Rem Depan Mobil (Set)', 'REM', 'MOBIL', 320000, 'Brake pad depan mobil penumpang 1 set kanan-kiri.'),
  ('Busi NGK CPR6EA-9', 'BUSI', 'MOTOR', 25000, 'Busi standar motor injeksi matic & bebek.'),
  ('Busi Denso Iridium Power (Set 4 pcs)', 'BUSI', 'MOBIL', 360000, 'Set 4 busi iridium untuk performa pengapian mobil.'),
  ('Filter Udara Motor Matic', 'FILTER', 'MOTOR', 55000, 'Saringan udara mesin motor matic standar.'),
  ('Filter Oli Mobil (Original/Denso)', 'FILTER', 'MOBIL', 60000, 'Saringan oli mesin mobil, disarankan ganti tiap ganti oli.')
ON CONFLICT (name, vehicle_type) DO NOTHING;
