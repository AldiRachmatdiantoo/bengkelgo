import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import type { AdminPayout, PayoutStatus } from '@/services/api/types';
import {
  Alert,
  Badge,
  Button,
  CopyButton,
  Input,
  MissingFields,
  Modal,
  Segmented,
  SkeletonStats,
  SkeletonTable,
  Table,
  Td,
  TextArea,
  cx,
  toast,
} from '@/components/ui';
import { PAYOUT_STATUS_META } from '@/pages/owner/OwnerWalletSection';
import { dateTime, rupiah } from '@/utils/format';
import { ACCEPT_IMAGES, fileSize } from '@/utils/imageUpload';
import { usePreparedImage } from '@/hooks/usePreparedImage';
import { useProtectedImage } from '@/hooks/useProtectedImage';

type Filter = 'ALL' | PayoutStatus;

export default function AdminPayoutsPage() {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [approveTarget, setApproveTarget] = useState<AdminPayout | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminPayout | null>(null);
  const [proofTarget, setProofTarget] = useState<AdminPayout | null>(null);

  const payouts = useQuery({
    queryKey: ['admin-payouts', filter],
    queryFn: () => adminApi.payouts({ status: filter === 'ALL' ? undefined : filter, limit: 100 }),
    refetchInterval: 30_000,
  });

  const summary = payouts.data?.summary;
  const items = payouts.data?.items ?? [];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-primary">Dana &amp; pencairan</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">Pencairan mitra</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Pantau dana yang ditahan, pembagian biaya, dan setujui pengajuan tarik saldo bengkel mitra.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void payouts.refetch()} loading={payouts.isFetching}>
          Muat ulang
        </Button>
      </section>

      {payouts.error && <Alert tone="danger">{errorMessage(payouts.error)}</Alert>}

      {payouts.isLoading ? (
        <SkeletonStats count={6} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="admin-payout-summary">
          <div className="rounded-xl border border-line bg-card p-4">
            <p className="text-xs text-ink-2">Dana ditahan</p>
            <p className="mt-1.5 text-xl font-bold text-ink tabular-nums">
              {summary ? rupiah(summary.total_escrow_balance) : '-'}
            </p>
            <p className="mt-1 text-xs text-ink-3">Menunggu konfirmasi pelanggan</p>
          </div>

          <div className="rounded-xl border border-line bg-card p-4">
            <p className={cx('text-xs', (summary?.pending_count ?? 0) > 0 ? 'font-semibold text-emergency-ink' : 'text-ink-2')}>
              Menunggu dicairkan
            </p>
            <p
              className={cx(
                'mt-1.5 text-xl font-bold tabular-nums',
                (summary?.pending_count ?? 0) > 0 ? 'text-emergency-ink' : 'text-ink',
              )}
            >
              {summary ? rupiah(summary.total_pending_payout_balance) : '-'}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {summary ? `${summary.pending_count} pengajuan menunggu` : '-'}
            </p>
          </div>

          <div className="rounded-xl border border-line bg-card p-4">
            <p className="text-xs text-ink-2">Saldo siap tarik mitra</p>
            <p className="mt-1.5 text-xl font-bold text-ink tabular-nums">
              {summary ? rupiah(summary.total_available_balance) : '-'}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {summary && summary.total_withdrawable_balance < summary.total_available_balance
                ? `${rupiah(summary.total_withdrawable_balance)} bisa dicairkan, sisanya uji coba`
                : 'Belum diajukan pencairan'}
            </p>
          </div>

          <div className="rounded-xl border border-line bg-card p-4">
            <p className="text-xs text-ink-2">Sudah dicairkan</p>
            <p className="mt-1.5 text-xl font-bold text-primary tabular-nums">
              {summary ? rupiah(summary.total_withdrawn) : '-'}
            </p>
            <p className="mt-1 text-xs text-ink-3">Total transfer selesai ke mitra</p>
          </div>

          <div className="rounded-xl border border-line bg-card p-4">
            <p className="text-xs text-ink-2">Jasa admin</p>
            <p className="mt-1.5 text-xl font-bold text-ink tabular-nums" data-testid="admin-fee-total">
              {summary ? rupiah(summary.total_admin_fee) : '-'}
            </p>
            <p className="mt-1 text-xs text-ink-3">Bagian platform dari pesanan lunas</p>
          </div>

          <div className="rounded-xl border border-line bg-card p-4">
            <p className="text-xs text-ink-2">Jasa DOKU</p>
            <p className="mt-1.5 text-xl font-bold text-ink tabular-nums" data-testid="gateway-fee-total">
              {summary ? rupiah(summary.total_gateway_fee) : '-'}
            </p>
            <p className="mt-1 text-xs text-ink-3">Dibayar pelanggan untuk biaya DOKU</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Filter status pencairan"
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'ALL', label: 'Semua' },
            { value: 'PENDING', label: `Menunggu${summary?.pending_count ? ` (${summary.pending_count})` : ''}` },
            { value: 'PAID', label: 'Sudah Ditransfer' },
            { value: 'REJECTED', label: 'Ditolak' },
          ]}
        />
        <span className="text-xs text-ink-3">{items.length} pengajuan ditampilkan</span>
      </div>

      {payouts.isLoading ? (
        <SkeletonTable rows={5} cols={6} />
      ) : items.length > 0 ? (
        <Table head={['Bengkel', 'Rekening tujuan', 'Nominal', 'Status', 'Waktu', 'Aksi']}>
          {items.map((p) => {
            const st = PAYOUT_STATUS_META[p.status];
            return (
              <tr key={p.id} className="hover:bg-surface-low/60">
                <Td>
                  <p className="font-semibold text-ink">{p.workshop_name}</p>
                  <p className="mt-0.5 text-xs text-ink-3">
                    {p.owner_name}
                    {p.owner_phone ? ` · ${p.owner_phone}` : ''}
                  </p>
                </Td>
                <Td>
                  <p className="text-sm font-semibold text-ink">{p.bank_name}</p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-2">
                    <span className="font-mono tabular-nums">{p.bank_account_number}</span>
                    <CopyButton text={p.bank_account_number} label="Salin" className="h-6 px-1.5 text-[0.6875rem]" />
                  </div>
                  <p className="mt-0.5 text-xs text-ink-3">a.n. {p.bank_account_holder}</p>
                </Td>
                <Td className="font-mono font-bold text-ink tabular-nums whitespace-nowrap">{rupiah(p.amount)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {p.gateway_env === 'sandbox' && <Badge tone="warning">Uji coba</Badge>}
                  </div>
                  {p.note && <p className="mt-1 max-w-52 text-xs text-ink-2">{p.note}</p>}
                </Td>
                <Td className="text-xs text-ink-2 whitespace-nowrap">
                  <p>Ajuan: {dateTime(p.created_at)}</p>
                  {p.processed_at && (
                    <p className="mt-0.5 text-ink-3">
                      Proses: {dateTime(p.processed_at)}
                      {p.processed_by_name ? ` (${p.processed_by_name})` : ''}
                    </p>
                  )}
                </Td>
                <Td className="whitespace-nowrap">
                  {p.status === 'PENDING' ? (
                    <div className="flex items-center gap-2">
                      {p.gateway_env === 'sandbox' ? (
                        <span className="text-xs text-ink-3">Dana uji coba, tidak bisa dicairkan</span>
                      ) : (
                        <Button size="sm" onClick={() => setApproveTarget(p)} data-testid={`approve-payout-${p.id}`}>
                          Tandai Ditransfer
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-emergency-ink hover:bg-emergency-soft/60"
                        onClick={() => setRejectTarget(p)}
                        data-testid={`reject-payout-${p.id}`}
                      >
                        Tolak
                      </Button>
                    </div>
                  ) : p.has_proof ? (
                    <Button variant="secondary" size="sm" onClick={() => setProofTarget(p)}>
                      Lihat bukti
                    </Button>
                  ) : (
                    <span className="text-xs text-ink-3">—</span>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      ) : (
        <div className="rounded-xl border border-line bg-card px-6 py-10 text-center text-sm text-ink-3">
          {filter === 'PENDING'
            ? 'Tidak ada pengajuan pencairan yang menunggu diproses.'
            : 'Belum ada data pengajuan pencairan pada filter ini.'}
        </div>
      )}

      <ApprovePayoutModal target={approveTarget} onClose={() => setApproveTarget(null)} />
      <RejectPayoutModal target={rejectTarget} onClose={() => setRejectTarget(null)} />
      <AdminPayoutProofModal target={proofTarget} onClose={() => setProofTarget(null)} />
    </div>
  );
}

function ApprovePayoutModal({ target, onClose }: { target: AdminPayout | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const proofPhoto = usePreparedImage({ maxSide: 1800 });

  useEffect(() => {
    if (!target) {
      setNote('');
      proofPhoto.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const approve = useMutation({
    mutationFn: () =>
      adminApi.approvePayout(target!.id, {
        note: note.trim() || undefined,
        proof: proofPhoto.file ?? undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-payouts'] });
      toast('Pencairan ditandai sudah ditransfer', {
        text: `${rupiah(target!.amount)} ke ${target!.workshop_name}.`,
      });
      onClose();
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!target || proofPhoto.busy) return;
    approve.mutate();
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title="Tandai pencairan sudah ditransfer"
      actions={
        <>
          <Button variant="ghost" className="bg-surface-low" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" form="approve-payout-form" loading={approve.isPending || proofPhoto.busy}>
            Konfirmasi sudah ditransfer
          </Button>
        </>
      }
    >
      {target && (
        <form id="approve-payout-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="rounded-lg border border-line bg-surface-low p-3.5 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-bold text-ink">{target.workshop_name}</span>
              <span className="font-mono text-base font-bold text-primary tabular-nums">{rupiah(target.amount)}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2 text-ink-2">
              <span>
                {target.bank_name} · <b className="font-mono text-ink">{target.bank_account_number}</b> ({target.bank_account_holder})
              </span>
              <CopyButton text={target.bank_account_number} label="Salin no. rek" className="h-6 px-2 text-[0.6875rem]" />
            </div>
          </div>

          <Input
            type="file"
            accept={ACCEPT_IMAGES}
            label="Bukti transfer (opsional)"
            hint="JPG/PNG/WEBP. Disarankan unggah resi transfer agar mitra bisa melihat bukti."
            onChange={(e) => {
              approve.reset();
              void proofPhoto.choose(e.target.files?.[0]);
            }}
          />

          {proofPhoto.preview && (
            <div className="flex items-end gap-3">
              <img src={proofPhoto.preview} alt="Pratinjau bukti transfer" className="max-h-40 rounded-lg border border-line object-contain" />
              {proofPhoto.image && (
                <p className="text-xs text-ink-3">Ukuran: {fileSize(proofPhoto.image.file.size)}</p>
              )}
            </div>
          )}

          {proofPhoto.error && <Alert tone="danger">{proofPhoto.error}</Alert>}

          <TextArea
            label="Catatan transfer (opsional)"
            placeholder="mis. Transfer BI-FAST ref #123456"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
          />

          {approve.error && <Alert tone="danger">{errorMessage(approve.error)}</Alert>}
        </form>
      )}
    </Modal>
  );
}

function RejectPayoutModal({ target, onClose }: { target: AdminPayout | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!target) {
      setReason('');
      setTried(false);
    }
  }, [target]);

  const reasonErr = reason.trim().length < 3 ? 'Alasan penolakan minimal 3 karakter' : undefined;

  const reject = useMutation({
    mutationFn: () => adminApi.rejectPayout(target!.id, reason.trim()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-payouts'] });
      toast('Pengajuan pencairan ditolak', {
        text: `Saldo ${rupiah(target!.amount)} dikembalikan ke dompet ${target!.workshop_name}.`,
      });
      onClose();
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!target || reasonErr) return;
    reject.mutate();
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      tone="danger"
      title={`Tolak pencairan ${target?.workshop_name ?? ''}?`}
      actions={
        <>
          <Button variant="ghost" className="bg-surface-low" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" form="reject-payout-form" variant="danger" loading={reject.isPending}>
            Tolak &amp; kembalikan saldo
          </Button>
        </>
      }
    >
      {target && (
        <form id="reject-payout-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-ink-2">
            Dana sebesar <b className="text-ink">{rupiah(target.amount)}</b> akan otomatis dikembalikan ke Saldo Siap Tarik milik bengkel.
          </p>
          <TextArea
            id="reject-payout-reason"
            label="Alasan penolakan"
            placeholder="mis. Nomor rekening tidak valid atau nama pemilik tidak sesuai"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            error={tried ? reasonErr : undefined}
          />
          {tried && reasonErr && <MissingFields items={[{ label: reasonErr, target: 'reject-payout-reason' }]} />}
          {reject.error && <Alert tone="danger">{errorMessage(reject.error)}</Alert>}
        </form>
      )}
    </Modal>
  );
}

function AdminPayoutProofModal({ target, onClose }: { target: AdminPayout | null; onClose: () => void }) {
  const img = useProtectedImage(target?.has_proof ? adminApi.payoutProofPath(target.id) : null);
  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title="Bukti transfer pencairan"
      actions={
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      {target && (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-line bg-surface-low p-3 text-xs text-ink-2">
            <p className="font-bold text-ink">
              {target.workshop_name} · {rupiah(target.amount)}
            </p>
            <p className="mt-0.5">
              {target.bank_name} · {target.bank_account_number} ({target.bank_account_holder})
            </p>
          </div>
          {img.error ? (
            <Alert tone="danger">{img.error}</Alert>
          ) : img.url ? (
            <img src={img.url} alt="Bukti transfer pencairan" className="max-h-96 w-full rounded-lg border border-line object-contain" />
          ) : (
            <p className="py-8 text-center text-sm text-ink-3">Memuat bukti transfer…</p>
          )}
        </div>
      )}
    </Modal>
  );
}
