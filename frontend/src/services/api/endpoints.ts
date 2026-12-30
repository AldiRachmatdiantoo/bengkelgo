// One function per backend endpoint, grouped by feature. Pages never call axios directly.
import { API_URL, call, http, tokenStore } from './client';
import type {
  AccountSession,
  PendingEmailChange,
  AdminSearchResult,
  AdminUser,
  AdminPayoutList,
  BankAccountInfo,
  ConfirmOrderCompleteResult,
  PayoutStatus,
  Place,
  WorkshopPayout,
  WorkshopWallet,
  Role,
  User,
  AdminStats,
  AdminWorkshop,
  AppNotification,
  AuditLog,
  Holiday,
  NextSlot,
  OwnerStats,
  ProblemCategory,
  PublicSparePart,
  PublicStats,
  SparePart,
  SparePartCategory,
  SparePartTemplate,
  SparePartVehicleType,
  StatusHistoryEntry,
  SystemHealth,
  Vehicle,
  WorkshopPhoto,
  AuthPayload,
  CreatedBooking,
  CreatedEmergency,
  Mechanic,
  Order,
  OrderStatus,
  OrderType,
  OwnWorkshop,
  PaymentInfo,
  PaymentQuote,
  Review,
  ScanWorkshop,
  Service,
  SlotAvailability,
  TransactionReport,
  VehicleType,
  Workshop,
  WorkshopDetail,
  WorkshopStatus,
} from './types';

type Paging = { page?: number; limit?: number };
const withSession = async (p: Promise<AuthPayload>) => {
  const s = await p;
  tokenStore.set(s);
  return s;
};

export const authApi = {
  registerCustomer: (b: { name: string; email: string; phone: string; password: string }) =>
    withSession(call(http.post('/auth/register/customer', b))),
  registerWorkshop: (b: {
    owner: { name: string; email: string; phone: string; password: string };
    workshop: {
      name: string;
      description?: string;
      address: string;
      phone: string;
      latitude: number;
      longitude: number;
      vehicle_types: VehicleType[];
      open_time: string;
      close_time: string;
      max_slot_per_hour: number;
    };
  }) => withSession(call(http.post('/auth/register/workshop', b))),
  login: (b: { email: string; password: string }) => withSession(call(http.post('/auth/login', b))),
  guest: (b: { name: string; whatsapp: string; latitude: number; longitude: number }) => withSession(call(http.post('/auth/guest', b))),
  google: (b: { code: string; code_verifier: string }) => withSession(call(http.post('/auth/google', b))),
  logout: async () => {
    await http.post('/auth/logout', {}).catch(() => undefined);
    tokenStore.set(null);
  },
  verifyEmail: async (code: string) => {
    const { user } = await call<{ user: User }>(http.post('/auth/email/verify', { code }));
    tokenStore.updateUser(user);
    return user;
  },
  resendVerification: () => call<{ sent: boolean; already_verified: boolean }>(http.post('/auth/email/resend', {})),
  forgotPassword: (email: string) => call<{ sent: boolean }>(http.post('/auth/password/forgot', { email })),
  resetPassword: (token: string, password: string) => call<{ reset: boolean }>(http.post('/auth/password/reset', { token, password })),
};

/** "Akun saya": own details, photo, password, email, devices, deleting the account. */
const withUser = async (p: Promise<{ user: User }>) => {
  const { user } = await p;
  tokenStore.updateUser(user);
  return user;
};
export const accountApi = {
  update: (b: { name?: string; phone?: string }) => withUser(call(http.patch('/auth/me', b))),
  setPhoto: (file: File) => {
    const fd = new FormData();
    fd.append('photo', file);
    return withUser(call(http.put('/auth/me/photo', fd)));
  },
  removePhoto: () => withUser(call(http.delete('/auth/me/photo'))),
  changePassword: async (b: { current_password?: string; new_password: string }) => {
    const r = await call<{ user: User; signed_out_devices: number }>(http.put('/auth/me/password', b));
    tokenStore.updateUser(r.user);
    return r;
  },
  pendingEmail: () => call<PendingEmailChange | null>(http.get('/auth/me/email-change')),
  requestEmail: (b: { email: string; password?: string }) => call<{ new_email: string; expires_in_minutes: number }>(http.post('/auth/me/email-change', b)),
  confirmEmail: (code: string) => withUser(call(http.post('/auth/me/email-change/confirm', { code }))),
  cancelEmail: () => call<{ cancelled: boolean }>(http.delete('/auth/me/email-change')),
  sessions: () => call<AccountSession[]>(http.get('/auth/me/sessions')),
  revokeSession: (id: string) => call<{ id: string }>(http.delete(`/auth/me/sessions/${id}`)),
  revokeOthers: () => call<{ signed_out_devices: number }>(http.post('/auth/me/sessions/revoke-others', {})),
  deleteAccount: (b: { password?: string; confirm?: string }) => call<{ deleted: boolean }>(http.post('/auth/me/delete', b)),
};

export const workshopApi = {
  list: (
    q: Paging & {
      latitude?: number;
      longitude?: number;
      radius_km?: number;
      vehicle_type?: VehicleType;
      search?: string;
      sort?: 'distance' | 'rating' | 'recommended';
      /** with time_slot: only workshops that still have room in that slot */
      date?: string;
      time_slot?: string;
    },
  ) => call<Workshop[]>(http.get('/workshops', { params: q })),
  nextSlot: (id: string, from?: string) => call<NextSlot | null>(http.get(`/workshops/${id}/next-slot`, { params: { from } })),
  detail: (id: string) => call<WorkshopDetail>(http.get(`/workshops/${id}`)),
  availability: (id: string, date: string) => call<SlotAvailability[]>(http.get(`/workshops/${id}/availability`, { params: { date } })),
  reviews: (id: string, q: Paging = {}) => call<Review[]>(http.get(`/workshops/${id}/reviews`, { params: q })),
};

export const ownerApi = {
  me: () => call<OwnWorkshop>(http.get('/workshops/me')),
  updateProfile: (b: Partial<Omit<Workshop, 'id' | 'status' | 'avg_rating' | 'total_reviews' | 'has_qris' | 'created_at'>>) =>
    call<Workshop>(http.put('/workshops/profile', b)),
  uploadQris: (file: File) => {
    const fd = new FormData();
    fd.append('qris', file);
    return call<{ has_qris: boolean }>(http.put('/workshops/qris', fd));
  },
  services: () => call<Service[]>(http.get('/workshops/services')),
  createService: (b: { name: string; description?: string; price: number; duration_minutes: number; vehicle_type: VehicleType }) =>
    call<Service>(http.post('/workshops/services', b)),
  // These resend duration_minutes / specializations: older API versions reset omitted fields to their
  // create defaults. The backend is fixed now; resending the current value stays harmless.
  updateService: (s: Pick<Service, 'id' | 'duration_minutes'>, b: Partial<Pick<Service, 'name' | 'description' | 'price' | 'duration_minutes' | 'is_active'>>) =>
    call<Service>(http.patch(`/workshops/services/${s.id}`, { duration_minutes: s.duration_minutes, ...b })),
  mechanics: () => call<Mechanic[]>(http.get('/workshops/mechanics')),
  createMechanic: (b: { name: string; phone?: string; specializations: string[] }) => call<Mechanic>(http.post('/workshops/mechanics', b)),
  updateMechanic: (m: Pick<Mechanic, 'id' | 'specializations'>, b: Partial<Pick<Mechanic, 'name' | 'phone' | 'specializations' | 'is_active'>>) =>
    call<Mechanic>(http.patch(`/workshops/mechanics/${m.id}`, { specializations: m.specializations, ...b })),
  deactivateMechanic: (id: string) => call<Mechanic>(http.delete(`/workshops/mechanics/${id}`)),
  deleteService: (id: string) => call<{ id: string; deleted: boolean }>(http.delete(`/workshops/services/${id}`)),
  reviews: (q: Paging = {}) => call<Review[]>(http.get('/workshops/me/reviews', { params: q })),
  replyReview: (id: string, reply: string) => call<Review>(http.put(`/workshops/reviews/${id}/reply`, { reply })),
  deleteReply: (id: string) => call<Review>(http.delete(`/workshops/reviews/${id}/reply`)),
  stats: (date?: string) => call<OwnerStats>(http.get('/workshops/me/stats', { params: { date } })),
  holidays: () => call<Holiday[]>(http.get('/workshops/holidays')),
  addHoliday: (b: { date: string; note?: string }) => call<Holiday>(http.post('/workshops/holidays', b)),
  deleteHoliday: (id: string) => call<{ id: string }>(http.delete(`/workshops/holidays/${id}`)),
  setSchedule: (b: { closed_weekdays?: number[]; break_start?: string | null; break_end?: string | null }) =>
    call<Workshop>(http.put('/workshops/profile', b)),
  photos: () => call<WorkshopPhoto[]>(http.get('/workshops/photos')),
  addPhoto: (file: File) => {
    const fd = new FormData();
    fd.append('photo', file);
    return call<WorkshopPhoto>(http.post('/workshops/photos', fd));
  },
  setCoverPhoto: (id: string) => call<{ id: string }>(http.patch(`/workshops/photos/${id}/cover`)),
  deletePhoto: (id: string) => call<{ id: string }>(http.delete(`/workshops/photos/${id}`)),
  setMechanicPhoto: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('photo', file);
    return call<{ id: string; has_photo: boolean }>(http.put(`/workshops/mechanics/${id}/photo`, fd));
  },
  deleteMechanicPhoto: (id: string) => call<{ id: string }>(http.delete(`/workshops/mechanics/${id}/photo`)),
  quotas: (date: string) => call<SlotAvailability[]>(http.get('/workshops/quotas', { params: { date } })),
  setSlotCapacity: (b: { date: string; time_slot: string; max_slot_per_hour: number }) =>
    call<{ current_booked: number; promoted_from_queue: number }>(http.put('/workshops/quotas', b)),
};

export const bookingApi = {
  create: (b: {
    workshop_id: string;
    service_id: string;
    booking_date: string;
    time_slot: string;
    vehicle_plate?: string;
    notes?: string;
    vehicle_id?: string;
    spare_part_ids?: string[];
  }) => call<CreatedBooking>(http.post('/booking', b)),
};

export const emergencyApi = {
  scan: (b: { latitude: number; longitude: number; vehicle_type?: VehicleType }) =>
    call<{ radius_meters: number; workshops: ScanWorkshop[] }>(http.post('/emergency/scan', b)),
  request: (b: {
    latitude: number;
    longitude: number;
    vehicle_type: VehicleType;
    vehicle_plate?: string;
    problem_description: string;
    address_note?: string;
    price_min?: number;
    price_max?: number;
    vehicle_id?: string;
    problem_category?: ProblemCategory;
  }) => call<CreatedEmergency>(http.post('/emergency/request', b)),
  respond: (orderId: string, b: { action: 'ACCEPT' | 'DECLINE'; estimated_price?: number; mechanic_id?: string }) =>
    call<{ status: OrderStatus; rerouted_to?: string | null }>(http.patch(`/emergency/${orderId}/respond`, b)),
  setPrice: (orderId: string, estimated_price: number) =>
    call<{ estimated_price: number }>(http.patch(`/emergency/${orderId}/price`, { estimated_price })),
};

type OrderFilter = Paging & { status?: OrderStatus; type?: OrderType; date?: string };
export const orderApi = {
  mine: (q: OrderFilter = {}) => call<Order[]>(http.get('/orders/me', { params: q })),
  workshop: (q: OrderFilter = {}) => call<Order[]>(http.get('/orders/workshop', { params: q })),
  detail: (id: string) => call<Order>(http.get(`/orders/${id}`)),
  updateStatus: (
    id: string,
    b: { status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'; final_amount?: number; refund_confirmed?: boolean; refund_note?: string; cancel_reason?: string },
  ) => call<{ status: OrderStatus }>(http.patch(`/orders/${id}/status`, b)),
  cancel: (id: string, reason?: string) => call<{ status: OrderStatus }>(http.patch(`/orders/${id}/cancel`, reason ? { reason } : {})),
  reschedule: (id: string, b: { booking_date: string; time_slot: string }) =>
    call<{ status: OrderStatus; booking: { booking_date: string; time_slot: string; queue_number: number; waitlist_position: number | null } }>(
      http.patch(`/orders/${id}/reschedule`, b),
    ),
  history: (id: string) => call<StatusHistoryEntry[]>(http.get(`/orders/${id}/history`)),
  confirmComplete: (id: string) => call<ConfirmOrderCompleteResult>(http.post(`/orders/${id}/confirm-complete`, {})),
};

export const walletApi = {
  get: (q: Paging = {}) => call<WorkshopWallet>(http.get('/workshops/me/wallet', { params: q })),
  updateBankAccount: (b: { bank_name: string; bank_account_number: string; bank_account_holder: string }) =>
    call<BankAccountInfo>(http.put('/workshops/me/bank-account', b)),
  payouts: (q: Paging & { status?: PayoutStatus } = {}) => call<WorkshopPayout[]>(http.get('/workshops/me/payouts', { params: q })),
  requestPayout: (b: { amount: number; note?: string }) =>
    call<WorkshopPayout & { available_balance: number }>(http.post('/workshops/me/payouts', b)),
  proofPath: (id: string) => `/workshops/me/payouts/${id}/proof`,
};

export const paymentApi = {
  get: (orderId: string) => call<PaymentInfo>(http.get(`/payments/${orderId}`)),
  /** The bill per payment method for a workshop price (public). */
  quote: (amount: number) => call<PaymentQuote>(http.get('/payments/quote', { params: { amount } })),
  checkout: (orderId: string, paymentMethod: string) =>
    call<PaymentInfo>(http.post(`/payments/${orderId}/checkout`, { payment_method: paymentMethod })),
  sync: (orderId: string) => call<PaymentInfo>(http.post(`/payments/${orderId}/sync`, {})),
  qrisPath: (orderId: string) => `/payments/${orderId}/qris`,
  proofPath: (orderId: string) => `/payments/${orderId}/proof`,
  upload: (orderId: string, file: File, payer: { payer_reference?: string; payer_name?: string } = {}) => {
    const fd = new FormData();
    fd.append('order_id', orderId);
    if (payer.payer_reference) fd.append('payer_reference', payer.payer_reference);
    if (payer.payer_name) fd.append('payer_name', payer.payer_name);
    fd.append('proof', file);
    return call<PaymentInfo>(http.post('/payments/upload', fd));
  },
  verify: (orderId: string, b: { approve: boolean; reason?: string }) => call<{ status: string }>(http.patch(`/payments/${orderId}/verify`, b)),
};

export const reviewApi = {
  create: (b: { order_id: string; rating: number; comment?: string }) => call<Review>(http.post('/reviews', b)),
};

export const adminApi = {
  workshops: (q: Paging & { status?: WorkshopStatus } = {}) => call<AdminWorkshop[]>(http.get('/admin/workshops', { params: q })),
  setApproval: (id: string, b: { action: 'APPROVE' | 'REJECT' | 'SUSPEND'; reason?: string }) =>
    call<{ status: WorkshopStatus }>(http.patch(`/admin/workshops/${id}/approval`, b)),
  report: (q: { from?: string; to?: string; workshop_id?: string } = {}) =>
    call<TransactionReport>(http.get('/admin/reports/transactions', { params: q })),
  stats: () => call<AdminStats>(http.get('/admin/stats')),
  search: (q: string) => call<AdminSearchResult>(http.get('/admin/search', { params: { q } })),
  auditLogs: (q: Paging & { entity?: string; action?: string; from?: string; to?: string } = {}) =>
    call<AuditLog[]>(http.get('/admin/audit-logs', { params: q })),
  health: () => call<SystemHealth>(http.get('/admin/health')),
  users: (q: Paging & { role?: Role; q?: string; active?: boolean } = {}) =>
    call<AdminUser[]>(http.get('/admin/users', { params: { ...q, active: q.active === undefined ? undefined : String(q.active) } })),
  setUserActive: (id: string, active: boolean, reason?: string) => call<{ id: string; is_active: boolean }>(http.patch(`/admin/users/${id}/active`, { active, reason })),
  createAdmin: (b: { name: string; email: string; phone?: string; password: string }) => call<AdminUser>(http.post('/admin/users/admins', b)),
  verifyUserEmail: (id: string) => call<{ id: string; email_verified: boolean }>(http.patch(`/admin/users/${id}/verify-email`, {})),
  payouts: (q: Paging & { status?: PayoutStatus } = {}) => call<AdminPayoutList>(http.get('/admin/payouts', { params: q })),
  approvePayout: (id: string, b: { note?: string; proof?: File } = {}) => {
    if (b.proof) {
      const fd = new FormData();
      if (b.note) fd.append('note', b.note);
      fd.append('proof', b.proof);
      return call<WorkshopPayout>(http.post(`/admin/payouts/${id}/approve`, fd));
    }
    return call<WorkshopPayout>(http.post(`/admin/payouts/${id}/approve`, b.note ? { note: b.note } : {}));
  },
  rejectPayout: (id: string, reason: string) => call<WorkshopPayout>(http.post(`/admin/payouts/${id}/reject`, { reason })),
  payoutProofPath: (id: string) => `/admin/payouts/${id}/proof`,
};

export const notificationApi = {
  list: (q: Paging & { unread_only?: boolean } = {}) =>
    call<{ items: AppNotification[]; unread: number }>(http.get('/notifications', { params: { ...q, unread_only: q.unread_only ? 'true' : undefined } })),
  markRead: (ids?: string[]) => call<{ marked: number }>(http.patch('/notifications/read', ids ? { ids } : {})),
};

export const vehicleApi = {
  list: () => call<Vehicle[]>(http.get('/vehicles')),
  create: (b: Omit<Vehicle, 'id' | 'created_at' | 'model' | 'year' | 'color' | 'plate'> & Partial<Pick<Vehicle, 'model' | 'year' | 'color' | 'plate'>>) =>
    call<Vehicle>(http.post('/vehicles', b)),
  update: (id: string, b: Partial<Omit<Vehicle, 'id' | 'created_at'>>) => call<Vehicle>(http.patch(`/vehicles/${id}`, b)),
  remove: (id: string) => call<{ id: string }>(http.delete(`/vehicles/${id}`)),
};

export const statsApi = {
  public: () => call<PublicStats>(http.get('/stats/public')),
};

export const sparePartApi = {
  list: (
    q: Paging & {
      search?: string;
      category?: SparePartCategory;
      vehicle_type?: SparePartVehicleType;
      workshop_id?: string;
      available_only?: boolean;
      latitude?: number;
      longitude?: number;
      radius_km?: number;
      sort?: 'distance' | 'price_asc' | 'price_desc' | 'newest';
    } = {},
  ) =>
    call<PublicSparePart[]>(
      http.get('/spare-parts', {
        params: {
          ...q,
          available_only: q.available_only === undefined ? undefined : String(q.available_only),
        },
      }),
    ),
  templates: (q: { search?: string; category?: SparePartCategory; vehicle_type?: SparePartVehicleType } = {}) =>
    call<SparePartTemplate[]>(http.get('/spare-parts/templates', { params: q })),
  createTemplate: (b: { name: string; category: SparePartCategory; vehicle_type: SparePartVehicleType; suggested_price: number; description?: string }) =>
    call<SparePartTemplate>(http.post('/spare-parts/templates', b)),
  deleteTemplate: (id: string) => call<{ id: string; deleted: boolean }>(http.delete(`/spare-parts/templates/${id}`)),
  mine: () => call<SparePart[]>(http.get('/workshops/me/spare-parts')),
  create: (b: { template_id?: string; name?: string; category?: SparePartCategory; vehicle_type?: SparePartVehicleType; price?: number; is_available?: boolean }) =>
    call<SparePart>(http.post('/workshops/me/spare-parts', b)),
  update: (id: string, b: Partial<Pick<SparePart, 'name' | 'category' | 'vehicle_type' | 'price' | 'is_available'>>) =>
    call<SparePart>(http.patch(`/workshops/me/spare-parts/${id}`, b)),
  remove: (id: string) => call<{ id: string; deleted: boolean }>(http.delete(`/workshops/me/spare-parts/${id}`)),
};

/** Place search (OpenStreetMap via the API). Search on submit only: the provider forbids type-ahead. */
export const geocodeApi = {
  search: (q: string, near?: { lat: number; lng: number }) =>
    call<Place[]>(http.get('/geocode/search', { params: { q, limit: 6, ...(near ? { lat: near.lat, lng: near.lng } : {}) } })),
  /** Approximate address of a map point; null when it has none (sea, outside Indonesia). */
  reverse: (p: { lat: number; lng: number }) => call<Place | null>(http.get('/geocode/reverse', { params: { lat: p.lat, lng: p.lng } })),
};

/** Absolute URL for a public image path returned by the API (photos are served by the API, not the web app). */
export const apiAsset = (path: string | null | undefined) => (path ? `${API_URL}${path}` : null);
