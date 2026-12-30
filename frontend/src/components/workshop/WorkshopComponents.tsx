import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Mechanic, Review, Service, SlotAvailability, VehicleType, Workshop } from '@/services/api/types';
import { Alert, EmptyState, Icon, Pagination, SkeletonCards, StarIcon, Stars, cx } from '@/components/ui';
import { dateTime, distance, jakartaDate, rupiah } from '@/utils/format';
import { apiAsset } from '@/services/api/endpoints';
import { errorMessage } from '@/services/api/client';
import { PHONE_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import { ChoiceChip, OptionCard, WorkshopArt } from '@/components/ui/screen';

export const vehicleLabel = (v: VehicleType) => (v === 'MOTOR' ? 'Motor' : 'Mobil');
export const vehicleIcon = (v: VehicleType) => (v === 'MOTOR' ? 'two_wheeler' : 'directions_car');

/** "09:00" -> "09:00 – 10:00" (slots are hourly). */
export const slotRange = (slot: string) => {
  const h = Number(slot.slice(0, 2));
  return `${slot}-${String((h + 1) % 24).padStart(2, '0')}:${slot.slice(3, 5)}`;
};

/** "09:00" + 75 min -> "10:15". */
export const addMinutes = (slot: string, minutes: number) => {
  const t = Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3, 5)) + minutes;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Javanese market day (Legi, Pahing, …) for a YYYY-MM-DD date; 17 Aug 1945 was Jumat Legi. */
const PASARAN = ['Legi', 'Pahing', 'Pon', 'Wage', 'Kliwon'];
export function pasaran(isoDate: string) {
  const days = Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse('1945-08-17T00:00:00Z')) / 864e5);
  return PASARAN[((days % 5) + 5) % 5];
}

const weekdayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'UTC' });
const dayShortFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'short', timeZone: 'UTC' });
const monthFmt = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dmyFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "15 November 2026" */
export const dayMonthYear = (isoDate: string) => dmyFmt.format(new Date(`${isoDate}T00:00:00Z`));
const dmFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "24 Mei" */
export const shortDate = (isoDate: string) => dmFmt.format(new Date(`${isoDate}T00:00:00Z`));
/** "Mei 2026" */
export const monthYear = (isoDate: string) => monthFmt.format(new Date(`${isoDate}T00:00:00Z`));

/** "Besok, Senin Wage" */
export function friendlyDay(isoDate: string) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const rel = isoDate === jakartaDate(0) ? 'Hari ini' : isoDate === jakartaDate(1) ? 'Besok' : null;
  const day = `${weekdayFmt.format(d)} ${pasaran(isoDate)}`;
  return rel ? `${rel}, ${day}` : day;
}

/** Last meaningful part of an address ("Gambir, Jakarta Pusat"). */
export const regionOf = (address: string) => address.split(',').map((p) => p.trim()).filter(Boolean).slice(-2).join(', ');

/** Area of a workshop without naming it ("Semampir, Surabaya"): the landing page compares location and rating only. */
export function areaOf(address: string, workshopName: string) {
  const name = workshopName.trim().toLowerCase();
  const parts = address
    .split(/[,\n]/)
    .map((p) => p.replace(/\b\d{5}\b/, '').trim())
    .filter((p) => p && !p.toLowerCase().includes(name));
  return parts.slice(-2).join(', ') || 'Lokasi di peta';
}

/**
 * Workshop card (Figma "Pilih bengkel"): cover photo or the line art, name with the rating on the right, address,
 * and the distance (or opening hours) in the accent. Two sit side by side on phones, so the text stays short there.
 */
export function WorkshopCard({ workshop, featured, date, vehicle }: { workshop: Workshop; featured?: boolean; date?: string; vehicle?: VehicleType }) {
  const qs = new URLSearchParams();
  if (date) qs.set('date', date);
  if (vehicle) qs.set('vehicle', vehicle);
  const query = qs.toString();
  const to = `/workshops/${workshop.id}${query ? `?${query}` : ''}`;
  const rating = workshop.avg_rating > 0 ? workshop.avg_rating.toFixed(1).replace('.', ',') : 'Baru';
  return (
    <Link
      to={to}
      data-testid="workshop-card"
      className={cx(
        'group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-card transition hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        featured ? 'border-primary/60' : 'border-line',
      )}
    >
      <div className="relative h-[5.25rem] overflow-hidden bg-art sm:h-[7.5rem]">
        {workshop.cover_photo_url ? (
          <img
            src={apiAsset(`${workshop.cover_photo_url}?size=sm`)!}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            data-testid="workshop-card-photo"
          />
        ) : (
          <WorkshopArt className="absolute inset-0 h-full w-full" />
        )}
        {featured && (
          <span className="absolute top-2 left-2 rounded-md bg-primary px-2 py-0.5 text-[0.6875rem] font-bold text-on-primary">Rekomendasi</span>
        )}
        {workshop.cover_photo_url && workshop.cover_is_illustration && <IllustrationTag />}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
          <h3 className="line-clamp-2 min-w-0 text-sm leading-snug font-bold text-ink sm:text-lg">{workshop.name}</h3>
          <span className="inline-flex shrink-0 items-center gap-0.5 self-start text-sm font-bold text-primary sm:text-subtitle" aria-label={workshop.avg_rating > 0 ? `Rating ${rating} dari 5` : 'Belum ada rating'}>
            <StarIcon className="h-3.5 w-3.5 text-star" />
            {rating}
          </span>
        </div>
        <p className="line-clamp-1 text-xs text-ink-2 sm:line-clamp-2 sm:text-sm">{workshop.address}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1.5">
          {workshop.distance_meters != null ? (
            <span className="text-xs font-bold text-primary">
              {distance(workshop.distance_meters)}
              <span className="max-sm:hidden"> dari lokasi Anda</span>
            </span>
          ) : (
            <span className={cx('text-xs font-bold', workshop.is_open ? 'text-primary' : 'text-ink-3')}>
              {workshop.is_open ? `Buka ${workshop.open_time}-${workshop.close_time}` : 'Sedang tutup'}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-ink-2">
            {(vehicle ? workshop.vehicle_types.filter((v) => v === vehicle) : workshop.vehicle_types).map((v) => (
              <span key={v} title={vehicleLabel(v)} className="inline-flex">
                <Icon name={vehicleIcon(v)} className="text-[1rem]" />
                <span className="sr-only">{vehicleLabel(v)}</span>
              </span>
            ))}
            {workshop.accepts_emergency && <span className="text-[0.6875rem] font-bold">SOS</span>}
          </span>
        </div>
      </div>
    </Link>
  );
}

/**
 * Landing workshop card: clean media header with status pills, then vehicle type + rating, the area, and a footer with
 * distance or hours. The workshop's name is left out on purpose: visitors choose by location and rating.
 * The whole card is one link so there are no nested interactive elements.
 */
export function WorkshopFeatureCard({ workshop }: { workshop: Workshop }) {
  const hhmm = (t: string) => t.slice(0, 5).replace(':', '.');
  const rated = workshop.avg_rating > 0;
  return (
    <Link
      to={`/workshops/${workshop.id}`}
      data-testid="workshop-card"
      className="group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-card transition duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_16px_32px_-16px_rgb(0_0_0/0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {/* Clean media container with bottom fade into card surface */}
      <div className="relative aspect-[16/10] overflow-hidden bg-art">
        {workshop.cover_photo_url ? (
          <img
            src={apiAsset(`${workshop.cover_photo_url}?size=sm`)!}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
            data-testid="workshop-card-photo"
          />
        ) : (
          <WorkshopArt className="absolute inset-0 h-full w-full" />
        )}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-card/80 via-card/20 to-transparent" />

        {/* Subtle frosted status pill (top-left) */}
        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-canvas/75 px-2.5 py-1 text-[0.6875rem] font-semibold text-ink backdrop-blur-md">
          <span className={cx('h-1.5 w-1.5 rounded-full', workshop.is_open ? 'bg-primary' : 'bg-ink-3')} />
          {workshop.is_open ? 'Buka' : 'Tutup'}
        </span>

        {/* Translucent amber SOS pill (top-right, no blinding hotspot) */}
        {workshop.accepts_emergency && (
          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-emergency/40 bg-canvas/80 px-2.5 py-1 text-[0.6875rem] font-bold text-emergency-ink backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-emergency" />
            SOS
          </span>
        )}

        {workshop.cover_photo_url && workshop.cover_is_illustration && <IllustrationTag className="right-2.5 bottom-2 opacity-80" />}
      </div>

      {/* Card body: clear 3-tier hierarchy */}
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        {/* Tier 1 meta: vehicle category + rating */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center rounded-md bg-surface px-2 py-0.5 text-[0.6875rem] font-semibold text-ink-2">
            {workshop.vehicle_types.map(vehicleLabel).join(' & ')}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs text-ink-2">
            {rated ? (
              <>
                <StarIcon className="h-3.5 w-3.5 text-star" />
                <span className="font-bold text-ink tabular-nums">{workshop.avg_rating.toFixed(1).replace('.', ',')}</span>
                <span className="text-ink-3">({workshop.total_reviews})</span>
              </>
            ) : (
              <span className="text-[0.6875rem] text-ink-3">Baru</span>
            )}
          </span>
        </div>

        <h3 className="mt-2.5 line-clamp-2 text-sm leading-snug font-bold text-ink transition-colors group-hover:text-primary sm:text-subtitle">
          {areaOf(workshop.address, workshop.name)}
        </h3>

        {/* Lightweight footer: distance (when GPS active) or hours + inline CTA */}
        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs">
            {workshop.distance_meters != null ? (
              <span data-testid="workshop-card-distance" className="inline-flex items-center gap-1 font-bold text-primary tabular-nums">
                <Icon name="near_me" className="text-[0.875rem]" />
                {distance(workshop.distance_meters)}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-ink-2 tabular-nums">
                <Icon name="schedule" className="text-[0.875rem] text-ink-3" />
                {hhmm(workshop.open_time)}–{hhmm(workshop.close_time)}
              </span>
            )}
            <span className="inline-flex shrink-0 items-center gap-0.5 font-bold text-primary transition-transform group-hover:translate-x-0.5">
              <span className="max-sm:hidden">Lihat jadwal</span>
              <Icon name="arrow_forward" className="text-[0.9rem]" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export function ServicePicker({ services, value, onChange }: { services: Service[]; value: string; onChange: (id: string) => void }) {
  if (services.length === 0) return <EmptyState icon="build">Bengkel belum menambahkan layanan.</EmptyState>;
  // The vehicle type only needs saying when the workshop serves both.
  const mixed = new Set(services.map((s) => s.vehicle_type)).size > 1;
  return (
    <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Pilih layanan">
      {services.map((s) => (
        <OptionCard
          key={s.id}
          checked={value === s.id}
          onSelect={() => onChange(s.id)}
          title={s.name}
          description={[mixed && vehicleLabel(s.vehicle_type), `±${s.duration_minutes} menit`, s.description].filter(Boolean).join(' · ')}
          aside={rupiah(s.price)}
        />
      ))}
    </div>
  );
}

const fullDateFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "22 Jum" chip label for a YYYY-MM-DD date. */
export const chipDate = (isoDate: string) => {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  return `${dt.getUTCDate()} ${dayShortFmt.format(dt).replace('.', '')}`;
};

/** Next N days as 44px chips, four to a row on phones (dates in Asia/Jakarta). `extra` adds one more cell (a calendar picker). */
export function DateStrip({ value, onChange, days = 7, extra }: { value: string; onChange: (d: string) => void; days?: number; extra?: ReactNode }) {
  const dates = Array.from({ length: days }, (_, i) => jakartaDate(i));
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-8" role="radiogroup" aria-label="Pilih tanggal">
      {dates.map((d, i) => (
        <ChoiceChip
          key={d}
          checked={value === d}
          onSelect={() => onChange(d)}
          aria-label={`${i === 0 ? 'Hari ini, ' : i === 1 ? 'Besok, ' : ''}${fullDateFmt.format(new Date(`${d}T00:00:00Z`))}`}
        >
          {chipDate(d)}
        </ChoiceChip>
      ))}
      {extra}
    </div>
  );
}

const CALENDAR_WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function isoOf(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

/**
 * Real monthly calendar grid (Monday-first, Indonesian labels) matching standard calendar mental model.
 * Supports min/max date bounds (default: today to +30 days) and highlights closed weekdays.
 */
export function CalendarDatePicker({
  value,
  onChange,
  minDate = jakartaDate(0),
  maxDate = jakartaDate(30),
  closedWeekdays = [],
}: {
  value: string;
  onChange: (isoDate: string) => void;
  minDate?: string;
  maxDate?: string;
  closedWeekdays?: number[];
}) {
  const today = jakartaDate(0);
  const tomorrow = jakartaDate(1);

  const parseYM = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    return { year: y, month: m - 1 };
  };

  const [view, setView] = useState(() => parseYM(value || today));

  useEffect(() => {
    if (!value) return;
    const next = parseYM(value);
    setView((prev) => (prev.year === next.year && prev.month === next.month ? prev : next));
  }, [value]);

  const minYM = parseYM(minDate);
  const maxYM = parseYM(maxDate);
  const canPrev = view.year > minYM.year || (view.year === minYM.year && view.month > minYM.month);
  const canNext = view.year < maxYM.year || (view.year === maxYM.year && view.month < maxYM.month);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(view.year, view.month + delta, 1));
    setView({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  };

  const firstDayUtc = new Date(Date.UTC(view.year, view.month, 1));
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const leadingEmpty = (firstDayUtc.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate();

  const cells: (number | null)[] = [
    ...Array.from({ length: leadingEmpty }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const monthTitle = monthYear(isoOf(view.year, view.month, 1));

  return (
    <div className="rounded-xl border border-line bg-surface-low/65 p-3.5" data-testid="booking-calendar">
      {/* Month navigation bar */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => canPrev && shiftMonth(-1)}
          disabled={!canPrev}
          aria-label="Bulan sebelumnya"
          className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-card text-ink transition hover:border-primary/40 hover:text-primary disabled:pointer-events-none disabled:opacity-35"
        >
          <Icon name="chevron_left" className="text-[1.15rem]" />
        </button>
        <p className="text-sm font-bold text-ink">{monthTitle}</p>
        <button
          type="button"
          onClick={() => canNext && shiftMonth(1)}
          disabled={!canNext}
          aria-label="Bulan berikutnya"
          className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-card text-ink transition hover:border-primary/40 hover:text-primary disabled:pointer-events-none disabled:opacity-35"
        >
          <Icon name="chevron_right" className="text-[1.15rem]" />
        </button>
      </div>

      {/* Quick jump shortcuts */}
      <div className="mb-3 flex items-center gap-1.5">
        {[
          { label: 'Hari ini', iso: today },
          { label: 'Besok', iso: tomorrow },
        ].map((q) => {
          const active = value === q.iso;
          const disabled = q.iso < minDate || q.iso > maxDate;
          return (
            <button
              key={q.iso}
              type="button"
              disabled={disabled}
              onClick={() => onChange(q.iso)}
              className={cx(
                'flex-1 rounded-lg border py-1.5 text-xs font-bold transition disabled:opacity-40',
                active ? 'border-primary bg-primary/15 text-primary' : 'border-line bg-card text-ink-2 hover:text-ink',
              )}
            >
              {q.label}
            </button>
          );
        })}
      </div>

      {/* Weekday headers */}
      <div className="mb-1.5 grid grid-cols-7 text-center">
        {CALENDAR_WEEKDAYS.map((wd, idx) => (
          <span key={wd} className={cx('py-1 font-label text-[0.6875rem] font-bold uppercase', idx === 6 ? 'text-emergency-ink/80' : 'text-ink-3')}>
            {wd}
          </span>
        ))}
      </div>

      {/* Calendar date grid */}
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`Kalender ${monthTitle}`}>
        {cells.map((day, i) => {
          if (day === null) return <span key={`empty-${i}`} aria-hidden className="h-9" />;
          const iso = isoOf(view.year, view.month, day);
          const outOfRange = iso < minDate || iso > maxDate;
          const selected = value === iso;
          const isToday = iso === today;
          const jsWeekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
          const isClosed = closedWeekdays.includes(jsWeekday);

          return (
            <button
              key={iso}
              type="button"
              disabled={outOfRange}
              onClick={() => onChange(iso)}
              aria-pressed={selected}
              aria-label={`${isToday ? 'Hari ini, ' : ''}${fullDateFmt.format(new Date(`${iso}T00:00:00Z`))}${isClosed ? ' (Libur rutin)' : ''}`}
              title={isClosed ? 'Bengkel libur rutin hari ini' : undefined}
              data-testid={`cal-day-${iso}`}
              className={cx(
                'relative flex h-9 flex-col items-center justify-center rounded-lg text-xs font-bold tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
                outOfRange && 'cursor-not-allowed text-ink-3/35',
                !outOfRange && selected && 'bg-primary text-on-primary shadow-sm',
                !outOfRange && !selected && isClosed && 'bg-surface/40 text-ink-3 hover:bg-surface hover:text-ink-2',
                !outOfRange && !selected && !isClosed && 'text-ink hover:bg-primary/15 hover:text-primary',
                !outOfRange && isToday && !selected && 'ring-1 ring-primary/60',
              )}
            >
              <span>{day}</span>
              {isToday && !selected && <span aria-hidden className="absolute bottom-1 h-1 w-1 rounded-full bg-primary" />}
              {isClosed && !outOfRange && !selected && <span aria-hidden className="absolute top-1 right-1 h-1 w-1 rounded-full bg-ink-3/60" />}
            </button>
          );
        })}
      </div>

      {/* Subtle legend */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/60 pt-2.5 text-[0.6875rem] text-ink-3">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-primary" /> Dipilih
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full ring-1 ring-primary/70" /> Hari ini
        </span>
        {closedWeekdays.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-ink-3/70" /> Libur rutin
          </span>
        )}
      </div>
    </div>
  );
}

/** "09:00" -> "09.00", the way the design writes times. */
export const dotTime = (slot: string) => slot.slice(0, 5).replace(':', '.');

/** Hourly slots as 44px chips, three to a row on phones. Full slots stay selectable (they join the waiting list). */
export function SlotPicker({ slots, value, onChange, durationMinutes }: { slots: SlotAvailability[]; value: string; onChange: (slot: string) => void; durationMinutes?: number }) {
  if (slots.length === 0) return <EmptyState icon="event_busy">Tidak ada slot pada tanggal ini. Bengkel mungkin tutup.</EmptyState>;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Pilih jam">
      {slots.map((s) => {
        const full = s.remaining === 0;
        const note = !s.bookable ? 'Tutup' : full ? `Penuh, antre${s.waitlisted > 0 ? ` ${s.waitlisted}` : ''}` : `Sisa ${s.remaining}`;
        return (
          <ChoiceChip
            key={s.time_slot}
            checked={value === s.time_slot}
            onSelect={() => onChange(s.time_slot)}
            disabled={!s.bookable}
            muted={full && s.bookable}
            data-testid={`slot-${s.time_slot}`}
            aria-label={`${s.time_slot} WIB, ${!s.bookable ? 'tutup' : full ? 'penuh, masuk daftar tunggu' : `sisa ${s.remaining} tempat`}${durationMinutes ? `, selesai sekitar ${addMinutes(s.time_slot, durationMinutes)}` : ''}`}
            className="min-h-13"
          >
            <span>{dotTime(s.time_slot)}</span>
            <span className={cx('text-[0.6875rem] font-semibold', value === s.time_slot ? 'text-on-primary/80' : full ? '' : 'text-ink-2')}>{note}</span>
          </ChoiceChip>
        );
      })}
    </div>
  );
}

export function MechanicList({ mechanics }: { mechanics: Mechanic[] }) {
  if (mechanics.length === 0) return <p className="text-sm text-ink-3">Belum ada mekanik terdaftar.</p>;
  return (
    <div className="grid gap-3">
      {mechanics.map((m) => (
        <div key={m.id} className="flex items-start gap-3 rounded-lg bg-surface-low p-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-navy font-bold text-white">{m.name.charAt(0).toUpperCase()}</span>
          <div className="min-w-0">
            <p className="font-semibold text-ink">{m.name}</p>
            <Stars value={m.avg_rating} count={m.total_reviews} />
            {m.specializations.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {m.specializations.map((s) => (
                  <span key={s} className="rounded-md bg-card px-1.5 py-0.5 font-label text-[0.6875rem] font-semibold text-ink-2">
                    {s}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ReviewList({ reviews }: { reviews: Review[] }) {
  if (reviews.length === 0) return <EmptyState icon="reviews">Belum ada ulasan untuk bengkel ini.</EmptyState>;
  return (
    <ul className="divide-y divide-line">
      {reviews.map((r) => (
        <li key={r.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
          <img src="/default-avatar.svg" alt="" className="h-9 w-9 shrink-0 rounded-full border border-line object-cover" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-ink">{r.customer_name}</span>
              <StarRow rating={r.rating} />
              <span className="ml-auto font-label text-xs text-ink-3">{dateTime(r.created_at)}</span>
            </div>
            {r.mechanic_name && <p className="font-label text-xs text-ink-3">Mekanik: {r.mechanic_name}</p>}
            {r.comment && <p className="mt-1 text-sm text-ink-2">{r.comment}</p>}
            {r.owner_reply && (
              <div className="mt-2 rounded-lg border-l-2 border-primary bg-sky/60 px-3 py-2 text-sm" data-testid="review-reply">
                <p className="font-label text-[0.6875rem] font-bold text-primary">Balasan bengkel</p>
                <p className="text-ink">{r.owner_reply}</p>
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function StarRow({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={cx('flex gap-0.5', className)} role="img" aria-label={`${rating} dari 5 bintang`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} className={cx('h-4 w-4', i < rating ? 'text-star' : 'text-line-strong')} />
      ))}
    </span>
  );
}

/** Marks a generic workshop picture (demo workshops) so nobody takes it for a photo of that workshop. */
export function IllustrationTag({ className }: { className?: string }) {
  return (
    <span className={cx('absolute rounded bg-black/75 px-1.5 py-0.5 text-[0.625rem] leading-tight font-semibold text-white', className ?? 'bottom-1.5 left-1.5')} data-testid="photo-illustration">
      Foto ilustrasi
    </span>
  );
}

const SEARCH_PAGE_SIZE_DESKTOP = 9;
const SEARCH_PAGE_SIZE_MOBILE = 6;

/** Shared workshop search result grid with responsive pagination, loading skeleton, and empty state. */
export function WorkshopResultsGrid({
  title,
  workshops,
  isLoading,
  error,
  vehicle,
  emptyText = 'Tidak ada bengkel yang cocok dengan filter. Coba ubah kata kunci atau perluas radius.',
}: {
  title: string;
  workshops: Workshop[];
  isLoading: boolean;
  error: unknown;
  vehicle?: VehicleType;
  emptyText?: string;
}) {
  const resultsRef = useRef<HTMLElement>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  const pageSize = phone ? SEARCH_PAGE_SIZE_MOBILE : SEARCH_PAGE_SIZE_DESKTOP;
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [workshops, pageSize]);

  const pages = Math.max(1, Math.ceil(workshops.length / pageSize));
  const current = Math.min(page, pages);
  const shown = workshops.slice((current - 1) * pageSize, current * pageSize);

  const goToPage = (n: number) => {
    setPage(n);
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section ref={resultsRef} id="hasil" className="scroll-mt-24">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-bold text-ink">{title}</h2>
        {!isLoading && !error && <span className="shrink-0 text-sm text-ink-2">{workshops.length} bengkel</span>}
      </div>
      {isLoading ? (
        <SkeletonCards media count={6} label="Mencari bengkel…" className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3" />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : workshops.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
            {shown.map((w) => (
              <WorkshopCard key={w.id} workshop={w} featured={w.id === workshops[0].id} vehicle={vehicle} />
            ))}
          </div>
          <Pagination className="mt-6" page={current} pages={pages} total={workshops.length} pageSize={pageSize} onChange={goToPage} />
        </>
      ) : (
        <EmptyState icon="search_off">{emptyText}</EmptyState>
      )}
    </section>
  );
}
