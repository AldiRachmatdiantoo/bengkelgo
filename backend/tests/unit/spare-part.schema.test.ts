import {
  createBookingSchema,
} from '../../src/features/booking/booking.schema';
import {
  createWorkshopSparePartSchema,
  listSparePartsQuery,
  updateWorkshopSparePartSchema,
} from '../../src/features/spare-part/spare-part.schema';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('spare-part schemas', () => {
  it('accepts creating a workshop spare part from template_id alone', () => {
    const res = createWorkshopSparePartSchema.safeParse({ template_id: UUID_1 });
    expect(res.success).toBe(true);
  });

  it('accepts creating a workshop spare part from template_id with price override', () => {
    const res = createWorkshopSparePartSchema.safeParse({ template_id: UUID_1, price: 65000 });
    expect(res.success).toBe(true);
  });

  it('rejects manual creation when required fields are missing', () => {
    const res = createWorkshopSparePartSchema.safeParse({ name: 'Oli Baru' });
    expect(res.success).toBe(false);
  });

  it('accepts manual creation when name, category, vehicle_type, and price are provided', () => {
    const res = createWorkshopSparePartSchema.safeParse({
      name: 'Oli Castrol Power1 1L',
      category: 'OLI',
      vehicle_type: 'MOTOR',
      price: 72000,
    });
    expect(res.success).toBe(true);
  });

  it('rejects empty patch payload on updateWorkshopSparePartSchema', () => {
    const res = updateWorkshopSparePartSchema.safeParse({});
    expect(res.success).toBe(false);
  });

  it('parses available_only boolean query strings accurately', () => {
    const t = listSparePartsQuery.parse({ available_only: 'true' });
    const f = listSparePartsQuery.parse({ available_only: 'false' });
    expect(t.available_only).toBe(true);
    expect(f.available_only).toBe(false);
  });

  it('requires latitude and longitude together on listSparePartsQuery', () => {
    const bad = listSparePartsQuery.safeParse({ latitude: -7.25 });
    expect(bad.success).toBe(false);
    const good = listSparePartsQuery.safeParse({ latitude: -7.25, longitude: 112.75 });
    expect(good.success).toBe(true);
  });

  it('accepts optional spare_part_ids on createBookingSchema', () => {
    const res = createBookingSchema.safeParse({
      workshop_id: UUID_1,
      service_id: UUID_2,
      booking_date: '2026-12-20',
      time_slot: '10:00',
      spare_part_ids: [UUID_1, UUID_2],
    });
    expect(res.success).toBe(true);
  });
});
