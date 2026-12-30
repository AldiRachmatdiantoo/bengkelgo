import request from 'supertest';
import { createApp } from '../../src/app';
import { pool } from '../../src/config/database';
import { memoryStore } from '../../src/common/middlewares/rateLimiter';
import { releaseDueEscrows } from '../../src/jobs/escrowAutoRelease.job';
import { API, createUser, createWorkshop, describeDb, ORIGIN, PNG, resetDb, tomorrow } from './helpers';

const app = createApp();

describeDb('Escrow, Workshop Wallet & Admin Payouts (integration)', () => {
  beforeAll(() => resetDb());
  beforeEach(() => memoryStore.reset());
  afterAll(() => pool.end());

  const book = (auth: Record<string, string>, ws: { workshopId: string; serviceId: string }, slot: string) =>
    request(app)
      .post(`${API}/booking`)
      .set(auth)
      .send({ workshop_id: ws.workshopId, service_id: ws.serviceId, booking_date: tomorrow(), time_slot: slot });

  it('runs full escrow lifecycle: ESCROW_HOLD -> confirm-complete ESCROW_RELEASE -> PAYOUT_REQUEST -> PAYOUT_PAID & REJECTED', async () => {
    const ws = await createWorkshop({ lat: ORIGIN.lat, lng: ORIGIN.lng, name: 'Bengkel Escrow Utama', maxSlot: 3, price: 100000 });
    const customer = await createUser('CUSTOMER', 'Budi Pelanggan');
    const admin = await createUser('ADMIN', 'Admin Platform');

    // 1. Create booking & pay manually
    const bookingRes = await book(customer.auth, ws, '09:00').expect(201);
    const orderId = bookingRes.body.data.id as string;

    await request(app)
      .post(`${API}/payments/upload`)
      .set(customer.auth)
      .field('order_id', orderId)
      .attach('proof', PNG, { filename: 'proof.png', contentType: 'image/png' })
      .expect(200);

    await request(app)
      .patch(`${API}/payments/${orderId}/verify`)
      .set(ws.owner.auth)
      .send({ approve: true })
      .expect(200);

    // Verify ESCROW_HOLD recorded
    const walletAfterPay = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletAfterPay.body.data.escrow_balance).toBe(100000);
    expect(walletAfterPay.body.data.available_balance).toBe(0);
    expect(walletAfterPay.body.data.pending_payout_balance).toBe(0);
    expect(walletAfterPay.body.data.total_withdrawn).toBe(0);
    expect(walletAfterPay.body.data.transactions).toHaveLength(1);
    expect(walletAfterPay.body.data.transactions[0].type).toBe('ESCROW_HOLD');

    // Cannot confirm-complete before workshop marks order COMPLETED
    const earlyConfirm = await request(app)
      .post(`${API}/orders/${orderId}/confirm-complete`)
      .set(customer.auth)
      .expect(409);
    expect(earlyConfirm.body.error.code).toBe('ORDER_NOT_COMPLETED');

    // 2. Workshop completes the service
    await request(app).patch(`${API}/orders/${orderId}/status`).set(ws.owner.auth).send({ status: 'IN_PROGRESS' }).expect(200);
    await request(app).patch(`${API}/orders/${orderId}/status`).set(ws.owner.auth).send({ status: 'COMPLETED' }).expect(200);

    const detailBeforeConfirm = await request(app).get(`${API}/orders/${orderId}`).set(customer.auth).expect(200);
    expect(detailBeforeConfirm.body.data.escrow_released).toBe(false);

    // 3. Customer confirms completion -> ESCROW_RELEASE
    const confirmRes = await request(app)
      .post(`${API}/orders/${orderId}/confirm-complete`)
      .set(customer.auth)
      .expect(200);
    expect(confirmRes.body.data.released).toBe(true);
    expect(confirmRes.body.data.already_released).toBe(false);
    expect(confirmRes.body.data.net_amount).toBe(100000);

    // Idempotent second call does not double-release
    const confirmAgain = await request(app)
      .post(`${API}/orders/${orderId}/confirm-complete`)
      .set(customer.auth)
      .expect(200);
    expect(confirmAgain.body.data.released).toBe(false);
    expect(confirmAgain.body.data.already_released).toBe(true);

    const detailAfterConfirm = await request(app).get(`${API}/orders/${orderId}`).set(customer.auth).expect(200);
    expect(detailAfterConfirm.body.data.escrow_released).toBe(true);
    expect(detailAfterConfirm.body.data.escrow_released_at).toBeTruthy();

    const walletAfterRelease = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletAfterRelease.body.data.escrow_balance).toBe(0);
    expect(walletAfterRelease.body.data.available_balance).toBe(100000);

    // 4. Payout requires bank account first
    const noBankRes = await request(app)
      .post(`${API}/workshops/me/payouts`)
      .set(ws.owner.auth)
      .send({ amount: 60000 })
      .expect(400);
    expect(noBankRes.body.error.code).toBe('BANK_ACCOUNT_REQUIRED');

    // Save bank account
    const bankRes = await request(app)
      .put(`${API}/workshops/me/bank-account`)
      .set(ws.owner.auth)
      .send({
        bank_name: 'BCA',
        bank_account_number: '1234567890',
        bank_account_holder: 'Bengkel Escrow Utama',
      })
      .expect(200);
    expect(bankRes.body.data.bank_name).toBe('BCA');

    // Public workshop detail must NOT leak bank details
    const publicWs = await request(app).get(`${API}/workshops/${ws.workshopId}`).expect(200);
    expect(publicWs.body.data.bank_account_number).toBeUndefined();

    // Manually verified money never passed through the platform, so it cannot be paid out
    const notReal = await request(app).post(`${API}/workshops/me/payouts`).set(ws.owner.auth).send({ amount: 60000 }).expect(409);
    expect(notReal.body.error.code).toBe('SANDBOX_BALANCE');
    // From here on the order counts as paid through DOKU in production
    await pool.query(`UPDATE transactions SET gateway_env = 'production' WHERE order_id = $1`, [orderId]);

    // Insufficient balance rejected
    const overdraw = await request(app)
      .post(`${API}/workshops/me/payouts`)
      .set(ws.owner.auth)
      .send({ amount: 150000 })
      .expect(409);
    expect(overdraw.body.error.code).toBe('INSUFFICIENT_BALANCE');

    // 5. Request payout of 60,000
    const payoutReq = await request(app)
      .post(`${API}/workshops/me/payouts`)
      .set(ws.owner.auth)
      .send({ amount: 60000, note: 'Tarik modal sparepart' })
      .expect(201);
    const payoutId = payoutReq.body.data.id as string;
    expect(payoutReq.body.data.status).toBe('PENDING');
    expect(payoutReq.body.data.available_balance).toBe(40000);

    const ownerPayouts = await request(app).get(`${API}/workshops/me/payouts`).set(ws.owner.auth).expect(200);
    expect(ownerPayouts.body.data).toHaveLength(1);
    expect(ownerPayouts.body.data[0].id).toBe(payoutId);

    // Admin lists payouts & platform summary
    const adminList = await request(app).get(`${API}/admin/payouts`).set(admin.auth).expect(200);
    expect(adminList.body.data.summary.total_escrow_balance).toBe(0);
    expect(adminList.body.data.summary.total_available_balance).toBe(40000);
    expect(adminList.body.data.summary.total_pending_payout_balance).toBe(60000);
    expect(adminList.body.data.summary.pending_count).toBe(1);
    expect(adminList.body.data.items).toHaveLength(1);

    // 6. Admin approves payout with transfer proof image
    const approveRes = await request(app)
      .post(`${API}/admin/payouts/${payoutId}/approve`)
      .set(admin.auth)
      .field('note', 'Sudah transfer via BI-FAST')
      .attach('proof', PNG, { filename: 'transfer.png', contentType: 'image/png' })
      .expect(200);
    expect(approveRes.body.data.status).toBe('PAID');
    expect(approveRes.body.data.has_proof).toBe(true);

    // Cannot approve twice
    await request(app)
      .post(`${API}/admin/payouts/${payoutId}/approve`)
      .set(admin.auth)
      .send({ note: 'duplicate' })
      .expect(409);

    // Proof image is downloadable by both owner and admin
    await request(app).get(`${API}/workshops/me/payouts/${payoutId}/proof`).set(ws.owner.auth).expect(200);
    await request(app).get(`${API}/admin/payouts/${payoutId}/proof`).set(admin.auth).expect(200);

    const walletAfterPaid = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletAfterPaid.body.data.available_balance).toBe(40000);
    expect(walletAfterPaid.body.data.pending_payout_balance).toBe(0);
    expect(walletAfterPaid.body.data.total_withdrawn).toBe(60000);

    // A payout left over from the sandbox period can only be rejected
    await pool.query(`UPDATE workshop_payouts SET gateway_env = 'sandbox', status = 'PENDING' WHERE id = $1`, [payoutId]);
    const sandboxPayout = await request(app).post(`${API}/admin/payouts/${payoutId}/approve`).set(admin.auth).send({}).expect(409);
    expect(sandboxPayout.body.error.code).toBe('SANDBOX_PAYOUT');
    await pool.query(`UPDATE workshop_payouts SET gateway_env = 'production', status = 'PAID' WHERE id = $1`, [payoutId]);

    // 7. Request remaining 40,000 and test Admin REJECT -> PAYOUT_REFUND restores balance
    const payout2Res = await request(app)
      .post(`${API}/workshops/me/payouts`)
      .set(ws.owner.auth)
      .send({ amount: 40000 })
      .expect(201);
    const payout2Id = payout2Res.body.data.id as string;

    const rejectRes = await request(app)
      .post(`${API}/admin/payouts/${payout2Id}/reject`)
      .set(admin.auth)
      .send({ reason: 'Nomor rekening tidak ditemukan' })
      .expect(200);
    expect(rejectRes.body.data.status).toBe('REJECTED');

    const walletAfterReject = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletAfterReject.body.data.available_balance).toBe(40000);
    expect(walletAfterReject.body.data.pending_payout_balance).toBe(0);
    expect(walletAfterReject.body.data.total_withdrawn).toBe(60000);
  });

  it('can auto-release unconfirmed escrow when the optional job is enabled', async () => {
    const ws = await createWorkshop({ lat: ORIGIN.lat, lng: ORIGIN.lng, name: 'Bengkel Auto Cron', maxSlot: 2, price: 85000 });
    const customer = await createUser('CUSTOMER', 'Siti Pelanggan');

    const bookingRes = await book(customer.auth, ws, '10:00').expect(201);
    const orderId = bookingRes.body.data.id as string;

    await request(app)
      .post(`${API}/payments/upload`)
      .set(customer.auth)
      .field('order_id', orderId)
      .attach('proof', PNG, { filename: 'proof.png', contentType: 'image/png' })
      .expect(200);

    await request(app)
      .patch(`${API}/payments/${orderId}/verify`)
      .set(ws.owner.auth)
      .send({ approve: true })
      .expect(200);

    await request(app).patch(`${API}/orders/${orderId}/status`).set(ws.owner.auth).send({ status: 'IN_PROGRESS' }).expect(200);
    await request(app).patch(`${API}/orders/${orderId}/status`).set(ws.owner.auth).send({ status: 'COMPLETED' }).expect(200);

    // Freshly completed -> cron must NOT release before 24 hours
    const earlyRun = await releaseDueEscrows(24);
    expect(earlyRun.released).toBe(0);

    const walletBefore = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletBefore.body.data.escrow_balance).toBe(85000);
    expect(walletBefore.body.data.available_balance).toBe(0);

    // Backdate completed_at & verified_at by 25 hours
    await pool.query(`UPDATE orders SET completed_at = NOW() - INTERVAL '25 hours' WHERE id = $1`, [orderId]);
    await pool.query(`UPDATE transactions SET verified_at = NOW() - INTERVAL '25 hours' WHERE order_id = $1`, [orderId]);

    const dueRun = await releaseDueEscrows(24);
    expect(dueRun.released).toBe(1);
    expect(dueRun.failed).toBe(0);

    const walletAfter = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(walletAfter.body.data.escrow_balance).toBe(0);
    expect(walletAfter.body.data.available_balance).toBe(85000);

    // Second run is a no-op
    const secondRun = await releaseDueEscrows(24);
    expect(secondRun.checked).toBe(0);
    expect(secondRun.released).toBe(0);
  });

  it('reverses ESCROW_HOLD with ORDER_REFUND when a paid order is cancelled by workshop', async () => {
    const ws = await createWorkshop({ lat: ORIGIN.lat, lng: ORIGIN.lng, name: 'Bengkel Refund Escrow', maxSlot: 2, price: 75000 });
    const customer = await createUser('CUSTOMER', 'Andi Pelanggan');

    const bookingRes = await book(customer.auth, ws, '11:00').expect(201);
    const orderId = bookingRes.body.data.id as string;

    await request(app)
      .post(`${API}/payments/upload`)
      .set(customer.auth)
      .field('order_id', orderId)
      .attach('proof', PNG, { filename: 'proof.png', contentType: 'image/png' })
      .expect(200);

    await request(app)
      .patch(`${API}/payments/${orderId}/verify`)
      .set(ws.owner.auth)
      .send({ approve: true })
      .expect(200);

    const beforeCancel = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(beforeCancel.body.data.escrow_balance).toBe(75000);

    await request(app)
      .patch(`${API}/orders/${orderId}/status`)
      .set(ws.owner.auth)
      .send({ status: 'CANCELLED', refund_confirmed: true, refund_note: 'Dana dikembalikan' })
      .expect(200);

    const afterCancel = await request(app).get(`${API}/workshops/me/wallet`).set(ws.owner.auth).expect(200);
    expect(afterCancel.body.data.escrow_balance).toBe(0);
    expect(afterCancel.body.data.available_balance).toBe(0);
  });
});
