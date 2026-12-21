import { AdminSearchBox } from './AdminSearchBox';
import { SosVehicleModal } from './SosVehicleModal';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, m } from 'framer-motion';
import { useAuth } from '@/services/auth/AuthProvider';
import { adminApi, orderApi, ownerApi } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import type { Role, User } from '@/services/api/types';
import { BrandMark, Icon, Toaster, cx, toast, Skeleton, SkeletonPage } from '@/components/ui';
import { PageFade } from '@/components/ui/motion';
import { useProtectedImage } from '@/hooks/useProtectedImage';
import { NotificationProvider, useOptionalNotifications } from '@/services/notifications/NotificationCenter';
import { NotificationRow } from '@/pages/shared/NotificationsPage';

type NavItem = { to: string; label: string; icon: string; end?: boolean; search?: string; /** Shorter label for the desktop bar. */ short?: string };

const ROLE_LABEL: Record<Role, string> = { CUSTOMER: 'Pelanggan', GUEST: 'Tamu', WORKSHOP_OWNER: 'Pemilik Bengkel', ADMIN: 'Admin Platform' };

/** Where each portal starts. */
const PORTAL_HOME: Partial<Record<Role, { to: string; title: string }>> = {
  WORKSHOP_OWNER: { to: '/owner', title: 'Portal Mitra' },
  ADMIN: { to: '/admin', title: 'Admin Platform' },
};

export function Brand({ suffix, sub, light, compact }: { suffix?: string; sub?: string; light?: boolean; compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5" role={compact ? 'img' : undefined} aria-label={compact ? `RodaSiaga${suffix ?? ''}` : undefined}>
      <BrandMark className="h-9 w-9" />
      {/* compact: very narrow phones keep only the logo mark so the portal top bar fits in 375px */}
      <span className={cx('leading-none', compact && 'max-[25rem]:hidden')}>
        <span className={cx('text-[1.125rem] font-bold tracking-tight', light ? 'text-white' : 'text-ink')}>
          Roda<span className={light ? 'text-sky' : 'text-primary'}>Siaga</span>
          {suffix && <span className={light ? 'text-sky' : 'text-primary'}>{suffix}</span>}
        </span>
        {sub && <span className="mt-1 block font-label text-[0.625rem] font-semibold tracking-[0.04em] text-ink-3 uppercase">{sub}</span>}
      </span>
    </span>
  );
}

function useLogout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return () => {
    // Leave protected pages first so the route guard doesn't bounce to /login.
    navigate('/');
    void logout();
  };
}

/** Profile photo (Akun saya) when there is one, otherwise the first letter of the name. */
function Avatar({ user, size = 'md' }: { user: User; size?: 'sm' | 'md' }) {
  const img = useProtectedImage(user.photo_url ?? null);
  return (
    <m.span
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
      className={cx(
        'grid shrink-0 place-items-center overflow-hidden rounded-full bg-navy font-label font-bold text-white ring-0 ring-primary/25 transition-shadow hover:ring-4',
        size === 'sm' ? 'h-8 w-8 text-xs' : 'h-9 w-9 text-sm',
      )}
    >
      {user.photo_url && img.url ? (
        <img src={img.url} alt="" className="h-full w-full object-cover" data-testid="header-avatar-photo" />
      ) : (
        <img src="/default-avatar.svg" alt="" className="h-full w-full object-cover" />
      )}
    </m.span>
  );
}

/** Click-outside dropdown used by the account menus. */
function Dropdown({ trigger, children, align = 'right', label, width = 'w-60' }: { trigger: (open: boolean) => ReactNode; children: ReactNode; align?: 'left' | 'right'; label?: string; width?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={label} className="flex items-center rounded-full">
        {trigger(open)}
      </button>
      <AnimatePresence>
        {open && (
          <m.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            style={{ transformOrigin: align === 'right' ? 'top right' : 'top left' }}
            className={cx('absolute top-full z-[1100] mt-2 overflow-hidden rounded-xl border border-line bg-card py-2 shadow-lift', width, align === 'right' ? 'right-0' : 'left-0')}
          >
            {children}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MenuItem({ to, icon, children, onClick, danger }: { to?: string; icon: string; children: ReactNode; onClick?: () => void; danger?: boolean }) {
  const cls = cx('flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-semibold hover:bg-surface-low', danger ? 'text-emergency-ink' : 'text-ink');
  return to ? (
    <Link to={to} className={cls}>
      <Icon name={icon} /> {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      <Icon name={icon} /> {children}
    </button>
  );
}

/** Pages that belong to the owner/admin portal (order detail is shared with customers). */
const isPortalPath = (p: string) => p.startsWith('/owner') || p.startsWith('/admin') || p.startsWith('/orders/');

function UnreadBadge() {
  const n = useOptionalNotifications();
  return n && n.unread > 0 ? <span className="rounded-full bg-emergency px-1.5 py-0.5 text-[0.625rem] font-bold text-on-emergency">{n.unread}</span> : null;
}

/** Where each role's notification history lives (inside its own shell). */
const NOTIF_PAGE: Record<Role, string> = { CUSTOMER: '/notifications', GUEST: '/notifications', WORKSHOP_OWNER: '/owner/notifications', ADMIN: '/admin/notifications' };

/** Bell with unread count; opens the latest notifications, with a link to the full history. */
function NotificationBell({ role }: { role: Role }) {
  const n = useOptionalNotifications();
  if (!n) return null;
  const latest = n.items.slice(0, 6);
  return (
    <Dropdown
      label={`${n.unread} notifikasi belum dibaca`}
      width="w-[min(92vw,22rem)]"
      trigger={() => (
        <span className="relative grid h-10 w-10 place-items-center rounded-lg bg-surface-low text-ink hover:bg-surface" data-testid="notif-bell">
          <Icon name={n.unread ? 'notifications_active' : 'notifications'} />
          {n.unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-emergency px-1 font-label text-[0.625rem] font-bold text-on-emergency">{n.unread > 99 ? '99+' : n.unread}</span>
          )}
        </span>
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 pt-1 pb-2.5">
        <p className="text-sm font-bold text-ink">Notifikasi</p>
        {n.unread > 0 && (
          <button type="button" onClick={n.markAllRead} className="font-label text-xs font-semibold text-primary hover:underline">
            Tandai semua dibaca
          </button>
        )}
      </div>
      {latest.length ? (
        <ul className="max-h-[60vh] overflow-y-auto">
          {latest.map((x) => (
            <li key={x.id} className="border-b border-line last:border-0">
              <NotificationRow n={x} compact onOpen={() => n.markRead(x.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-sm text-ink-3">Belum ada notifikasi.</p>
      )}
      <Link to={NOTIF_PAGE[role]} className="block border-t border-line px-4 pt-2.5 pb-1 text-center font-label text-sm font-bold text-primary hover:underline" data-testid="notif-all">
        Lihat semua notifikasi
      </Link>
    </Dropdown>
  );
}

/** Picks the shell by page: owner/admin portal on their pages, customer-facing site everywhere else. */
export function AppLayout() {
  const { user, loading } = useAuth();
  const { pathname, hash } = useLocation();
  useEffect(() => {
    // Links with an #anchor scroll to their section themselves.
    if (!hash) window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (loading) {
    return (
      // Sign-in check on first load: the outline of a page (top bar + content), not a spinner.
      <div className="min-h-screen">
        <div className="border-b border-line bg-card">
          <div className="mx-auto flex h-14 max-w-[73.5rem] items-center gap-3 px-5 sm:h-16 sm:px-8 lg:px-10">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="ml-auto h-9 w-9 rounded-full" />
          </div>
        </div>
        <div className="mx-auto max-w-[73.5rem] px-5 py-8 sm:px-8 lg:px-10">
          <SkeletonPage label="Menyiapkan RodaSiaga…" />
        </div>
      </div>
    );
  }
  const inPortal = !!user && isPortalPath(pathname);
  return (
    <>
      <NotificationProvider user={user}>
        {inPortal && user.role === 'WORKSHOP_OWNER' ? <OwnerShell user={user} /> : inPortal && user.role === 'ADMIN' ? <AdminShell user={user} /> : <PublicShell />}
      </NotificationProvider>
      <Toaster />
    </>
  );
}

// ---------------------------------------------------------------- public / customer
const PUBLIC_NAV: NavItem[] = [
  { to: '/', label: 'Beranda', icon: 'home', end: true },
  { to: '/emergency', label: 'Bantuan darurat', icon: 'e911_emergency' },
  { to: '/workshops', search: '?tab=booking', label: 'Booking servis', short: 'Booking', icon: 'calendar_month' },
  { to: '/workshops', search: '?tab=cari', label: 'Cari bengkel', short: 'Cari bengkel', icon: 'storefront' },
  { to: '/katalog', label: 'Katalog spare part', short: 'Katalog', icon: 'inventory_2' },
  { to: '/register/workshop', label: 'Gabung mitra', icon: 'handshake' },
];

const FLOW_SCREEN = /^\/(emergency|register\/workshop|workshops\/[^/]+|orders\/[^/]+(\/pay)?)\/?$/;

function PublicShell() {
  const { user } = useAuth();
  const doLogout = useLogout();
  const [open, setOpen] = useState(false);
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const { pathname, hash, search } = useLocation();
  useEffect(() => {
    setOpen(false);
    setSosModalOpen(false);
  }, [pathname, hash, search]);
  const portal = user ? PORTAL_HOME[user.role] : undefined;
  const isActive = (l: NavItem) => (l.search ? pathname === l.to && search === l.search : l.end ? pathname === l.to && !hash : pathname.startsWith(l.to));
  // Booking flow screens (Figma): on phones they run full screen with their own back button and bottom bar, so the
  // site header, footer and SOS button step aside.
  const flow = FLOW_SCREEN.test(pathname);

  return (
    // overflow-x-clip: full-bleed landing bands use 100vw; clip (not hidden) keeps the sticky header working.
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className={cx('sticky top-0 z-[1000] bg-card shadow-header sm:bg-card/95 sm:backdrop-blur-xl', flow && 'hidden md:block')}>
        <div className="mx-auto flex h-14 max-w-[73.5rem] items-center gap-4 px-4 sm:h-20 sm:px-8 lg:px-10">
          <Link to="/" aria-label="RodaSiaga beranda" className="shrink-0">
            <Brand />
          </Link>
          {/* Menu sits on the right, next to the account actions. */}
          <nav className="ml-auto hidden items-center gap-1 lg:flex">
            {/* SOS is already the red button on the right, so the desktop bar skips it. */}
            {PUBLIC_NAV.filter((l) => l.to !== '/emergency').map((l) => (
              <Link
                key={l.label}
                to={{ pathname: l.to, search: l.search }}
                className={cx(
                  'rounded-md px-2.5 py-1.5 font-label text-xs font-semibold whitespace-nowrap transition',
                  isActive(l) ? 'bg-primary-fixed/30 font-bold text-primary' : 'text-ink-2 hover:text-primary',
                )}
              >
                {l.short ?? l.label}
              </Link>
            ))}
            {!user && (
              <Link to="/login" className="px-3 py-1.5 font-label text-sm font-bold text-primary hover:underline">
                Masuk
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-2">
            {portal && (
              <Link to={portal.to} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-navy px-3 font-label text-sm font-semibold whitespace-nowrap text-white shadow-sm hover:bg-navy/90 sm:px-4">
                <Icon name="space_dashboard" />
                <span className="hidden sm:inline">Ke {portal.title}</span>
                <span className="sm:hidden">Portal</span>
              </Link>
            )}
            {user && !portal && <NotificationBell role={user.role} />}
            {user ? (
              <div className="hidden sm:block">
              <Dropdown trigger={() => <Avatar user={user} />}>
                <div className="border-b border-line px-4 pt-1 pb-3">
                  <p className="truncate text-sm font-bold text-ink">{user.name}</p>
                  <p className="font-label text-xs text-ink-3">{ROLE_LABEL[user.role]}</p>
                </div>
                {portal ? (
                  <MenuItem to={portal.to} icon="space_dashboard">
                    {portal.title}
                  </MenuItem>
                ) : (
                  <>
                    <MenuItem to="/akun" icon="account_circle">
                      Akun saya
                    </MenuItem>
                    <MenuItem to="/orders" icon="receipt_long">
                      Pesanan saya
                    </MenuItem>
                    <MenuItem to="/vehicles" icon="garage">
                      Kendaraan saya
                    </MenuItem>
                    <MenuItem to="/notifications" icon="notifications">
                      Notifikasi
                    </MenuItem>
                  </>
                )}
                <MenuItem icon="logout" onClick={doLogout} danger>
                  Keluar
                </MenuItem>
              </Dropdown>
              </div>
            ) : (
              <Link to="/login" aria-label="Masuk" className="hidden h-9 w-9 place-items-center rounded-full bg-navy text-white hover:bg-navy/90 sm:grid">
                <Icon name="person" />
              </Link>
            )}
            <button className="grid h-10 w-10 place-items-center rounded-lg hover:bg-sky lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>
              <Icon name={open ? 'close' : 'menu'} />
            </button>
          </div>
        </div>
        {open && (
          <nav className="flex flex-col gap-1 border-t border-line bg-card px-4 py-3 lg:hidden">
            {PUBLIC_NAV.map((l) =>
              l.to === '/emergency' ? (
                <button
                  key={l.label}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setSosModalOpen(true);
                  }}
                  className={cx('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-3 text-left font-semibold', isActive(l) ? 'bg-sky text-primary' : 'text-ink')}
                >
                  <Icon name={l.icon} /> {l.label}
                </button>
              ) : (
                <Link
                  key={l.label}
                  to={{ pathname: l.to, search: l.search }}
                  className={cx('flex items-center gap-3 rounded-lg px-3 py-3 font-semibold', isActive(l) ? 'bg-sky text-primary' : 'text-ink')}
                >
                  <Icon name={l.icon} /> {l.label}
                </Link>
              ),
            )}
            {user ? (
              <>
                {!portal && (
                  <>
                    <Link to="/akun" className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold text-ink">
                      <Icon name="account_circle" /> Akun saya
                    </Link>
                    <Link to="/orders" className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold text-ink">
                      <Icon name="receipt_long" /> Pesanan saya
                    </Link>
                    <Link to="/vehicles" className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold text-ink">
                      <Icon name="garage" /> Kendaraan saya
                    </Link>
                    <Link to="/notifications" className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold text-ink">
                      <Icon name="notifications" /> Notifikasi
                    </Link>
                  </>
                )}
                <button onClick={doLogout} className="flex items-center gap-3 rounded-lg px-3 py-3 text-left font-semibold text-emergency-ink">
                  <Icon name="logout" /> Keluar ({user.name})
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold text-ink">
                  <Icon name="login" /> Masuk
                </Link>
                <Link to="/register" className="flex items-center gap-3 rounded-lg px-3 py-3 font-semibold text-ink">
                  <Icon name="person_add" /> Daftar akun
                </Link>
              </>
            )}
          </nav>
        )}
      </header>

      <VerifyEmailStrip />
      <main className={cx('mx-auto w-full max-w-[73.5rem] flex-1', flow ? 'px-[1.375rem] pt-5 pb-36 sm:px-8 md:pt-10' : 'px-5 py-8 sm:px-8 sm:py-12 lg:px-10')}>
        <PageFade key={pathname}>
          <Outlet />
        </PageFade>
      </main>

      <footer className={cx('border-t border-line bg-card', flow && 'hidden')}>
        <div className="mx-auto grid max-w-[73.5rem] gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.6fr_1fr_1fr_1fr] lg:px-10">
          <div className="max-w-sm">
            <Brand />
            <p className="mt-4 text-sm leading-relaxed text-ink-2">
              Platform servis kendaraan dan pertolongan darurat di jalan. Menghubungkan pengendara dengan bengkel UMKM terverifikasi di sekitarnya.
            </p>
            {/* No public hotline number yet (KONTEN), so this points to the in-app SOS instead of a made-up number. */}
            <button
              type="button"
              onClick={() => setSosModalOpen(true)}
              className="mt-5 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-emergency/25 bg-emergency-soft p-3 text-left transition hover:border-emergency/50"
              data-testid="footer-hotline"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emergency text-on-emergency shadow-sm">
                <Icon name="call" filled />
              </span>
              <span className="min-w-0">
                <span className="block font-label text-label-sm text-emergency-ink uppercase">Kendaraan mogok?</span>
                <span className="block text-sm font-bold text-ink">Kirim SOS dari RodaSiaga</span>
              </span>
            </button>
          </div>
          <FooterCol
            title="Layanan"
            onSosClick={() => setSosModalOpen(true)}
            links={[
              ['Cara kerja RodaSiaga', '/#cara-kerja'],
              ['Booking servis terjadwal', '/workshops?tab=booking'],
              ['Cari bengkel terdekat', '/workshops?tab=cari'],
              ['Katalog spare part', '/katalog'],
              ['Bantuan darurat (radius 5 km)', '/emergency'],
            ]}
          />
          <FooterCol
            title="Akun"
            links={[
              ['Pesanan saya', '/orders'],
              ['Masuk', '/login'],
              ['Daftar akun', '/register'],
            ]}
          />
          <FooterCol
            title="Kemitraan UMKM"
            links={[
              ['Daftar mitra bengkel', '/register/workshop'],
              ['Portal pemilik bengkel', '/login'],
            ]}
          />
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-[73.5rem] flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-24 font-label text-xs text-ink-3 sm:px-8 lg:px-10">
            <span className="flex flex-wrap items-center gap-x-5 gap-y-2 font-semibold text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <Icon name="qr_code_2" className="text-success" /> Bayar langsung ke QRIS bengkel
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Icon name="verified_user" className="text-primary" /> Bengkel diverifikasi admin
              </span>
            </span>
            <span className="flex items-center gap-4">
              <Link to="/privasi" className="font-semibold text-ink-2 hover:text-primary hover:underline">
                Kebijakan Privasi
              </Link>
              <span>© {new Date().getFullYear()} RodaSiaga.</span>
            </span>
          </div>
        </div>
      </footer>

      {/* Floating SOS button (FAB): always bottom-right while scrolling. Hidden on the SOS form itself, which has its own send bar. */}
      {!portal && !flow && pathname !== '/emergency' && (
        <button
          type="button"
          onClick={() => setSosModalOpen(true)}
          data-testid="nav-sos"
          data-print-hide
          aria-label="Bantuan darurat (SOS)"
          title="Bantuan darurat (SOS)"
          // Small on phones so it never covers much of the page; full size from tablet up.
          className="fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[950] flex h-12 w-12 cursor-pointer animate-beacon flex-col items-center justify-center rounded-full bg-emergency font-label text-on-emergency shadow-float transition hover:-translate-y-0.5 hover:bg-emergency-dark sm:right-6 sm:bottom-6 sm:h-16 sm:w-16"
        >
          <Icon name="e911_emergency" filled className="text-[1.25rem] sm:text-[1.5rem]" />
          <span className="text-[0.5625rem] leading-none font-extrabold tracking-[0.06em] sm:text-[0.625rem]">SOS</span>
        </button>
      )}
      <SosVehicleModal open={sosModalOpen} onClose={() => setSosModalOpen(false)} />
    </div>
  );
}

/**
 * Thin reminder under the header (scrolls away, never pinned): first until the sign-up email is confirmed, then
 * until the account has a WhatsApp number (Google sign-ups arrive without one, and workshops need to reach them).
 */
function VerifyEmailStrip({ wide }: { wide?: boolean }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (user?.role !== 'CUSTOMER' || pathname === '/verifikasi-email') return null;
  if (!user.email || user.email_verified !== false) {
    if (user.phone || pathname === '/akun') return null;
    return (
      <div className="border-b border-warning/30 bg-warning-soft" data-testid="add-phone-strip">
        <div className={cx('mx-auto flex max-w-[73.5rem] items-center gap-2 px-4 py-2 font-label text-xs text-warning-ink sm:px-8', wide ? 'lg:px-12' : 'lg:px-10')}>
          <Icon name="call" className="text-[1.125rem]" />
          <span className="min-w-0 flex-1">Tambahkan nomor WhatsApp agar bengkel bisa menghubungi Anda.</span>
          <Link to="/akun" className="shrink-0 font-bold underline">
            Tambahkan
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="border-b border-warning/30 bg-warning-soft" data-testid="verify-email-strip">
      <div className={cx('mx-auto flex max-w-[73.5rem] items-center gap-2 px-4 py-2 font-label text-xs text-warning-ink sm:px-8', wide ? 'lg:px-12' : 'lg:px-10')}>
        <Icon name="mark_email_unread" className="text-[1.125rem]" />
        <span className="min-w-0 flex-1">Email Anda belum diverifikasi. Verifikasi dulu untuk bisa booking.</span>
        <Link to="/verifikasi-email" state={{ from: pathname }} className="shrink-0 font-bold underline">
          Verifikasi
        </Link>
      </div>
    </div>
  );
}

function FooterCol({ title, links, onSosClick }: { title: string; links: [string, string][]; onSosClick?: () => void }) {
  return (
    <div>
      <h3 className="mb-4 font-label text-sm font-bold text-ink uppercase">{title}</h3>
      <ul className="space-y-2.5 text-sm text-ink-2">
        {links.map(([label, to]) => (
          <li key={label}>
            {to === '/emergency' && onSosClick ? (
              <button type="button" onClick={onSosClick} className="cursor-pointer text-left hover:text-primary">
                {label}
              </button>
            ) : (
              <Link to={to} className="hover:text-primary">
                {label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- owner portal: sidebar + top bar (same pattern as admin)
const OWNER_NAV: NavItem[] = [
  { to: '/owner', label: 'Uang & Beranda', icon: 'account_balance_wallet', end: true },
  { to: '/owner/payments', label: 'Cek Pembayaran', icon: 'qr_code_scanner' },
  { to: '/owner/orders', label: 'Semua Pesanan', icon: 'receipt_long' },
  { to: '/owner/spareparts', label: 'Katalog Barang', icon: 'inventory_2' },
  { to: '/owner/emergency', label: 'Panggilan Darurat', icon: 'e911_emergency' },
  { to: '/owner/quotas', label: 'Jadwal & Antrean', icon: 'calendar_month' },
  { to: '/owner/mechanics', label: 'Daftar Montir', icon: 'engineering' },
  { to: '/owner/reviews', label: 'Ulasan Pelanggan', icon: 'reviews' },
  { to: '/owner/notifications', label: 'Notifikasi', icon: 'notifications' },
  { to: '/owner/akun', label: 'Akun Saya', icon: 'account_circle' },
];

function OwnerShell({ user }: { user: User }) {
  const doLogout = useLogout();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  const qc = useQueryClient();
  const ws = useQuery({ queryKey: ['my-workshop'], queryFn: ownerApi.me });
  const services = useQuery({ queryKey: ['owner-services'], queryFn: ownerApi.services });
  // Same keys as the dashboard, so the polling is shared rather than doubled.
  const sos = useQuery({
    queryKey: ['owner-orders', 'pending-emergency'],
    queryFn: () => orderApi.workshop({ type: 'EMERGENCY', status: 'PENDING' }),
    refetchInterval: 5000,
  });
  const recent = useQuery({ queryKey: ['owner-orders', 'recent'], queryFn: () => orderApi.workshop({ limit: 100 }), refetchInterval: 30_000 });
  const sosCount = sos.data?.length ?? 0;
  const payCount = (recent.data ?? []).filter((o) => o.payment.status === 'PENDING_VERIFICATION').length;

  const w = ws.data;
  const hasServices = (services.data?.length ?? 0) > 0;
  // Newly created workshop accounts must complete Pengaturan Bengkel (at least 1 service + QRIS) before accessing other sidebar menus.
  const needsSetup = !!w && services.isSuccess && (!w.has_qris || !hasServices);
  const allowedDuringSetup = pathname.startsWith('/owner/profile') || pathname.startsWith('/owner/akun');
  const live = !!w && w.is_open && w.accepts_emergency;
  const toggle = useMutation({
    mutationFn: (on: boolean) => ownerApi.updateProfile({ is_open: on, accepts_emergency: on }),
    onSuccess: (_d, on) => {
      void qc.invalidateQueries({ queryKey: ['my-workshop'] });
      toast(on ? 'Bengkel buka & siaga SOS' : 'Bengkel ditutup sementara', { text: on ? 'Pelanggan bisa booking dan panggilan darurat akan masuk.' : 'Booking baru dan panggilan darurat tidak akan masuk.' });
    },
    onError: (e) => toast('Gagal mengubah status', { tone: 'danger', text: errorMessage(e) }),
  });

  const nav = (
    <nav className="flex flex-col gap-1" aria-label="Menu portal mitra">
      {OWNER_NAV.map((l) => {
        const locked = needsSetup && l.to !== '/owner/akun';
        if (locked) {
          return (
            <span
              key={l.to}
              aria-disabled="true"
              title="Lengkapi Pengaturan Bengkel terlebih dahulu"
              className="flex cursor-not-allowed items-center justify-between gap-2 rounded-lg px-3 py-2.5 font-label text-sm font-semibold text-ink-3 opacity-45 select-none"
            >
              <span className="truncate">{l.label}</span>
              <span className="text-[0.625rem] font-bold uppercase tracking-wide">Terkunci</span>
            </span>
          );
        }
        return (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              cx(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 font-label text-sm font-semibold transition',
                isActive ? 'bg-primary text-on-primary shadow-sm' : 'text-ink-2 hover:bg-surface-low hover:text-ink',
              )
            }
          >
            <span className="flex-1">{l.label}</span>
            {l.to === '/owner/emergency' && sosCount > 0 && <span className="rounded-full bg-emergency px-1.5 py-0.5 text-[0.625rem] font-bold text-on-emergency">{sosCount} Baru</span>}
            {l.to === '/owner/payments' && payCount > 0 && <span className="rounded-full bg-warning px-1.5 py-0.5 text-[0.625rem] font-bold text-canvas">{payCount}</span>}
            {l.to === '/owner/notifications' && <UnreadBadge />}
          </NavLink>
        );
      })}
      {needsSetup && (
        <p className="mt-2 rounded-lg border border-primary/30 bg-primary-fixed/35 px-3 py-2 text-xs leading-relaxed text-ink-2">
          Lengkapi <b className="text-ink">Pengaturan Bengkel</b> (minimal 1 layanan &amp; QRIS) untuk membuka semua menu.
        </p>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15.25rem_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 overflow-y-auto border-r border-line bg-card p-5 lg:flex">
        <Link to="/owner">
          <Brand suffix="Mitra" sub="Portal pemilik bengkel" />
        </Link>
        {w && (
          <NavLink
            to="/owner/profile"
            className={({ isActive }) =>
              cx(
                'group block rounded-xl border p-3.5 transition',
                isActive
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-primary/35 bg-primary-fixed/55 hover:border-primary/65 hover:bg-primary-fixed/80',
              )
            }
          >
            {({ isActive }) => (
              <>
                <div className="flex items-center justify-between gap-2">
                  {w.status === 'APPROVED' && (
                    <span
                      className={cx(
                        'inline-block rounded-md px-1.5 py-0.5 font-label text-[0.625rem] font-bold uppercase',
                        isActive ? 'bg-on-primary/15 text-on-primary' : 'bg-primary/20 text-primary',
                      )}
                    >
                      Mitra Resmi
                    </span>
                  )}
                  <span className={cx('ml-auto text-[0.6875rem] font-bold group-hover:underline', isActive ? 'text-on-primary' : 'text-primary')}>
                    Atur →
                  </span>
                </div>
                <p className={cx('mt-2 truncate text-sm font-bold', isActive ? 'text-on-primary' : 'text-ink')}>{w.name}</p>
                <p className={cx('mt-0.5 font-label text-xs', isActive ? 'text-on-primary/80' : 'text-ink-2')}>
                  Profil, QRIS, foto &amp; jam buka
                </p>
              </>
            )}
          </NavLink>
        )}
        {nav}
        <div className="mt-auto rounded-lg bg-surface-low p-3 font-label text-xs text-ink-2">
          <p className="flex items-center gap-1.5 font-semibold text-ink">
            <span className={cx('h-2 w-2 rounded-full', sos.isError ? 'bg-emergency' : 'bg-success')} />
            {sos.isError ? 'Koneksi terputus, mencoba lagi…' : 'Terhubung'}
          </p>
          <p className="mt-1">Panggilan darurat dicek setiap 5 detik.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-[1000] flex h-14 items-center gap-3 border-b border-line bg-card px-4 sm:bg-card/95 sm:backdrop-blur-xl sm:h-16 sm:px-8 lg:px-12">
          <button className="grid h-10 w-10 place-items-center rounded-lg hover:bg-sky lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>
            <Icon name={open ? 'close' : 'menu'} />
          </button>
          <Link to="/owner" className="lg:hidden">
            <Brand suffix="Mitra" compact />
          </Link>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {w && (
              <button
                type="button"
                onClick={() => toggle.mutate(!live)}
                disabled={toggle.isPending}
                className={cx(
                  'inline-flex h-10 items-center gap-2 rounded-lg border px-3 font-label text-xs font-bold uppercase transition disabled:opacity-60',
                  live ? 'border-success/30 bg-success-soft text-success' : 'border-line bg-surface-low text-ink-2',
                )}
                aria-pressed={live}
                title="Ubah status buka & siaga SOS"
              >
                <span className={cx('h-2 w-2 rounded-full', live ? 'bg-success' : 'bg-ink-3')} />
                <span className="hidden sm:inline">{live ? 'Buka & siaga SOS' : w.is_open ? 'Buka · SOS nonaktif' : 'Tutup'}</span>
                <Icon name={live ? 'toggle_on' : 'toggle_off'} className="text-[1.4375rem]" />
              </button>
            )}
            <NavLink
              to="/owner/profile"
              className={({ isActive }) =>
                cx(
                  'hidden h-10 items-center rounded-lg border px-3.5 text-xs font-bold transition md:inline-flex',
                  isActive
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-primary/40 bg-primary/15 text-primary hover:bg-primary hover:text-on-primary',
                )
              }
            >
              Pengaturan bengkel
            </NavLink>
            <NotificationBell role={user.role} />
            <Dropdown
              trigger={(isOpen) => (
                <span className="flex items-center gap-2">
                  <Avatar user={user} />
                  <span className="hidden text-left leading-tight lg:block">
                    <span className="block max-w-36 truncate text-sm font-bold text-ink">{user.name}</span>
                    <span className="block font-label text-[0.6875rem] text-ink-3">{ROLE_LABEL[user.role]}</span>
                  </span>
                  <span className="hidden text-ink-3 lg:block">
                    <Icon name={isOpen ? 'expand_less' : 'expand_more'} />
                  </span>
                </span>
              )}
            >
              <MenuItem to="/owner/profile" icon="storefront">
                Pengaturan bengkel
              </MenuItem>
              <MenuItem to={user.role === 'ADMIN' ? '/admin/akun' : '/owner/akun'} icon="account_circle">
                Akun saya
              </MenuItem>
              <MenuItem to="/" icon="public">
                Lihat situs pelanggan
              </MenuItem>
              <MenuItem icon="logout" onClick={doLogout} danger>
                Keluar
              </MenuItem>
            </Dropdown>
          </div>
        </header>
        {open && (
          <div className="sticky top-14 z-[999] flex flex-col gap-3 border-b border-line bg-card p-4 shadow-lift sm:top-16 lg:hidden">
            {nav}
            <NavLink
              to="/owner/profile"
              className={({ isActive }) =>
                cx(
                  'flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-bold transition',
                  isActive
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-primary/40 bg-primary/15 text-primary',
                )
              }
            >
              <span>Pengaturan bengkel</span>
              <span className="text-xs opacity-80">→</span>
            </NavLink>
          </div>
        )}
        <VerifyEmailStrip wide />
        <main className="mx-auto w-full max-w-[90rem] flex-1 px-5 py-6 sm:px-7 lg:px-9 lg:py-7">
          {needsSetup && !allowedDuringSetup ? (
            <Navigate to="/owner/profile" replace />
          ) : (
            <PageFade key={pathname}>
              <Outlet />
            </PageFade>
          )}
        </main>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- admin portal: sidebar + top bar
const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Ringkasan', icon: 'grid_view', end: true },
  { to: '/admin/workshops', label: 'Persetujuan mitra', icon: 'verified' },
  { to: '/admin/payouts', label: 'Pencairan mitra', icon: 'payments' },
  { to: '/admin/reports', label: 'Laporan transaksi', icon: 'account_balance_wallet' },
  { to: '/admin/users', label: 'Pengguna', icon: 'manage_accounts' },
  { to: '/admin/search', label: 'Cari', icon: 'search' },
  { to: '/admin/audit', label: 'Log audit', icon: 'policy' },
  { to: '/admin/health', label: 'Kesehatan sistem', icon: 'monitor_heart' },
  { to: '/admin/notifications', label: 'Notifikasi', icon: 'notifications' },
  { to: '/admin/akun', label: 'Akun saya', icon: 'account_circle' },
];

function AdminShell({ user }: { user: User }) {
  const doLogout = useLogout();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    document.documentElement.classList.add('admin-compact');
    return () => document.documentElement.classList.remove('admin-compact');
  }, []);
  const pending = useQuery({ queryKey: ['admin-workshops', 'PENDING'], queryFn: () => adminApi.workshops({ status: 'PENDING', limit: 100 }), refetchInterval: 60_000 });
  const pendingCount = pending.data?.length ?? 0;
  const pendingPayouts = useQuery({ queryKey: ['admin-payouts', 'PENDING'], queryFn: () => adminApi.payouts({ status: 'PENDING', limit: 1 }), refetchInterval: 60_000 });
  const pendingPayoutCount = pendingPayouts.data?.summary.pending_count ?? 0;

  const nav = (
    <nav className="flex flex-col gap-1">
      {ADMIN_NAV.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          className={({ isActive }) =>
            cx(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 font-label text-sm font-semibold transition',
              isActive ? 'bg-primary text-on-primary shadow-sm' : 'text-ink-2 hover:bg-surface-low hover:text-ink',
            )
          }
        >
          <span className="flex-1">{l.label}</span>
          {l.to === '/admin/workshops' && pendingCount > 0 && <span className="rounded-full bg-warning px-1.5 py-0.5 text-[0.625rem] font-bold text-canvas">{pendingCount}</span>}
          {l.to === '/admin/payouts' && pendingPayoutCount > 0 && <span className="rounded-full bg-emergency px-1.5 py-0.5 text-[0.625rem] font-bold text-on-emergency">{pendingPayoutCount}</span>}
          {l.to === '/admin/notifications' && <UnreadBadge />}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[14.5rem_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-5 border-r border-line bg-card p-4 lg:flex">
        <Link to="/admin">
          <Brand sub="Portal Admin" />
        </Link>
        <span className="inline-block self-start rounded-md bg-sky px-2 py-1 font-label text-[0.625rem] font-bold tracking-[0.06em] text-primary uppercase">
          Admin Platform
        </span>
        {nav}
        <div className="mt-auto rounded-lg bg-surface-low p-3 font-label text-xs text-ink-2">
          <p className="font-semibold text-ink">Akses admin</p>
          <p className="mt-1">Semua persetujuan tercatat otomatis.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-[1000] flex h-14 items-center gap-3 border-b border-line bg-card px-4 sm:bg-card/95 sm:backdrop-blur-xl sm:h-16 sm:px-8 lg:px-12">
          <button className="grid h-10 w-10 place-items-center rounded-lg hover:bg-sky lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>
            <Icon name={open ? 'close' : 'menu'} />
          </button>
          <Link to="/admin" className="lg:hidden">
            <Brand />
          </Link>
          <span className="hidden items-center gap-2 rounded-full bg-success-soft px-3 py-1.5 font-label text-xs font-semibold text-success md:inline-flex">
            <span className={cx('h-2 w-2 rounded-full', pending.isError ? 'bg-emergency' : 'bg-success')} />
            {pending.isError ? 'Koneksi terputus, mencoba lagi…' : 'Terhubung'}
          </span>
          <AdminSearchBox />
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <NotificationBell role={user.role} />
            <Dropdown
              trigger={() => (
                <span className="flex items-center gap-2">
                  <Avatar user={user} />
                  <span className="hidden text-left leading-tight sm:block">
                    <span className="block max-w-36 truncate text-sm font-bold text-ink">{user.name}</span>
                    <span className="block font-label text-[0.6875rem] text-ink-3">{ROLE_LABEL[user.role]}</span>
                  </span>
                </span>
              )}
            >
              <MenuItem to={user.role === 'ADMIN' ? '/admin/akun' : '/owner/akun'} icon="account_circle">
                Akun saya
              </MenuItem>
              <MenuItem to="/" icon="public">
                Lihat situs pelanggan
              </MenuItem>
              <MenuItem icon="logout" onClick={doLogout} danger>
                Keluar
              </MenuItem>
            </Dropdown>
          </div>
        </header>
        {open && <div className="sticky top-14 z-[999] border-b border-line bg-card p-4 shadow-lift sm:top-16 lg:hidden">{nav}</div>}
        <VerifyEmailStrip wide />
        <main className="mx-auto w-full max-w-[90rem] flex-1 px-5 py-6 sm:px-7 lg:px-9 lg:py-7">
          <PageFade key={pathname}>
            <Outlet />
          </PageFade>
        </main>
      </div>
    </div>
  );
}

/** Route guard: requires login with one of `roles`; otherwise redirects to /login and comes back afterwards. */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { user, loading, signedOut } = useAuth();
  const location = useLocation();
  if (loading) return <SkeletonPage />;
  // Signed out on purpose: home page. Session ended by itself: sign in again and come back here.
  if (!user) return signedOut ? <Navigate to="/" replace /> : <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}
