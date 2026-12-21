import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { workshopApi } from '@/services/api/endpoints';
import type { VehicleType, Workshop } from '@/services/api/types';
import { useGeolocation } from '@/hooks/useGeolocation';
import { DEFAULT_CENTER, PointsMap } from '@/components/map/Maps';
import { PlaceSearch } from '@/components/map/PlaceSearch';
import { useReverseAddress } from '@/components/map/AddressHint';
import { WorkshopResultsGrid, regionOf } from '@/components/workshop/WorkshopComponents';
import { SosVehicleModal } from '@/components/layout/SosVehicleModal';
import { OptionCard, ScreenSection } from '@/components/ui/screen';
import { Alert, Button, Icon, Input, SectionHeading, cx } from '@/components/ui';
import { distance, jakartaDate } from '@/utils/format';

type Tab = 'booking' | 'sos' | 'cari';
type SortMode = 'distance' | 'recommended' | 'rating';

const VEHICLES: { value: VehicleType; label: string; icon: string }[] = [
  { value: 'MOTOR', label: 'Motor', icon: 'two_wheeler' },
  { value: 'MOBIL', label: 'Mobil', icon: 'directions_car' },
];

const BOOKING_SLOTS = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00'];

const PROBLEMS = [
  { icon: 'battery_alert', label: 'Aki Mati / Jumper', hint: 'Jumper darurat / ganti', text: 'Aki mati, kendaraan tidak bisa distarter.' },
  { icon: 'tire_repair', label: 'Ban Bocor / Pecah', hint: 'Tambal / ban cadangan', text: 'Ban bocor, kendaraan tidak bisa jalan.' },
  { icon: 'warning', label: 'Mesin Mogok / Overheat', hint: 'Diagnosa darurat mesin', text: 'Mesin mati mendadak / overheat di jalan.' },
  { icon: 'local_gas_station', label: 'Kehabisan Bensin', hint: 'Antar bahan bakar', text: 'Kehabisan bahan bakar di jalan.' },
];

const isTab = (t: string | null): t is Tab => t === 'booking' || t === 'sos' || t === 'cari';

/**
 * Workshop discovery & scheduled booking page:
 * - GPS-first location priority bar at the very top (before text search).
 * - Distinct UX for `tab=booking` (date + time_slot quota filter, booking-focused)
 *   vs `tab=cari` (map-first exploration, open-now & SOS filters, sort options).
 */
export default function WorkshopSearchPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const tabParam = params.get('tab');
  const tab: Tab = isTab(tabParam) ? tabParam : 'booking';

  const vParam = params.get('vehicle');
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [vehicle, setVehicle] = useState<VehicleType | ''>(vParam === 'MOTOR' || vParam === 'MOBIL' ? vParam : '');
  const [radiusKm, setRadiusKm] = useState(10);
  const [problem, setProblem] = useState(PROBLEMS[0].text);
  const [sosModalOpen, setSosModalOpen] = useState(false);

  // Booking-specific schedule filters
  const today = jakartaDate(0);
  const tomorrow = jakartaDate(1);
  const dayAfter = jakartaDate(2);
  const [bookingDate, setBookingDate] = useState(tomorrow);
  const [timeSlot, setTimeSlot] = useState('');

  // Explore ("Cari bengkel") specific filters
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [onlySos, setOnlySos] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('distance');

  const geo = useGeolocation();
  const [placeLabel, setPlaceLabel] = useState<string | null>(null);
  const gpsAddress = useReverseAddress(placeLabel ? null : geo.position);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Whenever GPS is acquired, automatically prioritize nearest sort.
  useEffect(() => {
    if (geo.position) setSortMode('distance');
  }, [geo.position]);

  const effectiveSort: SortMode = geo.position ? sortMode : 'rating';

  const filters = useMemo(
    () => ({
      search: query || undefined,
      vehicle_type: vehicle || undefined,
      sort: tab === 'cari' ? effectiveSort : geo.position ? ('distance' as const) : ('rating' as const),
      limit: 100,
      ...(geo.position ? { latitude: geo.position.lat, longitude: geo.position.lng, radius_km: radiusKm } : {}),
      ...(tab === 'booking' && timeSlot ? { date: bookingDate, time_slot: timeSlot } : {}),
    }),
    [query, vehicle, tab, effectiveSort, geo.position, radiusKm, bookingDate, timeSlot],
  );

  const { data, isLoading, error } = useQuery({
    queryKey: ['workshops', filters],
    queryFn: () => workshopApi.list(filters),
    enabled: tab !== 'sos',
  });

  const list = useMemo(() => {
    const raw = data ?? [];
    if (tab !== 'cari') return raw;
    return raw.filter((w) => {
      if (onlyOpen && !w.is_open) return false;
      if (onlySos && !w.accepts_emergency) return false;
      return true;
    });
  }, [data, tab, onlyOpen, onlySos]);

  if (tab === 'sos') {
    return (
      <div className="flex flex-col gap-6">
        {geo.dialog}
        <div>
          <h1 className="text-display text-ink">Bantuan darurat</h1>
          <p className="mt-1.5 max-w-xl text-subtitle text-ink-2">
            Kendaraan mogok di jalan? Kirim lokasi agar bengkel terdekat dalam radius 5 km segera merespons.
          </p>
        </div>
        <div className="flex max-w-2xl flex-col gap-5">
          <div className="flex items-start gap-3 rounded-lg border border-emergency/40 bg-emergency-soft px-4 py-3.5">
            <Icon name="my_location" className="mt-px text-emergency-ink" />
            <div className="min-w-0 flex-1">
              <p className="text-subtitle font-bold text-emergency-ink">Lokasi Anda (radius 5 km)</p>
              <p className="mt-0.5 text-sm text-ink-2">
                {geo.position ? `${geo.position.lat.toFixed(5)}, ${geo.position.lng.toFixed(5)}` : (geo.error ?? 'Lokasi belum terdeteksi')}. Bengkel aktif di sekitar titik ini
                dihubungi otomatis.
              </p>
            </div>
            <button
              type="button"
              onClick={geo.locate}
              disabled={geo.locating}
              className="min-h-11 shrink-0 rounded-md px-2 text-sm font-bold text-emergency-ink hover:underline disabled:opacity-60"
            >
              {geo.locating ? 'Mencari…' : geo.position ? 'Perbarui' : 'Deteksi'}
            </button>
          </div>
          <ScreenSection title="Masalah kendaraan" className="mt-0">
            <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Masalah kendaraan">
              {PROBLEMS.map((p) => (
                <OptionCard key={p.label} checked={problem === p.text} onSelect={() => setProblem(p.text)} title={p.label} description={p.hint} />
              ))}
            </div>
          </ScreenSection>
          <Button
            variant="danger"
            size="lg"
            icon="e911_emergency"
            onClick={() => {
              if (vehicle) {
                navigate(`/emergency?vehicle=${vehicle}`, {
                  state: { position: geo.position, problem, vehicle, fromChoice: true },
                });
              } else {
                setSosModalOpen(true);
              }
            }}
          >
            Lanjut kirim bantuan darurat
          </Button>
        </div>
        <SosVehicleModal
          open={sosModalOpen}
          onClose={() => setSosModalOpen(false)}
          extraState={{ position: geo.position, problem }}
        />
      </div>
    );
  }

  const isBooking = tab === 'booking';
  const activeLocationText = placeLabel ?? (gpsAddress.data ? `${gpsAddress.data.name} (GPS)` : 'Lokasi GPS Anda aktif');

  return (
    <div className="flex flex-col gap-7">
      {geo.dialog}

      {/* Page Header — distinct per mode */}
      <section id="booking" className="scroll-mt-28">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 font-label text-[0.6875rem] font-bold tracking-[0.04em] text-primary uppercase">
          <Icon name={isBooking ? 'calendar_month' : 'explore'} className="text-[0.875rem]" />
          {isBooking ? 'Booking Servis Terjadwal' : 'Eksplorasi & Peta Bengkel'}
        </span>
        <h1 className="mt-2.5 text-display text-ink">{isBooking ? 'Booking servis tanpa antre' : 'Cari bengkel terdekat'}</h1>
        <p className="mt-1.5 max-w-2xl text-subtitle text-ink-2">
          {isBooking
            ? 'Aktifkan GPS dulu agar bengkel terdekat tampil paling atas, lalu pilih jadwal servis untuk melihat bengkel yang masih punya kuota.'
            : 'Prioritaskan lokasi GPS Anda untuk menjelajahi peta bengkel sekitar, cek yang sedang buka atau siaga SOS, dan bandingkan rating.'}
        </p>

        {/* STEP 1 (PRIMARY): GPS-First Location Priority Card */}
        <div
          data-testid="gps-priority-bar"
          className={cx(
            'mt-5 rounded-2xl border p-4 transition sm:p-5',
            geo.position ? 'border-primary/45 bg-primary/8' : 'border-primary/30 bg-gradient-to-br from-card via-card to-primary/10',
          )}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <span
                className={cx(
                  'grid h-11 w-11 shrink-0 place-items-center rounded-xl border',
                  geo.position ? 'border-primary/40 bg-primary text-on-primary' : 'border-primary/30 bg-primary/15 text-primary',
                )}
              >
                <Icon name="my_location" className="text-[1.35rem]" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-ink">
                    {geo.position ? 'Prioritas lokasi terdekat aktif' : 'Langkah 1: Mulai dari lokasi GPS Anda'}
                  </p>
                  {geo.position && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[0.6875rem] font-bold text-success">
                      <span className="h-1.5 w-1.5 rounded-full bg-success" /> Aktif
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-ink-2 sm:text-sm" data-testid="search-around">
                  {geo.position ? (
                    <>
                      Menampilkan bengkel di sekitar <b className="text-ink">{activeLocationText}</b> dalam radius {radiusKm} km.
                    </>
                  ) : (
                    'Aktifkan GPS agar bengkel terdekat dari posisi Anda langsung muncul paling atas sebelum mencari yang lain.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
              <Button
                variant={geo.position ? 'secondary' : 'primary'}
                icon="my_location"
                loading={geo.locating}
                onClick={() => {
                  setPlaceLabel(null);
                  void geo.locate();
                }}
                data-testid="gps-primary-btn"
              >
                {geo.position ? 'Perbarui GPS' : 'Gunakan GPS Saya'}
              </Button>

              {geo.position && (
                <>
                  <select
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="h-11 rounded-xl border border-line bg-card px-3 text-xs font-bold text-ink focus:border-primary focus:outline-none"
                    aria-label="Radius pencarian"
                  >
                    {[2, 5, 10, 20, 50].map((r) => (
                      <option key={r} value={r}>
                        Radius {r} km
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      geo.setPosition(null);
                      setPlaceLabel(null);
                    }}
                    className="px-2 text-xs font-bold text-ink-2 hover:text-primary hover:underline"
                  >
                    Reset
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Secondary manual area picker inside the location card */}
          <div className="mt-3.5 border-t border-line/60 pt-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="shrink-0 text-xs font-semibold text-ink-3">Atau pilih area manual:</span>
              <PlaceSearch
                className="min-w-0 flex-1"
                near={geo.position}
                placeholder="Ketik kecamatan, jalan, atau kota (mis. Ketintang Surabaya)…"
                onPick={(p) => {
                  geo.setPosition({ lat: p.lat, lng: p.lng });
                  setPlaceLabel(p.label);
                }}
              />
            </div>
          </div>

          {geo.error && (
            <div className="mt-3">
              <Alert tone="warning">{geo.error}</Alert>
            </div>
          )}
        </div>

        {/* STEP 2 (SECONDARY): Tab-specific Controls */}
        {isBooking ? (
          <div
            data-testid="booking-filter-panel"
            className="mt-4 flex flex-col gap-4 rounded-2xl border border-line bg-card/70 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold tracking-[0.03em] text-ink-2 uppercase">
                <Icon name="schedule" className="text-[1rem] text-primary" />
                Langkah 2: Pilih jadwal &amp; kendaraan (opsional)
              </p>
              {timeSlot && (
                <button
                  type="button"
                  onClick={() => setTimeSlot('')}
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Hapus filter jam
                </button>
              )}
            </div>

            <div className="grid gap-3.5 md:grid-cols-[1fr_1fr]">
              {/* Date quick picks + native date input */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-ink-2">Tanggal kedatangan</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: 'Hari ini', value: today },
                    { label: 'Besok', value: tomorrow },
                    { label: 'Lusa', value: dayAfter },
                  ].map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => setBookingDate(d.value)}
                      className={cx(
                        'h-9 rounded-lg border px-3 text-xs font-bold transition',
                        bookingDate === d.value
                          ? 'border-primary bg-primary text-on-primary'
                          : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                  <input
                    type="date"
                    min={today}
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    aria-label="Pilih tanggal servis"
                    className="h-9 rounded-lg border border-line bg-surface-low px-2.5 text-xs font-bold text-ink focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Time slot filter (checks real workshop quota!) */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-ink-2">Jam kedatangan (cek kuota tersedia)</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTimeSlot('')}
                    className={cx(
                      'h-9 rounded-lg border px-3 text-xs font-bold transition',
                      timeSlot === ''
                        ? 'border-primary bg-primary text-on-primary'
                        : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                    )}
                  >
                    Semua jam
                  </button>
                  <select
                    aria-label="Pilih jam kedatangan"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    data-testid="booking-slot-select"
                    className="h-9 rounded-lg border border-line bg-surface-low px-3 text-xs font-bold text-ink focus:border-primary focus:outline-none"
                  >
                    <option value="">Pilih jam spesifik…</option>
                    {BOOKING_SLOTS.map((s) => (
                      <option key={s} value={s}>
                        Pukul {s} WIB
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Vehicle + secondary workshop name search */}
            <div className="flex flex-col gap-3 border-t border-line/60 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={vehicle === ''}
                  onClick={() => setVehicle('')}
                  className={cx(
                    'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition',
                    vehicle === '' ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                  )}
                >
                  Semua kendaraan
                </button>
                {VEHICLES.map((v) => {
                  const active = vehicle === v.value;
                  return (
                    <button
                      key={v.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setVehicle(active ? '' : v.value)}
                      className={cx(
                        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition',
                        active ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                      )}
                    >
                      <Icon name={v.icon} className="text-[1rem]" /> {v.label}
                    </button>
                  );
                })}
              </div>

              <div className="sm:w-72">
                <Input
                  aria-label="Nama bengkel"
                  icon="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama bengkel…"
                  data-testid="search-input"
                />
              </div>
            </div>
          </div>
        ) : (
          /* Explore ("Cari bengkel") filter bar */
          <div
            data-testid="explore-filter-panel"
            className="mt-4 flex flex-col gap-3.5 rounded-2xl border border-line bg-card/70 p-4 sm:p-5"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <Input
                  aria-label="Nama bengkel"
                  icon="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama bengkel atau alamat…"
                  data-testid="search-input"
                />
              </div>
              <select
                aria-label="Urutkan bengkel"
                value={effectiveSort}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="h-11 rounded-xl border border-line bg-surface-low px-3 text-xs font-bold text-ink focus:border-primary focus:outline-none"
              >
                {geo.position && <option value="distance">Urutkan: Terdekat (GPS)</option>}
                {geo.position && <option value="recommended">Urutkan: Rekomendasi terbaik</option>}
                <option value="rating">Urutkan: Rating tertinggi</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
              {VEHICLES.map((v) => {
                const active = vehicle === v.value;
                return (
                  <button
                    key={v.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setVehicle(active ? '' : v.value)}
                    className={cx(
                      'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition',
                      active ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                    )}
                  >
                    <Icon name={v.icon} className="text-[1rem]" /> {v.label}
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={onlyOpen}
                onClick={() => setOnlyOpen((v) => !v)}
                data-testid="filter-open-now"
                className={cx(
                  'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition',
                  onlyOpen ? 'border-success/50 bg-success-soft text-success' : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                )}
              >
                <span className={cx('h-2 w-2 rounded-full', onlyOpen ? 'bg-success' : 'bg-ink-3')} />
                Sedang buka
              </button>

              <button
                type="button"
                aria-pressed={onlySos}
                onClick={() => setOnlySos((v) => !v)}
                data-testid="filter-sos-ready"
                className={cx(
                  'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition',
                  onlySos ? 'border-emergency/50 bg-emergency-soft text-emergency-ink' : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                )}
              >
                <Icon name="e911_emergency" className="text-[0.95rem]" />
                Siaga SOS
              </button>

              {(onlyOpen || onlySos || vehicle || query) && (
                <button
                  type="button"
                  onClick={() => {
                    setOnlyOpen(false);
                    setOnlySos(false);
                    setVehicle('');
                    setSearch('');
                    setQuery('');
                  }}
                  className="ml-auto text-xs font-bold text-primary hover:underline"
                >
                  Reset filter
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/*
        Distinct layout order:
        - Cari bengkel (`tab=cari`): Map FIRST for spatial exploration around GPS, then paginated list.
        - Booking servis (`tab=booking`): Paginated bookable workshop list FIRST, then map below.
      */}
      {!isBooking && list.length > 0 && <RadarSection workshops={list} origin={geo.position} />}

      <WorkshopResultsGrid
        title={
          isBooking
            ? timeSlot
              ? `Bengkel tersedia pukul ${timeSlot} WIB`
              : geo.position
                ? 'Bengkel terdekat siap booking'
                : 'Pilih bengkel untuk booking'
            : geo.position
              ? 'Bengkel terdekat dari lokasi Anda'
              : 'Daftar bengkel terverifikasi'
        }
        workshops={list}
        isLoading={isLoading}
        error={error}
        vehicle={vehicle || undefined}
        emptyText={
          isBooking && timeSlot
            ? `Belum ada bengkel dengan kuota kosong di pukul ${timeSlot} WIB. Coba pilih jam lain atau klik "Semua jam".`
            : 'Tidak ada bengkel yang cocok dengan filter. Coba ubah kata kunci atau perluas radius GPS.'
        }
      />

      {isBooking && list.length > 0 && <RadarSection workshops={list} origin={geo.position} />}
    </div>
  );
}

function RadarSection({ workshops, origin }: { workshops: Workshop[]; origin: { lat: number; lng: number } | null }) {
  const top = workshops[0];
  const center = origin ?? (top ? { lat: top.latitude, lng: top.longitude } : DEFAULT_CENTER);
  const sosReady = workshops.filter((w) => w.accepts_emergency && w.is_open).length;
  return (
    <section data-testid="workshop-radar-map">
      <SectionHeading
        eyebrow={<span className="text-emergency-ink">Peta bengkel terdekat</span>}
        title="Bengkel aktif di sekitar Anda"
        subtitle="Lokasi bengkel mitra dari data terbaru. Panggilan darurat menjangkau bengkel dalam radius 5 km."
        action={
          <span className="inline-flex items-center gap-2 rounded-full bg-sky px-3 py-1.5 font-label text-xs font-bold text-primary">
            <span className="h-2 w-2 rounded-full bg-primary" /> {sosReady} bengkel siaga SOS
          </span>
        }
      />
      <div className="relative">
        <PointsMap
          origin={center}
          hideOrigin={!origin}
          originLabel="Lokasi Anda"
          radiusMeters={origin ? 5000 : undefined}
          zoom={origin ? 13 : 12}
          points={workshops.map((w, i) => ({ id: w.id, lat: w.latitude, lng: w.longitude, label: w.name, highlight: i === 0 }))}
          height={380}
          className="shadow-sm"
        />
        {top && (
          <div className="absolute top-4 left-4 z-[500] w-[min(20rem,calc(100%-2rem))] rounded-xl bg-card/95 p-4 shadow-lift backdrop-blur">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-md bg-emergency px-1.5 py-0.5 font-label text-[0.625rem] font-bold text-on-emergency uppercase">
                {origin ? 'Terdekat terdeteksi' : 'Rekomendasi'}
              </span>
              <span className="font-label text-[0.6875rem] text-ink-3">{regionOf(top.address)}</span>
            </div>
            <p className="mt-2 font-bold text-ink">{top.name}</p>
            <p className="line-clamp-2 text-xs text-ink-2">{top.description || top.address}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-surface-low px-2.5 py-2">
                <p className="font-label text-[0.625rem] font-bold text-ink-3 uppercase">{origin ? 'Jarak' : 'Jam buka'}</p>
                <p className="text-sm font-bold text-ink">{origin ? distance(top.distance_meters) : `${top.open_time}-${top.close_time}`}</p>
              </div>
              <div className="rounded-lg bg-surface-low px-2.5 py-2">
                <p className="font-label text-[0.625rem] font-bold text-ink-3 uppercase">Rating</p>
                <p className="text-sm font-bold text-ink">{top.total_reviews ? `${top.avg_rating.toFixed(1)} ★` : 'Baru'}</p>
              </div>
            </div>
            <Link
              to={`/workshops/${top.id}`}
              className="mt-3 flex h-10 items-center justify-center rounded-lg bg-primary font-label text-xs font-bold text-on-primary hover:bg-primary-dark"
            >
              Lihat jadwal &amp; booking
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
