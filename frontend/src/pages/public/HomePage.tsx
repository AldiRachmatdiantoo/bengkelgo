import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { sparePartApi, statsApi, workshopApi } from '@/services/api/endpoints';
import { useAuth } from '@/services/auth/AuthProvider';
import { useGeolocation } from '@/hooks/useGeolocation';
import { WelcomePrompts } from '@/components/layout/WelcomePrompts';
import { SosVehicleModal } from '@/components/layout/SosVehicleModal';
import type { PublicSparePart, Workshop } from '@/services/api/types';
import { StarRow, WorkshopFeatureCard, areaOf } from '@/components/workshop/WorkshopComponents';
import { Icon, Modal, cx, SkeletonCards } from '@/components/ui';
import { SplitAccordion } from '@/components/watermelon/split-accordion';
import { Reveal, RevealGroup, RevealItem } from '@/components/ui/motion';
import { SPARE_PART_CATEGORY, SPARE_PART_VEHICLE_LABEL, distance, rupiah, sparePartDummyPhoto } from '@/utils/format';
import photoMitra from '@/assets/landing/mitra.webp';
import photoMitraSm from '@/assets/landing/mitra-sm.webp';

const ADVANTAGES = [
  { metric: '0', unit: 'bentrok', title: 'Slot kapasitas per jam', text: 'Setiap jam punya batas kuota. Saat Anda konfirmasi, slot langsung terkunci.' },
  { metric: '5 km', unit: 'radius SOS', title: 'Pengalihan otomatis 2 menit', text: 'Bengkel aktif terdekat dihubungi dulu; tanpa respons, dialihkan otomatis.' },
  { metric: '1', unit: 'tagihan jelas', title: 'Rincian sebelum bayar', text: 'Jasa servis, spare part, jasa admin, dan jasa DOKU tertulis lengkap sebelum Anda membayar.' },
  { metric: 'Asli', unit: 'dari ulasan', title: 'Rating mekanik terukur', text: 'Skor mekanik berasal dari ulasan pesanan selesai dan menentukan prioritas SOS.' },
];

const FAQ = [
  {
    q: 'Bagaimana cara memesan mekanik darurat saat kendaraan mogok di jalan?',
    a: 'Tekan tombol Bantuan Darurat, tentukan lokasi lewat GPS atau klik peta, lalu ceritakan kendalanya. Tanpa akun pun bisa: cukup isi nama dan nomor WhatsApp. Kami menghubungi bengkel aktif dalam radius 5 km; jika bengkel tidak merespons dalam 2 menit, permintaan dialihkan otomatis ke bengkel berikutnya.',
  },
  {
    q: 'Bagaimana jika jam yang saya pilih sudah penuh?',
    a: 'Setiap bengkel menentukan berapa pelanggan yang bisa dilayani per jam, jadi jadwal tidak akan bentrok. Jika jam pilihan Anda penuh, Anda masuk daftar tunggu dan otomatis terkonfirmasi begitu ada tempat kosong.',
  },
  {
    q: 'Bagaimana cara membayar servis?',
    a: 'Setelah pesanan dikonfirmasi dan harga ditetapkan, pilih metode bayar (QRIS, transfer virtual account, atau DANA). Rincian tagihan dan totalnya tampil sebelum Anda membayar, dan statusnya berubah menjadi Lunas secara otomatis. Dana baru diteruskan ke bengkel setelah Anda mengonfirmasi servis selesai.',
  },
  {
    q: 'Apakah pesanan bisa dibatalkan?',
    a: 'Bisa, dari halaman detail pesanan selama pesanan belum mulai dikerjakan dan pesanan belum dibayar.',
  },
  {
    q: 'Apakah saya harus punya akun?',
    a: 'Booking servis terjadwal memerlukan akun pelanggan agar tiket dan riwayat tersimpan. Bantuan darurat bisa digunakan sebagai tamu.',
  },
];

export default function HomePage() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { user } = useAuth();
  const geo = useGeolocation();
  const [q, setQ] = useState('');
  const [serviceModal, setServiceModal] = useState<'PICK' | 'MOTOR' | 'MOBIL' | null>(null);
  const [sosModalOpen, setSosModalOpen] = useState(false);
  // GPS-aware workshop & popular spare parts queries (coupled to Hero GPS state).
  const workshopParams = geo.position
    ? { latitude: geo.position.lat, longitude: geo.position.lng, sort: 'distance' as const }
    : {};
  const workshops = useQuery({
    queryKey: ['workshops', workshopParams],
    queryFn: () => workshopApi.list(workshopParams),
  });
  const list = workshops.data ?? [];

  const sparePartParams = {
    available_only: true,
    limit: 4,
    ...(geo.position
      ? { latitude: geo.position.lat, longitude: geo.position.lng, sort: 'distance' as const }
      : {}),
  };
  const spareParts = useQuery({
    queryKey: ['home-spare-parts', sparePartParams],
    queryFn: () => sparePartApi.list(sparePartParams),
  });
  const popularParts = spareParts.data ?? [];
  const firstName = user?.name.split(' ')[0];

  useEffect(() => {
    if (hash === '#cara-kerja') {
      const t = setTimeout(() => document.getElementById('cara-kerja')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
      return () => clearTimeout(t);
    }
    // Old links (/#booking, /#cari, /#sos) now live on the search page.
    const legacy = hash === '#booking' ? 'booking' : hash === '#cari' ? 'cari' : hash === '#sos' ? 'sos' : null;
    if (legacy) navigate(`/workshops?tab=${legacy}`, { replace: true });
  }, [hash, navigate]);

  return (
    <div className="mx-auto flex w-full flex-col">
      <WelcomePrompts />
      <SosVehicleModal open={sosModalOpen} onClose={() => setSosModalOpen(false)} />
      {geo.dialog}

      <Modal
        open={serviceModal !== null}
        onClose={() => setServiceModal(null)}
        title={
          serviceModal === 'PICK'
            ? 'Pilih jenis kendaraan'
            : serviceModal === 'MOTOR'
              ? 'Pilih layanan Servis Motor'
              : 'Pilih layanan Servis Mobil'
        }
        icon={
          serviceModal === 'PICK'
            ? 'car_repair'
            : serviceModal === 'MOTOR'
              ? 'two_wheeler'
              : 'directions_car'
        }
        tone="info"
        actions={
          <>
            {serviceModal && serviceModal !== 'PICK' && (
              <button
                type="button"
                onClick={() => setServiceModal('PICK')}
                className="h-9 rounded-lg px-3.5 text-sm font-semibold text-ink-2 transition hover:bg-surface hover:text-ink"
              >
                Kembali
              </button>
            )}
            <button
              type="button"
              onClick={() => setServiceModal(null)}
              className="h-9 rounded-lg px-3.5 text-sm font-semibold text-ink-2 transition hover:bg-surface hover:text-ink"
            >
              Batal
            </button>
          </>
        }
      >
        {serviceModal === 'PICK' ? (
          <>
            <p>Pilih kendaraan yang ingin Anda servis, atau langsung lihat semua bengkel.</p>
            <div className="mt-4 grid gap-2.5">
              <button
                type="button"
                data-testid="modal-servis-motor"
                onClick={() => setServiceModal('MOTOR')}
                className="group flex items-center gap-3.5 rounded-xl border border-line bg-surface-low p-3.5 text-left transition hover:border-primary hover:bg-primary/10"
              >
                <Icon name="two_wheeler" className="shrink-0 text-[1.4rem] text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">Servis Motor</span>
                  <span className="mt-0.5 block text-xs text-ink-2">Booking di bengkel motor atau panggil mekanik ke rumah.</span>
                </span>
              </button>

              <button
                type="button"
                data-testid="modal-servis-mobil"
                onClick={() => setServiceModal('MOBIL')}
                className="group flex items-center gap-3.5 rounded-xl border border-line bg-surface-low p-3.5 text-left transition hover:border-primary hover:bg-primary/10"
              >
                <Icon name="directions_car" className="shrink-0 text-[1.4rem] text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">Servis Mobil</span>
                  <span className="mt-0.5 block text-xs text-ink-2">Booking di bengkel mobil atau layanan home service.</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setServiceModal(null);
                  navigate('/workshops?tab=booking');
                }}
                className="mt-1 inline-flex items-center justify-center rounded-lg py-2 text-xs font-semibold text-ink-2 transition hover:text-ink"
              >
                Lihat semua bengkel booking
              </button>
            </div>
          </>
        ) : (
          (() => {
            const isMotor = serviceModal === 'MOTOR';
            const noun = isMotor ? 'motor' : 'mobil';
            const base = isMotor ? '/servis/motor' : '/servis/mobil';
            return (
              <>
                <p>Mau datang langsung ke bengkel atau panggil mekanik ke lokasi Anda?</p>
                <div className="mt-4 grid gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setServiceModal(null);
                      navigate(`${base}?mode=booking`, { state: { searchIntro: true } });
                    }}
                    className="group flex items-center gap-3.5 rounded-xl border border-line bg-surface-low p-3.5 text-left transition hover:border-primary hover:bg-primary/10"
                  >
                    <Icon name="car_repair" className="shrink-0 text-[1.4rem] text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-ink">Booking di bengkel</span>
                      <span className="mt-0.5 block text-xs text-ink-2">Cari bengkel {noun} tersedia, pilih paket & jadwal datang.</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setServiceModal(null);
                      navigate(`${base}?mode=home`);
                    }}
                    className="group flex items-center gap-3.5 rounded-xl border border-line bg-surface-low p-3.5 text-left transition hover:border-primary hover:bg-primary/10"
                  >
                    <Icon name="home_repair_service" className="shrink-0 text-[1.4rem] text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-ink">Home service</span>
                      <span className="mt-0.5 block text-xs text-ink-2">Panggil mekanik {noun} datang ke rumah atau lokasi Anda.</span>
                    </span>
                  </button>
                </div>
              </>
            );
          })()
        )}
      </Modal>

      {/* ---------------------------------------------- hero: compact Swiss utility, GPS-first bar + 3 direct actions */}
      <section aria-labelledby="hero-title" className="pt-2 sm:pt-4">
        <div className="max-w-3xl">
          <h1 id="hero-title" className="font-display text-[2rem] leading-[1.08] tracking-tight text-ink sm:text-[2.75rem] lg:text-[3.25rem]">
            Servis kendaraan tanpa antre, bantuan darurat di jalan.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-2 sm:text-base">
            {firstName ? `Halo, ${firstName}. ` : ''}Aktifkan GPS untuk cari bengkel terdekat, booking jadwal servis, kirim SOS saat mogok, atau cek stok spare part.
          </p>
        </div>

        {/* GPS-First Utility Bar */}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
          <button
            type="button"
            onClick={geo.locate}
            disabled={geo.locating}
            data-testid="hero-gps-btn"
            className={cx(
              'inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition disabled:opacity-60',
              geo.position
                ? 'border-primary/60 bg-primary/10 text-primary'
                : 'border-line bg-card text-ink hover:border-primary/60 hover:bg-surface-low',
            )}
          >
            <Icon name={geo.locating ? 'progress_activity' : 'my_location'} className={cx('text-[1.15rem]', geo.locating && 'animate-spin', geo.position ? 'text-primary' : 'text-ink-2')} />
            {geo.locating ? (
              <span>Mencari lokasi…</span>
            ) : geo.position ? (
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
                GPS aktif
              </span>
            ) : (
              <span>Gunakan GPS Saya</span>
            )}
          </button>

          <form
            role="search"
            className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-card pr-1.5 pl-4 transition focus-within:border-primary"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(`/workshops?tab=cari${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`);
            }}
          >
            <Icon name="search" className="shrink-0 text-ink-2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari daerah, mis. Wonokromo"
              aria-label="Cari bengkel berdasarkan daerah"
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-2/70 focus:outline-none"
            />
            <button type="submit" className="h-9 shrink-0 cursor-pointer rounded-lg bg-primary px-5 text-sm font-bold text-on-primary transition hover:bg-primary-dark">
              Cari
            </button>
          </form>
        </div>

        {geo.error && (
          <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs text-emergency-ink">
            <Icon name="error" className="text-[1rem]" />
            <span>{geo.error}</span>
          </p>
        )}

        {/* Compact Direct Action Strip (Swiss Utility / Gojek-style) */}
        <div
          aria-label="Aksi cepat"
          className="mt-4 grid grid-cols-1 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card md:grid-cols-3 md:divide-x md:divide-y-0"
        >
          <button
            type="button"
            data-testid="hero-booking"
            onClick={() => setServiceModal('PICK')}
            className="group flex cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          >
            <Icon name="car_repair" className="shrink-0 text-[1.35rem] text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-ink">Booking Servis</span>
              <span className="block truncate text-xs text-ink-2">Motor &amp; Mobil · Tanpa antre</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSosModalOpen(true)}
            data-testid="hero-sos"
            className="group flex cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-emergency/[0.06] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emergency"
          >
            <Icon name="auto_towing" className="shrink-0 text-[1.35rem] text-emergency-ink" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-ink">Bantuan Darurat (SOS)</span>
              <span className="block truncate text-xs font-medium text-emergency-ink">Tanpa akun · Radius 5 km</span>
            </span>
          </button>

          <Link
            to="/katalog"
            data-testid="hero-catalog"
            className="group flex items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          >
            <Icon name="manufacturing" className="shrink-0 text-[1.35rem] text-ink-2 transition group-hover:text-ink" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-ink">Katalog Spare Part</span>
              <span className="block truncate text-xs text-ink-2">Cek stok · Pasang tanpa ongkir</span>
            </span>
          </Link>
        </div>
      </section>

      <PlatformNumbers />

      <div className="flex flex-col gap-20 pt-10 pb-6 sm:gap-24 sm:pt-12">
        {/* ---------------------------------------------- nearest / verified workshops (GPS-aware, 4 cards) */}
        <section aria-labelledby="bengkel-title" data-testid="home-workshops">
          <LandingHeading
            id="bengkel-title"
            title={geo.position ? 'Bengkel terdekat dari posisi Anda' : 'Pilih bengkel dari lokasi dan rating'}
            description={
              geo.position
                ? 'Diurutkan otomatis dari bengkel aktif terdekat dengan lokasi GPS Anda.'
                : 'Semua bengkel sudah diverifikasi admin. Aktifkan GPS untuk mengurutkan dari yang terdekat.'
            }
            action={
              <Link to="/workshops?tab=cari" className={cx(LANDING_BUTTON, SECONDARY)}>
                Lihat semua bengkel
              </Link>
            }
          />
          {workshops.isLoading ? (
            <SkeletonCards media count={4} label="Memuat bengkel…" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" />
          ) : (
            <RevealGroup className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {list.slice(0, 4).map((w) => (
                <RevealItem key={w.id} className="flex [&>*]:w-full">
                  <WorkshopFeatureCard workshop={w} />
                </RevealItem>
              ))}
            </RevealGroup>
          )}
        </section>

        {/* ---------------------------------------------- popular spare parts catalog (GPS-aware, 4 cards) */}
        {(spareParts.isLoading || popularParts.length > 0) && (
          <section aria-labelledby="katalog-title" data-testid="home-spare-parts">
            <LandingHeading
              id="katalog-title"
              title={geo.position ? 'Spare part tersedia di sekitar Anda' : 'Katalog spare part populer'}
              description="Cek stok dan harga suku cadang di bengkel mitra — sekalian pasang langsung saat servis tanpa ongkir."
              action={
                <Link to="/katalog" className={cx(LANDING_BUTTON, SECONDARY)}>
                  Lihat semua katalog
                </Link>
              }
            />
            {spareParts.isLoading ? (
              <SkeletonCards media count={4} label="Memuat katalog spare part…" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" />
            ) : (
              <RevealGroup className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                {popularParts.slice(0, 4).map((part) => (
                  <RevealItem key={part.id} className="flex [&>*]:w-full">
                    <HomeSparePartCard part={part} />
                  </RevealItem>
                ))}
              </RevealGroup>
            )}
          </section>
        )}

        {/* ---------------------------------------------- how it works: compact 3-step (01 / 02 / 03) with tabs */}
        <HowItWorksSection onOpenSos={() => setSosModalOpen(true)} />

        {/* ---------------------------------------------- emergency SOS horizontal banner */}
        <section
          aria-labelledby="sos-title"
          data-testid="home-sos-banner"
          className="relative overflow-hidden rounded-2xl border border-emergency/40 bg-surface-low"
        >
          <div aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-emergency" />
          <div className="flex flex-col gap-6 p-6 pl-7 sm:p-8 sm:pl-9 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
            <div className="min-w-0 flex-1">
              <span className="text-xs font-bold tracking-wide text-emergency-ink uppercase">Bantuan Darurat Jalan</span>
              <h2 id="sos-title" className="mt-3 font-display text-[1.5rem] leading-tight text-ink sm:text-[1.875rem]">
                Mogok di jalan? Kirim SOS tanpa akun.
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">
                Tentukan titik GPS atau peta, pilih kendala kendaraan, lalu sistem langsung menghubungi bengkel aktif terdekat yang punya mekanik siaga.
              </p>

              <ul className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-line/80 pt-4 text-xs sm:text-sm">
                <li className="flex items-center gap-2 font-semibold text-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-emergency" aria-hidden />
                  Tanpa akun
                  <span className="font-normal text-ink-3">(nama &amp; WhatsApp)</span>
                </li>
                <li className="flex items-center gap-2 font-semibold text-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-emergency" aria-hidden />
                  Radius 5 km
                </li>
                <li className="flex items-center gap-2 font-semibold text-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-emergency" aria-hidden />
                  Otomatis alihkan 2 menit
                </li>
              </ul>
            </div>

            <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col lg:items-end">
              <button type="button" onClick={() => setSosModalOpen(true)} className={cx(LANDING_BUTTON, DANGER, 'w-full cursor-pointer sm:w-auto')}>
                Kirim SOS Sekarang
              </button>
              <span className="text-center text-xs text-ink-3 lg:text-right">Gratis kirim permintaan · Bayar setelah harga disepakati</span>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------- the rules every order follows (compact 4-col Swiss strip) */}
        <section data-testid="advantages" aria-labelledby="adv-title">
          <LandingHeading
            id="adv-title"
            title="Aturan yang berlaku di semua bengkel mitra."
            description="Empat standar sistem yang berjalan otomatis di setiap pesanan."
          />
          <RevealGroup className="grid grid-cols-1 divide-y divide-line border-y border-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {ADVANTAGES.map((a, idx) => (
              <RevealItem
                key={a.title}
                className={cx(
                  'py-5 sm:p-6',
                  idx >= 2 && 'sm:border-t sm:border-line lg:border-t-0',
                  idx % 2 === 1 && 'sm:border-l sm:border-line',
                )}
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-2xl font-bold tracking-tight text-ink tabular-nums sm:text-[1.75rem]">
                    {a.metric}
                  </span>
                  <span className="text-xs font-semibold text-ink-3">{a.unit}</span>
                </div>
                <h3 className="mt-2.5 text-sm font-bold text-ink">{a.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">{a.text}</p>
              </RevealItem>
            ))}
          </RevealGroup>
        </section>

        {/* ---------------------------------------------- real reviews */}
        <ReviewsSection workshops={list} />

        {/* ---------------------------------------------- FAQ */}
        <section aria-labelledby="faq-title" data-testid="home-faq" className="grid items-start gap-6 border-t border-line pt-12 md:grid-cols-[0.8fr_1.2fr] md:gap-12 md:pt-14">
          <Reveal className="md:sticky md:top-24">
            <h2 id="faq-title" className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">
              Pertanyaan yang sering diajukan
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-2 sm:text-subtitle">
              Cara kerja bantuan darurat, kuota antrean per jam, dan pembayaran.
            </p>
          </Reveal>
          <Reveal>
            <SplitAccordion items={FAQ.map((f, i) => ({ id: String(i), title: f.q, content: f.a }))} />
          </Reveal>
        </section>

        {/* ---------------------------------------------- partner workshops: solid green contrast block */}
        <section
          aria-labelledby="mitra-title"
          data-testid="home-mitra-banner"
          className="grid overflow-hidden rounded-[1.75rem] bg-primary text-on-primary md:grid-cols-[1.25fr_0.75fr]"
        >
          <div className="flex flex-col justify-between p-7 sm:p-10 lg:p-12">
            <div>
              <span className="inline-flex items-center rounded-full border border-on-primary/25 px-3 py-1 text-xs font-bold tracking-wide text-on-primary uppercase">
                Untuk Pemilik Bengkel
              </span>
              <h2 id="mitra-title" className="mt-4 font-display text-[1.875rem] leading-[1.1] tracking-tight text-on-primary sm:text-[2.375rem]">
                Punya bengkel? Antrean jadi lebih rapi.
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-relaxed font-medium text-on-primary/85 sm:text-subtitle">
                Atur kapasitas per jam, kelola tim mekanik, terima panggilan darurat dalam radius 5 km, dan pantau pembayaran dari satu dashboard.
              </p>
            </div>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                to="/register/workshop"
                className={cx(LANDING_BUTTON, 'bg-on-primary text-ink hover:bg-canvas')}
              >
                Daftarkan bengkel
              </Link>
              <Link
                to="/login"
                className={cx(LANDING_BUTTON, 'border-2 border-on-primary/45 bg-transparent text-on-primary hover:border-on-primary hover:bg-on-primary/10')}
              >
                Masuk portal mitra
              </Link>
            </div>
          </div>
          <div className="relative min-h-[15rem] md:min-h-full">
            <img
              src={photoMitra}
              srcSet={`${photoMitraSm} 640w, ${photoMitra} 1600w`}
              sizes="(min-width: 768px) 440px, 100vw"
              alt="Mekanik berdiri di depan bengkel motor"
              loading="lazy"
              decoding="async"
              className="h-60 w-full object-cover sm:h-72 md:absolute md:inset-0 md:h-full"
            />
          </div>
        </section>
      </div>
    </div>
  );
}

const LANDING_BUTTON = 'inline-flex h-12 items-center justify-center gap-2 rounded-lg px-6 text-sm font-bold transition';
const PRIMARY = 'bg-primary text-on-primary hover:bg-primary-dark';
const SECONDARY = 'border border-line bg-card text-ink hover:border-primary/60';
const DANGER = 'bg-emergency text-on-emergency hover:bg-emergency-dark';

/** Section heading: clean single-color title, muted subtitle, optional action on the right. */
function LandingHeading({ id, title, description, action }: { id?: string; title: React.ReactNode; description?: string; action?: React.ReactNode }) {
  return (
    <Reveal className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
      <div className="max-w-2xl">
        <h2 id={id} className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">
          {title}
        </h2>
        {description && <p className="mt-3 text-sm leading-relaxed text-ink-2 sm:text-subtitle">{description}</p>}
      </div>
      {action}
    </Reveal>
  );
}

type Guide = 'booking' | 'sos' | 'mitra';
type Step = { num: string; title: string; text: string; note: string };

const GUIDE_ORDER: Guide[] = ['booking', 'sos', 'mitra'];

const GUIDES: Record<Guide, { label: string; intro: string; steps: Step[]; cta: { label: string; to: string; tone: 'primary' | 'danger' | 'secondary' } }> = {
  booking: {
    label: 'Booking Servis',
    intro: 'Untuk servis rutin tanpa antre lama. Pilih jam kedatangan, datang sesuai jadwal.',
    steps: [
      {
        num: '01',
        title: 'Pilih bengkel & paket',
        text: 'Cari bengkel terdekat lewat GPS atau kategori kendaraan, lalu pilih paket servis dan spare part bila perlu.',
        note: 'Halaman Servis & Katalog',
      },
      {
        num: '02',
        title: 'Tentukan jam kedatangan',
        text: 'Pilih tanggal dan slot jam yang tersedia. Kuota per jam dibatasi agar jadwal tidak bentrok; jika penuh, otomatis masuk daftar tunggu.',
        note: 'Halaman detail bengkel',
      },
      {
        num: '03',
        title: 'Datang & bayar',
        text: 'Tunjukkan nomor pesanan saat tiba di bengkel, bayar sesuai rincian tagihan, konfirmasi servis selesai, lalu beri ulasan.',
        note: 'Menu Pesanan Saya',
      },
    ],
    cta: { label: 'Mulai booking', to: '/workshops?tab=booking', tone: 'primary' },
  },
  sos: {
    label: 'Darurat SOS',
    intro: 'Untuk kendaraan yang mogok di jalan. Bisa langsung digunakan tanpa akun.',
    steps: [
      {
        num: '01',
        title: 'Tentukan lokasi & kendala',
        text: 'Buka Bantuan Darurat tanpa akun—cukup isi nama, nomor WhatsApp, titik GPS atau peta, lalu pilih jenis kendala.',
        note: 'Halaman Bantuan Darurat',
      },
      {
        num: '02',
        title: 'Bengkel 5 km dihubungi',
        text: 'Sistem menghubungi bengkel aktif terdekat yang punya mekanik siaga. Jika tanpa respons dalam 2 menit, otomatis dialihkan.',
        note: 'Otomatis tanpa menelepon',
      },
      {
        num: '03',
        title: 'Mekanik datang ke lokasi',
        text: 'Pantau status penanganan secara langsung, hubungi mekanik via telepon/WhatsApp, lalu bayar sesuai rincian tagihan.',
        note: 'Halaman tracking SOS',
      },
    ],
    cta: { label: 'Kirim SOS sekarang', to: '/emergency', tone: 'danger' },
  },
  mitra: {
    label: 'Mitra Bengkel',
    intro: 'Untuk UMKM bengkel yang ingin antrean rapi dan dijangkau pelanggan sekitar.',
    steps: [
      {
        num: '01',
        title: 'Daftarkan profil bengkel',
        text: 'Lengkapi data bengkel, tandai lokasi di peta, atur jam operasional dan kapasitas per jam untuk diverifikasi admin.',
        note: 'Menu Gabung Mitra',
      },
      {
        num: '02',
        title: 'Atur layanan, stok & tim',
        text: 'Tambahkan daftar layanan, katalog spare part, mekanik beserta keahliannya, serta rekening pencairan.',
        note: 'Portal Mitra Bengkel',
      },
      {
        num: '03',
        title: 'Terima booking & panggilan SOS',
        text: 'Kelola antrean harian, tanggapi panggilan darurat radius 5 km dalam 2 menit, dan tarik saldo dari satu dashboard.',
        note: 'Ringkasan harian mitra',
      },
    ],
    cta: { label: 'Daftarkan bengkel', to: '/register/workshop', tone: 'secondary' },
  },
};

/** Compact Swiss Utility "Cara Kerja": 3 pill tabs + 3 numbered columns (01 / 02 / 03) separated by crisp 1px lines. */
function HowItWorksSection({ onOpenSos }: { onOpenSos: () => void }) {
  const [active, setActive] = useState<Guide>('booking');
  const current = GUIDES[active];
  const ctaToneClass = current.cta.tone === 'danger' ? DANGER : current.cta.tone === 'primary' ? PRIMARY : SECONDARY;

  return (
    <section id="cara-kerja" aria-labelledby="cara-title" data-testid="how-it-works" className="scroll-mt-24">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h2 id="cara-title" className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">
            Cara kerja dalam tiga langkah.
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-2 sm:text-subtitle">{current.intro}</p>
        </div>

        {current.cta.to === '/emergency' ? (
          <button type="button" onClick={onOpenSos} className={cx(LANDING_BUTTON, ctaToneClass, 'w-full shrink-0 cursor-pointer sm:w-auto')}>
            {current.cta.label}
          </button>
        ) : (
          <Link to={current.cta.to} className={cx(LANDING_BUTTON, ctaToneClass, 'w-full shrink-0 sm:w-auto')}>
            {current.cta.label}
          </Link>
        )}
      </div>

      {/* 3 compact pill tabs */}
      <div role="tablist" aria-label="Pilih alur cara kerja" className="mt-6 flex flex-wrap gap-2">
        {GUIDE_ORDER.map((key) => {
          const isActive = active === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`cara-panel-${key}`}
              data-testid={`cara-tab-${key}`}
              onClick={() => setActive(key)}
              className={cx(
                'h-9 cursor-pointer rounded-full border px-4 text-xs font-bold transition sm:text-sm',
                isActive
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink',
              )}
            >
              {GUIDES[key].label}
            </button>
          );
        })}
      </div>

      {/* 3 numbered columns separated by thin 1px border-line */}
      <div
        id={`cara-panel-${active}`}
        role="tabpanel"
        className="mt-6 grid grid-cols-1 divide-y divide-line border-y border-line md:grid-cols-3 md:divide-x md:divide-y-0"
      >
        {current.steps.map((step) => (
          <div key={step.num} className="flex flex-col py-6 md:px-6 md:py-7 first:md:pl-0 last:md:pr-0">
            <span className="font-display text-[2.5rem] leading-none font-light tracking-tight text-ink-3 tabular-nums sm:text-[3rem]">
              {step.num}
            </span>
            <h3 className="mt-4 text-base font-bold text-ink">{step.title}</h3>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-2">{step.text}</p>
            <p className="mt-4 text-xs font-medium text-ink-3">{step.note}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Real customer reviews of the best-rated workshops (nothing invented), shown with the area instead of the name. */
function ReviewsSection({ workshops }: { workshops: Workshop[] }) {
  const rated = [...workshops].filter((w) => w.total_reviews > 0).sort((a, b) => b.avg_rating - a.avg_rating).slice(0, 3);
  const results = useQueries({ queries: rated.map((w) => ({ queryKey: ['reviews', w.id, 'featured'], queryFn: () => workshopApi.reviews(w.id, { limit: 5 }) })) });
  const reviews = results
    .flatMap((r, i) => (r.data ?? []).map((rv) => ({ ...rv, area: areaOf(rated[i].address, rated[i].name), workshopName: rated[i].name })))
    .filter((r) => r.rating >= 4 && r.comment && !r.comment.toLowerCase().includes(r.workshopName.toLowerCase()))
    .slice(0, 3);
  if (reviews.length === 0) return null;
  const total = rated.reduce((s, w) => s + w.total_reviews, 0);
  const avg = rated.reduce((s, w) => s + w.avg_rating * w.total_reviews, 0) / Math.max(1, total);
  return (
    <section aria-labelledby="ulasan-title" data-testid="real-reviews">
      <LandingHeading
        id="ulasan-title"
        title="Ulasan dari pelanggan"
        description="Ulasan terverifikasi dari pesanan servis yang telah selesai di bengkel mitra."
        action={
          <span className="inline-flex items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 py-2">
            <StarRow rating={Math.round(avg)} className="[&_svg]:h-4 [&_svg]:w-4" />
            <span className="text-sm font-bold text-ink tabular-nums">{avg.toFixed(1)} / 5</span>
            <span className="text-xs text-ink-3 tabular-nums">({total.toLocaleString('id-ID')} ulasan)</span>
          </span>
        }
      />
      <RevealGroup className="grid gap-3 sm:gap-4 md:grid-cols-3">
        {reviews.map((r) => (
          <RevealItem key={r.id} className="flex">
            <figure className="flex w-full flex-col justify-between gap-5 rounded-2xl border border-line bg-card p-5">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <StarRow rating={r.rating} />
                  <span className="text-xs font-bold text-ink-2 tabular-nums">{r.rating}.0</span>
                </div>
                <blockquote className="text-sm leading-relaxed text-ink">“{r.comment}”</blockquote>
              </div>
              <figcaption className="flex items-center gap-3 border-t border-line/70 pt-3.5">
                <img src="/default-avatar.svg" alt="" className="h-9 w-9 shrink-0 rounded-full border border-line object-cover" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-ink">{r.customer_name}</span>
                  <span className="block truncate text-xs text-ink-2">Bengkel di {r.area}</span>
                </span>
              </figcaption>
            </figure>
          </RevealItem>
        ))}
      </RevealGroup>
    </section>
  );
}

/** Compact spare part showcase card for the landing page: studio dummy photo, availability badge, price & direct link. */
function HomeSparePartCard({ part }: { part: PublicSparePart }) {
  const cat = SPARE_PART_CATEGORY[part.category] ?? SPARE_PART_CATEGORY.LAINNYA;
  return (
    <Link
      to={`/workshops/${part.workshop_id}?part=${part.id}`}
      data-testid="home-spare-part-card"
      className="group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-card transition duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_16px_32px_-16px_rgb(0_0_0/0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-art">
        <img
          src={sparePartDummyPhoto(part.category)}
          alt={part.name}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
          data-testid="home-spare-part-photo"
        />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-card/85 via-card/25 to-transparent" />

        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-canvas/75 px-2.5 py-1 text-[0.6875rem] font-semibold text-ink backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          Tersedia
        </span>

        {part.distance_meters != null && (
          <span className="absolute top-2.5 right-2.5 inline-flex items-center rounded-full border border-primary/35 bg-canvas/80 px-2.5 py-1 text-[0.6875rem] font-bold text-primary backdrop-blur-md tabular-nums">
            {distance(part.distance_meters)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <span className="inline-flex w-fit items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-[0.6875rem] font-semibold text-ink-2">
          <span>{cat.label}</span>
          <span className="text-ink-3">·</span>
          <span>{SPARE_PART_VEHICLE_LABEL[part.vehicle_type]}</span>
        </span>

        <h3 className="mt-2.5 line-clamp-2 text-sm leading-snug font-bold text-ink transition-colors group-hover:text-primary sm:text-subtitle">
          {part.name}
        </h3>

        <p className="mt-1.5 truncate text-xs text-ink-2">{areaOf(part.workshop_address, part.workshop_name)}</p>

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3">
            <span className="text-sm font-extrabold text-ink tabular-nums sm:text-base">{rupiah(part.price)}</span>
            <span className="shrink-0 text-xs font-bold text-primary">Pasang</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

/** Real counts from the API (GET /stats/public); hidden until there is something to show. */
function PlatformNumbers() {
  const { data: s } = useQuery({ queryKey: ['public-stats'], queryFn: statsApi.public, staleTime: 5 * 60_000 });
  if (!s || s.active_workshops === 0) return null;
  const items = [
    { value: s.active_workshops.toLocaleString('id-ID'), label: 'bengkel mitra aktif' },
    { value: s.active_mechanics.toLocaleString('id-ID'), label: 'mekanik siaga' },
    { value: s.completed_orders.toLocaleString('id-ID'), label: 'servis & bantuan selesai' },
    s.avg_platform_rating ? { value: `${Number(s.avg_platform_rating).toFixed(1)}/5`, label: `rating dari ${s.total_reviews.toLocaleString('id-ID')} ulasan` } : null,
    s.avg_emergency_response_minutes != null ? { value: `${Number(s.avg_emergency_response_minutes).toLocaleString('id-ID')} mnt`, label: 'rata-rata respons SOS' } : null,
  ].filter((x): x is { value: string; label: string } => !!x);
  const colsClass = items.length === 4 ? 'lg:grid-cols-4' : items.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-5';
  return (
    <div role="group" aria-label="SOS dalam angka" data-testid="platform-numbers" className="mt-6 border-y border-line py-4 sm:mt-7 sm:py-5">
      <RevealGroup className={cx('grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3', colsClass)}>
        {items.map((i) => (
          <RevealItem key={i.label} className="min-w-0">
            <p className="text-[1.5rem] leading-none font-bold tracking-tight text-ink tabular-nums sm:text-[1.75rem]">{i.value}</p>
            <p className="mt-1.5 text-xs text-ink-2">{i.label}</p>
          </RevealItem>
        ))}
      </RevealGroup>
    </div>
  );
}
