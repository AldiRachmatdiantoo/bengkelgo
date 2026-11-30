import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
import { Alert, Button, Icon, Input, Select, TextArea, cx } from '@/components/ui';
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
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get('mode') === 'home' ? 'home' : 'booking';
  const setMode = (next: Mode) => setParams(next === 'home' ? { mode: 'home' } : {}, { replace: true });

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
    ...(geo.position ? { latitude: geo.position.lat, longitude: geo.position.lng, radius_km: 15 } : {}),
  };
  const workshopsQuery = useQuery({
    queryKey: ['workshops', filters],
    queryFn: () => workshopApi.list(filters),
    enabled: mode === 'booking',
  });
  const list = useMemo(() => workshopsQuery.data ?? [], [workshopsQuery.data]);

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

      <div>
        <Link to="/" className="mb-3 inline-flex items-center gap-1.5 text-xs font-bold text-ink-2 transition hover:text-primary">
          <Icon name="arrow_back" className="text-[16px]" /> Kembali ke beranda
        </Link>

        <h1 className="flex items-center gap-2.5 text-display text-ink">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
            <Icon name={c.icon} className="text-[24px]" />
          </span>
          {c.title}
        </h1>
        <p className="mt-1.5 text-subtitle text-ink-2">
          Pilih layanan {c.noun} dengan datang ke bengkel atau panggil mekanik ke lokasi Anda.
        </p>

        {/* 2 options: Booking vs Home service */}
        <div className="mt-5 grid max-w-xl grid-cols-2 gap-3" role="tablist" aria-label={`Layanan ${c.title}`}>
          {[
            { key: 'booking' as const, label: 'Booking', desc: 'Datang ke bengkel', icon: 'calendar_month' },
            { key: 'home' as const, label: 'Home service', desc: 'Mekanik ke lokasi', icon: 'home_repair_service' },
          ].map((opt) => {
            const active = mode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(opt.key)}
                className={cx(
                  'flex items-center gap-3 rounded-xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  active ? 'border-primary bg-primary/15 text-ink' : 'border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink',
                )}
              >
                <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-lg', active ? 'bg-primary text-on-primary' : 'bg-surface-low text-primary')}>
                  <Icon name={opt.icon} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">{opt.label}</span>
                  <span className="block truncate text-xs text-ink-2">{opt.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'booking' ? (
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
      ) : blockedRole ? (
        <Alert tone="warning">Fitur Home service hanya untuk pelanggan. Keluar terlebih dahulu jika ingin mencoba sebagai pelanggan atau tamu.</Alert>
      ) : (
        <form onSubmit={handleHomeSubmit} className="flex max-w-2xl flex-col gap-6 rounded-2xl border border-line bg-card p-4 sm:p-6">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-subtitle font-bold text-ink">1. Lokasi Anda</h2>
              <Button type="button" variant="secondary" icon="my_location" loading={geo.locating} onClick={() => void geo.locate()}>
                {geo.position ? 'Perbarui GPS' : 'Gunakan GPS saya'}
              </Button>
            </div>
            {geo.error && <Alert tone="warning">{geo.error}</Alert>}
            <PlaceSearch near={geo.position} placeholder="Cari alamat, jalan, atau area" onPick={(p) => geo.setPosition({ lat: p.lat, lng: p.lng })} />
            <MapPicker value={geo.position} onChange={geo.setPosition} height={230} />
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
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <h2 className="text-subtitle font-bold text-ink">2. Layanan / keluhan {c.noun}</h2>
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
                      'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs font-bold transition',
                      active ? 'border-primary bg-primary/15 text-ink' : 'border-line bg-surface-low text-ink-2 hover:border-line-strong hover:text-ink',
                    )}
                  >
                    <Icon name={p.icon} className="text-[18px] text-primary" />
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

          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <h2 className="text-subtitle font-bold text-ink">3. Data {c.noun} & kontak</h2>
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
              <div className="grid gap-3 sm:grid-cols-2">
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

          <Button type="submit" size="lg" icon="home_repair_service" loading={submitHome.isPending}>
            Pesan Home Service
          </Button>
        </form>
      )}
    </div>
  );
}
