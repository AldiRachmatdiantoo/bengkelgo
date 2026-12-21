import { useNavigate } from 'react-router-dom';
import type { VehicleType } from '@/services/api/types';
import { Icon, Modal } from '@/components/ui';

export type SosVehicleModalProps = {
  open: boolean;
  onClose: () => void;
  /** Optional router state forwarded to /emergency (e.g. GPS position or problem preset). */
  extraState?: Record<string, unknown>;
};

export function SosVehicleModal({ open, onClose, extraState }: SosVehicleModalProps) {
  const navigate = useNavigate();

  const handleSelect = (vehicle: VehicleType) => {
    onClose();
    navigate(`/emergency?vehicle=${vehicle}`, {
      state: { ...(extraState ?? {}), vehicle, fromChoice: true },
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kendaraan apa yang sedang mogok?"
      icon="e911_emergency"
      tone="danger"
      actions={
        <button
          type="button"
          onClick={onClose}
          className="h-9 cursor-pointer rounded-lg px-3.5 text-sm font-semibold text-ink-2 transition hover:bg-surface hover:text-ink"
        >
          Batal
        </button>
      }
    >
      <p>Pilih layanan Bantuan Darurat (SOS) sesuai kendaraan Anda agar bengkel siaga terdekat langsung dihubungi.</p>
      <div className="mt-4 grid gap-2.5" data-testid="sos-vehicle-modal">
        <button
          type="button"
          data-testid="modal-sos-motor"
          onClick={() => handleSelect('MOTOR')}
          className="group flex cursor-pointer items-center gap-3.5 rounded-xl border border-line bg-surface-low p-3.5 text-left transition hover:border-emergency hover:bg-emergency/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emergency"
        >
          <Icon name="two_wheeler" className="shrink-0 text-[1.4rem] text-emergency-ink" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-ink">SOS Motor</span>
            <span className="mt-0.5 block text-xs text-ink-2">Panggil mekanik bengkel motor siaga dalam radius 5 km.</span>
          </span>
        </button>

        <button
          type="button"
          data-testid="modal-sos-mobil"
          onClick={() => handleSelect('MOBIL')}
          className="group flex cursor-pointer items-center gap-3.5 rounded-xl border border-line bg-surface-low p-3.5 text-left transition hover:border-emergency hover:bg-emergency/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emergency"
        >
          <Icon name="directions_car" className="shrink-0 text-[1.4rem] text-emergency-ink" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-ink">SOS Mobil</span>
            <span className="mt-0.5 block text-xs text-ink-2">Panggil mekanik bengkel mobil siaga dalam radius 5 km.</span>
          </span>
        </button>
      </div>
    </Modal>
  );
}
