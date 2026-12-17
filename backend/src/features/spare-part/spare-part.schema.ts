import { z } from 'zod';
import { latitude, longitude, pagination, safeText } from '../../common/middlewares/validate';

export const SPARE_PART_CATEGORIES = ['OLI', 'AKI', 'BAN', 'REM', 'BUSI', 'FILTER', 'LAINNYA'] as const;
export const SPARE_PART_VEHICLE_TYPES = ['MOTOR', 'MOBIL', 'BOTH'] as const;

export type SparePartCategory = (typeof SPARE_PART_CATEGORIES)[number];
export type SparePartVehicleType = (typeof SPARE_PART_VEHICLE_TYPES)[number];

export const sparePartCategory = z.enum(SPARE_PART_CATEGORIES);
export const sparePartVehicleType = z.enum(SPARE_PART_VEHICLE_TYPES);

const boolQuery = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

export const listSparePartsQuery = pagination
  .extend({
    search: safeText(100).optional(),
    category: sparePartCategory.optional(),
    vehicle_type: sparePartVehicleType.optional(),
    workshop_id: z.uuid().optional(),
    available_only: boolQuery.optional().default(false),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    radius_km: z.coerce.number().min(0.5).max(100).optional(),
    sort: z.enum(['distance', 'price_asc', 'price_desc', 'newest']).optional(),
  })
  .refine((d) => (d.latitude === undefined) === (d.longitude === undefined), {
    message: 'latitude and longitude must be provided together',
  });

export const listTemplatesQuery = z.object({
  search: safeText(100).optional(),
  category: sparePartCategory.optional(),
  vehicle_type: sparePartVehicleType.optional(),
});

export const createTemplateSchema = z.object({
  name: safeText(150).pipe(z.string().min(2, 'Nama spare part minimal 2 karakter')),
  category: sparePartCategory,
  vehicle_type: sparePartVehicleType,
  suggested_price: z.coerce.number().min(0).max(100_000_000),
  description: safeText(500).optional(),
});

export const createWorkshopSparePartSchema = z
  .object({
    template_id: z.uuid().optional(),
    name: safeText(150).pipe(z.string().min(2, 'Nama spare part minimal 2 karakter')).optional(),
    category: sparePartCategory.optional(),
    vehicle_type: sparePartVehicleType.optional(),
    price: z.coerce.number().min(0).max(100_000_000).optional(),
    is_available: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.template_id) {
      if (!data.name) ctx.addIssue({ code: 'custom', path: ['name'], message: 'name is required when template_id is not provided' });
      if (!data.category) ctx.addIssue({ code: 'custom', path: ['category'], message: 'category is required when template_id is not provided' });
      if (!data.vehicle_type) ctx.addIssue({ code: 'custom', path: ['vehicle_type'], message: 'vehicle_type is required when template_id is not provided' });
      if (data.price === undefined) ctx.addIssue({ code: 'custom', path: ['price'], message: 'price is required when template_id is not provided' });
    }
  });

export const updateWorkshopSparePartSchema = z
  .object({
    name: safeText(150).pipe(z.string().min(2, 'Nama spare part minimal 2 karakter')).optional(),
    category: sparePartCategory.optional(),
    vehicle_type: sparePartVehicleType.optional(),
    price: z.coerce.number().min(0).max(100_000_000).optional(),
    is_available: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

export type ListSparePartsQuery = z.infer<typeof listSparePartsQuery>;
export type ListTemplatesQuery = z.infer<typeof listTemplatesQuery>;
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;
export type CreateWorkshopSparePartInput = z.infer<typeof createWorkshopSparePartSchema>;
export type UpdateWorkshopSparePartInput = z.infer<typeof updateWorkshopSparePartSchema>;
