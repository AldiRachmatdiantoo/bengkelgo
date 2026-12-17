import type { Request, Response } from 'express';
import { currentUser } from '../../common/middlewares/auth';
import { input } from '../../common/middlewares/validate';
import { created, ok } from '../../common/utils/http';
import type {
  CreateTemplateInput,
  CreateWorkshopSparePartInput,
  ListSparePartsQuery,
  ListTemplatesQuery,
  UpdateWorkshopSparePartInput,
} from './spare-part.schema';
import { sparePartService as s } from './spare-part.service';

type IdParams = { id: string };
const uid = (req: Request) => currentUser(req).id;
const idOf = (req: Request) => input<unknown, unknown, IdParams>(req).params.id;

export const sparePartController = {
  // ---------- Public ----------
  async listPublic(req: Request, res: Response) {
    ok(res, await s.listPublic(input<unknown, ListSparePartsQuery>(req).query));
  },

  // ---------- Templates ----------
  async listTemplates(req: Request, res: Response) {
    ok(res, await s.listTemplates(input<unknown, ListTemplatesQuery>(req).query));
  },

  async createTemplate(req: Request, res: Response) {
    created(res, await s.createTemplate(input<CreateTemplateInput>(req).body));
  },

  async deleteTemplate(req: Request, res: Response) {
    ok(res, await s.deleteTemplate(idOf(req)));
  },

  // ---------- Owner catalog ----------
  async listMine(req: Request, res: Response) {
    ok(res, await s.listForOwner(uid(req)));
  },

  async createMine(req: Request, res: Response) {
    created(res, await s.createForOwner(uid(req), input<CreateWorkshopSparePartInput>(req).body));
  },

  async updateMine(req: Request, res: Response) {
    const { params, body } = input<UpdateWorkshopSparePartInput, unknown, IdParams>(req);
    ok(res, await s.updateForOwner(uid(req), params.id, body));
  },

  async deleteMine(req: Request, res: Response) {
    ok(res, await s.deleteForOwner(uid(req), idOf(req)));
  },
};
