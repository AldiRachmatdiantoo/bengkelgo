// Shown on the landing page: first "Kendaraan Anda mogok sekarang?" (a shortcut into the SOS flow with the vehicle
// type chosen), then, once that is closed, a one-time cookie notice. RodaSiaga only sets the login cookie, which
// the site cannot work without, so the notice informs instead of offering a refusal that would do nothing.
// Last, a one-time pointer to the floating SOS button (bottom right) saying what it is for.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { VehicleType } from '@/services/api/types';
import { useAuth } from '@/services/auth/AuthProvider';
import { Modal } from '@/components/ui';

const SOS_ASKED_KEY = 'bengkelgo:sos-asked';
const COOKIE_KEY = 'bengkelgo:cookie-notice';
const SOS_TIP_KEY = 'bengkelgo:sos-tip';
/** The SOS question comes back after this long, so a returning visitor who breaks down later sees it again. */
const ASK_AGAIN_MS = 12 * 60 * 60 * 1000;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the prompt shows again next visit, nothing breaks
  }
}

export function WelcomePrompts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const customer = !user || user.role === 'CUSTOMER' || user.role === 'GUEST';
  const [askSos, setAskSos] = useState(() => customer && Date.now() - Number(read(SOS_ASKED_KEY) ?? 0) > ASK_AGAIN_MS);
  const [cookie, setCookie] = useState(() => read(COOKIE_KEY) !== '1');
  const [sosTip, setSosTip] = useState(() => customer && read(SOS_TIP_KEY) !== '1');
  const promptBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // focus lands on the choices group, not on the Motor row, so no focus ring shows before the visitor does anything; Tab reaches Motor next
    if (askSos) promptBox.current?.focus();
  }, [askSos]);

  const closeSos = () => {
    write(SOS_ASKED_KEY, String(Date.now()));
    setAskSos(false);
  };
  const goSos = (vehicle: VehicleType) => {
    write(SOS_ASKED_KEY, String(Date.now()));
    navigate(`/emergency?vehicle=${vehicle}`, { state: { vehicle, fromChoice: true } });
  };
  const closeCookie = () => {
    write(COOKIE_KEY, '1');
    setCookie(false);
  };
  const closeTip = () => {
    write(SOS_TIP_KEY, '1');
    setSosTip(false);
  };

  return (
    <>
      <Modal
        open={askSos}
        onClose={closeSos}
        title="Kendaraan Anda mogok sekarang?"
        actions={
          <div ref={promptBox} tabIndex={-1} className="w-full outline-none" data-testid="sos-prompt">
            {/* two rows: the vehicle is the choice, the red label says what happens next */}
            <div className="flex flex-col gap-2">
              {(
                [
                  ['MOTOR', 'Motor', 'Roda dua'],
                  ['MOBIL', 'Mobil', 'Roda empat'],
                ] as const
              ).map(([vehicle, label, sub]) => (
                <button
                  key={vehicle}
                  type="button"
                  onClick={() => goSos(vehicle)}
                  data-testid={`sos-prompt-${vehicle.toLowerCase()}`}
                  aria-label={`${label} mogok, kirim SOS`}
                  className="group flex min-h-16 w-full items-center justify-between gap-4 rounded-xl border border-line bg-surface-low px-4 py-3 text-left transition hover:border-line-strong hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emergency-ink"
                >
                  <span>
                    <span className="block text-base font-bold text-ink">{label}</span>
                    <span className="block text-xs text-ink-3">{sub}</span>
                  </span>
                  <span className="inline-flex h-9 items-center rounded-md bg-emergency px-3.5 text-sm font-bold text-on-emergency transition group-hover:bg-emergency-dark">
                    Kirim SOS
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={closeSos}
              data-testid="sos-prompt-close"
              className="mt-3 h-11 w-full rounded-lg text-sm font-semibold text-ink-2 transition hover:bg-surface-low hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Tidak, saya mau lihat-lihat dulu
            </button>
          </div>
        }
      >
        Pilih kendaraannya untuk masuk ke bantuan darurat. Bengkel siaga terdekat dihubungi lebih dulu.
      </Modal>

      {!askSos && cookie && (
        <div
          role="region"
          aria-label="Pemberitahuan cookie"
          data-testid="cookie-notice"
          className="fixed right-[4.5rem] bottom-3 left-3 z-[960] flex items-center gap-4 rounded-xl border border-line bg-card py-3 pr-3 pl-4 shadow-float sm:right-auto sm:bottom-6 sm:left-6 sm:max-w-md"
        >
          <p className="text-sm leading-snug text-ink-2">
            Cookie hanya kami pakai agar Anda tetap masuk. Tidak ada cookie iklan atau pelacak.{' '}
            <Link to="/privasi" className="font-semibold text-ink underline underline-offset-2 hover:text-primary">
              Kebijakan privasi
            </Link>
          </p>
          <button
            type="button"
            onClick={closeCookie}
            data-testid="cookie-accept"
            className="h-11 shrink-0 rounded-lg border border-line-strong px-4 text-sm font-bold text-ink transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Oke
          </button>
        </div>
      )}
      {!askSos && !cookie && sosTip && (
        // Sits right above the floating SOS button (48 px at right-3 on phones, 64 px at right-6 from sm), arrow
        // pointing down at its centre.
        <div
          role="note"
          aria-label="Tentang tombol SOS"
          data-testid="sos-tip"
          className="fixed right-3 bottom-[4.5rem] z-[960] flex w-[min(20rem,calc(100vw-1.5rem))] items-center gap-3 rounded-xl border border-line bg-card py-3 pr-3 pl-4 shadow-float sm:right-6 sm:bottom-[6.25rem]"
        >
          <p className="text-sm leading-snug text-ink-2">
            <span className="font-bold text-emergency-ink">Ini tombol darurat.</span> Kendaraan mogok di jalan? Tekan SOS untuk minta bantuan bengkel siaga terdekat.
          </p>
          <button
            type="button"
            onClick={closeTip}
            data-testid="sos-tip-close"
            className="h-11 shrink-0 rounded-lg border border-line-strong px-4 text-sm font-bold text-ink transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Oke
          </button>
          <span aria-hidden className="absolute -bottom-[0.4375rem] right-4 h-3.5 w-3.5 rotate-45 border-r border-b border-line bg-card sm:right-6" />
        </div>
      )}
    </>
  );
}
