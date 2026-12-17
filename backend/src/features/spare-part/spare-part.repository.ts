import type { Queryable } from '../../common/db/transaction';
import type { SparePartCategory, SparePartVehicleType } from './spare-part.schema';

export interface SparePartTemplateRow {
  id: string;
  name: string;
  category: SparePartCategory;
  vehicle_type: SparePartVehicleType;
  suggested_price: number;
  description: string | null;
  created_at: string;
}

export interface WorkshopSparePartRow {
  id: string;
  workshop_id: string;
  template_id: string | null;
  name: string;
  category: SparePartCategory;
  vehicle_type: SparePartVehicleType;
  price: number;
  is_available: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicSparePartRow extends WorkshopSparePartRow {
  workshop_name: string;
  workshop_address: string;
  workshop_is_open: boolean;
  workshop_rating: number;
  distance_meters: number | null;
}

export interface BookingSparePartRow {
  id: string;
  order_id: string;
  workshop_spare_part_id: string | null;
  name: string;
  price: number;
  created_at: string;
}

const TEMPLATE_COLS = 'id, name, category, vehicle_type, suggested_price, description, created_at';
const PART_COLS = 'id, workshop_id, template_id, name, category, vehicle_type, price, is_available, created_at, updated_at';

export const sparePartRepository = {
  // ---------- Master templates ----------
  async listTemplates(q: Queryable, f: { search?: string; category?: SparePartCategory; vehicleType?: SparePartVehicleType } = {}) {
    const { rows } = await q.query<SparePartTemplateRow>(
      `SELECT ${TEMPLATE_COLS}
       FROM spare_part_templates
       WHERE ($1::spare_part_category IS NULL OR category = $1)
         AND ($2::spare_part_vehicle_type IS NULL OR vehicle_type = $2 OR ($2 <> 'BOTH' AND vehicle_type = 'BOTH'))
         AND ($3::text IS NULL OR name ILIKE '%' || $3 || '%' OR COALESCE(description, '') ILIKE '%' || $3 || '%')
       ORDER BY category, vehicle_type, name`,
      [f.category ?? null, f.vehicleType ?? null, f.search ?? null],
    );
    return rows;
  },

  async findTemplateById(q: Queryable, id: string) {
    const { rows } = await q.query<SparePartTemplateRow>(
      `SELECT ${TEMPLATE_COLS} FROM spare_part_templates WHERE id = $1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async createTemplate(
    q: Queryable,
    t: { name: string; category: SparePartCategory; vehicle_type: SparePartVehicleType; suggested_price: number; description?: string },
  ) {
    const { rows } = await q.query<SparePartTemplateRow>(
      `INSERT INTO spare_part_templates (name, category, vehicle_type, suggested_price, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${TEMPLATE_COLS}`,
      [t.name, t.category, t.vehicle_type, t.suggested_price, t.description ?? null],
    );
    return rows[0];
  },

  async deleteTemplate(q: Queryable, id: string) {
    const { rowCount } = await q.query(`DELETE FROM spare_part_templates WHERE id = $1`, [id]);
    return (rowCount ?? 0) > 0;
  },

  // ---------- Public catalog ----------
  async listPublic(
    q: Queryable,
    f: {
      search?: string;
      category?: SparePartCategory;
      vehicleType?: SparePartVehicleType;
      workshopId?: string;
      availableOnly: boolean;
      lat?: number;
      lng?: number;
      radiusMeters?: number;
      sort?: 'distance' | 'price_asc' | 'price_desc' | 'newest';
      limit: number;
      offset: number;
    },
  ) {
    const hasPoint = f.lat !== undefined && f.lng !== undefined;
    const sort = f.sort ?? (hasPoint ? 'distance' : 'newest');
    const orderBy =
      sort === 'distance' && hasPoint
        ? 'sp.is_available DESC, sp.distance_meters ASC, sp.price ASC'
        : sort === 'price_asc'
          ? 'sp.is_available DESC, sp.price ASC, sp.name ASC'
          : sort === 'price_desc'
            ? 'sp.is_available DESC, sp.price DESC, sp.name ASC'
            : 'sp.is_available DESC, sp.created_at DESC, sp.name ASC';

    const { rows } = await q.query<PublicSparePartRow>(
      `SELECT sp.* FROM (
         SELECT p.id, p.workshop_id, p.template_id, p.name, p.category, p.vehicle_type, p.price, p.is_available,
                p.created_at, p.updated_at,
                w.name AS workshop_name,
                w.address AS workshop_address,
                w.is_open AS workshop_is_open,
                w.avg_rating AS workshop_rating,
                CASE WHEN $1::float8 IS NULL THEN NULL
                     ELSE ST_Distance(w.location, ST_SetSRID(ST_MakePoint($2::float8, $1::float8), 4326)::geography) END AS distance_meters
         FROM workshop_spare_parts p
         JOIN workshops w ON w.id = p.workshop_id
         WHERE w.status = 'APPROVED'
           AND ($1::float8 IS NULL OR $3::float8 IS NULL OR ST_DWithin(w.location, ST_SetSRID(ST_MakePoint($2::float8, $1::float8), 4326)::geography, $3::float8))
           AND ($4::spare_part_category IS NULL OR p.category = $4)
           AND ($5::spare_part_vehicle_type IS NULL OR p.vehicle_type = $5 OR ($5 <> 'BOTH' AND p.vehicle_type = 'BOTH'))
           AND ($6::uuid IS NULL OR p.workshop_id = $6)
           AND ($7::bool = FALSE OR p.is_available = TRUE)
           AND ($8::text IS NULL OR p.name ILIKE '%' || $8 || '%' OR w.name ILIKE '%' || $8 || '%')
       ) sp
       ORDER BY ${orderBy}
       LIMIT $9 OFFSET $10`,
      [
        hasPoint ? f.lat : null,
        hasPoint ? f.lng : null,
        f.radiusMeters ?? null,
        f.category ?? null,
        f.vehicleType ?? null,
        f.workshopId ?? null,
        f.availableOnly,
        f.search ?? null,
        f.limit,
        f.offset,
      ],
    );
    return rows;
  },

  // ---------- Per-workshop spare parts ----------
  async listByWorkshop(q: Queryable, workshopId: string, availableOnly: boolean) {
    const { rows } = await q.query<WorkshopSparePartRow>(
      `SELECT ${PART_COLS}
       FROM workshop_spare_parts
       WHERE workshop_id = $1 AND ($2::bool = FALSE OR is_available = TRUE)
       ORDER BY is_available DESC, category, name`,
      [workshopId, availableOnly],
    );
    return rows;
  },

  async findAvailableForBooking(q: Queryable, workshopId: string, ids: string[]) {
    if (ids.length === 0) return [];
    const { rows } = await q.query<WorkshopSparePartRow>(
      `SELECT ${PART_COLS}
       FROM workshop_spare_parts
       WHERE workshop_id = $1 AND id = ANY($2::uuid[]) AND is_available = TRUE`,
      [workshopId, ids],
    );
    return rows;
  },

  async create(
    q: Queryable,
    workshopId: string,
    p: {
      template_id?: string | null;
      name: string;
      category: SparePartCategory;
      vehicle_type: SparePartVehicleType;
      price: number;
      is_available?: boolean;
    },
  ) {
    const { rows } = await q.query<WorkshopSparePartRow>(
      `INSERT INTO workshop_spare_parts (workshop_id, template_id, name, category, vehicle_type, price, is_available)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${PART_COLS}`,
      [workshopId, p.template_id ?? null, p.name, p.category, p.vehicle_type, p.price, p.is_available ?? true],
    );
    return rows[0];
  },

  /** Scoped by workshop_id so an owner can never touch another workshop's spare parts (BOLA). */
  async update(
    q: Queryable,
    workshopId: string,
    id: string,
    p: {
      name?: string;
      category?: SparePartCategory;
      vehicle_type?: SparePartVehicleType;
      price?: number;
      is_available?: boolean;
    },
  ) {
    const { rows } = await q.query<WorkshopSparePartRow>(
      `UPDATE workshop_spare_parts SET
         name = COALESCE($3, name),
         category = COALESCE($4::spare_part_category, category),
         vehicle_type = COALESCE($5::spare_part_vehicle_type, vehicle_type),
         price = COALESCE($6, price),
         is_available = COALESCE($7, is_available),
         updated_at = NOW()
       WHERE id = $1 AND workshop_id = $2
       RETURNING ${PART_COLS}`,
      [id, workshopId, p.name ?? null, p.category ?? null, p.vehicle_type ?? null, p.price ?? null, p.is_available ?? null],
    );
    return rows[0] ?? null;
  },

  async remove(q: Queryable, workshopId: string, id: string) {
    const { rowCount } = await q.query(
      `DELETE FROM workshop_spare_parts WHERE id = $1 AND workshop_id = $2`,
      [id, workshopId],
    );
    return (rowCount ?? 0) > 0;
  },

  // ---------- Booking snapshots ----------
  async insertBookingSnapshots(
    q: Queryable,
    orderId: string,
    parts: Pick<WorkshopSparePartRow, 'id' | 'name' | 'price'>[],
  ) {
    if (parts.length === 0) return [];
    const results: BookingSparePartRow[] = [];
    for (const part of parts) {
      const { rows } = await q.query<BookingSparePartRow>(
        `INSERT INTO booking_spare_parts (order_id, workshop_spare_part_id, name, price)
         VALUES ($1, $2, $3, $4)
         RETURNING id, order_id, workshop_spare_part_id, name, price, created_at`,
        [orderId, part.id, part.name, part.price],
      );
      results.push(rows[0]);
    }
    return results;
  },
};
