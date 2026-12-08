import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { statsApi, workshopApi } from '@/services/api/endpoints';
import { useAuth } from '@/services/auth/AuthProvider';
import { WelcomePrompts } from '@/components/layout/WelcomePrompts';
import type { Workshop } from '@/services/api/types';
import { StarRow, WorkshopFeatureCard } from '@/components/workshop/WorkshopComponents';
import { Icon, cx, SkeletonCards } from '@/components/ui';
import { ContinuousTabs } from '@/components/watermelon/continuous-tabs';
import { SplitAccordion } from '@/components/watermelon/split-accordion';
import { Reveal, RevealGroup, RevealItem } from '@/components/ui/motion';
import { GuidesScroll, GUIDES_SCROLL_QUERY, type ScrollGuide } from '@/components/ui/guides-scroll';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import photoBengkel from '@/assets/landing/bengkel.webp';
import photoBengkelSm from '@/assets/landing/bengkel-sm.webp';
import photoDarurat from '@/assets/landing/darurat.webp';
import photoDaruratSm from '@/assets/landing/darurat-sm.webp';
import photoMitra from '@/assets/landing/mitra.webp';
import photoMitraSm from '@/assets/landing/mitra-sm.webp';

const ADVANTAGES = [
  { tone: 'bg-primary', title: 'Jadwal tidak bentrok', text: 'Setiap jam punya batas jumlah pelanggan. Begitu Anda konfirmasi, jam itu langsung jadi milik Anda dan tidak bisa diambil orang lain.', foot: 'Diuji 100 pemesan sekaligus, tidak ada yang bentrok', footTone: 'text-primary' },
  { tone: 'bg-emergency', title: 'Bantuan darurat 5 km', text: 'Bengkel aktif terdekat yang punya mekanik siaga dihubungi lebih dulu. Jika tidak merespons dalam 2 menit, dialihkan otomatis.', foot: 'Pengalihan otomatis 2 menit', footTone: 'text-emergency-ink' },
  { tone: 'bg-success', title: 'Bayar ke QRIS bengkel', text: 'Bayar langsung ke QRIS milik bengkel, lalu unggah bukti. Bengkel memverifikasi dan status langsung terlihat di aplikasi.', foot: 'Setiap bukti bayar tercatat', footTone: 'text-success' },
  { tone: 'bg-navy', title: 'Rating mekanik dari ulasan', text: 'Setiap ulasan pelanggan memperbarui rating mekanik. Rating ini ikut menentukan prioritas penugasan panggilan darurat.', foot: 'Berdasarkan ulasan asli', footTone: 'text-ink' },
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
    a: 'Setelah pesanan dikonfirmasi dan harga ditetapkan, scan QRIS milik bengkel dari aplikasi m-banking atau e-wallet, lalu unggah foto atau screenshot bukti bayar. Bengkel memverifikasi bukti tersebut dan status pembayaran berubah menjadi Lunas.',
  },
  {
    q: 'Apakah pesanan bisa dibatalkan?',
    a: 'Bisa, dari halaman detail pesanan selama pesanan belum mulai dikerjakan dan pembayaran belum diverifikasi bengkel.',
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
  const [q, setQ] = useState('');
  const [guide, setGuide] = useState<Guide>('booking');
  // Verified list for the workshop cards, and real reviews for the testimonials section.
  const workshops = useQuery({ queryKey: ['workshops', {}], queryFn: () => workshopApi.list({}) });
  const list = workshops.data ?? [];
  const firstName = user?.name.split(' ')[0];
  const g = GUIDES[guide];
  const scrollGuide = useMediaQuery(GUIDES_SCROLL_QUERY);
  const accent = guide === 'sos' ? 'text-emergency-ink' : 'text-primary';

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

      {/* ---------------------------------------------- hero: what the service is, the two ways in, and search */}
      <section aria-labelledby="hero-title" className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
        <div>
          <h1 id="hero-title" className="font-display text-[2.25rem] leading-[1.08] text-ink sm:text-[3rem] lg:text-[3.5rem]">
            Servis kendaraan tanpa antre lama, <span className="text-primary">bantuan saat mogok.</span>
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-relaxed text-ink-2 sm:text-subtitle">
            {firstName ? `Halo, ${firstName}. ` : ''}Booking jam servis di bengkel terverifikasi, atau minta mekanik datang saat kendaraan mogok di jalan.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Link to="/servis/motor" data-testid="hero-booking" className={cx(LANDING_BUTTON, PRIMARY)}>
              Servis motor
            </Link>
            <Link to="/servis/mobil" className={cx(LANDING_BUTTON, SECONDARY)}>
              Servis mobil
            </Link>
            <Link to="/emergency" className="inline-flex h-12 items-center justify-center gap-1.5 px-2 text-sm font-bold text-emergency-ink hover:underline">
              <Icon name="e911_emergency" className="text-[1.25rem]" /> Mogok? Kirim SOS
            </Link>
          </div>
          <form
            role="search"
            className="mt-8 flex h-12 max-w-lg items-center gap-2 rounded-xl border border-line bg-card pr-1.5 pl-4 focus-within:border-primary"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(`/workshops?tab=cari${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`);
            }}
          >
            <Icon name="search" className="text-ink-2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama bengkel" aria-label="Cari bengkel" className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-2/70 focus:outline-none" />
            <button type="submit" className="h-9 shrink-0 rounded-lg bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-dark">
              Cari
            </button>
          </form>
        </div>

        <figure className="relative pb-8 lg:pb-0">
          <img
            src={photoBengkel}
            srcSet={`${photoBengkelSm} 640w, ${photoBengkel} 1600w`}
            sizes="(min-width: 1024px) 440px, 100vw"
            alt="Beberapa mobil sedang diservis di bengkel"
            width={1600}
            height={1067}
            fetchPriority="high"
            className="aspect-[4/3] w-full rounded-[1.75rem] object-cover lg:aspect-[4/5]"
          />
          {/* example ticket over the photo: shows what a booking gives you; the shadow lifts it off the picture */}
          <div aria-hidden className="absolute bottom-0 left-4 w-[15.625rem] rounded-2xl border border-line bg-card p-4 shadow-[0_20px_40px_-18px_rgb(0_0_0/0.85)] lg:-bottom-6 lg:-left-8">
            <p className="tabular-nums text-xs text-ink-2">Contoh tiket booking</p>
            <p className="mt-1.5 font-bold text-ink">Servis berkala mobil</p>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="tabular-nums text-xs text-ink-2">Jadwal</dt>
                <dd className="font-bold text-ink">Sabtu, 09.00</dd>
              </div>
              <div>
                <dt className="tabular-nums text-xs text-ink-2">Status</dt>
                <dd className="font-bold text-primary">
                  Dikonfirmasi
                </dd>
              </div>
            </dl>
          </div>
        </figure>
      </section>

      <PlatformNumbers />

      <div className="flex flex-col gap-24 pt-20 pb-6 sm:gap-28 sm:pt-24">
        {/* ---------------------------------------------- how it works: one guide per need, four numbered steps */}
        <section id="cara-kerja" aria-labelledby="cara-title" className="scroll-mt-24">
          {scrollGuide ? (
            <GuidesScroll
              heading={
                <div>
                  <h2 id="cara-title" className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">
                    Satu aplikasi, <span className="text-primary">tiga kebutuhan.</span>
                  </h2>
                  <p className="mt-3 text-subtitle text-ink-2 max-lg:hidden">Gulir untuk melihat setiap panduan, atau pilih tabnya.</p>
                </div>
              }
              guides={scrollGuides()}
            />
          ) : (
            <>
            <LandingHeading
              id="cara-title"
              title={
                <>
                  Satu aplikasi, <span className="text-primary">tiga kebutuhan.</span>
                </>
              }
              description="Pilih kebutuhan Anda. Setiap panduan terdiri dari 4 langkah."
            />
            <div className="no-scrollbar -mx-4 overflow-x-auto px-4">
              <ContinuousTabs label="Panduan" tabs={(Object.keys(GUIDES) as Guide[]).map((k) => ({ id: k, label: GUIDES[k].label }))} active={guide} onChange={setGuide} />
            </div>
            <p className="mt-4 max-w-2xl text-sm text-ink-2 sm:text-subtitle">{g.intro}</p>
            <RevealGroup key={guide} as="ol" className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {g.steps.map((s, i) => (
                <RevealItem as="li" key={s.title} className="flex flex-col rounded-2xl border border-line bg-card p-5">
                  <span className={cx('text-sm tabular-nums', accent)}>0{i + 1}</span>
                  <h3 className="mt-3 text-subtitle font-bold text-ink">{s.title}</h3>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-ink-2">{s.text}</p>
                  <p className="mt-4 border-t border-line pt-3 text-xs font-bold text-ink-3">{s.note}</p>
                </RevealItem>
              ))}
            </RevealGroup>
            <Link to={g.cta.to} className={cx(LANDING_BUTTON, 'mt-6', guide === 'sos' ? DANGER : guide === 'booking' ? PRIMARY : SECONDARY)}>
              {g.cta.label}
            </Link>
            </>
          )}
        </section>

        {/* ---------------------------------------------- verified workshops */}
        <section aria-labelledby="bengkel-title">
          <LandingHeading
            id="bengkel-title"
            title={
              <>
                Bengkel yang <span className="text-primary">sudah diperiksa.</span>
              </>
            }
            description="Data dan lokasi setiap bengkel dicek admin sebelum tampil di pencarian."
            action={
              <Link to="/workshops?tab=cari" className={cx(LANDING_BUTTON, SECONDARY)}>
                Lihat semua bengkel
              </Link>
            }
          />
          {workshops.isLoading ? (
            <SkeletonCards media count={8} label="Memuat bengkel…" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" />
          ) : (
            <RevealGroup className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {/* eight on desktop (two rows of four), four on phones so the section stays short */}
              {list.slice(0, 8).map((w, i) => (
                <RevealItem key={w.id} className={cx('flex [&>*]:w-full', i >= 4 && 'max-sm:hidden')}>
                  <WorkshopFeatureCard workshop={w} />
                </RevealItem>
              ))}
            </RevealGroup>
          )}
        </section>

        {/* ---------------------------------------------- emergency help */}
        <section aria-labelledby="sos-title" className="grid overflow-hidden rounded-[1.75rem] border border-line bg-surface-low md:grid-cols-2">
          <img
            src={photoDarurat}
            srcSet={`${photoDaruratSm} 640w, ${photoDarurat} 1600w`}
            sizes="(min-width: 768px) 500px, 100vw"
            alt="Mekanik memperbaiki bagian bawah mobil"
            loading="lazy"
            decoding="async"
            className="h-60 w-full object-cover sm:h-72 md:h-full"
          />
          <div className="p-7 sm:p-10">
            <h2 id="sos-title" className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">
              Mogok di jalan? <span className="text-emergency-ink">Kirim SOS, tanpa akun.</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-ink-2 sm:text-subtitle">
              Tentukan lokasi lewat GPS atau peta, pilih masalahnya, lalu kirim. Bengkel aktif terdekat yang punya mekanik siaga dihubungi lebih dulu.
            </p>
            <ul className="mt-6 divide-y divide-line border-y border-line text-sm text-ink">
              <li className="py-3">Cukup nama dan nomor WhatsApp</li>
              <li className="py-3">Dialihkan otomatis setelah 2 menit</li>
              <li className="py-3">Bayar lewat QRIS bengkel</li>
            </ul>
            <Link to="/emergency" className={cx(LANDING_BUTTON, DANGER, 'mt-8')}>
              <Icon name="e911_emergency" className="text-[1.25rem]" /> Minta bantuan darurat
            </Link>
          </div>
        </section>

        {/* ---------------------------------------------- the rules every order follows */}
        <section data-testid="advantages" aria-labelledby="adv-title">
          <LandingHeading
            id="adv-title"
            title={
              <>
                Aturan yang berlaku di <span className="text-primary">semua bengkel mitra.</span>
              </>
            }
            description="Empat aturan yang dijalankan sistem di setiap pesanan."
          />
          <RevealGroup className="grid gap-px overflow-hidden rounded-[1.75rem] border border-line bg-line sm:grid-cols-2">
            {ADVANTAGES.map((a) => (
              <RevealItem key={a.title} className="bg-canvas p-6 sm:p-8">
                <h3 className="text-lg font-bold text-ink">{a.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{a.text}</p>
                <p className={cx('mt-4 text-xs font-bold', a.footTone)}>
                  {a.foot}
                </p>
              </RevealItem>
            ))}
          </RevealGroup>
        </section>

        {/* ---------------------------------------------- real reviews */}
        <ReviewsSection workshops={list} />

        {/* ---------------------------------------------- FAQ */}
        <section aria-labelledby="faq-title" className="grid gap-8 md:grid-cols-[0.8fr_1.2fr] md:gap-12">
          <LandingHeading id="faq-title" title="Pertanyaan yang sering diajukan" description="Cara kerja bantuan darurat, antrean, dan pembayaran." />
          <Reveal>
            <SplitAccordion items={FAQ.map((f, i) => ({ id: String(i), title: f.q, content: f.a }))} />
          </Reveal>
        </section>

        {/* ---------------------------------------------- partner workshops */}
        <section aria-labelledby="mitra-title" className="grid overflow-hidden rounded-[1.75rem] border border-line bg-surface-low md:grid-cols-2">
          <div className="p-7 sm:p-10">
            <h2 id="mitra-title" className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">
              Punya bengkel? <span className="text-primary">Antrean jadi lebih rapi.</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-ink-2 sm:text-subtitle">
              Atur kapasitas per jam, mekanik, panggilan darurat dalam radius 5 km, dan verifikasi pembayaran QRIS dari satu dashboard.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link to="/register/workshop" className={cx(LANDING_BUTTON, PRIMARY)}>
                Daftarkan bengkel
              </Link>
              <Link to="/login" className={cx(LANDING_BUTTON, SECONDARY)}>
                Masuk portal mitra
              </Link>
            </div>
          </div>
          <img
            src={photoMitra}
            srcSet={`${photoMitraSm} 640w, ${photoMitra} 1600w`}
            sizes="(min-width: 768px) 500px, 100vw"
            alt="Mekanik berdiri di depan bengkel motor"
            loading="lazy"
            decoding="async"
            className="h-60 w-full object-cover sm:h-72 md:h-full"
          />
        </section>
      </div>
    </div>
  );
}

const LANDING_BUTTON = 'inline-flex h-12 items-center justify-center gap-2 rounded-lg px-6 text-sm font-bold transition';
const PRIMARY = 'bg-primary text-on-primary hover:bg-primary-dark';
const SECONDARY = 'border border-line bg-card text-ink hover:border-primary/60 [&_.material-symbols-outlined]:text-primary';
const DANGER = 'bg-emergency text-white hover:brightness-110';

/** Section heading: large title (the key words in the accent), muted line, optional action on the right. */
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

const GUIDE_PHOTOS: Record<Guide, { src: string; srcSm: string; alt: string }> = {
  booking: { src: photoBengkel, srcSm: photoBengkelSm, alt: 'Beberapa mobil sedang diservis di bengkel' },
  sos: { src: photoDarurat, srcSm: photoDaruratSm, alt: 'Mekanik memperbaiki bagian bawah mobil' },
  mitra: { src: photoMitra, srcSm: photoMitraSm, alt: 'Mekanik berdiri di depan bengkel motor' },
};

function scrollGuides(): ScrollGuide[] {
  return (Object.keys(GUIDES) as Guide[]).map((k) => ({
    id: k,
    label: GUIDES[k].label,
    intro: GUIDES[k].intro,
    steps: GUIDES[k].steps,
    cta: { ...GUIDES[k].cta, className: k === 'sos' ? DANGER : k === 'booking' ? PRIMARY : SECONDARY },
    photo: GUIDE_PHOTOS[k],
    accent: k === 'sos' ? 'text-emergency-ink' : 'text-primary',
  }));
}

type Guide = 'booking' | 'sos' | 'mitra';
type Step = { title: string; text: string; note: string };

const GUIDES: Record<Guide, { label: string; intro: string; steps: Step[]; cta: { label: string; to: string } }> = {
  booking: {
    label: 'Booking servis',
    intro: 'Untuk servis rutin tanpa antre lama. Pilih jam kedatangan, datang sesuai jadwal.',
    steps: [
      { title: 'Cari bengkel', text: 'Pilih Servis motor atau Servis mobil, atau cari nama bengkel terdekat dengan GPS. Bandingkan rating, jam buka, dan jenis kendaraan yang dilayani.', note: 'Halaman Servis & Cari bengkel' },
      { title: 'Pilih paket & jadwal', text: 'Pilih paket servis, tanggal, lalu jam kedatangan. Sisa tempat tampil di setiap jam; jika penuh, Anda masuk daftar tunggu otomatis.', note: 'Halaman detail bengkel' },
      { title: 'Konfirmasi & bayar QRIS', text: 'Masuk atau daftar akun, tekan konfirmasi untuk mendapat nomor antrean. Lalu scan QRIS bengkel dan unggah bukti bayar.', note: 'Halaman Pembayaran' },
      { title: 'Datang & servis', text: 'Tunjukkan kode QR atau nomor pesanan ke petugas bengkel. Setelah selesai, beri ulasan untuk mekanik.', note: 'Menu “Pesanan saya”' },
    ],
    cta: { label: 'Mulai booking', to: '/workshops?tab=booking' },
  },
  sos: {
    label: 'Bantuan darurat',
    intro: 'Untuk kendaraan yang mogok di jalan. Bisa dipakai tanpa akun.',
    steps: [
      { title: 'Tekan SOS', text: 'Tekan tombol bulat oranye “SOS” di kanan bawah layar. Belum punya akun? Cukup isi nama dan nomor WhatsApp, Anda masuk sebagai tamu.', note: 'Tombol SOS di kanan bawah' },
      { title: 'Tentukan lokasi & kendala', text: 'Gunakan GPS atau klik titik di peta, lalu pilih masalahnya: aki, ban, mesin mogok, atau kehabisan bensin.', note: 'Halaman Bantuan darurat' },
      { title: 'Bengkel terdekat dihubungi', text: 'Kami mencari bengkel aktif dalam radius 5 km. Bengkel punya 2 menit untuk merespons; jika tidak, otomatis dialihkan ke bengkel berikutnya.', note: 'Otomatis, tanpa perlu menelepon' },
      { title: 'Mekanik datang', text: 'Pantau status secara langsung, hubungi mekanik lewat telepon atau WhatsApp. Setelah selesai, bayar via QRIS dan beri ulasan.', note: 'Halaman tracking SOS' },
    ],
    cta: { label: 'Minta bantuan darurat', to: '/emergency' },
  },
  mitra: {
    label: 'Untuk pemilik bengkel',
    intro: 'Untuk UMKM bengkel yang ingin antrean lebih rapi dan dijangkau pelanggan baru.',
    steps: [
      { title: 'Daftarkan bengkel', text: 'Isi data pemilik dan bengkel, jam buka, kapasitas booking per jam, lalu tandai lokasi bengkel di peta.', note: 'Menu Gabung mitra' },
      { title: 'Diverifikasi admin', text: 'Admin memeriksa data bengkel. Setelah disetujui, bengkel tampil di pencarian dan bisa menerima panggilan darurat.', note: 'Status tampil di portal mitra' },
      { title: 'Atur layanan & tim', text: 'Tambahkan layanan dan harga, daftarkan mekanik beserta keahliannya, atur kapasitas per jam, dan unggah QRIS bengkel.', note: 'Menu Pengaturan bengkel dan Teknisi' },
      { title: 'Terima pesanan & SOS', text: 'Pantau antrean hari ini, terima panggilan darurat dalam 2 menit, kerjakan pesanan, dan verifikasi bukti bayar pelanggan.', note: 'Ringkasan di portal mitra' },
    ],
    cta: { label: 'Daftarkan bengkel', to: '/register/workshop' },
  },
};

/** Testimonials from real customer reviews of the best-rated workshops (nothing invented). */
function ReviewsSection({ workshops }: { workshops: Workshop[] }) {
  const rated = [...workshops].filter((w) => w.total_reviews > 0).sort((a, b) => b.avg_rating - a.avg_rating).slice(0, 3);
  const results = useQueries({ queries: rated.map((w) => ({ queryKey: ['reviews', w.id, 'featured'], queryFn: () => workshopApi.reviews(w.id, { limit: 5 }) })) });
  const reviews = results
    .flatMap((r, i) => (r.data ?? []).map((rv) => ({ ...rv, workshop: rated[i].name })))
    .filter((r) => r.rating >= 4 && r.comment)
    .slice(0, 3);
  if (reviews.length === 0) return null;
  const total = rated.reduce((s, w) => s + w.total_reviews, 0);
  const avg = rated.reduce((s, w) => s + w.avg_rating * w.total_reviews, 0) / Math.max(1, total);
  return (
    <section data-testid="real-reviews">
      <LandingHeading
        title="Ulasan dari pelanggan"
        action={
          <span className="flex items-center gap-2">
            <StarRow rating={Math.round(avg)} className="[&_svg]:h-5 [&_svg]:w-5" />
            <span className="text-subtitle font-bold text-ink">{avg.toFixed(1)} / 5</span>
          </span>
        }
      />
      <RevealGroup className="grid gap-3 md:grid-cols-3">
        {reviews.map((r) => (
          <RevealItem key={r.id} className="flex">
            <figure className={'flex w-full flex-col gap-4 rounded-2xl border border-line bg-card p-5'}>
              <StarRow rating={r.rating} />
              <blockquote className="flex-1 text-sm leading-relaxed text-ink">“{r.comment}”</blockquote>
              <figcaption className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-surface-high text-sm font-bold text-primary">
                  {r.customer_name
                    .split(' ')
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </span>
                <span>
                  <span className="block text-sm font-bold text-ink">{r.customer_name}</span>
                  <span className="block text-xs text-ink-2">{r.workshop}</span>
                </span>
              </figcaption>
            </figure>
          </RevealItem>
        ))}
      </RevealGroup>
    </section>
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
    s.avg_emergency_response_minutes != null ? { value: `${Number(s.avg_emergency_response_minutes).toLocaleString('id-ID')} mnt`, label: 'rata-rata bengkel merespons SOS' } : null,
  ].filter((x): x is { value: string; label: string } => !!x);
  return (
    <div role="group" aria-label="RodaSiaga dalam angka" data-testid="platform-numbers">
      <RevealGroup className="mt-14 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-line py-8 sm:grid-cols-3 lg:mt-20 lg:grid-cols-5">
        {items.map((i) => (
          <RevealItem key={i.label}>
            <p className="text-[1.75rem] leading-none font-bold text-ink tabular-nums">{i.value}</p>
            <p className="mt-1.5 text-xs text-ink-2">{i.label}</p>
          </RevealItem>
        ))}
      </RevealGroup>
    </div>
  );
}
