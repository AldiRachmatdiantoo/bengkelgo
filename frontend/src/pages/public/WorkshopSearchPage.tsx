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
import { OptionCard, ScreenSection } from '@/components/ui/screen';
import { Alert, Button, Icon, Input, SectionHeading, cx } from '@/components/ui';
import { distance } from '@/utils/format';

type Tab = 'booking' | 'sos' | 'cari';

const VEHICLES: { value: VehicleType; label: string; icon: string }[] = [
  { value: 'MOTOR', label: 'Motor', icon: 'two_wheeler' },
  { value: 'MOBIL', label: 'Mobil', icon: 'directions_car' },
];

const PROBLEMS = [
  { icon: 'battery_alert', label: 'Aki Mati / Jumper', hint: 'Jumper darurat / ganti', text: 'Aki mati, kendaraan tidak bisa distarter.' },
  { icon: 'tire_repair', label: 'Ban Bocor / Pecah', hint: 'Tambal / ban cadangan', text: 'Ban bocor, kendaraan tidak bisa jalan.' },
  { icon: 'warning', label: 'Mesin Mogok / Overheat', hint: 'Diagnosa darurat mesin', text: 'Mesin mati mendadak / overheat di jalan.' },
  { icon: 'local_gas_station', label: 'Kehabisan Bensin', hint: 'Antar bahan bakar', text: 'Kehabisan bahan bakar di jalan.' },
];

const isTab = (t: string | null): t is Tab => t === 'booking' || t === 'sos' || t === 'cari';

/** Minimal workshop search & booking picker page. */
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
  const geo = useGeolocation();
  const [placeLabel, setPlaceLabel] = useState<string | null>(null);
  const gpsAddress = useReverseAddress(placeLabel ? null : geo.position);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: query || undefined,
    vehicle_type: vehicle || undefined,
    sort: geo.position ? ('distance' as const) : ('rating' as const),
    ...(geo.position ? { latitude: geo.position.lat, longitude: geo.position.lng, radius_km: radiusKm } : {}),
  };
  const { data, isLoading, error } = useQuery({ queryKey: ['workshops', filters], queryFn: () => workshopApi.list(filters), enabled: tab !== 'sos' });
  const list = useMemo(() => data ?? [], [data]);

  if (tab === 'sos') {
    return (
      <div className="flex flex-col gap-6">
        {geo.dialog}
        <div>
          <h1 className="text-display text-ink">Bantuan darurat</h1>
          <p className="mt-1.5 max-w-xl text-subtitle text-ink-2">Kendaraan mogok di jalan? Kirim lokasi agar bengkel terdekat dalam radius 5 km segera merespons.</p>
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
            <button type="button" onClick={geo.locate} disabled={geo.locating} className="min-h-11 shrink-0 rounded-md px-2 text-sm font-bold text-emergency-ink hover:underline disabled:opacity-60">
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
          <Button variant="danger" size="lg" icon="e911_emergency" onClick={() => navigate('/emergency', { state: { position: geo.position, problem } })}>
            Lanjut kirim bantuan darurat
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {geo.dialog}
      <section id="booking" className="scroll-mt-28">
        <h1 className="text-display text-ink">{tab === 'cari' ? 'Cari bengkel' : 'Booking servis'}</h1>
        <p className="mt-1.5 text-subtitle text-ink-2">Pilih bengkel terverifikasi untuk memesan jadwal servis.</p>

        <div className="mt-5 flex flex-col gap-3.5">
          <div className="grid items-start gap-3 md:grid-cols-2">
            <Input
              aria-label="Nama bengkel"
              icon="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama bengkel…"
              data-testid="search-input"
            />
            <div className="flex items-start gap-3">
              <PlaceSearch
                className="min-w-0 flex-1"
                near={geo.position}
                placeholder="Lokasi, mis. Ketintang Surabaya"
                onPick={(p) => {
                  geo.setPosition({ lat: p.lat, lng: p.lng });
                  setPlaceLabel(p.label);
                }}
              />
              <Button
                variant="secondary"
                icon="my_location"
                loading={geo.locating}
                onClick={() => {
                  setPlaceLabel(null);
                  void geo.locate();
                }}
                className="shrink-0"
                aria-label="Pakai GPS saya"
              >
                <span className="hidden sm:inline">GPS</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {VEHICLES.map((v) => {
              const active = vehicle === v.value;
              return (
                <button
                  key={v.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setVehicle(active ? '' : v.value)}
                  className={cx(
                    'inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-bold transition',
                    active ? 'border-primary bg-primary text-on-primary' : 'border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink',
                  )}
                >
                  <Icon name={v.icon} className="text-[1rem]" /> {v.label}
                </button>
              );
            })}

            {geo.position && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-ink-2 sm:ml-auto" data-testid="search-around">
                <span>
                  Di sekitar <b className="text-ink">{placeLabel ?? (gpsAddress.data ? `${gpsAddress.data.name} (GPS)` : 'lokasi GPS Anda')}</b>
                </span>
                <select
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="h-8 rounded-md border border-line bg-card px-2 text-xs font-bold text-ink focus:border-primary focus:outline-none"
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
                  className="font-bold text-primary hover:underline"
                >
                  Hapus lokasi
                </button>
              </div>
            )}
          </div>

          {geo.error && <Alert tone="warning">{geo.error}</Alert>}
        </div>
      </section>

      <WorkshopResultsGrid
        title={geo.position ? 'Bengkel terdekat' : 'Rekomendasi bengkel'}
        workshops={list}
        isLoading={isLoading}
        error={error}
        vehicle={vehicle || undefined}
      />

      {list.length > 0 && <RadarSection workshops={list} origin={geo.position} />}
    </div>
  );
}

function RadarSection({ workshops, origin }: { workshops: Workshop[]; origin: { lat: number; lng: number } | null }) {
  const top = workshops[0];
  const center = origin ?? (top ? { lat: top.latitude, lng: top.longitude } : DEFAULT_CENTER);
  const sosReady = workshops.filter((w) => w.accepts_emergency && w.is_open).length;
  return (
    <section>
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
              <span className="rounded-md bg-emergency px-1.5 py-0.5 font-label text-[0.625rem] font-bold text-white uppercase">{origin ? 'Terdekat terdeteksi' : 'Rekomendasi'}</span>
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
                <p className="font-label text-[0.625rem] font-bold text-ink-3 uppercase">Rating bengkel</p>
                <p className="text-sm font-bold text-ink">★ {top.avg_rating > 0 ? `${top.avg_rating.toFixed(1)} / 5.0` : 'Baru'}</p>
              </div>
            </div>
            <Link to="/emergency" className="mt-3 flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emergency font-label text-sm font-bold text-white hover:bg-emergency-dark">
              <Icon name="warning" /> Panggil Bantuan Sekarang
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
