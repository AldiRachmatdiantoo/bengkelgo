import request from 'supertest';
import { createApp } from '../../src/app';
import { pool } from '../../src/config/database';
import { API, ORIGIN, createUser, createWorkshop, describeDb, pointAt, resetDb, tomorrow } from './helpers';

const app = createApp();

describeDb('Spare parts catalog & booking add-on (integration)', () => {
  beforeAll(async () => {
    await resetDb();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('lists seeded templates, lets owners manage spare parts, exposes public catalog, and attaches add-on snapshots to bookings', async () => {
    const w1 = await createWorkshop({ lat: ORIGIN.lat, lng: ORIGIN.lng, name: 'Bengkel Sparepart Utama', price: 75000 });
    const far = await pointAt(5000);
    const w2 = await createWorkshop({ lat: far.lat, lng: far.lng, name: 'Bengkel Lain', price: 80000 });
    const customer = await createUser('CUSTOMER', 'Pelanggan Sparepart');

    // 1. Owner reads master templates seeded by migration 012
    const tplRes = await request(app).get(`${API}/spare-parts/templates`).set(w1.owner.auth);
    expect(tplRes.status).toBe(200);
    expect(tplRes.body.data.length).toBeGreaterThanOrEqual(10);
    const oliTpl = tplRes.body.data.find((t: { category: string; vehicle_type: string }) => t.category === 'OLI' && t.vehicle_type === 'MOTOR');
    expect(oliTpl).toBeDefined();

    // 2. Owner adds spare part from template (with custom price) + one manual spare part
    const addFromTpl = await request(app)
      .post(`${API}/workshops/me/spare-parts`)
      .set(w1.owner.auth)
      .send({ template_id: oliTpl.id, price: 62000 });
    expect(addFromTpl.status).toBe(201);
    expect(addFromTpl.body.data.name).toBe(oliTpl.name);
    expect(addFromTpl.body.data.price).toBe(62000);
    expect(addFromTpl.body.data.is_available).toBe(true);
    const part1 = addFromTpl.body.data;

    const addManual = await request(app)
      .post(`${API}/workshops/me/spare-parts`)
      .set(w1.owner.auth)
      .send({ name: 'Kampas Rem Depan Vario', category: 'REM', vehicle_type: 'MOTOR', price: 68000 });
    expect(addManual.status).toBe(201);
    const part2 = addManual.body.data;

    // Owner 2 adds a part to workshop 2 (used to test BOLA & cross-workshop booking rejection)
    const addOther = await request(app)
      .post(`${API}/workshops/me/spare-parts`)
      .set(w2.owner.auth)
      .send({ name: 'Aki Mobil Lain', category: 'AKI', vehicle_type: 'MOBIL', price: 850000 });
    expect(addOther.status).toBe(201);
    const otherPart = addOther.body.data;

    // BOLA: Owner 1 cannot update or delete Owner 2's spare part
    const bolaPatch = await request(app)
      .patch(`${API}/workshops/me/spare-parts/${otherPart.id}`)
      .set(w1.owner.auth)
      .send({ price: 1000 });
    expect(bolaPatch.status).toBe(404);

    // Owner 1 toggles part2 to unavailable (Habis)
    const toggleOff = await request(app)
      .patch(`${API}/workshops/me/spare-parts/${part2.id}`)
      .set(w1.owner.auth)
      .send({ is_available: false });
    expect(toggleOff.status).toBe(200);
    expect(toggleOff.body.data.is_available).toBe(false);

    // 3. Public catalog filtering + distance
    const catalogRes = await request(app)
      .get(`${API}/spare-parts`)
      .query({ category: 'OLI', vehicle_type: 'MOTOR', available_only: 'true', latitude: ORIGIN.lat, longitude: ORIGIN.lng });
    expect(catalogRes.status).toBe(200);
    expect(catalogRes.body.data.some((p: { id: string }) => p.id === part1.id)).toBe(true);
    expect(catalogRes.body.data.some((p: { id: string }) => p.id === part2.id)).toBe(false);

    // 4. Workshop detail only exposes available spare parts
    const detailRes = await request(app).get(`${API}/workshops/${w1.workshopId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.spare_parts.map((p: { id: string }) => p.id)).toEqual([part1.id]);

    // 5. Booking rejects unavailable spare part or spare part from another workshop
    const badBooking1 = await request(app)
      .post(`${API}/booking`)
      .set(customer.auth)
      .send({
        workshop_id: w1.workshopId,
        service_id: w1.serviceId,
        booking_date: tomorrow(),
        time_slot: '10:00',
        spare_part_ids: [part2.id],
      });
    expect(badBooking1.status).toBe(422);

    const badBooking2 = await request(app)
      .post(`${API}/booking`)
      .set(customer.auth)
      .send({
        workshop_id: w1.workshopId,
        service_id: w1.serviceId,
        booking_date: tomorrow(),
        time_slot: '10:00',
        spare_part_ids: [otherPart.id],
      });
    expect(badBooking2.status).toBe(422);

    // 6. Valid booking with spare part add-on sums service + spare part prices and stores snapshot
    const bookRes = await request(app)
      .post(`${API}/booking`)
      .set(customer.auth)
      .send({
        workshop_id: w1.workshopId,
        service_id: w1.serviceId,
        booking_date: tomorrow(),
        time_slot: '10:00',
        spare_part_ids: [part1.id],
      });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.total_amount).toBe(75000 + 62000);
    expect(bookRes.body.data.spare_parts).toHaveLength(1);
    expect(bookRes.body.data.spare_parts[0].price).toBe(62000);
    const orderId = bookRes.body.data.id;

    // 7. Changing price later does not alter historical order snapshot
    await request(app)
      .patch(`${API}/workshops/me/spare-parts/${part1.id}`)
      .set(w1.owner.auth)
      .send({ price: 99000 });

    const orderRes = await request(app).get(`${API}/orders/${orderId}`).set(customer.auth);
    expect(orderRes.status).toBe(200);
    expect(orderRes.body.data.total_amount).toBe(137000);
    expect(orderRes.body.data.spare_parts).toHaveLength(1);
    expect(orderRes.body.data.spare_parts[0].name).toBe(part1.name);
    expect(orderRes.body.data.spare_parts[0].price).toBe(62000);

    // 8. Owner deletes part2
    const delRes = await request(app).delete(`${API}/workshops/me/spare-parts/${part2.id}`).set(w1.owner.auth);
    expect(delRes.status).toBe(200);
  });
});
