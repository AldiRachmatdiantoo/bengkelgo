import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { accountApi, apiAsset, bookingApi, paymentApi, vehicleApi, workshopApi } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import { directionsUrl, type LatLng } from '@/components/map/Maps';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  CalendarDatePicker,
  MechanicList,
  ReviewList,
  ServicePicker,
  SlotPicker,
  addMinutes,
  chipDate,
  dayMonthYear,
  dotTime,
  friendlyDay,
  IllustrationTag,
  monthYear,
  slotRange,
  vehicleLabel,
} from '@/components/workshop/WorkshopComponents';
import { Alert, Icon, Input, StarIcon, TextArea, cx, jumpTo, SkeletonDetail, SkeletonList, SkeletonSlots } from '@/components/ui';
import { BottomBar, CarGlyph, NoteBox, ScreenAction, VehicleCard, WorkshopArt } from '@/components/ui/screen';
import { SPARE_PART_CATEGORY, SPARE_PART_VEHICLE_LABEL, distance, jakartaDate, rupiah, sparePartDummyPhoto, vehicleName } from '@/utils/format';
import { isIdPhone } from '@/utils/formChecks';

/** Straight-line distance in meters (haversine), for "x km dari lokasi Anda". */
function metersBetween(a: LatLng, b: LatLng) {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Unfinished booking choices survive the detour through /login (per tab, cleared after booking). */
type Draft = { serviceId: string; date: string; slot: string; plate: string; notes: string; sparePartIds?: string[] };
const draftKey = (workshopId: string) => `booking-draft:${workshopId}`;
function readDraft(workshopId: string): Partial<Draft> {
  try {
    const d = JSON.parse(sessionStorage.getItem(draftKey(workshopId)) ?? '{}') as Partial<Draft>;
    return d.date && d.date >= jakartaDate(0) ? d : {};
  } catch {
    return {};
  }
}
function writeDraft(workshopId: string, d: Draft | null) {
  try {
    if (d) sessionStorage.setItem(draftKey(workshopId), JSON.stringify(d));
    else sessionStorage.removeItem(draftKey(workshopId));
  } catch {
    // Storage unavailable (private mode): the user just picks again.
  }
}

const secondaryLink =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-surface-low px-3.5 text-sm font-bold text-ink transition hover:border-line-strong hover:bg-surface';

/**
 * Workshop detail & booking page:
 * Desktop uses a two-column layout (step-by-step booking form & reviews on the left, sticky summary card on the right);
 * mobile stacks cleanly with a sticky bottom bar.
 */
export default function WorkshopDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  // GPS is only asked when the user taps "Hitung jarak" (same rule as the search page).
  const geo = useGeolocation();

  const [draft] = useState(() => readDraft(id));
  const paramDate = params.get('date');
  const partParam = params.get('part');
  const vehicleParam = params.get('vehicle');
  const focusVehicle = vehicleParam === 'MOTOR' || vehicleParam === 'MOBIL' ? vehicleParam : null;
  const [showAllServices, setShowAllServices] = useState(false);
  const [serviceId, setServiceId] = useState(draft.serviceId ?? '');
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>(() =>
    Array.from(new Set([...(draft.sparePartIds ?? []), ...(partParam ? [partParam] : [])])),
  );
  const [date, setDate] = useState(draft.date ?? (paramDate && paramDate >= jakartaDate(0) ? paramDate : jakartaDate(1)));
  const [slot, setSlot] = useState(draft.slot ?? '');
  const [plate, setPlate] = useState(draft.plate ?? '');
  const [notes, setNotes] = useState(draft.notes ?? '');
  const [vehicleId, setVehicleId] = useState('');
  // Accounts made with Google have no phone number: asked here once and saved to the account.
  const [phone, setPhone] = useState('');
  const [tried, setTried] = useState(false);
  const needsPhone = user?.role === 'CUSTOMER' && !user.phone;

  const detail = useQuery({ queryKey: ['workshop', id], queryFn: () => workshopApi.detail(id) });
  const slots = useQuery({ queryKey: ['availability', id, date], queryFn: () => workshopApi.availability(id, date), enabled: !!date });
  const reviews = useQuery({ queryKey: ['reviews', id], queryFn: () => workshopApi.reviews(id) });
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: vehicleApi.list, enabled: user?.role === 'CUSTOMER' });
  const nextSlot = useQuery({ queryKey: ['next-slot', id], queryFn: () => workshopApi.nextSlot(id) });

  const book = useMutation({
    mutationFn: async (sparePartIds: string[]) => {
      if (needsPhone) await accountApi.update({ phone: phone.trim() });
      return bookingApi.create({
        workshop_id: id,
        service_id: serviceId,
        booking_date: date,
        time_slot: slot,
        vehicle_plate: plate || undefined,
        notes: notes || undefined,
        vehicle_id: vehicleId || undefined,
        spare_part_ids: sparePartIds.length > 0 ? sparePartIds : undefined,
      });
    },
    onSuccess: (b) => {
      writeDraft(id, null);
      // Pay right away when the slot is confirmed; waiting-list bookings go to their ticket.
      navigate(b.status === 'CONFIRMED' ? `/orders/${b.id}/pay` : `/orders/${b.id}`);
    },
  });

  const service = detail.data?.services.find((s) => s.id === serviceId);
  const activeVehicleFilter = service?.vehicle_type ?? focusVehicle;
  const availableSpareParts = (detail.data?.spare_parts ?? []).filter((p) => p.is_available);
  const matchingSpareParts = availableSpareParts.filter((p) => !activeVehicleFilter || p.vehicle_type === 'BOTH' || p.vehicle_type === activeVehicleFilter);
  const selectedParts = matchingSpareParts.filter((p) => selectedPartIds.includes(p.id));
  const sparePartsTotal = selectedParts.reduce((sum, p) => sum + p.price, 0);
  const totalEstimate = (service?.price ?? 0) + sparePartsTotal;
  // Fees for this price (first method: QRIS); the final bill is shown again, per method, before paying.
  const estimate = useQuery({
    queryKey: ['payment-quote', totalEstimate],
    queryFn: () => paymentApi.quote(totalEstimate),
    enabled: totalEstimate > 0,
    staleTime: 5 * 60_000,
  });
  const fees = totalEstimate > 0 ? estimate.data?.methods[0] : undefined;

  if (detail.isLoading) return <SkeletonDetail />;
  if (detail.error || !detail.data) return <Alert tone="danger">{errorMessage(detail.error)}</Alert>;
  const w = detail.data;
  const matchingServices = focusVehicle ? w.services.filter((s) => s.vehicle_type === focusVehicle) : w.services;
  const shownServices = focusVehicle && !showAllServices && matchingServices.length > 0 ? matchingServices : w.services;
  const hasOtherServices = !!focusVehicle && matchingServices.length > 0 && matchingServices.length < w.services.length;
  // Saved vehicles of the matching type (the API rejects a motorbike for a car service).
  const myVehicles = (vehicles.data ?? []).filter((v) => !activeVehicleFilter || v.vehicle_type === activeVehicleFilter);
  const vehicle = myVehicles.find((v) => v.id === vehicleId);
  const chosenSlot = slots.data?.find((s) => s.time_slot === slot);
  const wrongRole = !!user && user.role !== 'CUSTOMER';

  const backTo = focusVehicle ? `/servis/${focusVehicle.toLowerCase()}?mode=booking` : '/workshops';
  const backLabel = focusVehicle === 'MOTOR' ? 'Kembali ke servis motor' : focusVehicle === 'MOBIL' ? 'Kembali ke servis mobil' : 'Kembali ke daftar bengkel';

  const changeDate = (d: string) => {
    setDate(d);
    setSlot('');
  };
  const changeService = (sid: string) => {
    setServiceId(sid);
    const next = w.services.find((s) => s.id === sid);
    if (vehicle && next && vehicle.vehicle_type !== next.vehicle_type) setVehicleId('');
    if (next) {
      setSelectedPartIds((prev) =>
        prev.filter((pid) => {
          const part = availableSpareParts.find((p) => p.id === pid);
          return !part || part.vehicle_type === 'BOTH' || part.vehicle_type === next.vehicle_type;
        }),
      );
    }
  };
  const togglePart = (partId: string) => {
    setSelectedPartIds((prev) => (prev.includes(partId) ? prev.filter((x) => x !== partId) : [...prev, partId]));
  };
  const scrollToSection = (targetId: string) => {
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!serviceId) return jumpTo('booking-service');
    if (!slot) return jumpTo('booking-slot');
    const chosenPartIds = selectedParts.map((p) => p.id);
    // Login is requested only at confirmation; afterwards the user returns here.
    if (!user) {
      writeDraft(id, { serviceId, date, slot, plate, notes, sparePartIds: chosenPartIds });
      return navigate('/login', { state: { from: location.pathname } });
    }
    if (user.role === 'CUSTOMER' && user.email_verified === false) {
      writeDraft(id, { serviceId, date, slot, plate, notes, sparePartIds: chosenPartIds });
      return navigate('/verifikasi-email', { state: { from: location.pathname } });
    }
    if (needsPhone && !isIdPhone(phone)) return jumpTo('booking-phone');
    book.mutate(chosenPartIds);
  };

  const serviceErr = tried && !serviceId;
  const slotErr = tried && !slot;
  const phoneErr = tried && needsPhone && !isIdPhone(phone)
    ? phone.trim() ? 'Nomor WhatsApp belum benar (mis. 0812…).' : 'Masukkan nomor WhatsApp Anda.'
    : undefined;

  const vehicleSummary = vehicle
    ? `${vehicleName(vehicle)}${vehicle.plate ? ` · ${vehicle.plate}` : ''}`
    : plate.trim()
      ? `Plat ${plate.trim()}`
      : null;

  return (
    <div className="mx-auto w-full">
      {geo.dialog}

      {/* Breadcrumb + Back link */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link to={backTo} className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-2 transition hover:text-primary">
          <Icon name="arrow_back" className="text-[1rem]" /> {backLabel}
        </Link>
        <div className="hidden items-center gap-2 text-xs text-ink-3 sm:flex">
          <span>Bengkel</span>
          <Icon name="chevron_right" className="text-[0.875rem]" />
          <span className="font-semibold text-ink">Detail booking</span>
          <Icon name="chevron_right" className="text-[0.875rem]" />
          <span>Pembayaran</span>
        </div>
      </div>

      {/* Hero Workshop Banner */}
      <section className="overflow-hidden rounded-2xl border border-line bg-card" aria-label={`Bengkel ${w.name}`}>
        <div className="relative">
          {w.photos?.length ? <PhotoGallery photos={w.photos} name={w.name} /> : <WorkshopArt className="block h-36 w-full sm:h-48" />}
          {/* Frosted status & SOS badges over media */}
          <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-canvas/75 px-3 py-1 text-xs font-semibold text-ink backdrop-blur-md">
              <span className={cx('h-1.5 w-1.5 rounded-full', w.is_open ? 'bg-primary' : 'bg-ink-3')} />
              {w.is_open ? `Buka ${w.open_time.slice(0, 5)}–${w.close_time.slice(0, 5)}` : 'Sedang tutup'}
            </span>
            {w.accepts_emergency && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emergency/40 bg-canvas/80 px-3 py-1 text-xs font-bold text-emergency-ink backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-emergency" />
                Siaga SOS
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-bold break-words text-ink sm:text-2xl">{w.name}</h1>
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-low px-2.5 py-0.5 text-xs font-bold text-ink"
                aria-label={w.avg_rating > 0 ? `Rating ${w.avg_rating.toFixed(1)} dari 5, ${w.total_reviews} ulasan` : 'Belum ada rating'}
              >
                <StarIcon className="h-3.5 w-3.5 text-star" />
                {w.avg_rating > 0 ? `${w.avg_rating.toFixed(1).replace('.', ',')} (${w.total_reviews} ulasan)` : 'Baru'}
              </span>
            </div>

            <p className="mt-1.5 text-sm text-ink-2">{w.address}</p>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1 text-ink-2">
                <Icon name="directions_car" className="text-[0.95rem] text-primary" />
                {w.vehicle_types.map(vehicleLabel).join(' & ')}
              </span>
              <span className="inline-flex items-center gap-1 text-ink-2">
                <Icon name="qr_code_2" className="text-[0.95rem] text-primary" />
                Bayar QRIS, transfer VA, atau DANA
              </span>
              {geo.position ? (
                <span className="inline-flex items-center gap-1 font-bold text-primary" data-testid="workshop-distance">
                  <Icon name="near_me" className="text-[0.9rem]" />
                  {distance(metersBetween(geo.position, { lat: w.latitude, lng: w.longitude }))} dari lokasi Anda
                </span>
              ) : (
                <button
                  type="button"
                  onClick={geo.locate}
                  disabled={geo.locating}
                  className="inline-flex items-center gap-1 font-bold text-primary hover:underline disabled:opacity-60"
                >
                  <Icon name="my_location" className="text-[0.9rem]" />
                  {geo.locating ? 'Mencari lokasi…' : 'Hitung jarak dari lokasi saya'}
                </button>
              )}
            </div>
            {geo.error && <p className="mt-1.5 text-xs text-warning-ink">{geo.error.replace(' Pilih lokasi di peta.', '')}</p>}
          </div>

          <div className="flex shrink-0 gap-2.5">
            <a href={directionsUrl({ lat: w.latitude, lng: w.longitude })} target="_blank" rel="noreferrer" className={cx(secondaryLink, 'flex-1 lg:flex-none')}>
              <Icon name="near_me" className="text-primary" /> Rute
            </a>
            <a href={`tel:${w.phone}`} className={cx(secondaryLink, 'flex-1 lg:flex-none')}>
              <Icon name="call" className="text-primary" /> Telepon
            </a>
          </div>
        </div>
      </section>

      {/* Main 2-column booking layout */}
      <form onSubmit={submit} className="mt-7 grid gap-7 lg:grid-cols-12 lg:items-start">
        {/* Left Column (7-8 cols): Step-by-step booking form + mechanics & reviews */}
        <div className="flex flex-col gap-6 lg:col-span-7 xl:col-span-8">
          {nextSlot.data && (
            <button
              type="button"
              onClick={() => {
                setDate(nextSlot.data!.booking_date);
                setSlot(nextSlot.data!.time_slot);
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-left transition hover:bg-primary/15"
              data-testid="next-slot"
            >
              <Icon name="bolt" filled className="text-[1.25rem] text-primary" />
              <span className="min-w-0 flex-1 text-sm text-ink-2">
                Slot terdekat tersedia: <b className="text-ink">{friendlyDay(nextSlot.data.booking_date)}, {dotTime(nextSlot.data.time_slot)} WIB</b>
              </span>
              <span className="shrink-0 rounded-lg bg-primary px-3 py-1 text-xs font-bold text-on-primary">Pilih cepat</span>
            </button>
          )}

          {/* Step 1: Service Category */}
          <section
            id="booking-service"
            className={cx(
              'scroll-mt-24 rounded-2xl border bg-card p-5 transition sm:p-6',
              serviceErr ? 'border-error ring-1 ring-error/40' : 'border-line',
            )}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold', serviceErr ? 'bg-error/15 text-error-ink' : 'bg-primary/15 text-primary')}>1</span>
                <div>
                  <h2 className="text-subtitle font-bold text-ink">Pilih kategori servis</h2>
                  <p className="text-xs text-ink-3">Harga estimasi dan durasi pengerjaan tampil di setiap paket.</p>
                </div>
              </div>
              {hasOtherServices && (
                <button type="button" onClick={() => setShowAllServices((v) => !v)} className="text-xs font-bold text-primary hover:underline">
                  {showAllServices ? `Khusus ${vehicleLabel(focusVehicle!)}` : `Lihat semua (${w.services.length})`}
                </button>
              )}
            </div>
            <ServicePicker services={shownServices} value={serviceId} onChange={changeService} />
            {serviceErr && (
              <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-error-ink">
                <Icon name="error_outline" className="text-[1rem]" /> Pilih kategori servis terlebih dahulu.
              </p>
            )}
          </section>

          {/* Optional Add-on: Spare Parts */}
          {matchingSpareParts.length > 0 && (
            <section id="booking-spare-parts" className="scroll-mt-24 rounded-2xl border border-line bg-card p-5 sm:p-6" data-testid="booking-spare-parts">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                    <Icon name="inventory_2" className="text-[1rem]" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-subtitle font-bold text-ink">Tambah spare part sekalian pasang</h2>
                      <span className="rounded-full border border-line bg-surface-low px-2 py-0.5 text-[0.6875rem] font-semibold text-ink-2">Opsional</span>
                    </div>
                    <p className="text-xs text-ink-3">Langsung dipasang mekanik saat jadwal servis Anda. Tanpa ongkir.</p>
                  </div>
                </div>
                {selectedParts.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary tabular-nums">
                    {selectedParts.length} dipilih · +{rupiah(sparePartsTotal)}
                  </span>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {matchingSpareParts.map((part) => {
                  const checked = selectedPartIds.includes(part.id);
                  const cat = SPARE_PART_CATEGORY[part.category] ?? SPARE_PART_CATEGORY.LAINNYA;
                  const fromCatalog = partParam === part.id;
                  return (
                    <button
                      key={part.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => togglePart(part.id)}
                      data-testid="addon-spare-part"
                      data-part-id={part.id}
                      className={cx(
                        'group flex items-start gap-3 rounded-xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                        checked
                          ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                          : 'border-line bg-surface-low/60 hover:border-line-strong hover:bg-surface',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cx(
                          'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition',
                          checked ? 'border-primary bg-primary text-on-primary' : 'border-line-strong bg-card text-transparent group-hover:border-primary/60',
                        )}
                      >
                        <Icon name="check" className="text-[0.9rem]" />
                      </span>
                      <img
                        src={sparePartDummyPhoto(part.category)}
                        alt={part.name}
                        loading="lazy"
                        decoding="async"
                        className="h-12 w-12 shrink-0 rounded-lg border border-line object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-[0.6875rem] font-semibold text-ink-2">
                            <Icon name={cat.icon} className="text-[0.8rem] text-primary" />
                            {cat.label}
                          </span>
                          <span className="text-[0.6875rem] text-ink-3">{SPARE_PART_VEHICLE_LABEL[part.vehicle_type]}</span>
                          {fromCatalog && checked && (
                            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-primary">Dari katalog</span>
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-sm font-bold text-ink">{part.name}</p>
                        <p className="mt-1 text-sm font-bold tabular-nums text-primary">+{rupiah(part.price)}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Step 2: Schedule (Date + Time Slot) */}
          <section
            id="booking-slot"
            className={cx(
              'scroll-mt-24 rounded-2xl border bg-card p-5 transition sm:p-6',
              slotErr ? 'border-error ring-1 ring-error/40' : 'border-line',
            )}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold', slotErr ? 'bg-error/15 text-error-ink' : 'bg-primary/15 text-primary')}>2</span>
                <div>
                  <h2 className="text-subtitle font-bold text-ink">Jadwal kunjungan</h2>
                  <p className="text-xs text-ink-3">{friendlyDay(date)}, {dayMonthYear(date)}</p>
                </div>
              </div>
              <span className="rounded-md bg-surface px-2.5 py-1 text-xs font-semibold text-ink-2">{monthYear(date)}</span>
            </div>

            <div className="grid gap-5 md:grid-cols-[17.5rem_1fr] md:items-start">
              <CalendarDatePicker
                value={date}
                onChange={changeDate}
                minDate={jakartaDate(0)}
                maxDate={jakartaDate(30)}
                closedWeekdays={w.closed_weekdays ?? []}
              />

              <div className="min-w-0">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-ink-2">Pilih jam kedatangan (WIB)</p>
                  <span className="text-xs text-ink-3">{dayMonthYear(date)}</span>
                </div>
                {slots.isLoading ? (
                  <SkeletonSlots />
                ) : slots.error ? (
                  <Alert tone="danger">{errorMessage(slots.error)}</Alert>
                ) : (
                  <SlotPicker slots={slots.data ?? []} value={slot} onChange={setSlot} durationMinutes={service?.duration_minutes} />
                )}
              </div>
            </div>

            {slotErr && (
              <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-error-ink">
                <Icon name="error_outline" className="text-[1rem]" /> Pilih jam kunjungan terlebih dahulu.
              </p>
            )}

            {chosenSlot && (
              <NoteBox
                className="mt-4"
                tone={chosenSlot.remaining === 0 ? 'warning' : 'success'}
                title={chosenSlot.remaining === 0 ? 'Jam ini penuh' : `Datang pukul ${slotRange(chosenSlot.time_slot).replaceAll(':', '.')} WIB`}
              >
                {chosenSlot.remaining === 0 ? (
                  <>Anda masuk daftar tunggu ({chosenSlot.waitlisted} orang di depan) dan otomatis terkonfirmasi bila ada tempat kosong.</>
                ) : (
                  <>
                    Sebutkan nomor pesanan ke bengkel saat tiba.
                    {service && <> Perkiraan selesai pukul {dotTime(addMinutes(chosenSlot.time_slot, service.duration_minutes))} WIB.</>}
                  </>
                )}
              </NoteBox>
            )}
          </section>

          {/* Step 3: Vehicle, Notes & Phone (if needed) */}
          <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">3</span>
              <div>
                <h2 className="text-subtitle font-bold text-ink">Data kendaraan & keluhan</h2>
                <p className="text-xs text-ink-3">Bantu mekanik menyiapkan peralatan sebelum Anda tiba.</p>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {myVehicles.length > 0 && (
                <div className="relative">
                  <VehicleCard
                    name={vehicle ? vehicleName(vehicle) : 'Isi plat nomor sendiri'}
                    plate={vehicle ? vehicle.plate || vehicleLabel(vehicle.vehicle_type) : `${myVehicles.length} kendaraan tersimpan`}
                    icon={vehicle?.vehicle_type === 'MOTOR' ? <Icon name="two_wheeler" className="text-[1.625rem]" /> : <CarGlyph />}
                    action={<span className="text-sm font-bold text-primary">{vehicle ? 'Ubah' : 'Pilih'}</span>}
                  />
                  <select
                    aria-label="Kendaraan tersimpan"
                    value={vehicleId}
                    data-testid="booking-vehicle"
                    onChange={(e) => {
                      const v = myVehicles.find((x) => x.id === e.target.value);
                      setVehicleId(e.target.value);
                      if (v?.plate) setPlate(v.plate);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-[0.8125rem] opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <option value="">Isi plat nomor sendiri</option>
                    {myVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {vehicleName(v)}
                        {v.plate ? ` (${v.plate})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!vehicle && (
                <Input
                  label="Plat nomor (opsional)"
                  icon="pin"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value.toUpperCase())}
                  placeholder="B 1234 XYZ"
                  maxLength={15}
                />
              )}

              {needsPhone && (
                <Input
                  id="booking-phone"
                  label="Nomor WhatsApp Anda"
                  icon="call"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  hint="Akun Google tidak menyertakan nomor telepon. Nomor ini disimpan di akun Anda agar bengkel bisa menghubungi Anda."
                  error={phoneErr}
                  data-testid="booking-phone"
                />
              )}

              <TextArea
                label="Keluhan kendaraan (opsional)"
                aria-label="Keluhan kendaraan (opsional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={300}
                placeholder="Contoh: tarikan berat dan terdengar bunyi decit."
                hint={`Opsional, maksimal 300 karakter (${notes.length}/300). Bengkel membacanya sebelum servis.`}
              />
            </div>
          </section>

          {/* Mobile-only alerts above the mobile BottomBar */}
          {!isDesktop && (
            <div className="flex flex-col gap-3">
              {wrongRole && <Alert tone="warning">Booking hanya untuk akun pelanggan. Silakan masuk dengan akun customer.</Alert>}
              {book.error && <Alert tone="danger">{errorMessage(book.error)}</Alert>}
              <p className="text-xs text-ink-2">
                {user
                  ? 'Bayar setelah booking dikonfirmasi. Rincian tagihan tampil sebelum Anda membayar.'
                  : 'Anda diminta masuk dulu, lalu kembali ke halaman ini dengan pilihan yang sama.'}
              </p>
            </div>
          )}

          {/* Trust sections: Mechanics & Reviews */}
          <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
            <h2 className="mb-4 text-subtitle font-bold text-ink">Tim mekanik</h2>
            <MechanicList mechanics={w.mechanics} />
          </section>

          <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
            <h2 className="mb-4 text-subtitle font-bold text-ink">Ulasan pelanggan ({w.total_reviews})</h2>
            {reviews.data ? <ReviewList reviews={reviews.data} /> : <SkeletonList rows={3} />}
          </section>
        </div>

        {/* Right Column (Desktop Sticky Summary Card — Airbnb / Fresha / Otoklix pattern) */}
        {isDesktop && (
          <aside className="sticky top-24 lg:col-span-5 xl:col-span-4">
            <div className="rounded-2xl border border-line bg-card p-6 shadow-[0_20px_40px_-24px_rgb(0_0_0/0.85)]">
              <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">Ringkasan booking</p>
                  <h2 className="mt-1 truncate text-base font-bold text-ink">{w.name}</h2>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-surface px-2 py-1 text-xs font-bold text-ink">
                  <StarIcon className="h-3.5 w-3.5 text-star" />
                  {w.avg_rating > 0 ? w.avg_rating.toFixed(1).replace('.', ',') : 'Baru'}
                </span>
              </div>

              {/* Selected details */}
              <dl className="divide-y divide-line/70 text-sm">
                <div className="flex items-start justify-between gap-3 py-3.5">
                  <dt className="text-xs text-ink-3">Layanan</dt>
                  <dd className="text-right">
                    {service ? (
                      <>
                        <span className="block font-bold text-ink">{service.name}</span>
                        <span className="block text-xs text-ink-3">±{service.duration_minutes} menit</span>
                      </>
                    ) : (
                      <button type="button" onClick={() => scrollToSection('booking-service')} className="text-xs font-semibold text-primary hover:underline">
                        Pilih layanan
                      </button>
                    )}
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-3 py-3.5">
                  <dt className="text-xs text-ink-3">Jadwal</dt>
                  <dd className="text-right">
                    {slot ? (
                      <>
                        <span className="block font-bold text-ink">{friendlyDay(date)}, {chipDate(date)}</span>
                        <span className="block text-xs text-ink-2 tabular-nums">
                          {slotRange(slot).replaceAll(':', '.')} WIB
                          {chosenSlot?.remaining === 0 && <span className="ml-1.5 text-warning-ink">(Daftar tunggu)</span>}
                        </span>
                      </>
                    ) : (
                      <button type="button" onClick={() => scrollToSection('booking-slot')} className="text-xs font-semibold text-primary hover:underline">
                        Pilih jam kunjungan
                      </button>
                    )}
                  </dd>
                </div>

                {vehicleSummary && (
                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <dt className="text-xs text-ink-3">Kendaraan</dt>
                    <dd className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink">
                      <Icon name={activeVehicleFilter === 'MOTOR' ? 'two_wheeler' : 'directions_car'} className="text-[0.9rem] text-primary" />
                      {vehicleSummary}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Transparent price breakdown */}
              <div className="mt-2 space-y-2 rounded-xl bg-surface-low p-4 text-sm">
                <div className="flex items-center justify-between gap-2 text-ink-2">
                  <span>Estimasi servis</span>
                  <span className="tabular-nums font-medium text-ink">{service ? rupiah(service.price) : 'Rp0'}</span>
                </div>
                {selectedParts.length > 0 && (
                  <div className="space-y-1.5 border-t border-dashed border-line/80 pt-2" data-testid="summary-spare-parts">
                    <p className="text-[0.6875rem] font-bold tracking-wide text-ink-3 uppercase">Add-on spare part ({selectedParts.length})</p>
                    {selectedParts.map((part) => (
                      <div key={part.id} className="flex items-start justify-between gap-2 text-xs text-ink-2">
                        <span className="min-w-0 truncate">+ {part.name}</span>
                        <span className="shrink-0 tabular-nums font-medium text-ink">{rupiah(part.price)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {fees && (
                  <>
                    <div className="flex items-center justify-between gap-2 text-ink-2">
                      <span>Jasa admin</span>
                      <span className="font-medium text-ink tabular-nums">{rupiah(fees.admin_fee)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-ink-2">
                      <span>Jasa DOKU ({fees.label})</span>
                      <span className="font-medium text-ink tabular-nums">{rupiah(fees.gateway_fee)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-baseline justify-between border-t border-line pt-2.5">
                  <span className="font-bold text-ink">Total estimasi</span>
                  <span className="text-xl font-bold tabular-nums text-ink" data-testid="summary-total">
                    {rupiah(fees?.total ?? totalEstimate)}
                  </span>
                </div>
                {fees && <p className="text-xs text-ink-3">Jasa DOKU mengikuti metode bayar yang Anda pilih nanti.</p>}
              </div>

              {/* Validation & errors */}
              {(wrongRole || book.error) && (
                <div className="mt-4 flex flex-col gap-2.5">
                  {wrongRole && <Alert tone="warning">Booking hanya untuk akun pelanggan.</Alert>}
                  {book.error && <Alert tone="danger">{errorMessage(book.error)}</Alert>}
                </div>
              )}

              {/* Primary CTA */}
              <div className="mt-4">
                <ScreenAction type="submit" disabled={wrongRole} loading={book.isPending} data-testid="booking-submit" className="w-full justify-center">
                  {user ? 'Konfirmasi & Booking →' : 'Masuk & Booking →'}
                </ScreenAction>
              </div>

              {/* Trust & policy micro-copy */}
              <ul className="mt-4 space-y-2 border-t border-line pt-4 text-xs text-ink-3">
                <li className="flex items-start gap-2">
                  <Icon name="verified" className="mt-px shrink-0 text-[0.95rem] text-primary" />
                  <span>Slot jam langsung dikunci, tidak bentrok dengan pelanggan lain.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="qr_code_2" className="mt-px shrink-0 text-[0.95rem] text-primary" />
                  <span>Dana ditahan dulu dan baru diteruskan ke bengkel setelah Anda konfirmasi servis selesai.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="event_available" className="mt-px shrink-0 text-[0.95rem] text-primary" />
                  <span>Gratis pembatalan sebelum pesanan mulai dikerjakan.</span>
                </li>
              </ul>
            </div>
          </aside>
        )}

        {/* Mobile Sticky Bottom Bar */}
        {!isDesktop && (
          <BottomBar
            caption={selectedParts.length > 0 ? `Estimasi biaya (+${selectedParts.length} spare part)` : fees ? 'Estimasi total bayar' : 'Estimasi biaya'}
            amount={rupiah(fees?.total ?? totalEstimate)}
          >
            <ScreenAction type="submit" disabled={wrongRole} loading={book.isPending} data-testid="booking-submit">
              Booking →
            </ScreenAction>
          </BottomBar>
        )}
      </form>
    </div>
  );
}

/** Workshop photos: the cover across the card, and small thumbnails to switch when there are more. */
function PhotoGallery({ photos, name }: { photos: { id: string; url: string; is_cover: boolean; is_illustration?: boolean }[]; name: string }) {
  const [active, setActive] = useState(0);
  const current = photos[Math.min(active, photos.length - 1)];
  return (
    <div data-testid="workshop-photos">
      <div className="relative aspect-[16/7] w-full overflow-hidden bg-art sm:aspect-[21/8]">
        <img src={apiAsset(current.url)!} alt={current.is_illustration ? 'Foto ilustrasi bengkel' : `Foto ${name}`} decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card/70 to-transparent" />
        {current.is_illustration && <IllustrationTag className="bottom-3 left-3 text-[0.6875rem]" />}
        {photos.length > 1 && (
          <span className="absolute right-3 bottom-3 rounded-full bg-black/65 px-2.5 py-1 text-[0.6875rem] font-bold text-white backdrop-blur-sm">
            {active + 1}/{photos.length}
          </span>
        )}
      </div>
      {photos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-5 pt-3 sm:px-6">
          {photos.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`Lihat foto ${i + 1}`}
              aria-pressed={i === active}
              className={cx('h-12 w-16 shrink-0 overflow-hidden rounded-lg ring-2 transition', i === active ? 'ring-primary' : 'ring-transparent opacity-70 hover:opacity-100')}
            >
              <img src={apiAsset(`${p.url}?size=sm`)!} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
