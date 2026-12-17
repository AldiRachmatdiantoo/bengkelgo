import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, m } from 'framer-motion';
import { orderApi, ownerApi, sparePartApi } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import type { Order, SparePart, SparePartCategory, SparePartTemplate, SparePartVehicleType } from '@/services/api/types';
import { OrderStatusBadge } from '@/components/orders/OrderComponents';
import { Alert, Badge, Button, EmptyState, Icon, Input, MissingFields, Modal, PageHeader, Pagination, Select, SkeletonList, cx, toast } from '@/components/ui';
import { SPARE_PART_CATEGORY, SPARE_PART_VEHICLE_LABEL, WORKSHOP_STATUS, dateTime, rupiah, sparePartDummyPhoto } from '@/utils/format';

const OWNER_PAGE_SIZE = 8;

const CATEGORY_ORDER: SparePartCategory[] = ['OLI', 'AKI', 'BAN', 'REM', 'BUSI', 'FILTER', 'LAINNYA'];
const VEHICLE_OPTIONS: { value: SparePartVehicleType; label: string; icon: string }[] = [
  { value: 'MOTOR', label: 'Motor', icon: 'two_wheeler' },
  { value: 'MOBIL', label: 'Mobil', icon: 'directions_car' },
  { value: 'BOTH', label: 'Motor & Mobil', icon: 'commute' },
];

type AvailabilityFilter = 'ALL' | 'AVAILABLE' | 'OUT';

/**
 * Kelola Katalog Barang Mitra Bengkel (/owner/spareparts).
 * Dirancang anti-gaptek: tanpa angka stok, cukup toggle 1-klik "Tersedia / Habis",
 * ubah harga cepat di tempat, dan tambah barang 1-klik dari Daftar Umum Admin.
 */
export default function OwnerSparePartsPage() {
  const qc = useQueryClient();
  const ws = useQuery({ queryKey: ['my-workshop'], queryFn: ownerApi.me });
  const list = useQuery({ queryKey: ['owner-spare-parts'], queryFn: sparePartApi.mine });
  const orders = useQuery({ queryKey: ['owner-orders', 'recent'], queryFn: () => orderApi.workshop({ limit: 100 }) });

  const [tab, setTab] = useState<'catalog' | 'history'>('catalog');
  const [search, setSearch] = useState('');
  const [availFilter, setAvailFilter] = useState<AvailabilityFilter>('ALL');
  const [catFilter, setCatFilter] = useState<'' | SparePartCategory>('');
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);

  const [openTemplates, setOpenTemplates] = useState(false);
  const [openManual, setOpenManual] = useState(false);
  const [editingDetail, setEditingDetail] = useState<SparePart | null>(null);
  const [deleting, setDeleting] = useState<SparePart | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['owner-spare-parts'] });
    void qc.invalidateQueries({ queryKey: ['spare-parts-catalog'] });
    void qc.invalidateQueries({ queryKey: ['workshop'] });
  };

  const toggleAvailability = useMutation({
    mutationFn: (part: SparePart) => sparePartApi.update(part.id, { is_available: !part.is_available }),
    onSuccess: (updated) => {
      refresh();
      toast(updated.is_available ? 'Barang ditandai Tersedia' : 'Barang ditandai Habis', {
        text: updated.is_available
          ? `${updated.name} kini bisa dipilih pelanggan saat booking.`
          : `${updated.name} disembunyikan sementara dari pilihan booking.`,
      });
    },
    onError: (e) => toast('Gagal mengubah status barang', { tone: 'danger', text: errorMessage(e) }),
  });

  const remove = useMutation({
    mutationFn: (part: SparePart) => sparePartApi.remove(part.id),
    onSuccess: (_d, part) => {
      setDeleting(null);
      refresh();
      toast('Barang dihapus dari katalog', { text: part.name });
    },
    onError: (e) => toast('Gagal menghapus barang', { tone: 'danger', text: errorMessage(e) }),
  });

  const parts = useMemo(() => list.data ?? [], [list.data]);
  const availableCount = useMemo(() => parts.filter((p) => p.is_available).length, [parts]);
  const outCount = parts.length - availableCount;
  const existingTemplateIds = useMemo(() => new Set(parts.map((p) => p.template_id).filter(Boolean) as string[]), [parts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parts.filter((p) => {
      if (availFilter === 'AVAILABLE' && !p.is_available) return false;
      if (availFilter === 'OUT' && p.is_available) return false;
      if (catFilter && p.category !== catFilter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !SPARE_PART_CATEGORY[p.category].label.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [parts, search, availFilter, catFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, availFilter, catFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / OWNER_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleParts = useMemo(
    () => filtered.slice((currentPage - 1) * OWNER_PAGE_SIZE, currentPage * OWNER_PAGE_SIZE),
    [filtered, currentPage],
  );

  const goToPage = (next: number) => {
    setPage(next);
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const w = ws.data;
  const catalogOrders = useMemo(
    () => (orders.data ?? []).filter((o) => (o.spare_parts?.length ?? 0) > 0),
    [orders.data],
  );
  const catalogSoldTotal = useMemo(
    () =>
      catalogOrders
        .filter((o) => o.payment.status === 'VERIFIED')
        .reduce((sum, o) => sum + (o.spare_parts ?? []).reduce((s, p) => s + p.price, 0), 0),
    [catalogOrders],
  );
  const catalogItemsCount = useMemo(
    () => catalogOrders.reduce((sum, o) => sum + (o.spare_parts?.length ?? 0), 0),
    [catalogOrders],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Katalog Mitra"
        title="Katalog Barang Bengkel"
        subtitle="Kelola oli, aki, ban, dan spare part bengkel Anda serta pantau riwayat pesanan katalog."
        actions={
          tab === 'catalog' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button onClick={() => setOpenTemplates(true)} data-testid="btn-open-templates">
                Ambil dari Daftar Umum
              </Button>
              <Button variant="secondary" onClick={() => setOpenManual(true)} data-testid="btn-open-manual">
                Tulis Barang Sendiri
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Tab switcher: Daftar Barang vs Riwayat Pesanan Katalog */}
      <div className="inline-flex w-fit gap-1 rounded-xl border border-line bg-card p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'catalog'}
          onClick={() => setTab('catalog')}
          className={cx(
            'rounded-lg px-4 py-2 text-sm font-bold transition',
            tab === 'catalog' ? 'bg-primary text-on-primary' : 'text-ink-2 hover:text-ink',
          )}
        >
          Daftar Barang ({parts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          onClick={() => setTab('history')}
          className={cx(
            'rounded-lg px-4 py-2 text-sm font-bold transition',
            tab === 'history' ? 'bg-primary text-on-primary' : 'text-ink-2 hover:text-ink',
          )}
        >
          Riwayat Pesanan Katalog ({catalogOrders.length})
        </button>
      </div>

      {w && w.status !== 'APPROVED' && (
        <Alert tone={WORKSHOP_STATUS[w.status].tone}>
          Status bengkel: <b>{WORKSHOP_STATUS[w.status].label}</b>. Anda tetap bisa menyiapkan katalog barang sekarang; barang akan tampil ke pelanggan setelah bengkel aktif.
        </Alert>
      )}

      {tab === 'history' ? (
        <CatalogOrderHistorySection
          orders={catalogOrders}
          isLoading={orders.isLoading}
          error={orders.error}
          soldTotal={catalogSoldTotal}
          itemsCount={catalogItemsCount}
        />
      ) : (
      <>

      {/* Ringkasan super simpel */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
          <p className="text-xs font-semibold text-ink-2">Total barang di bengkel</p>
          <p className="mt-1 text-2xl font-bold text-ink tabular-nums">{parts.length} barang</p>
          <p className="mt-1 text-xs text-ink-3">Tanpa ribet hitung stok, cukup atur Tersedia / Habis.</p>
        </div>
        <div className="rounded-xl border border-success/30 bg-success-soft/35 p-4 shadow-sm">
          <p className="text-xs font-semibold text-success">Sedang Tersedia</p>
          <p className="mt-1 text-2xl font-bold text-ink tabular-nums">{availableCount} barang</p>
          <p className="mt-1 text-xs text-ink-2">Bisa langsung dicentang pelanggan saat booking.</p>
        </div>
        <div className="flex flex-col justify-between rounded-xl border border-line bg-card p-4 shadow-sm">
          <div>
            <p className="text-xs font-semibold text-ink-2">Sedang Habis</p>
            <p className="mt-1 text-2xl font-bold text-ink tabular-nums">{outCount} barang</p>
          </div>
          <Link to="/katalog" className="mt-2 inline-flex items-center gap-1 font-label text-xs font-bold text-primary hover:underline">
            Lihat di Katalog Publik →
          </Link>
        </div>
      </div>

      {/* Filter & pencarian daftar barang bengkel */}
      {parts.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <Input
              aria-label="Cari barang di bengkel"
              icon="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang di bengkel Anda…"
              data-testid="owner-sparepart-search"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['ALL', `Semua (${parts.length})`],
                ['AVAILABLE', `Tersedia (${availableCount})`],
                ['OUT', `Habis (${outCount})`],
              ] as [AvailabilityFilter, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={availFilter === val}
                onClick={() => setAvailFilter(val)}
                className={cx(
                  'h-9 rounded-full border px-3.5 text-xs font-bold transition',
                  availFilter === val ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface-low text-ink-2 hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
            <select
              aria-label="Filter kategori barang"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as '' | SparePartCategory)}
              className="h-9 rounded-full border border-line bg-surface-low px-3 text-xs font-bold text-ink focus:border-primary focus:outline-none"
            >
              <option value="">Semua kategori</option>
              {CATEGORY_ORDER.map((c) => (
                <option key={c} value={c}>
                  {SPARE_PART_CATEGORY[c].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Daftar barang */}
      {list.isLoading ? (
        <SkeletonList rows={4} />
      ) : list.error ? (
        <Alert tone="danger">{errorMessage(list.error)}</Alert>
      ) : parts.length === 0 ? (
        <EmptyState
          icon="inventory_2"
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button icon="library_add" onClick={() => setOpenTemplates(true)}>
                + Ambil dari Daftar Umum
              </Button>
              <Button variant="secondary" icon="add_circle" onClick={() => setOpenManual(true)}>
                + Tulis Barang Sendiri
              </Button>
            </div>
          }
        >
          Bengkel Anda belum punya daftar spare part. Mulai paling cepat dengan tombol <b>+ Ambil dari Daftar Umum</b> (cukup 1 klik!).
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="search_off"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearch('');
                setAvailFilter('ALL');
                setCatFilter('');
              }}
            >
              Tampilkan semua barang
            </Button>
          }
        >
          Tidak ada barang yang cocok dengan pencarian atau filter ini.
        </EmptyState>
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <div className="flex flex-col gap-3" data-testid="owner-sparepart-list">
            {visibleParts.map((part) => (
              <OwnerSparePartRow
                key={part.id}
                part={part}
                toggling={toggleAvailability.isPending && toggleAvailability.variables?.id === part.id}
                onToggle={() => toggleAvailability.mutate(part)}
                onEditDetail={() => setEditingDetail(part)}
                onDelete={() => setDeleting(part)}
                onPriceSaved={refresh}
              />
            ))}
          </div>
          <Pagination
            className="mt-6"
            page={currentPage}
            pages={totalPages}
            total={filtered.length}
            pageSize={OWNER_PAGE_SIZE}
            onChange={goToPage}
          />
        </div>
      )}
      </>
      )}

      {/* Modal 1: Ambil dari Daftar Umum (Template Admin) */}
      <TemplatePickerModal
        open={openTemplates}
        onClose={() => setOpenTemplates(false)}
        existingTemplateIds={existingTemplateIds}
        onAdded={refresh}
      />

      {/* Modal 2: Tulis Barang Sendiri */}
      <ManualSparePartModal open={openManual} onClose={() => setOpenManual(false)} onSaved={refresh} />

      {/* Modal 3: Ubah Detail Barang */}
      {editingDetail && <ManualSparePartModal open part={editingDetail} onClose={() => setEditingDetail(null)} onSaved={refresh} />}

      {/* Modal 4: Konfirmasi Hapus */}
      <Modal
        open={!!deleting}
        onClose={() => {
          setDeleting(null);
          remove.reset();
        }}
        icon="delete"
        tone="danger"
        title={`Hapus ${deleting?.name ?? 'barang'}?`}
        actions={
          <>
            <Button variant="ghost" className="bg-surface-low" onClick={() => setDeleting(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              icon="delete"
              loading={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting)}
              data-testid="sparepart-delete-confirm"
            >
              Hapus barang
            </Button>
          </>
        }
      >
        <p className="mt-2">
          Barang akan dihapus dari katalog bengkel Anda. Pesanan lama yang pernah memesan barang ini tetap tersimpan. Jika cuma kosong sementara, cukup klik tombol <b>Habis</b>.
        </p>
        {remove.error && (
          <div className="mt-3">
            <Alert tone="danger">{errorMessage(remove.error)}</Alert>
          </div>
        )}
      </Modal>
    </div>
  );
}

// =========================================================================
// Baris Barang Bengkel (dengan Ubah Harga Cepat + Toggle 1-Klik Besar)
// =========================================================================
function OwnerSparePartRow({
  part,
  toggling,
  onToggle,
  onEditDetail,
  onDelete,
  onPriceSaved,
}: {
  part: SparePart;
  toggling: boolean;
  onToggle: () => void;
  onEditDetail: () => void;
  onDelete: () => void;
  onPriceSaved: () => void;
}) {
  const [editingPrice, setEditingPrice] = useState(false);
  const [priceText, setPriceText] = useState(String(part.price));

  useEffect(() => {
    setPriceText(String(part.price));
  }, [part.price]);

  const savePrice = useMutation({
    mutationFn: (nextPrice: number) => sparePartApi.update(part.id, { price: nextPrice }),
    onSuccess: (updated) => {
      setEditingPrice(false);
      onPriceSaved();
      toast('Harga diperbarui', { text: `${updated.name} menjadi ${rupiah(updated.price)}` });
    },
    onError: (e) => toast('Gagal menyimpan harga', { tone: 'danger', text: errorMessage(e) }),
  });

  const submitPrice = () => {
    const num = Number(priceText);
    if (priceText.trim() === '' || !Number.isFinite(num) || num < 0) {
      toast('Harga tidak valid', { tone: 'danger', text: 'Masukkan angka harga minimal 0.' });
      return;
    }
    if (num === part.price) {
      setEditingPrice(false);
      return;
    }
    savePrice.mutate(num);
  };

  const cat = SPARE_PART_CATEGORY[part.category];

  return (
    <div
      data-testid={`owner-sparepart-row-${part.id}`}
      className={cx(
        'flex flex-col gap-3 rounded-2xl border p-4 shadow-sm transition sm:flex-row sm:items-center sm:justify-between',
        part.is_available ? 'border-line bg-card' : 'border-line/70 bg-surface-low/60',
      )}
    >
      {/* Kiri: Foto dummy kategori + Nama + Badge */}
      <div className="flex min-w-0 items-start gap-3.5">
        <div
          className={cx(
            'relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border bg-art',
            part.is_available ? 'border-primary/25' : 'border-line opacity-65',
          )}
        >
          <img
            src={sparePartDummyPhoto(part.category)}
            alt={part.name}
            loading="lazy"
            decoding="async"
            className={cx('h-full w-full object-cover', !part.is_available && 'grayscale-[50%]')}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={part.is_available ? 'info' : 'neutral'}>{cat.label}</Badge>
            <Badge tone="neutral">{SPARE_PART_VEHICLE_LABEL[part.vehicle_type]}</Badge>
            {part.template_id && <span className="text-[0.6875rem] font-semibold text-ink-3">• Daftar Umum</span>}
          </div>
          <p className={cx('mt-1 text-base font-bold', part.is_available ? 'text-ink' : 'text-ink-2 line-through decoration-ink-3/50')}>
            {part.name}
          </p>

          {/* Harga + Ubah Harga Cepat */}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {editingPrice ? (
              <form
                className="flex flex-wrap items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitPrice();
                }}
              >
                <span className="text-xs font-bold text-ink-2">Rp</span>
                <input
                  type="number"
                  min={0}
                  step={500}
                  autoFocus
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setEditingPrice(false);
                      setPriceText(String(part.price));
                    }
                  }}
                  aria-label={`Harga baru untuk ${part.name}`}
                  data-testid="quick-price-input"
                  className="h-9 w-32 rounded-lg border border-primary bg-canvas px-2.5 text-sm font-bold text-ink tabular-nums focus:outline-none"
                />
                <Button size="sm" type="submit" loading={savePrice.isPending} data-testid="quick-price-save">
                  Simpan
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setEditingPrice(false);
                    setPriceText(String(part.price));
                  }}
                >
                  Batal
                </Button>
              </form>
            ) : (
              <>
                <span className="text-base font-extrabold text-primary tabular-nums">{rupiah(part.price)}</span>
                <button
                  type="button"
                  onClick={() => setEditingPrice(true)}
                  data-testid="quick-price-edit"
                  className="inline-flex items-center rounded-md border border-line bg-surface-low px-2.5 py-0.5 text-xs font-semibold text-ink-2 transition hover:border-primary/40 hover:text-primary"
                >
                  Ubah harga
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Kanan: Toggle Besar 1-Klik Tersedia/Habis + Aksi Ubah/Hapus */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3 sm:justify-end sm:border-t-0 sm:pt-0">
        <button
          type="button"
          onClick={onToggle}
          disabled={toggling}
          aria-pressed={part.is_available}
          data-testid="toggle-availability-btn"
          className={cx(
            'inline-flex h-11 min-w-[9.5rem] items-center justify-center gap-2 rounded-xl border px-4 font-label text-sm font-bold transition disabled:opacity-60',
            part.is_available
              ? 'border-success/40 bg-success-soft text-success hover:bg-success-soft/80'
              : 'border-line-strong bg-surface-low text-ink-2 hover:bg-surface hover:text-ink',
          )}
        >
          <span className={cx('h-2 w-2 rounded-full', part.is_available ? 'bg-success' : 'border border-ink-3 bg-transparent')} />
          <span>{part.is_available ? 'Tersedia' : 'Habis'}</span>
        </button>

        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={onEditDetail} aria-label={`Ubah detail ${part.name}`} title="Ubah nama & kategori">
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-emergency-ink hover:bg-emergency-soft"
            onClick={onDelete}
            aria-label={`Hapus ${part.name}`}
            data-testid="sparepart-delete-btn"
          >
            Hapus
          </Button>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// Modal 1: Ambil dari Daftar Umum (Template Populer dari Admin)
// =========================================================================
function TemplatePickerModal({
  open,
  onClose,
  existingTemplateIds,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  existingTemplateIds: Set<string>;
  onAdded: () => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'' | SparePartCategory>('');
  const [customPrices, setCustomPrices] = useState<Record<string, string>>({});
  const [addingId, setAddingId] = useState<string | null>(null);

  const templates = useQuery({
    queryKey: ['spare-part-templates'],
    queryFn: () => sparePartApi.templates(),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const addFromTemplate = useMutation({
    mutationFn: ({ tpl, price }: { tpl: SparePartTemplate; price: number }) =>
      sparePartApi.create({ template_id: tpl.id, price, is_available: true }),
    onMutate: ({ tpl }) => setAddingId(tpl.id),
    onSuccess: (created) => {
      onAdded();
      toast('Ditambahkan ke katalog bengkel', { text: `${created.name} (${rupiah(created.price)})` });
    },
    onError: (e) => toast('Gagal menambahkan barang', { tone: 'danger', text: errorMessage(e) }),
    onSettled: () => setAddingId(null),
  });

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (templates.data ?? []).filter((t) => {
      if (category && t.category !== category) return false;
      if (q && !t.name.toLowerCase().includes(q) && !(t.description ?? '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [templates.data, search, category]);

  return (
    <AnimatePresence>
      {open && (
        <m.div
          className="fixed inset-0 z-[2000] flex items-end justify-center bg-navy/45 p-3 backdrop-blur-sm sm:items-center sm:p-5"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <m.div
            role="dialog"
            aria-modal="true"
            aria-label="Ambil dari Daftar Umum"
            style={{ maxHeight: 'min(85vh, 44rem)' }}
            className="flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-float"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {/* Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                  <Icon name="library_add" />
                </span>
                <div>
                  <h2 className="text-headline-sm text-ink">Ambil dari Daftar Umum</h2>
                  <p className="mt-0.5 text-sm text-ink-2">
                    Pilih barang populer di bawah ini, sesuaikan harga bengkel Anda bila perlu, lalu klik <b>+ Tambah</b>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-surface-low hover:text-ink"
              >
                <Icon name="close" />
              </button>
            </div>

            {/* Search + Kategori */}
            <div className="flex shrink-0 flex-col gap-3 border-b border-line bg-surface-low/50 p-4">
              <Input
                aria-label="Cari di daftar umum"
                icon="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari oli MPX2, aki GS Astra, ban IRC, kampas rem…"
                data-testid="template-search-input"
              />
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategory('')}
                  className={cx(
                    'rounded-full border px-3 py-1 text-xs font-bold transition',
                    category === '' ? 'border-primary bg-primary text-on-primary' : 'border-line bg-card text-ink-2 hover:text-ink',
                  )}
                >
                  Semua
                </button>
                {CATEGORY_ORDER.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={cx(
                      'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition',
                      category === c ? 'border-primary bg-primary text-on-primary' : 'border-line bg-card text-ink-2 hover:text-ink',
                    )}
                  >
                    <Icon name={SPARE_PART_CATEGORY[c].icon} className="text-[0.875rem]" />
                    {SPARE_PART_CATEGORY[c].label}
                  </button>
                ))}
              </div>
            </div>

            {/* Daftar Template */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {templates.isLoading ? (
                <SkeletonList rows={4} />
              ) : templates.error ? (
                <Alert tone="danger">{errorMessage(templates.error)}</Alert>
              ) : items.length === 0 ? (
                <EmptyState icon="search_off">Tidak ada barang umum yang cocok dengan pencarian.</EmptyState>
              ) : (
                <div className="flex flex-col gap-2.5" data-testid="template-list">
                  {items.map((tpl) => {
                    const alreadyAdded = existingTemplateIds.has(tpl.id);
                    const priceVal = customPrices[tpl.id] ?? String(tpl.suggested_price);
                    const parsedPrice = Number(priceVal);
                    const validPrice = priceVal.trim() !== '' && Number.isFinite(parsedPrice) && parsedPrice >= 0;
                    const cat = SPARE_PART_CATEGORY[tpl.category];

                    return (
                      <div
                        key={tpl.id}
                        data-testid={`template-item-${tpl.id}`}
                        className="flex flex-col gap-3 rounded-xl border border-line bg-canvas/50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <img
                            src={sparePartDummyPhoto(tpl.category)}
                            alt={tpl.name}
                            loading="lazy"
                            decoding="async"
                            className="h-12 w-12 shrink-0 rounded-lg border border-line object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="info">{cat.label}</Badge>
                              <Badge tone="neutral">{SPARE_PART_VEHICLE_LABEL[tpl.vehicle_type]}</Badge>
                              {alreadyAdded && <Badge tone="success">Sudah di bengkel</Badge>}
                            </div>
                            <p className="mt-1 text-sm font-bold text-ink">{tpl.name}</p>
                            {tpl.description && <p className="mt-0.5 text-xs text-ink-3">{tpl.description}</p>}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                          <label className="flex items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 py-1.5">
                            <span className="text-xs font-bold text-ink-3">Rp</span>
                            <input
                              type="number"
                              min={0}
                              step={500}
                              value={priceVal}
                              onChange={(e) => setCustomPrices((prev) => ({ ...prev, [tpl.id]: e.target.value }))}
                              aria-label={`Harga untuk ${tpl.name}`}
                              className="w-24 bg-transparent text-sm font-bold text-ink tabular-nums focus:outline-none"
                            />
                          </label>
                          <Button
                            size="sm"
                            variant={alreadyAdded ? 'secondary' : 'primary'}
                            icon="add"
                            disabled={!validPrice}
                            loading={addingId === tpl.id}
                            onClick={() => validPrice && addFromTemplate.mutate({ tpl, price: parsedPrice })}
                            data-testid={`template-add-${tpl.id}`}
                          >
                            {alreadyAdded ? 'Tambah lagi' : 'Tambah'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line bg-surface-low/50 px-5 py-3.5">
              <p className="text-xs text-ink-3">Harga acuan boleh langsung diubah sesuai tarif bengkel Anda.</p>
              <Button variant="secondary" onClick={onClose}>
                Selesai
              </Button>
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

// =========================================================================
// Modal 2 & 3: Tulis Barang Sendiri / Ubah Detail Barang
// =========================================================================
function ManualSparePartModal({
  open,
  part,
  onClose,
  onSaved,
}: {
  open: boolean;
  part?: SparePart;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!part;
  const [name, setName] = useState(part?.name ?? '');
  const [category, setCategory] = useState<SparePartCategory>(part?.category ?? 'OLI');
  const [vehicleType, setVehicleType] = useState<SparePartVehicleType>(part?.vehicle_type ?? 'MOTOR');
  const [price, setPrice] = useState(part ? String(part.price) : '');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (open) {
      setName(part?.name ?? '');
      setCategory(part?.category ?? 'OLI');
      setVehicleType(part?.vehicle_type ?? 'MOTOR');
      setPrice(part ? String(part.price) : '');
      setTried(false);
    }
  }, [open, part]);

  const parsedPrice = Number(price);
  const nameInvalid = name.trim().length < 2;
  const priceInvalid = price.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0;

  const issues = [
    nameInvalid && { label: 'Nama barang (minimal 2 huruf)', target: 'sp-name' },
    priceInvalid && { label: 'Harga barang (Rp)', target: 'sp-price' },
  ];

  const save = useMutation({
    mutationFn: () =>
      isEdit
        ? sparePartApi.update(part.id, {
            name: name.trim(),
            category,
            vehicle_type: vehicleType,
            price: parsedPrice,
          })
        : sparePartApi.create({
            name: name.trim(),
            category,
            vehicle_type: vehicleType,
            price: parsedPrice,
            is_available: true,
          }),
    onSuccess: (saved) => {
      onSaved();
      onClose();
      toast(isEdit ? 'Barang diperbarui' : 'Barang ditambahkan ke katalog', {
        text: `${saved.name} (${rupiah(saved.price)})`,
      });
    },
  });

  const submit = () => {
    setTried(true);
    if (nameInvalid || priceInvalid) return;
    save.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={isEdit ? 'edit' : 'add_circle'}
      title={isEdit ? 'Ubah detail barang' : 'Tulis barang sendiri'}
      actions={
        <>
          <Button variant="ghost" className="bg-surface-low" onClick={onClose}>
            Batal
          </Button>
          <Button icon={isEdit ? 'save' : 'add'} loading={save.isPending} onClick={submit} data-testid="manual-sparepart-submit">
            {isEdit ? 'Simpan perubahan' : 'Simpan barang'}
          </Button>
        </>
      }
    >
      <form
        className="mt-3 flex flex-col gap-3.5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input
          id="sp-name"
          label="Nama barang"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="mis. Oli MPX2 0.8L atau Aki GS Astra"
          error={tried && nameInvalid ? 'Tulis nama barang minimal 2 huruf' : undefined}
          data-testid="manual-sparepart-name"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            id="sp-category"
            label="Kategori"
            value={category}
            onChange={(e) => setCategory(e.target.value as SparePartCategory)}
            data-testid="manual-sparepart-category"
          >
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {SPARE_PART_CATEGORY[c].label}
              </option>
            ))}
          </Select>

          <Select
            id="sp-vehicle"
            label="Untuk kendaraan"
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value as SparePartVehicleType)}
            data-testid="manual-sparepart-vehicle"
          >
            {VEHICLE_OPTIONS.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </Select>
        </div>

        <Input
          id="sp-price"
          label="Harga (Rp)"
          type="number"
          min={0}
          step={500}
          required
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="mis. 55000"
          error={tried && priceInvalid ? 'Masukkan harga yang valid (minimal 0)' : undefined}
          data-testid="manual-sparepart-price"
        />

        {tried && <MissingFields items={issues} />}
        {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <button type="submit" className="sr-only">
          Simpan
        </button>
      </form>
    </Modal>
  );
}

/** Clean, flat catalog order history for workshop owners (orders that include spare-part add-ons). */
function CatalogOrderHistorySection({
  orders,
  isLoading,
  error,
  soldTotal,
  itemsCount,
}: {
  orders: Order[];
  isLoading: boolean;
  error: unknown;
  soldTotal: number;
  itemsCount: number;
}) {
  if (isLoading) return <SkeletonList rows={4} />;
  if (error) return <Alert tone="danger">{errorMessage(error)}</Alert>;

  return (
    <div className="flex flex-col gap-6" data-testid="owner-catalog-history">
      {/* 3-column flat summary strip */}
      <div className="grid grid-cols-1 divide-y divide-line border-y border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="py-4 sm:pr-5">
          <p className="text-xs text-ink-2">Uang spare part lunas</p>
          <p className="mt-1 text-2xl font-bold text-primary tabular-nums">{rupiah(soldTotal)}</p>
        </div>
        <div className="py-4 sm:px-5">
          <p className="text-xs text-ink-2">Pesanan dengan katalog</p>
          <p className="mt-1 text-2xl font-bold text-ink tabular-nums">{orders.length} pesanan</p>
        </div>
        <div className="py-4 sm:pl-5">
          <p className="text-xs text-ink-2">Total barang dipesan</p>
          <p className="mt-1 text-2xl font-bold text-ink tabular-nums">{itemsCount} item</p>
        </div>
      </div>

      {orders.length === 0 ? (
        <EmptyState icon="inventory_2">
          Belum ada riwayat pesanan katalog. Saat pelanggan memilih spare part tambahan di halaman booking, riwayatnya tampil di sini.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {orders.map((o) => {
            const parts = o.spare_parts ?? [];
            const partSubtotal = parts.reduce((s, p) => s + p.price, 0);
            return (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`} className="flex flex-col gap-3 p-4 transition hover:bg-surface-low sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{o.order_number}</span>
                      <OrderStatusBadge order={o} />
                      <span className="text-xs text-ink-3">
                        {o.customer?.name ?? 'Pelanggan'}
                        {o.vehicle_plate ? ` · ${o.vehicle_plate}` : ''} · {dateTime(o.created_at)}
                      </span>
                    </div>
                    {o.booking && <p className="mt-1 text-xs text-ink-2">Layanan: {o.booking.service_name}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {parts.map((p) => (
                        <span key={p.id} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-low px-2.5 py-1 text-xs text-ink">
                          <span className="font-semibold">{p.name}</span>
                          <span className="font-mono text-ink-2 tabular-nums">{rupiah(p.price)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="shrink-0 text-left sm:text-right">
                    <p className="text-xs text-ink-3">Subtotal barang</p>
                    <p className="font-mono text-base font-bold text-primary tabular-nums">{rupiah(partSubtotal)}</p>
                    <p className="mt-0.5 text-xs text-ink-3 tabular-nums">Total pesanan {rupiah(o.total_amount)}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
