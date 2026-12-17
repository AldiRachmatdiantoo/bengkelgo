import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { accountApi, authApi, emergencyApi, vehicleApi, workshopApi } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import type { ProblemCategory, VehicleType } from '@/services/api/types';
import { useAuth } from '@/services/auth/AuthProvider';
import { useGeolocation } from '@/hooks/useGeolocation';
import { MapPicker } from '@/components/map/Maps';
import { PlaceSearch } from '@/components/map/PlaceSearch';
import { AddressHint } from '@/components/map/AddressHint';
import { WorkshopResultsGrid } from '@/components/workshop/WorkshopComponents';
import { Alert, Button, Icon, Input, Select, SkeletonCards, TextArea, cx } from '@/components/ui';
import { isIdPhone } from '@/utils/formChecks';
import { vehicleName } from '@/utils/format';

type Mode = 'booking' | 'home';

const CONFIG: Record<VehicleType, { title: string; icon: string; placeholder: string; noun: string }> = {
  MOTOR: { title: 'Servis Motor', icon: 'two_wheeler', placeholder: 'Cari nama bengkel motor…', noun: 'motor' },
  MOBIL: { title: 'Servis Mobil', icon: 'directions_car', placeholder: 'Cari nama bengkel mobil…', noun: 'mobil' },
};

const HOME_PRESETS: { category: ProblemCategory; icon: string; label: string; text: string }[] = [
  { category: 'OTHER', icon: 'home_repair_service', label: 'Servis rutin di rumah', text: 'Home service: servis rutin kendaraan di lokasi saya.' },
  { category: 'BATTERY', icon: 'battery_alert', label: 'Aki / kelistrikan', text: 'Home service: aki soak atau kendala kelistrikan.' },
  { category: 'TIRE', icon: 'tire_repair', label: 'Ban bocor / ganti ban', text: 'Home service: ban bocor / perlu penanganan di tempat.' },
  { category: 'ENGINE', icon: 'build', label: 'Mesin susah nyala / mogok', text: 'Home service: mesin tidak mau hidup / perlu pengecekan.' },
];

/** Dedicated page for a single chosen vehicle type (MOTOR or MOBIL) with Booking vs Home service modes. */
export default function VehicleServicePage({ vehicle }: { vehicle: VehicleType }) {
  const c = CONFIG[vehicle];
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const mode: Mode = params.get('mode') === 'home' ? 'home' : 'booking';

  // Brief searching animation when arriving from the Booking choice modal
  const initialSearchIntro = Boolean((location.state as { searchIntro?: boolean } | null)?.searchIntro) && mode === 'booking';
  const [searchingIntro, setSearchingIntro] = useState(initialSearchIntro);

  useEffect(() => {
    if (!searchingIntro) return;
    const t = setTimeout(() => setSearchingIntro(false), 1100);
    return () => clearTimeout(t);
  }, [searchingIntro]);

  const { user } = useAuth();
  const geo = useGeolocation();

  // Booking mode state
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    vehicle_type: vehicle,
    search: query || undefined,
    sort: geo.position ? ('distance' as const) : ('rating' as const),
    limit: 100,
    ...(geo.position ? { latitude: geo.position.lat, longitude: geo.position.lng, radius_km: 15 } : {}),
  };
  const workshopsQuery = useQuery({
    queryKey: ['workshops', filters],
    queryFn: () => workshopApi.list(filters),
    enabled: mode === 'booking',
  });
  const list = useMemo(() => workshopsQuery.data ?? [], [workshopsQuery.data]);
  const showBookingSearchAnim = searchingIntro || (workshopsQuery.isLoading && initialSearchIntro);

  // Home service mode state
  const [addressNote, setAddressNote] = useState('');
  const [category, setCategory] = useState<ProblemCategory>(HOME_PRESETS[0].category);
  const [problem, setProblem] = useState(HOME_PRESETS[0].text);
  const [vehicleId, setVehicleId] = useState('');
  const [plate, setPlate] = useState('');
  const [guestName, setGuestName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [tried, setTried] = useState(false);

  const canSaveVehicles = user?.role === 'CUSTOMER' || user?.role === 'GUEST';
  const vehiclesQuery = useQuery({ queryKey: ['vehicles'], queryFn: vehicleApi.list, enabled: mode === 'home' && canSaveVehicles });
  const savedVehicles = useMemo(() => (vehiclesQuery.data ?? []).filter((v) => v.vehicle_type === vehicle), [vehiclesQuery.data, vehicle]);
  const needsPhone = !!user && !user.phone;
  const blockedRole = !!user && (user.role === 'WORKSHOP_OWNER' || user.role === 'ADMIN');

  const scan = useQuery({
    queryKey: ['home-service-scan', geo.position?.lat, geo.position?.lng, vehicle],
    queryFn: () => emergencyApi.scan({ latitude: geo.position!.lat, longitude: geo.position!.lng, vehicle_type: vehicle }),
    enabled: mode === 'home' && !!geo.position,
    staleTime: 60_000,
  });
  const nearbyCount = scan.data?.workshops.length ?? 0;

  const submitHome = useMutation({
    mutationFn: async () => {
      const pos = geo.position!;
      if (!user) await authApi.guest({ name: guestName.trim(), whatsapp: whatsapp.trim(), latitude: pos.lat, longitude: pos.lng });
      else if (needsPhone) await accountApi.update({ phone: whatsapp.trim() });
      return emergencyApi.request({
        latitude: pos.lat,
        longitude: pos.lng,
        vehicle_type: vehicle,
        problem_description: problem.trim(),
        problem_category: category,
        address_note: addressNote.trim() || undefined,
        vehicle_plate: plate.trim() || undefined,
        vehicle_id: vehicleId || undefined,
      });
    },
    onSuccess: (o) => navigate(`/orders/${o.id}`),
  });

  const handleHomeSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    const badGuest = !user && (guestName.trim().length < 2 || !isIdPhone(whatsapp));
    const badPhone = needsPhone && !isIdPhone(whatsapp);
    if (!geo.position || problem.trim().length < 5 || badGuest || badPhone) return;
    if (scan.isSuccess && nearbyCount === 0) return;
    submitHome.mutate();
  };

  return (
    <div className="flex flex-col gap-7">
      {geo.dialog}

      {/* Clean page header reflecting the chosen service mode */}
      <div>
        <Link to="/" className="mb-3 inline-flex items-center gap-1.5 text-xs font-bold text-ink-2 transition hover:text-primary">
          <Icon name="arrow_back" className="text-[1rem]" /> Kembali ke beranda
        </Link>

        <h1 className="flex items-center gap-2.5 text-display text-ink">
          <span className="shrink-0 text-primary">
            <Icon name={mode === 'home' ? 'home_repair_service' : c.icon} className="text-[1.5rem]" />
          </span>
          {mode === 'home' ? `Home Service ${c.title.replace('Servis ', '')}` : `Booking ${c.title}`}
        </h1>
        <p className="mt-1.5 text-subtitle text-ink-2">
          {mode === 'home'
            ? `Panggil mekanik ${c.noun} datang langsung ke rumah atau lokasi Anda.`
            : `Cari bengkel ${c.noun} yang tersedia, pilih paket, lalu tentukan jadwal kedatangan.`}
        </p>
      </div>

      {mode === 'booking' ? (
        showBookingSearchAnim ? (
          <div className="flex flex-col gap-6" role="status" aria-live="polite">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-card px-6 py-10 text-center">
              <div className="relative flex h-16 w-16 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/25" />
                <span className="relative grid h-14 w-14 place-items-center rounded-full border border-primary/40 bg-primary/15 text-primary">
                  <Icon name={c.icon} className="text-[1.75rem]" />
                </span>
              </div>
              <h2 className="mt-5 text-lg font-bold text-ink sm:text-xl">
                Mencarikan daftar bengkel {c.noun} yang tersedia…
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-ink-2">
                Memeriksa bengkel terverifikasi, jam operasional, dan layanan {c.noun} yang aktif.
              </p>
              <div className="mt-5 h-1.5 w-48 overflow-hidden rounded-full bg-surface-high">
                <div className="h-full w-1/2 animate-pulse rounded-full bg-primary" />
              </div>
            </div>
            <SkeletonCards media count={6} label={`Memuat bengkel ${c.noun}…`} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" />
          </div>
        ) : (
          <>
            <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto]">
              <Input
                aria-label={c.placeholder}
                icon="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={c.placeholder}
                data-testid="search-input"
              />
              {geo.position ? (
                <Button variant="secondary" icon="close" onClick={() => geo.setPosition(null)} className="shrink-0">
                  Terdekat aktif (Hapus)
                </Button>
              ) : (
                <Button variant="secondary" icon="my_location" loading={geo.locating} onClick={() => void geo.locate()} className="shrink-0">
                  Urutkan terdekat
                </Button>
              )}
            </div>

            {geo.error && <Alert tone="warning">{geo.error}</Alert>}

            <WorkshopResultsGrid
              title={geo.position ? `Bengkel ${c.noun} terdekat` : `Daftar bengkel ${c.noun}`}
              workshops={list}
              isLoading={workshopsQuery.isLoading}
              error={workshopsQuery.error}
              vehicle={vehicle}
              emptyText={`Belum ada bengkel ${c.noun} yang cocok.`}
            />
          </>
        )
      ) : blockedRole ? (
        <Alert tone="warning">Fitur Home service hanya untuk pelanggan. Keluar terlebih dahulu jika ingin mencoba sebagai pelanggan atau tamu.</Alert>
      ) : (
        <form onSubmit={handleHomeSubmit} className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left column (desktop 7 cols, sticky): Location & interactive map */}
          <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 sm:p-6 lg:sticky lg:top-24 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">1</span>
                <div>
                  <h2 className="text-subtitle font-bold text-ink">Lokasi Anda</h2>
                  <p className="text-xs text-ink-3">Tentukan titik lokasi agar mekanik terdekat bisa datang.</p>
                </div>
              </div>
              <Button type="button" variant="secondary" icon="my_location" loading={geo.locating} onClick={() => void geo.locate()}>
                {geo.position ? 'Perbarui GPS' : 'Gunakan GPS saya'}
              </Button>
            </div>

            {geo.error && <Alert tone="warning">{geo.error}</Alert>}

            <PlaceSearch near={geo.position} placeholder="Cari alamat, jalan, atau area" onPick={(p) => geo.setPosition({ lat: p.lat, lng: p.lng })} />

            <MapPicker value={geo.position} onChange={geo.setPosition} height={340} />

            <AddressHint
              point={geo.position}
              useLabel="Pakai alamat ini"
              onUse={(a) => setAddressNote((prev) => (prev.trim() && !prev.includes(a) ? `${prev.trim()} (${a})` : a).slice(0, 300))}
            />

            <Input
              label="Patokan / nomor rumah (opsional)"
              icon="pin_drop"
              value={addressNote}
              onChange={(e) => setAddressNote(e.target.value)}
              placeholder="mis. Jl. Ketintang No. 12, pagar hitam"
            />

            {tried && !geo.position && <Alert tone="warning">Tentukan titik lokasi lewat GPS, pencarian alamat, atau ketuk peta terlebih dahulu.</Alert>}

            {geo.position && scan.isSuccess && (
              <Alert tone={nearbyCount > 0 ? 'info' : 'warning'}>
                {nearbyCount > 0
                  ? `${nearbyCount} bengkel ${c.noun} siaga dalam radius 5 km siap menerima panggilan Home service.`
                  : `Belum ada bengkel ${c.noun} siaga dalam radius 5 km dari titik ini. Coba geser lokasi di peta.`}
              </Alert>
            )}
          </section>

          {/* Right column (desktop 5 cols): Service details, vehicle/contact & submit */}
          <section className="flex flex-col gap-6 rounded-2xl border border-line bg-card p-5 sm:p-6 lg:col-span-5">
            <div className="flex flex-col gap-3.5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">2</span>
                <div>
                  <h2 className="text-subtitle font-bold text-ink">Layanan / keluhan {c.noun}</h2>
                  <p className="text-xs text-ink-3">Pilih keluhan cepat atau tulis detail kondisi kendaraan.</p>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {HOME_PRESETS.map((p) => {
                  const active = problem === p.text;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setCategory(p.category);
                        setProblem(p.text);
                      }}
                      className={cx(
                        'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition',
                        active ? 'border-primary bg-primary/15 text-ink' : 'border-line bg-surface-low text-ink-2 hover:border-line-strong hover:text-ink',
                      )}
                    >
                      <Icon name={p.icon} className="shrink-0 text-[1.125rem] text-primary" />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>

              <TextArea
                label="Detail kebutuhan atau keluhan"
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                placeholder={`Ceritakan kondisi ${c.noun} Anda (min. 5 karakter)…`}
                error={tried && problem.trim().length < 5 ? 'Tuliskan minimal 5 karakter.' : undefined}
              />
            </div>

            <div className="flex flex-col gap-3.5 border-t border-line pt-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">3</span>
                <div>
                  <h2 className="text-subtitle font-bold text-ink">Data {c.noun} & kontak</h2>
                  <p className="text-xs text-ink-3">Untuk memudahkan mekanik mengenali kendaraan dan menghubungi Anda.</p>
                </div>
              </div>

              {savedVehicles.length > 0 && (
                <Select
                  label={`Pilih ${c.noun} tersimpan (opsional)`}
                  value={vehicleId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setVehicleId(id);
                    const found = savedVehicles.find((v) => v.id === id);
                    if (found?.plate) setPlate(found.plate);
                  }}
                >
                  <option value="">Isi plat nomor sendiri</option>
                  {savedVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {vehicleName(v)}
                      {v.plate ? ` (${v.plate})` : ''}
                    </option>
                  ))}
                </Select>
              )}

              {!vehicleId && (
                <Input
                  label="Plat nomor (opsional)"
                  icon="pin"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value.toUpperCase())}
                  placeholder="L 1234 AB"
                  maxLength={15}
                />
              )}

              {!user && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  <Input
                    label="Nama Anda"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Nama lengkap"
                    error={tried && guestName.trim().length < 2 ? 'Masukkan nama Anda.' : undefined}
                  />
                  <Input
                    label="Nomor WhatsApp"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="081234567890"
                    error={tried && !isIdPhone(whatsapp) ? 'Masukkan nomor WhatsApp yang valid.' : undefined}
                  />
                </div>
              )}

              {needsPhone && (
                <Input
                  label="Nomor WhatsApp"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="081234567890"
                  error={tried && !isIdPhone(whatsapp) ? 'Masukkan nomor WhatsApp agar mekanik bisa menghubungi Anda.' : undefined}
                />
              )}
            </div>

            {submitHome.error && <Alert tone="danger">{errorMessage(submitHome.error)}</Alert>}

            <div className="flex flex-col gap-2.5 border-t border-line pt-5">
              <Button type="submit" size="lg" icon="home_repair_service" loading={submitHome.isPending} className="w-full justify-center">
                Pesan Home Service
              </Button>
              <p className="text-center text-xs text-ink-3">
                Bengkel {c.noun} aktif terdekat dalam radius 5 km akan dihubungi lebih dulu.
              </p>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
