import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { accountApi, authApi, emergencyApi, vehicleApi } from '@/services/api/endpoints';
import { errorCode, errorMessage } from '@/services/api/client';
import type { ProblemCategory, VehicleType } from '@/services/api/types';
import { useAuth } from '@/services/auth/AuthProvider';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { MapPicker, PointsMap, type LatLng } from '@/components/map/Maps';
import { PlaceSearch } from '@/components/map/PlaceSearch';
import { AddressHint } from '@/components/map/AddressHint';
import { SafetyBanner } from '@/components/orders/OrderComponents';
import { Alert, Badge, Button, Icon, Input, Skeleton, Stars, TextArea, cx, jumpTo } from '@/components/ui';
import { BottomBar, OptionCard, ScreenAction, ScreenHeader } from '@/components/ui/screen';
import { ReviewRow, StepHeading, StepProgress, useStepDraft, useStepFlow } from '@/components/ui/steps';
import { isIdPhone } from '@/utils/formChecks';
import { distance, vehicleName } from '@/utils/format';
import { PRICE_PRESETS, rangeLabel, type PriceRange } from '@/utils/priceRange';

const VEHICLE_META: Record<VehicleType, { label: string; noun: string; icon: string; problemPlaceholder: string }> = {
  MOTOR: {
    label: 'Motor',
    noun: 'motor',
    icon: 'two_wheeler',
    problemPlaceholder: 'mis. Ban belakang bocor, motor tidak bisa jalan',
  },
  MOBIL: {
    label: 'Mobil',
    noun: 'mobil',
    icon: 'directions_car',
    problemPlaceholder: 'mis. Aki soak atau mesin overheat, mobil tidak bisa distarter',
  },
};

function parseVehicleParam(raw: string | null | undefined): VehicleType | null {
  const normalized = raw?.trim().toUpperCase();
  return normalized === 'MOTOR' || normalized === 'MOBIL' ? normalized : null;
}

const PROBLEMS: { category: ProblemCategory; label: string; text: string }[] = [
  { category: 'BATTERY', label: 'Aki mati / soak', text: 'Aki mati, kendaraan tidak bisa distarter.' },
  { category: 'TIRE', label: 'Ban bocor / pecah', text: 'Ban bocor, kendaraan tidak bisa jalan.' },
  { category: 'ENGINE', label: 'Mesin mogok / overheat', text: 'Mesin mati mendadak / overheat di jalan.' },
  { category: 'FUEL', label: 'Kehabisan bensin', text: 'Kehabisan bahan bakar di jalan.' },
  { category: 'TOWING', label: 'Perlu derek', text: 'Kendaraan tidak bisa jalan sama sekali, perlu diderek.' },
  { category: 'LOCKOUT', label: 'Kunci tertinggal', text: 'Kunci tertinggal di dalam kendaraan.' },
];

type StepId = 'lokasi' | 'bengkel' | 'kendaraan' | 'keluhan' | 'kontak' | 'kirim';

type Draft = {
  position: LatLng | null;
  addressNote: string;
  vehicle: VehicleType;
  /** The customer chose Motor/Mobil (or a saved vehicle) themself, so saved vehicles no longer override it. */
  vehicleTouched: boolean;
  /** A vehicle card (or "Motor/Mobil lain") was tapped, so no saved vehicle is picked automatically any more. */
  vehiclePicked: boolean;
  vehicleId: string;
  plate: string;
  category?: ProblemCategory;
  problem: string;
  range: PriceRange;
  guest: { name: string; whatsapp: string };
};

const EMPTY: Draft = {
  position: null,
  addressNote: '',
  vehicle: 'MOTOR',
  vehicleTouched: false,
  vehiclePicked: false,
  vehicleId: '',
  plate: '',
  problem: '',
  range: {},
  guest: { name: '', whatsapp: '' },
};

/**
 * SOS as a short step-by-step flow: location, the workshops on standby around it, vehicle, problem, contact, then a
 * review before sending. Steps whose data is already known are skipped (no saved vehicle of that type, or a
 * signed-in customer with a phone number).
 */
export default function EmergencyPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Prefill from the landing page (location + chosen problem + vehicle).
  const prefill = (location.state as { position?: LatLng | null; problem?: string; vehicle?: VehicleType; fromChoice?: boolean } | null) ?? {};
  const urlVehicle = parseVehicleParam(searchParams.get('vehicle'));
  const stateVehicle = parseVehicleParam(prefill.vehicle);
  const lockedVehicle: VehicleType | null = urlVehicle ?? stateVehicle;

  const geo = useGeolocation();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [draft, update, clearDraft] = useStepDraft<Draft>('sos-draft', EMPTY);
  const [tried, setTried] = useState<StepId | null>(null);
  const [scanningIntro, setScanningIntro] = useState(false);
  const canSaveVehicles = user?.role === 'CUSTOMER' || user?.role === 'GUEST';
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: vehicleApi.list, enabled: canSaveVehicles });
  // Signed in with Google and no phone number yet: the mechanic needs one to call, so it is asked here.
  const needsPhone = !!user && !user.phone;

  // Sync vehicle from router state to URL query (?vehicle=...) so refreshes stay locked.
  useEffect(() => {
    if (!urlVehicle && stateVehicle) {
      setSearchParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.set('vehicle', stateVehicle);
          return next;
        },
        { replace: true },
      );
    }
  }, [urlVehicle, stateVehicle, setSearchParams]);

  // Keep draft aligned with the locked vehicle from URL without letting stale drafts override it.
  useEffect(() => {
    if (!lockedVehicle) return;
    if (draft.vehicle !== lockedVehicle || !draft.vehicleTouched) {
      update({ vehicle: lockedVehicle, vehicleTouched: true, vehiclePicked: false, vehicleId: '', plate: '' });
    }
  }, [lockedVehicle, draft.vehicle, draft.vehicleTouched, update]);

  // Arrival: landing prefill wins over the draft; then the GPS runs by itself if the browser already allows it.
  useEffect(() => {
    if (prefill.problem) update({ problem: prefill.problem, category: PROBLEMS.find((p) => p.text === prefill.problem)?.category });
    const start = prefill.position ?? draft.position;
    if (start) geo.setPosition(start);
    else
      navigator.permissions
        ?.query({ name: 'geolocation' })
        .then((s) => {
          if (s.state === 'granted') void geo.locate();
        })
        .catch(() => undefined);
    // Only once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (geo.position) update({ position: geo.position });
  }, [geo.position, update]);

  // A saved vehicle of the locked type is picked automatically until the customer taps a vehicle card themself.
  useEffect(() => {
    if (!lockedVehicle || !vehicles.data || draft.vehiclePicked || draft.vehicleId) return;
    const v = vehicles.data.find((x) => x.vehicle_type === lockedVehicle);
    if (v) update({ vehicle: lockedVehicle, vehicleTouched: true, vehicleId: v.id, plate: v.plate ?? '' });
  }, [lockedVehicle, vehicles.data, draft.vehiclePicked, draft.vehicleId, update]);

  const activeVehicle: VehicleType = lockedVehicle ?? draft.vehicle;
  const vehicleMeta = VEHICLE_META[activeVehicle];

  // The draft's point counts on the first render too (geo picks it up in an effect), so a refresh stays on its step.
  const position = geo.position ?? draft.position;
  const matching = (vehicles.data ?? []).filter((v) => v.vehicle_type === activeVehicle);
  const flow = useStepFlow<StepId>([
    { id: 'lokasi', label: 'Lokasi' },
    { id: 'bengkel', label: 'Bengkel terdekat' },
    { id: 'kendaraan', label: 'Kendaraan', skip: matching.length === 0 },
    { id: 'keluhan', label: 'Keluhan' },
    { id: 'kontak', label: 'Kontak', skip: !!user && !needsPhone },
    { id: 'kirim', label: 'Periksa & kirim' },
  ]);
  const step = flow.active.id;

  // Brief radar/pulse scan intro when entering the standby workshop step (or when point/vehicle updates).
  useEffect(() => {
    if (!lockedVehicle || step !== 'bengkel' || !position) {
      setScanningIntro(false);
      return;
    }
    setScanningIntro(true);
    const t = setTimeout(() => setScanningIntro(false), 900);
    return () => clearTimeout(t);
  }, [lockedVehicle, step, position?.lat, position?.lng]);

  const scan = useQuery({
    queryKey: ['sos-scan', position?.lat, position?.lng, activeVehicle],
    queryFn: () => emergencyApi.scan({ latitude: position!.lat, longitude: position!.lng, vehicle_type: activeVehicle }),
    enabled: !!lockedVehicle && !!position && step !== 'lokasi',
    staleTime: 60_000,
  });
  const workshops = scan.data?.workshops ?? [];
  const showScanAnim = scan.isPending || scanningIntro;
  // Routing skips workshops without a free mechanic, so the "priority" pick is the first one that has one.
  const priority = workshops.find((w) => w.available_mechanics > 0);

  const request = useMutation({
    mutationFn: async () => {
      const pos = position!;
      // Not logged in -> quick guest session (name + WhatsApp + GPS), then send the SOS.
      if (!user) await authApi.guest({ name: draft.guest.name, whatsapp: draft.guest.whatsapp, latitude: pos.lat, longitude: pos.lng });
      else if (needsPhone) await accountApi.update({ phone: draft.guest.whatsapp.trim() });
      return emergencyApi.request({
        latitude: pos.lat,
        longitude: pos.lng,
        vehicle_type: activeVehicle,
        problem_description: draft.problem.trim(),
        problem_category: draft.category,
        price_min: draft.range.min,
        price_max: draft.range.max,
        address_note: draft.addressNote || undefined,
        vehicle_plate: draft.plate || undefined,
        vehicle_id: draft.vehicleId || undefined,
      });
    },
    onSuccess: (o) => {
      clearDraft();
      navigate(`/orders/${o.id}`, { replace: true });
    },
  });

  const badRange = !!draft.range.min && !!draft.range.max && draft.range.min > draft.range.max;
  const firstInvalidTarget = (id: StepId): string | null => {
    switch (id) {
      case 'lokasi':
        return !position ? 'sos-location-section' : null;
      case 'bengkel':
        return scan.isSuccess && workshops.length === 0 ? 'sos-no-workshops' : null;
      case 'keluhan':
        if (draft.problem.trim().length < 5) return 'sos-problem';
        if (badRange) return 'sos-price';
        return null;
      case 'kontak':
        if (!user && draft.guest.name.trim().length < 2) return 'sos-guest-name';
        if ((!user || needsPhone) && !isIdPhone(draft.guest.whatsapp)) return 'sos-guest-wa';
        return null;
      default:
        return null;
    }
  };
  const isValid = (id: StepId) => firstInvalidTarget(id) === null;

  // Reset validation highlight whenever the active step changes.
  useEffect(() => {
    setTried(null);
  }, [step]);

  // Opened on a later step (refresh, shared link) with an earlier step incomplete: go back to that step.
  const firstInvalid = flow.steps.findIndex((s) => s.id !== 'kirim' && !isValid(s.id));
  useEffect(() => {
    if (!lockedVehicle) return;
    if (firstInvalid !== -1 && firstInvalid < flow.index) flow.go(flow.steps[firstInvalid].id, true);
  }, [lockedVehicle, firstInvalid, flow]);

  if (user && (user.role === 'WORKSHOP_OWNER' || user.role === 'ADMIN')) {
    return <Alert tone="warning">Fitur darurat hanya untuk pelanggan. Keluar terlebih dahulu untuk mencoba sebagai tamu.</Alert>;
  }

  // Direct visit to /emergency without ?vehicle= -> ask Motor vs Mobil first, then lock it in the URL.
  if (!lockedVehicle) {
    const chooseVehicle = (vehicle: VehicleType) => {
      update({ vehicle, vehicleTouched: true, vehiclePicked: false, vehicleId: '', plate: '' });
      setSearchParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.set('vehicle', vehicle);
          return next;
        },
        { replace: true },
      );
    };
    return (
      <div className="mx-auto w-full max-w-2xl" data-testid="sos-vehicle-gate">
        <ScreenHeader title="Bantuan Darurat (SOS)" back="/" backLabel="Kembali ke beranda" />
        <div className="rounded-2xl border border-line bg-card p-6 sm:p-8">
          <p className="text-xs font-bold tracking-wide text-emergency-ink uppercase">Bantuan Darurat 24 Jam</p>
          <h2 className="mt-2 text-2xl font-bold text-ink">Kendaraan apa yang sedang mogok?</h2>
          <p className="mt-1.5 text-sm text-ink-2">Pilih jenis kendaraan Anda agar bengkel siaga terdekat dalam radius 5 km langsung dihubungi.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              data-testid="sos-choose-motor"
              onClick={() => chooseVehicle('MOTOR')}
              className="group flex cursor-pointer items-center gap-3.5 rounded-xl border border-line bg-surface-low p-4 text-left transition hover:border-emergency hover:bg-emergency/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emergency"
            >
              <Icon name="two_wheeler" className="shrink-0 text-[1.75rem] text-emergency-ink" />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-ink">SOS Motor</span>
                <span className="mt-0.5 block text-xs text-ink-2">Panggil mekanik bengkel motor siaga terdekat.</span>
              </span>
            </button>
            <button
              type="button"
              data-testid="sos-choose-mobil"
              onClick={() => chooseVehicle('MOBIL')}
              className="group flex cursor-pointer items-center gap-3.5 rounded-xl border border-line bg-surface-low p-4 text-left transition hover:border-emergency hover:bg-emergency/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emergency"
            >
              <Icon name="directions_car" className="shrink-0 text-[1.75rem] text-emergency-ink" />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-ink">SOS Mobil</span>
                <span className="mt-0.5 block text-xs text-ink-2">Panggil mekanik bengkel mobil siaga terdekat.</span>
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const next = () => {
    const target = firstInvalidTarget(step);
    if (target) {
      setTried(step);
      jumpTo(target);
      return;
    }
    setTried(null);
    flow.next();
  };
  const selectedVehicle = matching.find((v) => v.id === draft.vehicleId);
  const problemLabel = PROBLEMS.find((p) => p.category === draft.category)?.label;
  const plateInput = <Input label="Plat nomor (opsional)" value={draft.plate} onChange={(e) => update({ plate: e.target.value })} placeholder="B 1234 XYZ" data-testid="sos-plate" />;

  const locationErr = tried === 'lokasi' && !position;
  const workshopErr = tried === 'bengkel' && scan.isSuccess && workshops.length === 0;
  const problemErr = tried === 'keluhan' && draft.problem.trim().length < 5 ? 'Ceritakan masalah kendaraan Anda minimal 5 karakter.' : undefined;
  const rangeErr = tried === 'keluhan' && badRange;
  const guestNameErr = tried === 'kontak' && !user && draft.guest.name.trim().length < 2 ? 'Masukkan nama Anda minimal 2 karakter.' : undefined;
  const guestWaErr =
    tried === 'kontak' && (!user || needsPhone) && !isIdPhone(draft.guest.whatsapp)
      ? draft.guest.whatsapp.trim()
        ? 'Nomor WhatsApp belum benar (mis. 0812…).'
        : 'Masukkan nomor WhatsApp Anda.'
      : undefined;

  const titles: Record<StepId, { title: string; description?: string }> = {
    lokasi: {
      title: `Di mana ${vehicleMeta.noun} Anda mogok?`,
      description: `Pakai GPS, cari nama jalan, atau ketuk peta di titik ${vehicleMeta.noun} Anda.`,
    },
    bengkel: {
      title: `Bengkel ${vehicleMeta.noun} siaga di sekitar Anda`,
      description: `Bengkel ${vehicleMeta.noun} dalam radius 5 km yang siap melayani panggilan darurat.`,
    },
    kendaraan: {
      title: `${vehicleMeta.label} yang mogok`,
      description: `Pilih dari ${vehicleMeta.noun} tersimpan atau isi plat ${vehicleMeta.noun} lain.`,
    },
    keluhan: {
      title: `Apa masalah pada ${vehicleMeta.noun} Anda?`,
      description: `Pilih yang paling dekat, lalu ceritakan singkat. Mekanik ${vehicleMeta.noun} membaca ini sebelum berangkat.`,
    },
    kontak: needsPhone
      ? { title: 'Nomor WhatsApp Anda', description: 'Akun Google tidak menyertakan nomor telepon. Mekanik menghubungi Anda lewat nomor ini.' }
      : { title: 'Siapa yang bisa dihubungi?', description: 'Tanpa akun tidak masalah, Anda masuk sebagai tamu.' },
    kirim: {
      title: `Periksa SOS ${vehicleMeta.label} sebelum mengirim`,
      description: `Setelah dikirim, bengkel ${vehicleMeta.noun} prioritas langsung menerima panggilan Anda.`,
    },
  };

  const summaryVehicleText = selectedVehicle
    ? `${vehicleMeta.label} · ${vehicleName(selectedVehicle)}`
    : draft.plate.trim()
      ? `${vehicleMeta.label} · ${draft.plate.trim()}`
      : vehicleMeta.label;

  const actionButtons = (
    <>
      {!flow.isFirst && (
        <ScreenAction variant="secondary" className="!w-auto shrink-0 px-5" onClick={flow.back} data-testid="step-back">
          Kembali
        </ScreenAction>
      )}
      {flow.isLast ? (
        <ScreenAction variant="danger" className="flex-1" onClick={() => request.mutate()} loading={request.isPending} data-testid="sos-submit">
          Kirim SOS
        </ScreenAction>
      ) : (
        <ScreenAction className="flex-1" onClick={next} disabled={step === 'bengkel' && showScanAnim} data-testid="step-next">
          Lanjut
        </ScreenAction>
      )}
    </>
  );

  return (
    <div className="mx-auto w-full">
      <ScreenHeader
        title={`Bantuan Darurat (SOS) ${vehicleMeta.label}`}
        subtitle={`Panggilan mekanik ${vehicleMeta.noun} siaga dalam radius 5 km dari lokasi Anda.`}
        back={flow.isFirst ? '/' : undefined}
        onBack={flow.isFirst ? undefined : flow.back}
        backLabel={flow.isFirst ? 'Kembali ke beranda' : 'Langkah sebelumnya'}
      />

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-7">
        {/* Main step card */}
        <section className="rounded-2xl border border-line bg-card p-5 sm:p-6 lg:col-span-7 xl:col-span-8">
          <StepProgress index={flow.index} total={flow.total} label={flow.active.label} tone="emergency" />
          <StepHeading stepKey={step} index={flow.index} total={flow.total} {...titles[step]} />

          {step === 'lokasi' && (
            <div className="flex flex-col gap-4">
              <div
                id="sos-location-section"
                className={cx(
                  'flex flex-col gap-4 rounded-xl border transition',
                  locationErr ? 'border-error bg-error/5 p-3.5 ring-1 ring-error/40 sm:p-4' : 'border-transparent',
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="danger" icon="my_location" onClick={geo.locate} loading={geo.locating} data-testid="sos-gps" id="sos-gps">
                    {position ? 'Ambil ulang GPS' : 'Gunakan GPS saya'}
                  </Button>
                  {position && (
                    <span className="inline-flex items-center gap-1.5 font-label text-xs text-ink-2" data-testid="sos-position">
                      <span className="h-2 w-2 rounded-full bg-success" aria-hidden />
                      {position.lat.toFixed(5)}, {position.lng.toFixed(5)}
                    </span>
                  )}
                </div>
                {geo.error && <Alert tone="warning">{geo.error}</Alert>}
                <PlaceSearch near={position} placeholder="Atau cari lokasi: nama jalan, daerah, patokan" onPick={(p) => geo.setPosition({ lat: p.lat, lng: p.lng })} />
                <MapPicker value={position} onChange={geo.setPosition} height={isDesktop ? 340 : 280} />
                <p className="-mt-2 font-label text-xs text-ink-3">Hasil pencarian menandai titik perkiraan. Ketuk peta untuk menggeser ke posisi kendaraan yang tepat.</p>
                {locationErr && (
                  <p role="alert" className="text-xs font-semibold text-error-ink">
                    Tentukan titik lokasi terlebih dahulu lewat GPS, pencarian alamat, atau ketuk peta.
                  </p>
                )}
              </div>
              <AddressHint
                point={position}
                useLabel="Salin ke patokan"
                onUse={(a) => update({ addressNote: (draft.addressNote.trim() && !draft.addressNote.includes(a) ? `${draft.addressNote.trim()} (${a})` : a).slice(0, 300) })}
              />
              <Input
                label="Patokan lokasi (opsional)"
                value={draft.addressNote}
                onChange={(e) => update({ addressNote: e.target.value })}
                placeholder="mis. Depan minimarket, sebelah SPBU"
              />
            </div>
          )}

          {step === 'bengkel' && (
            <div className="flex flex-col gap-4">
              {showScanAnim ? (
                <div className="flex flex-col gap-4" role="status" aria-live="polite" aria-busy="true" data-testid="sos-scanning">
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-emergency/35 bg-surface-low px-6 py-9 text-center">
                    <div className="relative flex h-20 w-20 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emergency/25" />
                      <span className="absolute inline-flex h-16 w-16 animate-pulse rounded-full border border-emergency/40 bg-emergency/10" />
                      <span className="relative grid h-14 w-14 place-items-center rounded-full border border-emergency/50 bg-emergency/15 text-emergency-ink">
                        <Icon name={vehicleMeta.icon} className="text-[1.75rem]" />
                      </span>
                    </div>
                    <h3 className="mt-5 text-base font-bold text-ink sm:text-lg">
                      Mencarikan bengkel {vehicleMeta.noun} siaga dalam radius 5 km…
                    </h3>
                    <p className="mt-1.5 max-w-md text-xs text-ink-2 sm:text-sm">
                      Memeriksa bengkel {vehicleMeta.noun} terdekat dan ketersediaan mekanik siaga di sekitar titik Anda.
                    </p>
                    <div className="mt-5 h-1.5 w-48 overflow-hidden rounded-full bg-surface-high">
                      <div className="h-full w-1/2 animate-pulse rounded-full bg-emergency" />
                    </div>
                  </div>
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-16 w-full rounded-xl" />
                </div>
              ) : scan.isError ? (
                <Alert tone="danger">
                  {errorMessage(scan.error)}{' '}
                  <button type="button" className="font-semibold underline" onClick={() => scan.refetch()}>
                    Coba lagi
                  </button>
                </Alert>
              ) : (
                <>
                  <PointsMap
                    origin={position!}
                    originLabel="Titik mogok Anda"
                    radiusMeters={scan.data.radius_meters}
                    points={workshops.map((w) => ({ id: w.id, lat: w.latitude, lng: w.longitude, label: w.name, highlight: w.id === priority?.id }))}
                    height={isDesktop ? 260 : 220}
                  />
                  {workshops.length === 0 ? (
                    <div
                      id="sos-no-workshops"
                      className={cx(
                        'flex flex-col items-start gap-3 rounded-xl border px-4 py-4 transition',
                        workshopErr ? 'border-error bg-error/10 ring-1 ring-error/40' : 'border-emergency/40 bg-emergency-soft',
                      )}
                      data-testid="sos-no-workshops"
                    >
                      <p role={workshopErr ? 'alert' : undefined} className={cx('text-sm', workshopErr ? 'font-semibold text-error-ink' : 'text-ink')}>
                        Belum ada bengkel {vehicleMeta.noun} siaga dalam radius 5 km dari titik ini. Coba geser titik lokasi di peta.
                      </p>
                      <Button variant="secondary" onClick={() => flow.go('lokasi')}>
                        Geser lokasi
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="rounded-xl border border-emergency/35 bg-emergency-soft px-4 py-3 text-sm text-ink-2">
                        Bengkel {vehicleMeta.noun} dipilih otomatis: yang ditandai <b className="text-ink">Prioritas</b> dihubungi lebih dulu. Jika tidak merespons dalam 2 menit,
                        permintaan pindah ke bengkel berikutnya.
                      </div>
                      <ul className="flex flex-col gap-2" data-testid="sos-workshops">
                        {workshops.map((w, i) => (
                          <li key={w.id} className={cx('flex items-center gap-3 rounded-xl border p-3.5', w.id === priority?.id ? 'border-success/40 bg-success-soft/50' : 'border-line bg-surface-low')}>
                            <span
                              className={cx(
                                'grid h-8 w-8 shrink-0 place-items-center rounded-full font-label text-xs font-bold',
                                w.id === priority?.id ? 'bg-success text-on-primary' : 'bg-canvas text-ink-2',
                              )}
                            >
                              {i + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-ink">{w.name}</p>
                              <p className="flex flex-wrap items-center gap-x-2 font-label text-xs text-ink-2">
                                {distance(w.distance_meters)} · <Stars value={w.top_mechanic_rating} />
                              </p>
                            </div>
                            {w.id === priority?.id ? <Badge tone="success">Prioritas</Badge> : w.available_mechanics === 0 && <Badge>Mekanik sibuk</Badge>}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {step === 'kendaraan' && (
            <div className="flex flex-col gap-3" role="radiogroup" aria-label="Kendaraan">
              {matching.map((v) => (
                <OptionCard
                  key={v.id}
                  checked={draft.vehicleId === v.id}
                  onSelect={() => update({ vehicleId: v.id, plate: v.plate ?? '', vehicleTouched: true, vehiclePicked: true })}
                  title={vehicleName(v)}
                  description={v.plate || undefined}
                  data-testid="sos-vehicle-option"
                />
              ))}
              <OptionCard
                checked={!draft.vehicleId}
                onSelect={() => update({ vehicleId: '', plate: '', vehicleTouched: true, vehiclePicked: true })}
                title={`${vehicleMeta.label} lain`}
                description="Isi platnya di bawah (opsional)"
                data-testid="sos-vehicle-other"
              />
              {!draft.vehicleId && plateInput}
            </div>
          )}

          {step === 'keluhan' && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {PROBLEMS.map((p) => {
                  const selected = draft.category === p.category;
                  return (
                    <button
                      type="button"
                      key={p.label}
                      aria-pressed={selected}
                      onClick={() =>
                        // Keep what the customer already typed; only fill in an empty box or replace another preset.
                        update({ category: p.category, ...(!draft.problem.trim() || PROBLEMS.some((x) => x.text === draft.problem) ? { problem: p.text } : {}) })
                      }
                      className={cx(
                        'flex min-h-12 cursor-pointer items-center rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition',
                        selected ? 'border-emergency bg-emergency-soft text-ink ring-1 ring-emergency' : 'border-line bg-surface-low text-ink-2 hover:border-emergency/50 hover:text-ink',
                      )}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <TextArea
                label="Apa yang terjadi?"
                required
                value={draft.problem}
                onChange={(e) => update({ problem: e.target.value })}
                placeholder={vehicleMeta.problemPlaceholder}
                maxLength={900}
                id="sos-problem"
                data-testid="sos-problem"
                error={problemErr}
              />
              {matching.length === 0 && plateInput}
              <div id="sos-price">
                <PriceRangeField value={draft.range} onChange={(range) => update({ range })} highlightError={rangeErr} />
              </div>
            </div>
          )}

          {step === 'kontak' && (
            <div className="flex flex-col gap-4">
              {!user && (
                <Input
                  id="sos-guest-name"
                  label="Nama Anda"
                  required
                  value={draft.guest.name}
                  onChange={(e) => update({ guest: { ...draft.guest, name: e.target.value } })}
                  placeholder="Nama lengkap"
                  data-testid="sos-guest-name"
                  error={guestNameErr}
                />
              )}
              <Input
                label="Nomor WhatsApp"
                inputMode="tel"
                required
                value={draft.guest.whatsapp}
                onChange={(e) => update({ guest: { ...draft.guest, whatsapp: e.target.value } })}
                placeholder="08xxxxxxxxxx"
                hint={needsPhone ? 'Disimpan di akun Anda, jadi cukup diisi sekali.' : 'Mekanik menghubungi Anda lewat nomor ini.'}
                id="sos-guest-wa"
                data-testid={needsPhone ? 'sos-user-wa' : 'sos-guest-wa'}
                error={guestWaErr}
              />
              {!user && (
                <p className="text-sm text-ink-2">
                  Sudah punya akun?{' '}
                  <Link to="/login" state={{ from: `/emergency?vehicle=${activeVehicle}&langkah=kontak` }} className="font-semibold text-primary hover:underline">
                    Masuk
                  </Link>{' '}
                  (isian Anda tetap tersimpan)
                </p>
              )}
            </div>
          )}

          {step === 'kirim' && (
            <div className="flex flex-col gap-5">
              <div className="rounded-xl border border-line bg-surface-low px-4" data-testid="sos-review">
                <ReviewRow label="Jenis layanan & kendaraan" onEdit={matching.length ? () => flow.go('kendaraan') : undefined}>
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span>SOS {vehicleMeta.label}</span>
                    {selectedVehicle && <span className="font-normal text-ink-2">· {vehicleName(selectedVehicle)}</span>}
                  </span>
                  {draft.plate && <span className="block text-xs font-normal text-ink-2">Plat {draft.plate}</span>}
                </ReviewRow>
                <ReviewRow label="Lokasi" onEdit={() => flow.go('lokasi')}>
                  {draft.addressNote || 'Titik di peta'}
                  {position && (
                    <span className="block font-label text-xs font-normal text-ink-2">
                      {position.lat.toFixed(5)}, {position.lng.toFixed(5)}
                    </span>
                  )}
                </ReviewRow>
                <ReviewRow label="Bengkel prioritas" onEdit={() => flow.go('bengkel')}>
                  {priority ? priority.name : `Semua bengkel ${vehicleMeta.noun} sedang sibuk, permintaan menunggu mekanik kosong`}
                  {workshops.length > 1 && <span className="block text-xs font-normal text-ink-2">{workshops.length - 1} bengkel lain siaga sebagai cadangan</span>}
                </ReviewRow>
                <ReviewRow label="Masalah" onEdit={() => flow.go('keluhan')}>
                  {problemLabel && <span className="block">{problemLabel}</span>}
                  <span className="block font-normal text-ink-2">{draft.problem.trim()}</span>
                </ReviewRow>
                <ReviewRow label="Kisaran biaya" onEdit={() => flow.go('keluhan')}>
                  {rangeLabel(draft.range)}
                </ReviewRow>
                <ReviewRow label="Kontak" onEdit={flow.steps.some((s) => s.id === 'kontak') ? () => flow.go('kontak') : undefined}>
                  {user ? user.name : draft.guest.name}
                  <span className="block text-xs font-normal text-ink-2">{needsPhone || !user ? draft.guest.whatsapp : user.phone}</span>
                </ReviewRow>
              </div>
              {request.error && (
                <Alert tone="danger">
                  {errorMessage(request.error)}
                  {errorCode(request.error) === 'ACTIVE_EMERGENCY_EXISTS' && (
                    <>
                      {' '}
                      <Link to="/orders" className="font-semibold underline">
                        Lihat pesanan aktif
                      </Link>
                    </>
                  )}
                </Alert>
              )}
              <SafetyBanner />
            </div>
          )}
        </section>

        {/* Desktop sticky summary & actions */}
        {isDesktop && (
          <aside className="sticky top-24 lg:col-span-5 xl:col-span-4">
            <div className="rounded-2xl border border-line bg-card p-6">
              <div className="border-b border-line pb-4">
                <p className="text-xs font-bold tracking-wide text-emergency-ink uppercase">Ringkasan SOS</p>
                <h2 className="mt-1 text-base font-bold text-ink">Bantuan Darurat {vehicleMeta.label}</h2>
              </div>

              <dl className="divide-y divide-line/70 text-sm">
                <div className="flex items-start justify-between gap-3 py-3">
                  <dt className="text-xs text-ink-3">Kendaraan</dt>
                  <dd className="text-right font-semibold text-ink">{summaryVehicleText}</dd>
                </div>
                <div className="flex items-start justify-between gap-3 py-3">
                  <dt className="text-xs text-ink-3">Titik lokasi</dt>
                  <dd className="max-w-[14rem] text-right text-xs font-medium text-ink">
                    {position ? draft.addressNote || `${position.lat.toFixed(4)}, ${position.lng.toFixed(4)}` : <span className="text-ink-3">Belum dipilih</span>}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 py-3">
                  <dt className="text-xs text-ink-3">Bengkel siaga</dt>
                  <dd className="max-w-[14rem] text-right text-xs font-medium text-ink">
                    {priority ? (
                      priority.name
                    ) : scan.isSuccess ? (
                      workshops.length > 0 ? (
                        `${workshops.length} bengkel siaga`
                      ) : (
                        <span className="text-error-ink">Belum tersedia</span>
                      )
                    ) : (
                      <span className="text-ink-3">Dicek setelah lokasi</span>
                    )}
                  </dd>
                </div>
                {draft.problem.trim() && (
                  <div className="flex items-start justify-between gap-3 py-3">
                    <dt className="text-xs text-ink-3">Keluhan</dt>
                    <dd className="max-w-[14rem] truncate text-right text-xs font-medium text-ink">{problemLabel || draft.problem.trim()}</dd>
                  </div>
                )}
                <div className="flex items-start justify-between gap-3 py-3">
                  <dt className="text-xs text-ink-3">Kisaran biaya</dt>
                  <dd className="text-right text-xs font-semibold text-ink">{rangeLabel(draft.range)}</dd>
                </div>
              </dl>

              <div className="mt-4 flex gap-2">{actionButtons}</div>

              <ul className="mt-4 space-y-2 border-t border-line pt-4 text-xs text-ink-3">
                <li>Bengkel {vehicleMeta.noun} siaga radius 5 km dihubungi otomatis.</li>
                <li>Jika tidak merespons dalam 2 menit, diteruskan ke bengkel cadangan.</li>
                <li>Harga pasti disepakati di lokasi setelah diagnosa.</li>
              </ul>
            </div>
          </aside>
        )}
      </div>

      {!isDesktop && <BottomBar>{actionButtons}</BottomBar>}
      {geo.dialog}
    </div>
  );
}

/** Budget range for the SOS. Empty = "Bisa dibicarakan" (the workshop sets the price after diagnosis). */
export function PriceRangeField({ value, onChange, highlightError }: { value: PriceRange; onChange: (r: PriceRange) => void; highlightError?: boolean }) {
  const same = (r: PriceRange) => (r.min ?? 0) === (value.min ?? 0) && (r.max ?? 0) === (value.max ?? 0);
  const num = (v: string) => (v ? Math.max(0, Math.round(Number(v))) || undefined : undefined);
  const invalid = !!value.min && !!value.max && value.min > value.max;
  return (
    <div
      className={cx(
        'flex flex-col gap-3 rounded-xl border bg-surface-low p-4 transition',
        invalid || highlightError ? 'border-error ring-1 ring-error/40' : 'border-line',
      )}
      data-testid="sos-price-range"
    >
      <div>
        <p className="font-label text-xs font-semibold text-ink">Kisaran biaya yang Anda siapkan</p>
        <p className="text-xs text-ink-3">Harga pasti ditentukan bengkel setelah diagnosa di lokasi. Pilih “Bisa dibicarakan” jika belum tahu.</p>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kisaran biaya">
        {PRICE_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            role="radio"
            aria-checked={same(p.range)}
            onClick={() => onChange(p.range)}
            className={cx(
              'h-9 cursor-pointer rounded-lg border px-3.5 font-label text-xs font-semibold transition',
              same(p.range) ? 'border-primary bg-primary text-on-primary' : 'border-line bg-card text-ink hover:border-primary/50',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Minimal (Rp)"
          type="number"
          min={0}
          step={5000}
          value={value.min ?? ''}
          onChange={(e) => onChange({ ...value, min: num(e.target.value) })}
          placeholder="0"
          aria-invalid={invalid ? true : undefined}
          className={invalid ? 'border-error ring-1 ring-error/35 focus:border-error focus:ring-error/30' : undefined}
        />
        <Input
          label="Maksimal (Rp)"
          type="number"
          min={0}
          step={5000}
          value={value.max ?? ''}
          onChange={(e) => onChange({ ...value, max: num(e.target.value) })}
          placeholder="Tanpa batas"
          aria-invalid={invalid ? true : undefined}
          className={invalid ? 'border-error ring-1 ring-error/35 focus:border-error focus:ring-error/30' : undefined}
        />
      </div>
      {invalid ? (
        <p role="alert" className="text-xs font-semibold text-error-ink">
          Nilai minimal lebih besar dari maksimal.
        </p>
      ) : (
        <p className="font-label text-xs text-ink-2">
          Dikirim ke bengkel: <b className="text-ink">{rangeLabel(value)}</b>
        </p>
      )}
    </div>
  );
}
