import { Router } from 'express';
import { authenticate, authorize } from '../../common/middlewares/auth';
import { imageUpload } from '../../common/middlewares/upload';
import { uuidParam, validate } from '../../common/middlewares/validate';
import { walletController as wc } from '../wallet/wallet.controller';
import { approvePayoutSchema, listPayoutsQuery, rejectPayoutSchema } from '../wallet/wallet.schema';
import { adminController as c } from './admin.controller';
import { activeSchema, adminSchema, approvalSchema, auditQuery, listWorkshopsAdminQuery, reportQuery, searchQuery, usersQuery } from './admin.schema';

const r = Router();
const idParam = { params: uuidParam('id') };

r.use(authenticate, authorize('ADMIN'));

r.get('/workshops', validate({ query: listWorkshopsAdminQuery }), c.listWorkshops);
r.patch('/workshops/:id/approval', validate({ ...idParam, body: approvalSchema }), c.setApproval);
r.get('/reports/transactions', validate({ query: reportQuery }), c.transactionReport);
r.get('/stats', c.stats);
r.get('/search', validate({ query: searchQuery }), c.search);
r.get('/audit-logs', validate({ query: auditQuery }), c.auditLogs);
r.get('/health', c.health);

// BE-15: access management
r.get('/users', validate({ query: usersQuery }), c.listUsers);
r.patch('/users/:id/active', validate({ ...idParam, body: activeSchema }), c.setUserActive);
r.patch('/users/:id/verify-email', validate(idParam), c.verifyUserEmail);
r.post('/users/admins', validate({ body: adminSchema }), c.createAdmin);

// Escrow & Payout management
r.get('/payouts', validate({ query: listPayoutsQuery }), wc.listAdminPayouts);
r.post('/payouts/:id/approve', validate(idParam), imageUpload('proof', { optional: true }), validate({ ...idParam, body: approvePayoutSchema }), wc.approvePayout);
r.post('/payouts/:id/reject', validate({ ...idParam, body: rejectPayoutSchema }), wc.rejectPayout);
r.get('/payouts/:id/proof', validate(idParam), wc.adminPayoutProof);

export default r;
