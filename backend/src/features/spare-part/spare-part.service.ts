import { db } from '../../common/db/transaction';
import { AppError } from '../../common/errors/AppError';
import { workshopRepository } from '../workshop/workshop.repository';
import { sparePartRepository } from './spare-part.repository';
import type {
  CreateTemplateInput,
  CreateWorkshopSparePartInput,
  ListSparePartsQuery,
  ListTemplatesQuery,
  UpdateWorkshopSparePartInput,
} from './spare-part.schema';

async function ownedWorkshop(ownerId: string) {
  const w = await workshopRepository.findByOwner(db, ownerId);
  if (!w) throw AppError.notFound('You have no registered workshop', 'WORKSHOP_NOT_FOUND');
  return w;
}

export const sparePartService = {
  // ---------- Public ----------
  async listPublic(q: ListSparePartsQuery) {
    return sparePartRepository.listPublic(db, {
      search: q.search,
      category: q.category,
      vehicleType: q.vehicle_type,
      workshopId: q.workshop_id,
      availableOnly: q.available_only,
      lat: q.latitude,
      lng: q.longitude,
      radiusMeters: q.radius_km !== undefined ? q.radius_km * 1000 : undefined,
      sort: q.sort,
      limit: q.limit,
      offset: (q.page - 1) * q.limit,
    });
  },

  // ---------- Templates (Owner read, Admin write) ----------
  async listTemplates(q: ListTemplatesQuery) {
    return sparePartRepository.listTemplates(db, {
      search: q.search,
      category: q.category,
      vehicleType: q.vehicle_type,
    });
  },

  async createTemplate(input: CreateTemplateInput) {
    return sparePartRepository.createTemplate(db, input);
  },

  async deleteTemplate(id: string) {
    if (!(await sparePartRepository.deleteTemplate(db, id))) {
      throw AppError.notFound('Spare part template not found');
    }
    return { id, deleted: true };
  },

  // ---------- Owner catalog ----------
  async listForOwner(ownerId: string) {
    const w = await ownedWorkshop(ownerId);
    return sparePartRepository.listByWorkshop(db, w.id, false);
  },

  async createForOwner(ownerId: string, body: CreateWorkshopSparePartInput) {
    const w = await ownedWorkshop(ownerId);
    if (body.template_id) {
      const tpl = await sparePartRepository.findTemplateById(db, body.template_id);
      if (!tpl) throw AppError.notFound('Spare part template not found', 'TEMPLATE_NOT_FOUND');
      return sparePartRepository.create(db, w.id, {
        template_id: tpl.id,
        name: body.name ?? tpl.name,
        category: body.category ?? tpl.category,
        vehicle_type: body.vehicle_type ?? tpl.vehicle_type,
        price: body.price ?? tpl.suggested_price,
        is_available: body.is_available ?? true,
      });
    }
    return sparePartRepository.create(db, w.id, {
      template_id: null,
      name: body.name!,
      category: body.category!,
      vehicle_type: body.vehicle_type!,
      price: body.price!,
      is_available: body.is_available ?? true,
    });
  },

  async updateForOwner(ownerId: string, id: string, body: UpdateWorkshopSparePartInput) {
    const w = await ownedWorkshop(ownerId);
    const updated = await sparePartRepository.update(db, w.id, id, body);
    if (!updated) throw AppError.notFound('Spare part not found');
    return updated;
  },

  async deleteForOwner(ownerId: string, id: string) {
    const w = await ownedWorkshop(ownerId);
    if (!(await sparePartRepository.remove(db, w.id, id))) {
      throw AppError.notFound('Spare part not found');
    }
    return { id, deleted: true };
  },
};
