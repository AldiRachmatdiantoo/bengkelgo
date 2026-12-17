import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { sparePartApi } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import type { PublicSparePart, SparePartCategory, SparePartVehicleType } from '@/services/api/types';
import { useGeolocation } from '@/hooks/useGeolocation';
import { Alert, Button, EmptyState, Icon, Input, Pagination, SkeletonCards, StarIcon, cx } from '@/components/ui';
import { SPARE_PART_CATEGORY, SPARE_PART_VEHICLE_LABEL, distance, rupiah, sparePartDummyPhoto } from '@/utils/format';

type SortOption = 'newest' | 'distance' | 'price_asc' | 'price_desc';

const CATALOG_PAGE_SIZE = 9;

const VEHICLE_FILTERS: { value: '' | SparePartVehicleType; label: string; icon: string }[] = [
  { value: '', label: 'Semua', icon: 'commute' },
  { value: 'MOTOR', label: 'Motor', icon: 'two_wheeler' },
  { value: 'MOBIL', label: 'Mobil', icon: 'directions_car' },
];

const CATEGORY_ORDER: SparePartCategory[] = ['OLI', 'AKI', 'BAN', 'REM', 'BUSI', 'FILTER', 'LAINNYA'];

const CATEGORY_ACCENT: Record<SparePartCategory, string> = {
  OLI: 'from-amber-500/20 via-primary/10 to-transparent text-amber-400',
  AKI: 'from-emerald-500/20 via-primary/10 to-transparent text-emerald-400',
  BAN: 'from-sky-500/20 via-primary/10 to-transparent text-sky-400',
  REM: 'from-rose-500/20 via-primary/10 to-transparent text-rose-400',
  BUSI: 'from-violet-500/20 via-primary/10 to-transparent text-violet-400',
  FILTER: 'from-cyan-500/20 via-primary/10 to-transparent text-cyan-400',
  LAINNYA: 'from-primary/20 via-primary/10 to-transparent text-primary',
};

const isCategory = (v: string | null): v is SparePartCategory => !!v && CATEGORY_ORDER.includes(v as SparePartCategory);
const isVehicle = (v: string | null): v is SparePartVehicleType => v === 'MOTOR' || v === 'MOBIL';

/**
 * Public Spare Parts Catalog (/katalog): browse available spare parts across verified workshops
 * for "sekalian pasang di bengkel" (no shipping/courier), styled consistently with WorkshopFeatureCard.
 */
export default function SparePartsCatalogPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [vehicle, setVehicle] = useState<'' | SparePartVehicleType>(isVehicle(params.get('vehicle')) ? (params.get('vehicle') as SparePartVehicleType) : '');
  const [category, setCategory] = useState<'' | SparePartCategory>(isCategory(params.get('category')) ? (params.get('category') as SparePartCategory) : '');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [sort, setSort] = useState<SortOption>('newest');
  const [page, setPage] = useState(1);
  const resultsRef = useRef<HTMLElement>(null);
  const geo = useGeolocation();

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Switch to distance sorting automatically once GPS position is acquired.
  useEffect(() => {
    if (geo.position) setSort('distance');
  }, [geo.position]);

  // Keep URL query params loosely in sync for shareable links.
  useEffect(() => {
    const next = new URLSearchParams();
    if (query) next.set('q', query);
    if (vehicle) next.set('vehicle', vehicle);
    if (category) next.set('category', category);
    setParams(next, { replace: true });
  }, [query, vehicle, category, setParams]);

  const effectiveSort: SortOption = sort === 'distance' && !geo.position ? 'newest' : sort;

  const filters = useMemo(
    () => ({
      search: query || undefined,
      category: category || undefined,
      vehicle_type: vehicle || undefined,
      available_only: availableOnly || undefined,
      sort: effectiveSort,
      limit: 100,
      ...(geo.position ? { latitude: geo.position.lat, longitude: geo.position.lng } : {}),
    }),
    [query, category, vehicle, availableOnly, effectiveSort, geo.position],
  );

  const { data, isLoading, error } = useQuery({
    queryKey: ['spare-parts-catalog', filters],
    queryFn: () => sparePartApi.list(filters),
  });

  const parts = useMemo(() => data ?? [], [data]);
  const hasActiveFilter = Boolean(query || vehicle || category || availableOnly);

  useEffect(() => {
    setPage(1);
  }, [query, vehicle, category, availableOnly, effectiveSort]);

  const totalPages = Math.max(1, Math.ceil(parts.length / CATALOG_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleParts = useMemo(
    () => parts.slice((currentPage - 1) * CATALOG_PAGE_SIZE, currentPage * CATALOG_PAGE_SIZE),
    [parts, currentPage],
  );

  const goToPage = (next: number) => {
    setPage(next);
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resetFilters = () => {
    setSearch('');
    setQuery('');
    setVehicle('');
    setCategory('');
    setAvailableOnly(false);
  };

  const handleSortNearest = () => {
    if (geo.position) {
      setSort('distance');
    } else {
      void geo.locate();
    }
  };

  return (
    <div className="flex flex-col gap-7">
      {geo.dialog}

      {/* Header + info strip */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 font-label text-[0.6875rem] font-bold tracking-[0.04em] text-primary uppercase">
              <Icon name="inventory_2" className="text-[0.875rem]" /> Katalog Spare Part
            </span>
            <h1 className="mt-2.5 text-display text-ink">Cari spare part, sekalian pasang di bengkel</h1>
            <p className="mt-1.5 max-w-2xl text-subtitle text-ink-2">
              Cek ketersediaan oli, aki, ban, hingga kampas rem di bengkel mitra terverifikasi. Tanpa ongkir — langsung dipasang montir saat jadwal servis Anda.
            </p>
          </div>
        </div>

        {/* GPS-first priority + Search + Sort bar */}
        <div className="mt-2 flex flex-col gap-3.5 rounded-2xl border border-line bg-card/60 p-3.5 sm:p-4">
          {/* Primary GPS bar on top */}
          <div
            className={cx(
              'flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between',
              geo.position ? 'border-primary/40 bg-primary/10' : 'border-primary/25 bg-surface-low/80',
            )}
          >
            <div className="flex items-start gap-2.5">
              <span
                className={cx(
                  'grid h-9 w-9 shrink-0 place-items-center rounded-lg',
                  geo.position ? 'bg-primary text-on-primary' : 'bg-primary/15 text-primary',
                )}
              >
                <Icon name="my_location" className="text-[1.15rem]" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-ink sm:text-sm">
                  {geo.position ? 'Prioritas bengkel terdekat aktif' : 'Prioritaskan spare part dari bengkel terdekat'}
                </p>
                <p className="text-xs text-ink-2">
                  {geo.position
                    ? 'Barang diurutkan otomatis dari bengkel terdekat posisi GPS Anda.'
                    : 'Aktifkan GPS dulu agar barang di bengkel sekitar Anda tampil paling atas.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <Button
                variant={geo.position && effectiveSort === 'distance' ? 'secondary' : 'primary'}
                size="sm"
                icon="my_location"
                loading={geo.locating}
                onClick={handleSortNearest}
                data-testid="catalog-nearest-btn"
              >
                {geo.position ? 'Perbarui GPS' : 'Gunakan GPS Saya'}
              </Button>
              {geo.position && (
                <button
                  type="button"
                  onClick={() => {
                    geo.setPosition(null);
                    if (sort === 'distance') setSort('newest');
                  }}
                  className="px-2 font-label text-xs font-bold text-ink-2 hover:text-primary hover:underline"
                >
                  Matikan GPS
                </button>
              )}
            </div>
          </div>

          {/* Secondary search + sort row */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Input
                aria-label="Cari spare part"
                icon="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari oli, aki, ban, kampas rem…"
                data-testid="catalog-search-input"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setQuery('');
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-ink-3 hover:bg-surface hover:text-ink"
                >
                  <Icon name="close" className="text-[1rem]" />
                </button>
              )}
            </div>

            <select
              value={effectiveSort}
              onChange={(e) => {
                const val = e.target.value as SortOption;
                if (val === 'distance' && !geo.position) {
                  void geo.locate();
                } else {
                  setSort(val);
                }
              }}
              aria-label="Urutkan spare part"
              className="h-11 rounded-xl border border-line bg-card px-3 font-label text-xs font-bold text-ink focus:border-primary focus:outline-none"
            >
              {geo.position && <option value="distance">Urutkan: Terdekat (GPS)</option>}
              <option value="newest">Urutkan: Terbaru</option>
              <option value="price_asc">Urutkan: Harga termurah</option>
              <option value="price_desc">Urutkan: Harga termahal</option>
            </select>
          </div>

          {/* Vehicle filter + Availability toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line/60 pt-3">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter kendaraan">
              {VEHICLE_FILTERS.map((v) => {
                const active = vehicle === v.value;
                return (
                  <button
                    key={v.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setVehicle(v.value)}
                    data-testid={`vehicle-filter-${v.value || 'ALL'}`}
                    className={cx(
                      'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition',
                      active ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface-low text-ink-2 hover:border-line-strong hover:text-ink',
                    )}
                  >
                    <Icon name={v.icon} className="text-[1rem]" />
                    {v.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-2 select-none">
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-line bg-surface accent-primary"
                />
                Hanya yang tersedia
              </label>

              {geo.position && (
                <button
                  type="button"
                  onClick={() => {
                    geo.setPosition(null);
                    if (sort === 'distance') setSort('newest');
                  }}
                  className="font-label text-xs font-bold text-primary hover:underline"
                >
                  Matikan GPS
                </button>
              )}
            </div>
          </div>

          {/* Category filter chips */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter kategori spare part">
            <button
              type="button"
              aria-pressed={category === ''}
              onClick={() => setCategory('')}
              className={cx(
                'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 font-label text-xs font-semibold transition',
                category === ''
                  ? 'border-primary/60 bg-primary/15 text-primary'
                  : 'border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink',
              )}
            >
              Semua kategori
            </button>
            {CATEGORY_ORDER.map((cat) => {
              const meta = SPARE_PART_CATEGORY[cat];
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(active ? '' : cat)}
                  data-testid={`category-filter-${cat}`}
                  className={cx(
                    'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 font-label text-xs font-semibold transition',
                    active
                      ? 'border-primary/60 bg-primary/15 text-primary'
                      : 'border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink',
                  )}
                >
                  <Icon name={meta.icon} className="text-[0.95rem]" />
                  {meta.label}
                </button>
              );
            })}
          </div>

          {geo.error && <Alert tone="warning">{geo.error}</Alert>}
        </div>
      </section>

      {/* Results section */}
      <section ref={resultsRef} aria-label="Daftar spare part" className="scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold text-ink sm:text-xl">
            {category ? `Kategori ${SPARE_PART_CATEGORY[category].label}` : geo.position ? 'Spare part terdekat' : 'Semua spare part'}
          </h2>
          <div className="flex items-center gap-3 text-xs text-ink-2 sm:text-sm">
            {!isLoading && !error && <span>{parts.length} barang ditemukan</span>}
            {hasActiveFilter && (
              <button type="button" onClick={resetFilters} className="font-bold text-primary hover:underline">
                Reset filter
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <SkeletonCards media count={6} label="Memuat katalog spare part…" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" />
        ) : error ? (
          <Alert tone="danger">{errorMessage(error)}</Alert>
        ) : parts.length > 0 ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="catalog-grid">
              {visibleParts.map((part) => (
                <SparePartCard key={part.id} part={part} />
              ))}
            </div>
            <Pagination
              className="mt-7"
              page={currentPage}
              pages={totalPages}
              total={parts.length}
              pageSize={CATALOG_PAGE_SIZE}
              onChange={goToPage}
            />
          </>
        ) : (
          <EmptyState
            icon="inventory_2"
            action={
              hasActiveFilter ? (
                <Button variant="secondary" icon="restart_alt" onClick={resetFilters}>
                  Tampilkan semua spare part
                </Button>
              ) : undefined
            }
          >
            {hasActiveFilter
              ? 'Tidak ada spare part yang cocok dengan filter Anda. Coba ubah kata kunci atau pilih kategori lain.'
              : 'Belum ada spare part yang terdaftar di katalog saat ini.'}
          </EmptyState>
        )}
      </section>
    </div>
  );
}

/**
 * Spare part card styled consistently with WorkshopFeatureCard (modern dark-mode card with
 * subtle gradient header, frosted availability badge, 3-tier hierarchy, price, and workshop CTA).
 */
function SparePartCard({ part }: { part: PublicSparePart }) {
  const cat = SPARE_PART_CATEGORY[part.category] ?? SPARE_PART_CATEGORY.LAINNYA;
  const accent = CATEGORY_ACCENT[part.category] ?? CATEGORY_ACCENT.LAINNYA;
  const rated = part.workshop_rating > 0;
  const targetUrl = part.is_available ? `/workshops/${part.workshop_id}?part=${part.id}` : `/workshops/${part.workshop_id}`;

  return (
    <Link
      to={targetUrl}
      data-testid="spare-part-card"
      className={cx(
        'group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-card transition duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_16px_32px_-16px_rgb(0_0_0/0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        !part.is_available && 'opacity-75',
      )}
    >
      {/* Visual header band with dummy product photo + frosted-pill aesthetic */}
      <div className="relative h-40 overflow-hidden bg-art">
        <img
          src={sparePartDummyPhoto(part.category)}
          alt={part.name}
          loading="lazy"
          decoding="async"
          className={cx(
            'h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]',
            !part.is_available && 'grayscale-[45%]',
          )}
        />
        <div aria-hidden className={cx('pointer-events-none absolute inset-0 bg-gradient-to-br opacity-25', accent)} />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card via-card/45 to-transparent" />

        {/* Frosted availability pill (top-left) */}
        <span
          className={cx(
            'absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-canvas/75 px-2.5 py-1 text-[0.6875rem] font-semibold backdrop-blur-md',
            part.is_available ? 'text-ink' : 'text-ink-3',
          )}
        >
          {part.is_available ? (
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full border border-ink-3" />
          )}
          {part.is_available ? 'Tersedia' : 'Habis'}
        </span>

        {/* Frosted distance pill (top-right, when GPS is active) */}
        {part.distance_meters != null && (
          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-primary/35 bg-canvas/80 px-2.5 py-1 text-[0.6875rem] font-bold text-primary backdrop-blur-md tabular-nums">
            <Icon name="near_me" className="text-[0.8rem]" />
            {distance(part.distance_meters)}
          </span>
        )}
      </div>

      {/* Card body: 3-tier hierarchy + price + workshop footer */}
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        {/* Tier 1 meta: category + vehicle type + workshop rating */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-[0.6875rem] font-semibold text-ink-2">
            <span>{cat.label}</span>
            <span className="text-ink-3">·</span>
            <span>{SPARE_PART_VEHICLE_LABEL[part.vehicle_type]}</span>
          </span>
          {rated && (
            <span className="flex shrink-0 items-center gap-1 text-xs text-ink-2">
              <StarIcon className="h-3.5 w-3.5 text-star" />
              <span className="font-bold text-ink tabular-nums">{part.workshop_rating.toFixed(1).replace('.', ',')}</span>
            </span>
          )}
        </div>

        {/* Tier 2 primary: spare part name */}
        <h3 className="mt-2.5 line-clamp-2 text-sm leading-snug font-bold text-ink transition-colors group-hover:text-primary sm:text-subtitle">
          {part.name}
        </h3>

        {/* Tier 3 secondary: workshop name + open badge */}
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-2">
          <Icon name="storefront" className="shrink-0 text-[0.95rem] text-ink-3" />
          <span className="truncate font-medium">{part.workshop_name}</span>
          {!part.workshop_is_open && (
            <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 text-[0.625rem] font-semibold text-ink-3">Tutup</span>
          )}
        </div>
        {part.workshop_address && <p className="mt-0.5 line-clamp-1 pl-[1.3rem] text-[0.75rem] text-ink-3">{part.workshop_address}</p>}

        {/* Footer: price + inline CTA */}
        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3">
            <span className="text-base font-extrabold text-ink tabular-nums sm:text-lg">{rupiah(part.price)}</span>
            <span
              className={cx(
                'inline-flex shrink-0 items-center gap-0.5 text-xs font-bold transition-transform group-hover:translate-x-0.5',
                part.is_available ? 'text-primary' : 'text-ink-3',
              )}
            >
              {part.is_available ? 'Pasang di bengkel' : 'Lihat bengkel'}
              <Icon name="arrow_forward" className="text-[0.9rem]" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
