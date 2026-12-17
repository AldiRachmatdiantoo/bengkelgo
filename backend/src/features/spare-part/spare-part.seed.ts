import type { Queryable } from '../../common/db/transaction';
import type { SparePartCategory, SparePartVehicleType } from './spare-part.schema';

export interface SeedTemplate {
  name: string;
  category: SparePartCategory;
  vehicle_type: SparePartVehicleType;
  suggested_price: number;
  description: string;
}

export const DEFAULT_SPARE_PART_TEMPLATES: SeedTemplate[] = [
  { name: 'Oli AHM MPX2 0.8L', category: 'OLI', vehicle_type: 'MOTOR', suggested_price: 58000, description: 'Oli mesin standar motor matic Honda 10W-30.' },
  { name: 'Oli Yamalube Matic 0.8L', category: 'OLI', vehicle_type: 'MOTOR', suggested_price: 55000, description: 'Oli mesin motor matic Yamaha 20W-40.' },
  { name: 'Oli Shell Helix HX7 10W-40 (4L)', category: 'OLI', vehicle_type: 'MOBIL', suggested_price: 340000, description: 'Oli mesin mobil semi-sintetik 4 liter.' },
  { name: 'Oli Pertamina Fastron Techno 10W-40 (4L)', category: 'OLI', vehicle_type: 'MOBIL', suggested_price: 310000, description: 'Oli mesin mobil sintetik 4 liter untuk pemakaian harian.' },
  { name: 'Aki GS Astra GTZ5S MF', category: 'AKI', vehicle_type: 'MOTOR', suggested_price: 235000, description: 'Aki kering bebas perawatan untuk motor bebek & matic.' },
  { name: 'Aki GS Astra NS40ZL MF', category: 'AKI', vehicle_type: 'MOBIL', suggested_price: 850000, description: 'Aki kering mobil 12V 35Ah untuk LCGC & MPV kompak.' },
  { name: 'Ban IRC NR73 80/90-14 Tubeless', category: 'BAN', vehicle_type: 'MOTOR', suggested_price: 215000, description: 'Ban tubeless harian untuk motor matic ring 14.' },
  { name: 'Ban Dunlop Enasave EC300+ 185/65 R15', category: 'BAN', vehicle_type: 'MOBIL', suggested_price: 780000, description: 'Ban mobil hemat bahan bakar ukuran MPV standar.' },
  { name: 'Kampas Rem Depan Motor (Aspira/Original)', category: 'REM', vehicle_type: 'MOTOR', suggested_price: 65000, description: 'Kampas rem cakram depan motor matic & bebek.' },
  { name: 'Kampas Rem Depan Mobil (Set)', category: 'REM', vehicle_type: 'MOBIL', suggested_price: 320000, description: 'Brake pad depan mobil penumpang 1 set kanan-kiri.' },
  { name: 'Busi NGK CPR6EA-9', category: 'BUSI', vehicle_type: 'MOTOR', suggested_price: 25000, description: 'Busi standar motor injeksi matic & bebek.' },
  { name: 'Busi Denso Iridium Power (Set 4 pcs)', category: 'BUSI', vehicle_type: 'MOBIL', suggested_price: 360000, description: 'Set 4 busi iridium untuk performa pengapian mobil.' },
  { name: 'Filter Udara Motor Matic', category: 'FILTER', vehicle_type: 'MOTOR', suggested_price: 55000, description: 'Saringan udara mesin motor matic standar.' },
  { name: 'Filter Oli Mobil (Original/Denso)', category: 'FILTER', vehicle_type: 'MOBIL', suggested_price: 60000, description: 'Saringan oli mesin mobil, disarankan ganti tiap ganti oli.' },
];

/** Idempotently inserts all default master spare-part templates and returns the full template list. */
export async function seedSparePartTemplates(q: Queryable) {
  for (const t of DEFAULT_SPARE_PART_TEMPLATES) {
    await q.query(
      `INSERT INTO spare_part_templates (name, category, vehicle_type, suggested_price, description)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (name, vehicle_type) DO NOTHING`,
      [t.name, t.category, t.vehicle_type, t.suggested_price, t.description],
    );
  }
  const { rows } = await q.query<{ id: string; name: string; category: SparePartCategory; vehicle_type: SparePartVehicleType; suggested_price: number }>(
    `SELECT id, name, category, vehicle_type, suggested_price FROM spare_part_templates ORDER BY category, name`,
  );
  return rows;
}

/**
 * Seeds 4–6 realistic spare parts for a workshop (deterministic per workshopIndex) if it currently has none.
 * Returns the number of spare parts inserted.
 */
export async function seedWorkshopSpareParts(
  q: Queryable,
  workshopId: string,
  vehicleTypes: string[],
  templates: { id: string; name: string; category: SparePartCategory; vehicle_type: SparePartVehicleType; suggested_price: number }[],
  workshopIndex = 0,
) {
  const existing = await q.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM workshop_spare_parts WHERE workshop_id = $1`,
    [workshopId],
  );
  if (existing.rows[0].n > 0) return 0;

  const eligible = templates.filter((t) => t.vehicle_type === 'BOTH' || vehicleTypes.includes(t.vehicle_type));
  if (eligible.length === 0) return 0;

  const count = Math.min(eligible.length, 4 + (workshopIndex % 3)); // 4, 5, or 6 items
  let inserted = 0;
  for (let k = 0; k < count; k++) {
    const tpl = eligible[(workshopIndex * 2 + k) % eligible.length];
    // Slight deterministic price variation (±10%, rounded to nearest Rp 1.000)
    const factor = 1 + ((((workshopIndex * 5 + k * 3) % 5) - 2) * 0.04);
    const price = Math.max(5000, Math.round((tpl.suggested_price * factor) / 1000) * 1000);
    // Keep most items available, occasionally mark the last item Habis for realistic demo UI
    const isAvailable = !(k === count - 1 && workshopIndex % 4 === 3);
    await q.query(
      `INSERT INTO workshop_spare_parts (workshop_id, template_id, name, category, vehicle_type, price, is_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [workshopId, tpl.id, tpl.name, tpl.category, tpl.vehicle_type, price, isAvailable],
    );
    inserted++;
  }
  return inserted;
}
