import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { walletApi } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import type { BankAccountInfo, PayoutStatus, WalletTransaction, WalletTxType, WorkshopPayout, WorkshopWallet } from '@/services/api/types';
import { Alert, Badge, Button, Input, MissingFields, Modal, TextArea, cx, toast, type MissingField } from '@/components/ui';
import { dateTime, rupiah, type Tone } from '@/utils/format';
import { useProtectedImage } from '@/hooks/useProtectedImage';

export const PAYOUT_STATUS_META: Record<PayoutStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Menunggu transfer', tone: 'warning' },
  PAID: { label: 'Sudah ditransfer', tone: 'success' },
  REJECTED: { label: 'Ditolak', tone: 'danger' },
};

const WALLET_TX_META: Record<WalletTxType, { label: string; sign: '+' | '-' | ''; tone: string }> = {
  ESCROW_HOLD: { label: 'Dana ditahan', sign: '', tone: 'text-ink-2' },
  ESCROW_RELEASE: { label: 'Dana cair ke saldo siap tarik', sign: '+', tone: 'text-primary' },
  PLATFORM_FEE: { label: 'Biaya layanan platform', sign: '-', tone: 'text-ink-2' },
  PAYOUT_REQUEST: { label: 'Pengajuan tarik saldo', sign: '-', tone: 'text-ink' },
  PAYOUT_PAID: { label: 'Pencairan ditransfer admin', sign: '', tone: 'text-success' },
  PAYOUT_REFUND: { label: 'Pengembalian saldo pencairan', sign: '+', tone: 'text-primary' },
  ORDER_REFUND: { label: 'Pengembalian dana pesanan', sign: '-', tone: 'text-emergency-ink' },
};

const hasBankAccount = (b?: Partial<BankAccountInfo> | null) =>
  Boolean(b?.bank_name?.trim() && b?.bank_account_number?.trim() && b?.bank_account_holder?.trim());

export function useOwnerWallet() {
  return useQuery({
    queryKey: ['owner-wallet'],
    queryFn: () => walletApi.get({ limit: 30 }),
    refetchInterval: 30_000,
  });
}

export function useOwnerPayouts() {
  return useQuery({
    queryKey: ['owner-payouts'],
    queryFn: () => walletApi.payouts({ limit: 30 }),
    refetchInterval: 30_000,
  });
}

/** Flat, money-first wallet balance strip for the Owner Dashboard. */
export function OwnerWalletStrip({ wallet, loading }: { wallet?: WorkshopWallet; loading?: boolean }) {
  const [openWithdraw, setOpenWithdraw] = useState(false);

  const available = wallet?.available_balance ?? 0;
  const sandbox = Math.max(0, available - (wallet?.withdrawable_balance ?? available));
  const escrow = wallet?.escrow_balance ?? 0;
  const pendingPayout = wallet?.pending_payout_balance ?? 0;
  const withdrawn = wallet?.total_withdrawn ?? 0;
  const bankReady = hasBankAccount(wallet?.bank_account);

  return (
    <section data-testid="owner-wallet" className="rounded-xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-2">Saldo siap tarik</p>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-primary tabular-nums sm:text-4xl" data-testid="wallet-available">
            {loading ? '…' : rupiah(available)}
          </p>
          {sandbox > 0 && (
            <p className="mt-1 text-xs font-semibold text-warning-ink" data-testid="wallet-sandbox-note">
              {rupiah(sandbox)} berasal dari pembayaran uji coba dan belum bisa ditarik.
            </p>
          )}
          <p className="mt-1 text-xs text-ink-3">
            {bankReady ? (
              <>
                Rekening tujuan: <span className="font-semibold text-ink-2">{wallet!.bank_account.bank_name}</span> · {wallet!.bank_account.bank_account_number} ({wallet!.bank_account.bank_account_holder}) ·{' '}
                <Link to="/owner/profile#rekening" className="font-semibold text-primary hover:underline">
                  Ubah
                </Link>
              </>
            ) : (
              <>
                Rekening pencairan belum diisi.{' '}
                <Link to="/owner/profile#rekening" className="font-semibold text-primary hover:underline">
                  Isi rekening sekarang →
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => setOpenWithdraw(true)}
            disabled={loading}
            data-testid="wallet-withdraw-open"
          >
            Tarik Saldo
          </Button>
          {!bankReady && (
            <Link
              to="/owner/profile#rekening"
              className="inline-flex h-11 items-center rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink transition hover:border-line-strong hover:bg-surface"
            >
              Atur Rekening
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-3 sm:divide-x sm:divide-line">
        <div className="sm:pr-4">
          <p className="text-xs text-ink-2">Dana ditahan</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-ink tabular-nums" data-testid="wallet-escrow">
            {loading ? '…' : rupiah(escrow)}
          </p>
          <p className="mt-0.5 text-xs text-ink-3">Cair setelah pelanggan konfirmasi servis selesai</p>
        </div>

        <div className="border-t border-line pt-4 sm:border-t-0 sm:px-4 sm:pt-0">
          <p className="text-xs text-ink-2">Sedang dicairkan</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-ink tabular-nums">
            {loading ? '…' : rupiah(pendingPayout)}
          </p>
          <p className="mt-0.5 text-xs text-ink-3">Menunggu transfer admin ke rekening Anda</p>
        </div>

        <div className="border-t border-line pt-4 sm:border-t-0 sm:pl-4 sm:pt-0">
          <p className="text-xs text-ink-2">Sudah dicairkan</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-ink tabular-nums">
            {loading ? '…' : rupiah(withdrawn)}
          </p>
          <p className="mt-0.5 text-xs text-ink-3">Total dana yang sudah ditransfer</p>
        </div>
      </div>

      <WithdrawModal
        open={openWithdraw}
        onClose={() => setOpenWithdraw(false)}
        wallet={wallet}
      />
    </section>
  );
}

/** Modal form to submit a payout request with red-border validation on submit. */
function WithdrawModal({
  open,
  onClose,
  wallet,
}: {
  open: boolean;
  onClose: () => void;
  wallet?: WorkshopWallet;
}) {
  const qc = useQueryClient();
  const [amountStr, setAmountStr] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!open) {
      setAmountStr('');
      setNote('');
      setTried(false);
    }
  }, [open]);

  // Only money from real payments can leave the platform; sandbox balances stay visible but locked.
  const available = wallet?.withdrawable_balance ?? 0;
  const locked = Math.max(0, (wallet?.available_balance ?? 0) - available);
  const bank = wallet?.bank_account;
  const bankReady = hasBankAccount(bank);
  const parsedAmount = Number(amountStr);

  const amountError =
    !amountStr.trim()
      ? 'Nominal penarikan wajib diisi'
      : !Number.isFinite(parsedAmount) || parsedAmount <= 0
        ? 'Nominal penarikan harus lebih dari Rp 0'
        : parsedAmount > available
          ? `Nominal melebihi saldo yang bisa ditarik (${rupiah(available)})`
          : undefined;

  const issues: (MissingField | false)[] = [
    !bankReady && { label: 'Lengkapi rekening pencairan terlebih dahulu' },
    Boolean(amountError) && { label: amountError!, target: 'wd-amount' },
  ];

  const request = useMutation({
    mutationFn: () =>
      walletApi.requestPayout({
        amount: Math.round(parsedAmount),
        note: note.trim() || undefined,
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['owner-wallet'] });
      void qc.invalidateQueries({ queryKey: ['owner-payouts'] });
      toast('Pengajuan tarik saldo dikirim', {
        text: `${rupiah(res.amount)} akan diproses admin ke ${res.bank_name}.`,
      });
      onClose();
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!bankReady || amountError) return;
    request.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tarik saldo ke rekening"
      actions={
        <>
          <Button variant="ghost" className="bg-surface-low" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" form="withdraw-form" loading={request.isPending} disabled={!bankReady || available <= 0}>
            Ajukan pencairan
          </Button>
        </>
      }
    >
      <form id="withdraw-form" onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="rounded-lg border border-line bg-surface-low p-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-ink-2">Bisa ditarik sekarang</span>
            <span className="text-base font-bold text-primary tabular-nums">{rupiah(available)}</span>
          </div>
          {bankReady ? (
            <div className="mt-2.5 border-t border-line pt-2.5 text-xs text-ink-2">
              <p className="font-semibold text-ink">{bank!.bank_name}</p>
              <p className="mt-0.5 tabular-nums">
                {bank!.bank_account_number} · a.n. {bank!.bank_account_holder}
              </p>
            </div>
          ) : (
            <div className="mt-2.5 border-t border-line pt-2.5 text-xs text-warning-ink">
              Rekening pencairan belum diisi.{' '}
              <Link to="/owner/profile#rekening" onClick={onClose} className="font-bold underline">
                Isi rekening di Pengaturan Bengkel →
              </Link>
            </div>
          )}
        </div>

        {available <= 0 && (
          <Alert tone="info">
            {locked > 0
              ? `Saldo ${rupiah(locked)} berasal dari pembayaran uji coba (sandbox), jadi belum bisa ditarik.`
              : 'Belum ada saldo siap tarik. Dana masuk setelah pelanggan mengonfirmasi servis selesai.'}
          </Alert>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="wd-amount" className="text-sm font-bold text-ink">
              Nominal penarikan (Rp)
            </label>
            {available > 0 && (
              <button
                type="button"
                onClick={() => setAmountStr(String(Math.floor(available)))}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Tarik semua
              </button>
            )}
          </div>
          <Input
            id="wd-amount"
            type="number"
            min={1}
            max={Math.floor(available) || undefined}
            step={1000}
            placeholder="mis. 150000"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            error={tried ? amountError : undefined}
            disabled={!bankReady || available <= 0}
          />
        </div>

        <TextArea
          id="wd-note"
          label="Catatan (opsional)"
          placeholder="mis. Pencairan hasil servis minggu ini"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          disabled={!bankReady || available <= 0}
        />

        {tried && <MissingFields items={issues} />}
        {request.error && <Alert tone="danger">{errorMessage(request.error)}</Alert>}
      </form>
    </Modal>
  );
}

/** Flat card showing wallet transaction history and payout requests. */
export function OwnerWalletLedgerCard({
  transactions,
  payouts,
}: {
  transactions: WalletTransaction[];
  payouts: WorkshopPayout[];
}) {
  const [tab, setTab] = useState<'mutasi' | 'pencairan'>('mutasi');
  const [proofPayout, setProofPayout] = useState<WorkshopPayout | null>(null);

  return (
    <section className="rounded-xl border border-line bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-ink">Riwayat dompet &amp; pencairan</h2>
        <div className="inline-flex rounded-lg border border-line bg-surface-low p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('mutasi')}
            className={cx(
              'rounded-md px-3 py-1.5 transition',
              tab === 'mutasi' ? 'bg-card text-ink shadow-xs' : 'text-ink-2 hover:text-ink',
            )}
          >
            Mutasi ({transactions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('pencairan')}
            className={cx(
              'rounded-md px-3 py-1.5 transition',
              tab === 'pencairan' ? 'bg-card text-ink shadow-xs' : 'text-ink-2 hover:text-ink',
            )}
          >
            Pencairan ({payouts.length})
          </button>
        </div>
      </div>

      {tab === 'mutasi' ? (
        transactions.length > 0 ? (
          <ul className="divide-y divide-line">
            {transactions.slice(0, 12).map((tx) => {
              const meta = WALLET_TX_META[tx.type];
              return (
                <li key={tx.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {meta.label}
                      {tx.order_number && (
                        <Link to={`/orders/${tx.order_id}`} className="ml-1.5 font-normal text-primary hover:underline">
                          #{tx.order_number}
                        </Link>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-3">
                      {tx.note ? `${tx.note} · ` : ''}
                      {dateTime(tx.created_at)}
                    </p>
                  </div>
                  <span className={cx('shrink-0 font-mono text-sm font-bold tabular-nums', meta.tone)}>
                    {meta.sign}
                    {rupiah(tx.amount)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-ink-3">Belum ada mutasi dompet yang tercatat.</p>
        )
      ) : payouts.length > 0 ? (
        <ul className="divide-y divide-line">
          {payouts.map((p) => {
            const st = PAYOUT_STATUS_META[p.status];
            return (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-ink tabular-nums">{rupiah(p.amount)}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-ink-2">
                    {p.bank_name} · {p.bank_account_number} ({p.bank_account_holder})
                  </p>
                  <p className="mt-0.5 text-xs text-ink-3">
                    Diajukan {dateTime(p.created_at)}
                    {p.processed_at ? ` · Diproses ${dateTime(p.processed_at)}` : ''}
                  </p>
                  {p.note && <p className="mt-1 text-xs text-ink-2">Catatan: {p.note}</p>}
                </div>
                {p.has_proof && (
                  <Button variant="secondary" size="sm" onClick={() => setProofPayout(p)}>
                    Lihat bukti
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-6 text-center text-sm text-ink-3">Belum ada pengajuan tarik saldo.</p>
      )}

      <OwnerPayoutProofModal payout={proofPayout} onClose={() => setProofPayout(null)} />
    </section>
  );
}

function OwnerPayoutProofModal({ payout, onClose }: { payout: WorkshopPayout | null; onClose: () => void }) {
  const img = useProtectedImage(payout?.has_proof ? walletApi.proofPath(payout.id) : null);
  return (
    <Modal
      open={Boolean(payout)}
      onClose={onClose}
      title="Bukti transfer pencairan"
      actions={
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      {payout && (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-line bg-surface-low p-3 text-xs text-ink-2">
            <p className="font-bold text-ink">{rupiah(payout.amount)}</p>
            <p className="mt-0.5">
              {payout.bank_name} · {payout.bank_account_number} ({payout.bank_account_holder})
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

/** Rekening Pencairan form inside Pengaturan Bengkel (/owner/profile#rekening). */
export function OwnerBankAccountSection({ bank }: { bank?: Partial<BankAccountInfo> | null }) {
  const qc = useQueryClient();
  const [bankName, setBankName] = useState(bank?.bank_name ?? '');
  const [accountNumber, setAccountNumber] = useState(bank?.bank_account_number ?? '');
  const [accountHolder, setAccountHolder] = useState(bank?.bank_account_holder ?? '');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (bank) {
      setBankName(bank.bank_name ?? '');
      setAccountNumber(bank.bank_account_number ?? '');
      setAccountHolder(bank.bank_account_holder ?? '');
    }
  }, [bank?.bank_name, bank?.bank_account_number, bank?.bank_account_holder]);

  const nameErr = bankName.trim().length < 2 ? 'Nama bank atau e-wallet minimal 2 karakter' : undefined;
  const numTrim = accountNumber.trim();
  const numErr =
    numTrim.length < 5
      ? 'Nomor rekening minimal 5 karakter'
      : !/^[0-9\s-]+$/.test(numTrim)
        ? 'Nomor rekening hanya boleh berisi angka, spasi, atau tanda hubung'
        : undefined;
  const holderErr = accountHolder.trim().length < 2 ? 'Nama pemilik rekening minimal 2 karakter' : undefined;

  const issues: (MissingField | false)[] = [
    Boolean(nameErr) && { label: nameErr!, target: 'bank-name' },
    Boolean(numErr) && { label: numErr!, target: 'bank-number' },
    Boolean(holderErr) && { label: holderErr!, target: 'bank-holder' },
  ];

  const save = useMutation({
    mutationFn: () =>
      walletApi.updateBankAccount({
        bank_name: bankName.trim(),
        bank_account_number: numTrim,
        bank_account_holder: accountHolder.trim(),
      }),
    onSuccess: () => {
      setTried(false);
      void qc.invalidateQueries({ queryKey: ['my-workshop'] });
      void qc.invalidateQueries({ queryKey: ['owner-wallet'] });
      toast('Rekening pencairan tersimpan', {
        text: 'Rekening ini akan digunakan sebagai tujuan saat Anda mengajukan tarik saldo.',
      });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (nameErr || numErr || holderErr) return;
    save.mutate();
  };

  const filled = hasBankAccount(bank);

  return (
    <section className="max-w-2xl rounded-xl border border-line bg-card p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="text-lg font-bold text-ink">Rekening pencairan</h2>
          <p className="mt-0.5 text-sm text-ink-2">
            Rekening bank atau e-wallet tujuan transfer saat Anda mencairkan saldo dompet bengkel.
          </p>
        </div>
        <Badge tone={filled ? 'success' : 'warning'}>{filled ? 'Sudah diisi' : 'Belum diisi'}</Badge>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input
          id="bank-name"
          label="Nama bank / e-wallet"
          placeholder="mis. BCA, BRI, Mandiri, BNI, GoPay, DANA"
          value={bankName}
          onChange={(e) => setBankName(e.target.value)}
          maxLength={60}
          error={tried ? nameErr : undefined}
        />

        <Input
          id="bank-number"
          label="Nomor rekening / nomor e-wallet"
          placeholder="mis. 1234567890"
          inputMode="numeric"
          value={accountNumber}
          onChange={(e) => setAccountNumber(e.target.value)}
          maxLength={40}
          error={tried ? numErr : undefined}
        />

        <Input
          id="bank-holder"
          label="Nama pemilik rekening"
          placeholder="Sesuai buku tabungan atau akun e-wallet"
          value={accountHolder}
          onChange={(e) => setAccountHolder(e.target.value)}
          maxLength={100}
          error={tried ? holderErr : undefined}
        />

        {tried && <MissingFields items={issues} />}
        {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}

        <div className="pt-1">
          <Button type="submit" loading={save.isPending} data-testid="bank-account-submit">
            Simpan rekening
          </Button>
        </div>
      </form>
    </section>
  );
}
