import { Router } from 'express';
import { authenticate, authorize } from '../../common/middlewares/auth';
import { imageUpload } from '../../common/middlewares/upload';
import { uuidParam, validate } from '../../common/middlewares/validate';
import { paymentController as c } from './payment.controller';
import { checkoutSchema, quoteQuery, uploadSchema, verifySchema } from './payment.schema';

const r = Router();
const orderParam = { params: uuidParam('order_id') };

// Payment gateway webhooks are authenticated via HMAC-SHA256 signature, not user JWT.
r.post('/webhooks/doku', c.dokuWebhook);

// Public: the workshop page shows the estimated bill before anyone signs in or books.
r.get('/quote', validate({ query: quoteQuery }), c.quote);

r.use(authenticate);

r.post('/upload', authorize('CUSTOMER', 'GUEST'), imageUpload('proof'), validate({ body: uploadSchema }), c.uploadProof);
r.post('/:order_id/checkout', authorize('CUSTOMER', 'GUEST'), validate({ ...orderParam, body: checkoutSchema }), c.createCheckout);
r.post('/:order_id/sync', validate(orderParam), c.sync);
r.get('/:order_id', validate(orderParam), c.get);
r.get('/:order_id/qris', validate(orderParam), c.qris);
r.get('/:order_id/proof', validate(orderParam), c.proof);
r.patch('/:order_id/verify', authorize('WORKSHOP_OWNER'), validate({ ...orderParam, body: verifySchema }), c.verify);

export default r;
