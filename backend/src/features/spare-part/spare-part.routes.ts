import { Router } from 'express';
import { authenticate, authorize } from '../../common/middlewares/auth';
import { uuidParam, validate } from '../../common/middlewares/validate';
import { sparePartController as c } from './spare-part.controller';
import { createTemplateSchema, listSparePartsQuery, listTemplatesQuery } from './spare-part.schema';

const r = Router();
const idParam = { params: uuidParam('id') };

// Public catalog search & filter
r.get('/', validate({ query: listSparePartsQuery }), c.listPublic);

// Master templates (Owner reads to add quickly; Admin manages master list)
r.get('/templates', authenticate, authorize('WORKSHOP_OWNER', 'ADMIN'), validate({ query: listTemplatesQuery }), c.listTemplates);
r.post('/templates', authenticate, authorize('ADMIN'), validate({ body: createTemplateSchema }), c.createTemplate);
r.delete('/templates/:id', authenticate, authorize('ADMIN'), validate(idParam), c.deleteTemplate);

export default r;
