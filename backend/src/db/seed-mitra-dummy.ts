/**
 * Seeds realistic dummy orders, verified payments, pending QRIS proofs, SOS calls,
 * spare-part add-ons, quotas, and customer reviews for demo workshop partners
 * (mitra01@bengkelgo.test & mitra02@bengkelgo.test).
 *
 * Safe to re-run: deletes previous DMY-* orders before inserting fresh data for today.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pool } from '../config/database';

// Minimal valid 1x1 PNG buffer (used as placeholder for demo QRIS & transfer proof images)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function jakartaToday() {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

function jakartaDateOffset(days: number) {
  return new Date(Date.now() + 7 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

async function seedMitraDummy() {
  const client = await pool.connect();
  try {
    // Ensure placeholder proof & QRIS images exist in uploads/
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    fs.mkdirSync(uploadsDir, { recursive: true });
    const proofFile = 'demo-proof.png';
    const qrisFile = 'demo-qris.png';
    if (!fs.existsSync(path.join(uploadsDir, proofFile))) fs.writeFileSync(path.join(uploadsDir, proofFile), TINY_PNG);
    if (!fs.existsSync(path.join(uploadsDir, qrisFile))) fs.writeFileSync(path.join(uploadsDir, qrisFile), TINY_PNG);

    await client.query('BEGIN');

    // Clean previous dummy records so script is idempotent
    await client.query(`DELETE FROM orders WHERE order_number LIKE 'DMY-%'`);

    const customersRes = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM users
       WHERE email IN ('rizky@bengkelgo.test', 'nadia@bengkelgo.test', 'galih@bengkelgo.test')
       ORDER BY email`,
    );
    if (customersRes.rows.length === 0) {
      throw new Error('Demo customers not found. Run npm run db:demo first.');
    }
    const customers = customersRes.rows;

    const workshopsRes = await client.query<{
      id: string;
      owner_id: string;
      email: string;
      name: string;
      vehicle_types: string[];
      max_slot_per_hour: number;
      qris_image_path: string | null;
    }>(
      `SELECT w.id, w.owner_id, u.email, w.name, w.vehicle_types, w.max_slot_per_hour, w.qris_image_path
       FROM workshops w
       JOIN users u ON u.id = w.owner_id
       WHERE u.email IN ('mitra01@bengkelgo.test', 'mitra02@bengkelgo.test')
       ORDER BY u.email`,
    );

    const today = jakartaToday();

    for (let wIdx = 0; wIdx < workshopsRes.rows.length; wIdx++) {
      const w = workshopsRes.rows[wIdx];
      const prefix = `DMY-M${wIdx + 1}`;
      const vType = w.vehicle_types.includes('MOBIL') && !w.vehicle_types.includes('MOTOR') ? 'MOBIL' : 'MOTOR';
      const plates = vType === 'MOBIL'
        ? ['L 1428 AB', 'L 1902 CD', 'W 1120 XY', 'L 1755 EF', 'B 2481 KLM', 'L 1309 GH', 'W 1882 MN', 'L 1644 PQ']
        : ['L 4821 XZ', 'L 5519 AB', 'W 3204 CD', 'L 6120 EF', 'L 2911 GH', 'W 4780 JK', 'L 3390 LM', 'L 5012 NP'];

      if (!w.qris_image_path) {
        await client.query(`UPDATE workshops SET qris_image_path = $1 WHERE id = $2`, [qrisFile, w.id]);
      }

      const servicesRes = await client.query<{ id: string; name: string; price: string }>(
        `SELECT id, name, price FROM services WHERE workshop_id = $1 AND is_active = true ORDER BY price ASC`,
        [w.id],
      );
      const mechanicsRes = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM mechanics WHERE workshop_id = $1 AND is_active = true ORDER BY name ASC`,
        [w.id],
      );
      const partsRes = await client.query<{ id: string; name: string; price: string }>(
        `SELECT id, name, price FROM workshop_spare_parts WHERE workshop_id = $1 AND is_available = true ORDER BY price ASC`,
        [w.id],
      );

      const svcs = servicesRes.rows;
      const mechs = mechanicsRes.rows;
      const parts = partsRes.rows;
      if (svcs.length === 0 || mechs.length === 0) continue;

      const pickSvc = (i: number) => svcs[i % svcs.length];
      const pickMech = (i: number) => mechs[i % mechs.length];
      const pickCust = (i: number) => customers[i % customers.length];

      // Helper to insert a booking order + booking_details + transaction + optional spare parts + optional review
      const createBooking = async (opts: {
        code: string;
        custIdx: number;
        svcIdx: number;
        mechIdx: number;
        plate: string;
        date: string;
        slot: string;
        queue: number;
        status: 'COMPLETED' | 'IN_PROGRESS' | 'CONFIRMED';
        payStatus: 'VERIFIED' | 'PENDING_VERIFICATION' | 'UNPAID';
        hoursAgo: number;
        addPartIdx?: number;
        review?: { rating: number; comment: string };
      }) => {
        const cust = pickCust(opts.custIdx);
        const svc = pickSvc(opts.svcIdx);
        const mech = pickMech(opts.mechIdx);
        const part = opts.addPartIdx != null && parts[opts.addPartIdx] ? parts[opts.addPartIdx] : null;
        const total = Number(svc.price) + (part ? Number(part.price) : 0);

        const orderRes = await client.query<{ id: string }>(
          `INSERT INTO orders (
             order_number, type, status, customer_id, workshop_id, mechanic_id,
             vehicle_type, vehicle_plate, notes, total_amount, completed_at, created_at, updated_at
           )
           VALUES (
             $1, 'BOOKING', $2::order_status, $3, $4, $5,
             $6, $7, $8, $9,
             CASE WHEN $2::text = 'COMPLETED' THEN NOW() - make_interval(hours => $10::int) ELSE NULL END,
             NOW() - make_interval(hours => $10::int + 1),
             NOW() - make_interval(hours => $10::int)
           )
           RETURNING id`,
          [
            opts.code,
            opts.status,
            cust.id,
            w.id,
            mech.id,
            vType,
            opts.plate,
            'Servis rutin dan pengecekan menyeluruh.',
            total,
            opts.hoursAgo,
          ],
        );
        const orderId = orderRes.rows[0].id;

        await client.query(
          `INSERT INTO booking_details (order_id, service_id, booking_date, time_slot, queue_number)
           VALUES ($1, $2, $3, $4, $5)`,
          [orderId, svc.id, opts.date, opts.slot, opts.queue],
        );

        if (part) {
          await client.query(
            `INSERT INTO booking_spare_parts (order_id, workshop_spare_part_id, name, price)
             VALUES ($1, $2, $3, $4)`,
            [orderId, part.id, part.name, Number(part.price)],
          );
        }

        const inv = `INV-${opts.code}`;
        await client.query(
          `INSERT INTO transactions (
             order_id, amount, status, proof_path, proof_mime, uploaded_at,
             verified_by, verified_at, invoice_number, payer_reference, payer_name, created_at, updated_at
           )
           VALUES (
             $1, $2, $3::payment_status,
             CASE WHEN $3::text IN ('VERIFIED', 'PENDING_VERIFICATION') THEN $4 ELSE NULL END,
             CASE WHEN $3::text IN ('VERIFIED', 'PENDING_VERIFICATION') THEN 'image/png' ELSE NULL END,
             CASE WHEN $3::text IN ('VERIFIED', 'PENDING_VERIFICATION') THEN NOW() - make_interval(hours => $5::int) ELSE NULL END,
             CASE WHEN $3::text = 'VERIFIED' THEN $6::uuid ELSE NULL END,
             CASE WHEN $3::text = 'VERIFIED' THEN NOW() - make_interval(hours => $5::int) ELSE NULL END,
             $7::text,
             CASE WHEN $3::text IN ('VERIFIED', 'PENDING_VERIFICATION') THEN 'QRIS-' || $7::text ELSE NULL END,
             CASE WHEN $3::text IN ('VERIFIED', 'PENDING_VERIFICATION') THEN $8 ELSE NULL END,
             NOW() - make_interval(hours => $5::int + 1),
             NOW() - make_interval(hours => $5::int)
           )`,
          [orderId, total, opts.payStatus, proofFile, opts.hoursAgo, w.owner_id, inv, cust.name],
        );

        if (opts.review) {
          await client.query(
            `INSERT INTO reviews (order_id, customer_id, workshop_id, mechanic_id, rating, comment, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, NOW() - make_interval(hours => $7::int))`,
            [orderId, cust.id, w.id, mech.id, opts.review.rating, opts.review.comment, opts.hoursAgo],
          );
        }
      };

      // 1. 3 bookings COMPLETED & VERIFIED today (money in today!)
      await createBooking({
        code: `${prefix}-TD1`,
        custIdx: 0,
        svcIdx: 0,
        mechIdx: 0,
        plate: plates[0],
        date: today,
        slot: '09:00:00',
        queue: 1,
        status: 'COMPLETED',
        payStatus: 'VERIFIED',
        hoursAgo: 3,
        addPartIdx: 0,
        review: { rating: 5, comment: 'Pelayanan cepat, montir ramah, harga transparan sesuai aplikasi.' },
      });
      await createBooking({
        code: `${prefix}-TD2`,
        custIdx: 1,
        svcIdx: 1,
        mechIdx: 1,
        plate: plates[1],
        date: today,
        slot: '10:00:00',
        queue: 1,
        status: 'COMPLETED',
        payStatus: 'VERIFIED',
        hoursAgo: 2,
        addPartIdx: 1,
      });
      await createBooking({
        code: `${prefix}-TD3`,
        custIdx: 2,
        svcIdx: 2,
        mechIdx: 0,
        plate: plates[2],
        date: today,
        slot: '11:00:00',
        queue: 1,
        status: 'COMPLETED',
        payStatus: 'VERIFIED',
        hoursAgo: 1,
      });

      // 2. 1 booking IN_PROGRESS today with PENDING_VERIFICATION payment (shows up in "Uang menunggu dicek")
      await createBooking({
        code: `${prefix}-LIVE1`,
        custIdx: 0,
        svcIdx: 1,
        mechIdx: 0,
        plate: plates[3],
        date: today,
        slot: '13:00:00',
        queue: 1,
        status: 'IN_PROGRESS',
        payStatus: 'PENDING_VERIFICATION',
        hoursAgo: 0,
        addPartIdx: 0,
      });

      // 3. 1 booking CONFIRMED today UNPAID (shows up in "Belum dibayar pelanggan" & Antrean Hari Ini)
      await createBooking({
        code: `${prefix}-CONF1`,
        custIdx: 1,
        svcIdx: 0,
        mechIdx: 1,
        plate: plates[4],
        date: today,
        slot: '15:00:00',
        queue: 1,
        status: 'CONFIRMED',
        payStatus: 'UNPAID',
        hoursAgo: 0,
      });

      // 4. 3 bookings COMPLETED & VERIFIED earlier this month + reviews
      await createBooking({
        code: `${prefix}-MO1`,
        custIdx: 2,
        svcIdx: 2,
        mechIdx: 1,
        plate: plates[5],
        date: jakartaDateOffset(-2),
        slot: '10:00:00',
        queue: 1,
        status: 'COMPLETED',
        payStatus: 'VERIFIED',
        hoursAgo: 50,
        addPartIdx: 1,
        review: { rating: 5, comment: 'Rapi banget pengerjaannya, tidak perlu antre lama.' },
      });
      await createBooking({
        code: `${prefix}-MO2`,
        custIdx: 0,
        svcIdx: 1,
        mechIdx: 0,
        plate: plates[6],
        date: jakartaDateOffset(-4),
        slot: '14:00:00',
        queue: 1,
        status: 'COMPLETED',
        payStatus: 'VERIFIED',
        hoursAgo: 98,
        review: { rating: 4, comment: 'Bagus dan jelas penjelasannya, bakal balik lagi servis di sini.' },
      });
      await createBooking({
        code: `${prefix}-MO3`,
        custIdx: 1,
        svcIdx: 0,
        mechIdx: 1,
        plate: plates[7],
        date: jakartaDateOffset(-6),
        slot: '09:00:00',
        queue: 1,
        status: 'COMPLETED',
        payStatus: 'VERIFIED',
        hoursAgo: 146,
      });

      // 5. 1 SOS Emergency COMPLETED & VERIFIED today
      const sosAmount = vType === 'MOBIL' ? 275000 : 125000;
      const sosCust = pickCust(2);
      const sosMech = pickMech(1);
      const sosOrder = await client.query<{ id: string }>(
        `INSERT INTO orders (
           order_number, type, status, customer_id, workshop_id, mechanic_id,
           vehicle_type, vehicle_plate, notes, total_amount, completed_at, created_at, updated_at
         )
         VALUES (
           $1, 'EMERGENCY', 'COMPLETED', $2, $3, $4,
           $5, $6, 'Aki soak di pinggir jalan, butuh jumper / ganti aki.', $7,
           NOW() - interval '35 minutes', NOW() - interval '90 minutes', NOW() - interval '35 minutes'
         )
         RETURNING id`,
        [`${prefix}-SOS1`, sosCust.id, w.id, sosMech.id, vType, plates[2], sosAmount],
      );
      await client.query(
        `INSERT INTO emergency_details (
           order_id, location, address_note, problem_description, distance_meters,
           responded_at, price_min, price_max, problem_category
         )
         VALUES (
           $1, ST_SetSRID(ST_MakePoint(112.7378, -7.2575), 4326)::geography,
           'Depan minimarket Jl. Raya', 'Aki soak tidak mau starter', 1450,
           NOW() - interval '88 minutes', $2, $3, 'BATTERY'
         )`,
        [sosOrder.rows[0].id, sosAmount - 25000, sosAmount + 50000],
      );
      await client.query(
        `INSERT INTO transactions (
           order_id, amount, status, proof_path, proof_mime, uploaded_at,
           verified_by, verified_at, invoice_number, payer_reference, payer_name, created_at, updated_at
         )
         VALUES (
           $1, $2, 'VERIFIED', $3, 'image/png', NOW() - interval '40 minutes',
           $4::uuid, NOW() - interval '35 minutes', $5::text, 'QRIS-' || $5::text, $6,
           NOW() - interval '90 minutes', NOW() - interval '35 minutes'
         )`,
        [sosOrder.rows[0].id, sosAmount, proofFile, w.owner_id, `INV-${prefix}-SOS1`, sosCust.name],
      );

      // 6. Update today's quotas so SlotBoard & booking count reflect today's 5 bookings
      for (const slotTime of ['09:00:00', '10:00:00', '11:00:00', '13:00:00', '15:00:00']) {
        await client.query(
          `INSERT INTO workshop_quotas (workshop_id, slot_date, slot_time, max_slot_per_hour, current_booked)
           VALUES ($1, $2, $3, $4, 1)
           ON CONFLICT (workshop_id, slot_date, slot_time)
           DO UPDATE SET current_booked = LEAST(workshop_quotas.max_slot_per_hour, GREATEST(workshop_quotas.current_booked, 1))`,
          [w.id, today, slotTime, Math.max(2, w.max_slot_per_hour)],
        );
      }

      // 7. Recalculate workshop & mechanic average ratings
      await client.query(
        `UPDATE workshops w
         SET avg_rating = COALESCE(r.avg_r, 0), total_reviews = COALESCE(r.cnt, 0)
         FROM (
           SELECT workshop_id, ROUND(AVG(rating)::numeric, 2) AS avg_r, COUNT(*)::int AS cnt
           FROM reviews WHERE workshop_id = $1 GROUP BY workshop_id
         ) r
         WHERE w.id = r.workshop_id`,
        [w.id],
      );
      await client.query(
        `UPDATE mechanics m
         SET avg_rating = COALESCE(r.avg_r, 0), total_reviews = COALESCE(r.cnt, 0)
         FROM (
           SELECT mechanic_id, ROUND(AVG(rating)::numeric, 2) AS avg_r, COUNT(*)::int AS cnt
           FROM reviews WHERE workshop_id = $1 AND mechanic_id IS NOT NULL GROUP BY mechanic_id
         ) r
         WHERE m.id = r.mechanic_id`,
        [w.id],
      );

      console.log(`Seeded dummy data for ${w.email} (${w.name})`);
    }

    await client.query('COMMIT');
    console.log('Mitra dummy data complete!');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seedMitraDummy().catch((err) => {
  console.error(err);
  process.exit(1);
});
