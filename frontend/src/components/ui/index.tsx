// Design-system primitives (Stitch "Azure Fleet & Roadside System"). Pages only use these props.
import { forwardRef, useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import type { Tone } from '@/utils/format';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Icon (Material Symbols Outlined, loaded in index.html) ----------
/**
 * Material Symbols glyph. Its font stylesheet sets `display: inline-block` outside Tailwind's layers, which
 * beats `hidden` / `lg:block` on the icon itself: wrap the icon in a span to show/hide it responsively.
 */
export function Icon({ name, filled, className }: { name: string; filled?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cx('material-symbols-outlined shrink-0 text-[1.25em]', filled && 'filled', className)}>
      {name}
    </span>
  );
}

// ---------- Button ----------
type Variant = 'primary' | 'secondary' | 'danger' | 'success' | 'ghost' | 'navy';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary shadow-soft hover:bg-primary-dark',
  secondary: 'border border-line bg-card text-ink hover:bg-surface [&_.material-symbols-outlined]:text-primary',
  danger: 'bg-emergency text-on-emergency shadow-soft hover:bg-emergency-dark',
  success: 'bg-success text-on-primary shadow-soft hover:brightness-95',
  ghost: 'text-ink hover:bg-sky',
  navy: 'bg-navy text-white shadow-soft hover:bg-navy/90',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: string }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-label font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        size === 'sm' ? 'h-9 px-4 text-xs' : size === 'lg' ? 'h-13 px-7 text-subtitle' : 'h-11 px-5 text-sm',
        VARIANTS[variant],
        className,
      )}
    >
      {loading ? <Spinner small /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

// ---------- Form fields ----------
function FieldShell({ label, hint, error, id, icon, children }: { label?: string; hint?: string; error?: string; id: string; icon?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-sm font-bold text-ink">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && <Icon name={icon} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-primary" />}
        {children}
      </div>
      {hint && !error && <p className="text-xs text-ink-2">{hint}</p>}
      {error && (
        <p role="alert" className="flex items-center gap-1 text-xs font-medium text-error-ink">
          <Icon name="error_outline" className="shrink-0 text-[0.95rem]" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

const fieldClass =
  'w-full rounded-md border border-line bg-card px-3.5 text-sm text-ink placeholder:text-ink-2/70 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:bg-canvas';
const fieldErrorClass = 'border-error ring-1 ring-error/35 focus:border-error focus:ring-error/30';

type FieldProps = { label?: string; hint?: string; error?: string; icon?: string };

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & FieldProps>(function Input({ label, hint, error, icon, id, className, ...rest }, ref) {
  const auto = useId();
  const isFile = rest.type === 'file';
  return (
    <FieldShell label={label} hint={hint} error={error} icon={icon} id={id ?? auto}>
      <input
        ref={ref}
        id={id ?? auto}
        aria-invalid={error ? true : undefined}
        {...rest}
        className={cx(
          fieldClass,
          isFile ? 'py-2.5 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-sky file:px-4 file:py-1.5 file:font-label file:text-sm file:font-semibold file:text-primary' : 'h-12',
          icon && 'pl-11',
          error && fieldErrorClass,
          className,
        )}
      />
    </FieldShell>
  );
});

export function Select({ label, hint, error, icon, id, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & FieldProps) {
  const auto = useId();
  return (
    <FieldShell label={label} hint={hint} error={error} icon={icon} id={id ?? auto}>
      <select id={id ?? auto} aria-invalid={error ? true : undefined} {...rest} className={cx(fieldClass, 'h-12 appearance-none pr-10', icon && 'pl-11', error && fieldErrorClass, className)}>
        {children}
      </select>
      <Icon name="expand_more" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-3" />
    </FieldShell>
  );
}

export function TextArea({ label, hint, error, id, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps) {
  const auto = useId();
  return (
    <FieldShell label={label} hint={hint} error={error} id={id ?? auto}>
      <textarea id={id ?? auto} aria-invalid={error ? true : undefined} rows={3} {...rest} className={cx(fieldClass, 'py-3', error && fieldErrorClass, className)} />
    </FieldShell>
  );
}

// ---------- Missing required fields ----------
export interface MissingField {
  label: string;
  /** id of the field (or section) to jump to when the item is clicked */
  target?: string;
}

export function jumpTo(target: string) {
  const el = document.getElementById(target);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const focusable = el.matches('input, select, textarea, button') ? el : el.querySelector<HTMLElement>('input, select, textarea, button');
  focusable?.focus({ preventScroll: true });
}

/**
 * Post-submit validation feedback: highlights every missing target field with a red border (.field-invalid),
 * scrolls/focuses the first invalid field, and shows a compact red warning banner.
 */
export function MissingFields({ items, className }: { items: (MissingField | false | null | undefined | '' | 0)[]; className?: string }) {
  const list = items.filter((i): i is MissingField => !!i);
  const targets = list.map((f) => f.target).filter((t): t is string => !!t);
  const targetKey = targets.join(',');

  useEffect(() => {
    if (!targets.length) return;
    const els: HTMLElement[] = [];
    for (const id of targets) {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('field-invalid');
        el.setAttribute('aria-invalid', 'true');
        els.push(el);
      }
    }
    return () => {
      for (const el of els) {
        el.classList.remove('field-invalid');
        el.removeAttribute('aria-invalid');
      }
    };
  }, [targetKey]);

  useEffect(() => {
    if (targets[0]) jumpTo(targets[0]);
    // Only auto-jump when the banner first mounts after submit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!list.length) return null;
  return (
    <div role="alert" aria-live="polite" className={cx('rounded-lg border border-error/40 bg-error-soft/50 px-3.5 py-3 text-xs text-error-ink', className)} data-testid="missing-fields">
      <p className="flex items-center gap-1.5 font-label font-bold">
        <Icon name="error_outline" className="text-[1.125rem]" /> Periksa kembali kolom berikut:
      </p>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
        {list.map((f) =>
          f.target ? (
            <li key={f.label}>
              <button
                type="button"
                onClick={() => jumpTo(f.target!)}
                className="font-label font-semibold underline decoration-error/50 underline-offset-2 hover:text-ink"
              >
                • {f.label}
              </button>
            </li>
          ) : (
            <li key={f.label} className="font-label font-semibold">
              • {f.label}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

/** Pill toggle group (vehicle type, filters, tabs). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  nowrap,
}: {
  options: { value: T; label: string; icon?: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'md';
  /** Keep one row (put it in an overflow-x-auto wrapper) instead of wrapping on narrow screens. */
  nowrap?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex gap-2', nowrap ? 'flex-nowrap' : 'flex-wrap')}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'inline-flex shrink-0 items-center gap-1.5 rounded-md border font-bold whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
            size === 'sm' ? 'h-9 px-3 text-xs' : 'h-11 px-4 text-sm',
            value === o.value ? 'border-primary bg-primary text-on-primary' : 'border-line bg-card text-ink hover:border-line-strong',
          )}
        >
          {o.icon && <Icon name={o.icon} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Surfaces & feedback ----------
export function Card({
  title,
  icon,
  subtitle,
  actions,
  children,
  className,
  accent,
  id,
}: {
  title?: ReactNode;
  icon?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** 3px top accent bar (recommended / emergency surfaces). */
  accent?: 'primary' | 'emergency' | 'success';
  /** Anchor for links such as the "Lengkapi dulu" jump list. */
  id?: string;
}) {
  return (
    <section id={id} className={cx('relative overflow-hidden rounded-2xl border border-line bg-card p-4 sm:p-5', className)}>
      {accent && <span className={cx('absolute inset-x-0 top-0 h-[0.1875rem]', accent === 'primary' ? 'bg-primary' : accent === 'emergency' ? 'bg-emergency' : 'bg-success')} />}
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {icon && (
              <span className="shrink-0 text-primary">
                <Icon name={icon} />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-xl leading-snug font-bold text-ink">{title}</h2>}
              {subtitle && <p className="mt-0.5 text-subtitle text-ink-2">{subtitle}</p>}
            </div>
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

const TONES: Record<Tone, { chip: string; dot: string; alert: string; icon: string }> = {
  neutral: { chip: 'bg-canvas text-ink-2 border border-line', dot: 'bg-ink-3', alert: 'bg-canvas text-ink-2 border-line', icon: 'info' },
  info: { chip: 'bg-sky text-primary-dark', dot: 'bg-primary', alert: 'bg-sky text-ink border-primary/20', icon: 'info' },
  success: { chip: 'bg-success-soft text-success', dot: 'bg-success', alert: 'bg-success-soft text-success border-success/20', icon: 'check_circle' },
  warning: { chip: 'bg-warning-soft text-warning-ink', dot: 'bg-warning', alert: 'bg-warning-soft text-warning-ink border-warning/30', icon: 'schedule' },
  danger: { chip: 'bg-emergency-soft text-emergency-ink', dot: 'bg-emergency', alert: 'bg-emergency-soft text-emergency-ink border-emergency/20', icon: 'error' },
};

/** Status chip: uppercase Inter label with a dot indicator. */
export function Badge({ tone = 'neutral', children, dot = true }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx('inline-flex h-6 items-center gap-1.5 rounded-md px-2 font-label text-[0.6875rem] font-bold tracking-[0.04em] whitespace-nowrap uppercase', TONES[tone].chip)}>
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full', TONES[tone].dot)} />}
      {children}
    </span>
  );
}

export function Alert({ tone = 'info', children, icon }: { tone?: Tone; children: ReactNode; icon?: string }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-lg border px-4 py-3 text-sm leading-relaxed', TONES[tone].alert)}>
      <Icon name={icon ?? TONES[tone].icon} className="mt-px" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return (
    <span
      role="status"
      aria-label="Memuat"
      className={cx('inline-block animate-spin rounded-full border-2 border-current border-t-transparent', small ? 'h-4 w-4' : 'h-6 w-6 text-primary')}
    />
  );
}

// ---------------------------------------------------------------- skeleton loading
// Grey placeholders shaped like the content that is on its way (cards, rows, slots...), instead of a spinner.
// Each group tells screen readers "Memuat…" once; the blocks themselves are hidden from them.

/** One placeholder block; size and shape come from the className (h-*, w-*, rounded-*). */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cx('block rounded-md bg-surface motion-safe:animate-pulse', className)} />;
}

function SkeletonGroup({ label = 'Memuat…', className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className} data-testid="skeleton">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

const LINE_WIDTHS = ['w-11/12', 'w-3/4', 'w-5/6', 'w-2/3', 'w-1/2'];

/** A few lines of text. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cx('space-y-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cx('h-3', i === lines - 1 ? 'w-1/2' : LINE_WIDTHS[i % LINE_WIDTHS.length])} />
      ))}
    </div>
  );
}

/** Rows of cards (orders, reviews, search results, devices...). */
export function SkeletonList({ rows = 4, avatar = true, label }: { rows?: number; avatar?: boolean; label?: string }) {
  return (
    <SkeletonGroup label={label} className="grid gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-xl border border-line bg-card p-4 shadow-sm sm:p-5">
          {avatar && <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cx('h-4', i % 2 ? 'w-2/5' : 'w-1/3')} />
            <Skeleton className={cx('h-3', i % 2 ? 'w-3/5' : 'w-2/3')} />
          </div>
          <Skeleton className="hidden h-7 w-20 rounded-full sm:block" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** A table: header plus rows; columns after the third only show on wider screens. */
export function SkeletonTable({ rows = 6, cols = 5, label }: { rows?: number; cols?: number; label?: string }) {
  const cells = (row: number, head = false) =>
    Array.from({ length: cols }, (_, c) => (
      <div key={c} className={cx('min-w-0', c === 0 ? 'flex-[2]' : 'flex-1', c >= 3 && 'hidden md:block')}>
        <Skeleton className={cx(head ? 'h-3 w-16' : 'h-4', !head && (c === 0 ? (row % 2 ? 'w-3/4' : 'w-2/3') : 'w-1/2'))} />
      </div>
    ));
  return (
    <SkeletonGroup label={label} className="overflow-hidden rounded-xl border border-line bg-card shadow-sm">
      <div className="flex gap-4 border-b border-line bg-surface-low px-4 py-3">{cells(0, true)}</div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4 border-b border-line px-4 py-4 last:border-b-0">
          {cells(r)}
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** A grid of cards; `media` adds the photo area of a workshop card. */
export function SkeletonCards({
  count = 6,
  media = false,
  className = 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3',
  label,
}: {
  count?: number;
  media?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <SkeletonGroup label={label} className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-line bg-card shadow-sm">
          {media && <Skeleton className="aspect-[16/10] w-full rounded-none sm:aspect-[16/8]" />}
          <div className="space-y-2 p-2.5 sm:space-y-3 sm:p-5">
            <Skeleton className={cx('h-5', i % 2 ? 'w-1/2' : 'w-2/3')} />
            <SkeletonText lines={2} />
            <div className="flex items-center gap-2 pt-1">
              <Skeleton className="hidden h-7 w-16 rounded-full sm:block" />
              <Skeleton className="hidden h-7 w-20 rounded-full sm:block" />
              <Skeleton className="h-8 w-full rounded-lg sm:ml-auto sm:h-9 sm:w-24" />
            </div>
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

function StatTiles({ count }: { count: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-line bg-card p-5 shadow-sm">
          <Skeleton className="h-10 w-10 rounded-lg" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-7 w-1/3" />
        </div>
      ))}
    </div>
  );
}

/** A row of number tiles (dashboards, reports). */
export function SkeletonStats({ count = 4, label }: { count?: number; label?: string }) {
  return (
    <SkeletonGroup label={label}>
      <StatTiles count={count} />
    </SkeletonGroup>
  );
}

/** A status timeline (order history). */
export function SkeletonTimeline({ rows = 4, label }: { rows?: number; label?: string }) {
  return (
    <SkeletonGroup label={label} className="relative flex flex-col gap-5 border-l border-line pl-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="relative space-y-2">
          <Skeleton className="absolute top-0.5 -left-[1.6875rem] h-3 w-3 rounded-full" />
          <Skeleton className={cx('h-4', i % 2 ? 'w-1/3' : 'w-2/5')} />
          <Skeleton className="h-3 w-1/4" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Hour buttons of a booking day. */
export function SkeletonSlots({ count = 8, label = 'Memuat jam tersedia…' }: { count?: number; label?: string }) {
  return (
    <SkeletonGroup label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-14 rounded-lg" />
      ))}
    </SkeletonGroup>
  );
}

/** Horizontal bars with labels (status breakdowns). */
export function SkeletonBars({ rows = 4, label }: { rows?: number; label?: string }) {
  const widths = ['w-4/5', 'w-1/2', 'w-2/3', 'w-1/3', 'w-3/5'];
  return (
    <SkeletonGroup label={label} className="space-y-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className={cx('h-3 rounded-full', widths[i % widths.length])} />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** A form card: labelled fields and a button. */
export function SkeletonForm({ fields = 4, label }: { fields?: number; label?: string }) {
  return (
    <SkeletonGroup label={label} className="space-y-5 rounded-xl border border-line bg-card p-5 shadow-sm sm:p-6">
      <Skeleton className="h-5 w-1/3" />
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        ))}
      </div>
      <Skeleton className="h-12 w-32 rounded-lg" />
    </SkeletonGroup>
  );
}

/** A whole page while it (or the sign-in check) loads: heading, optional number tiles, then content cards. */
export function SkeletonPage({ stats = false, label }: { stats?: boolean; label?: string }) {
  return (
    <SkeletonGroup label={label} className="flex flex-col gap-6">
      <div className="space-y-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-7 w-64 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      {stats && <StatTiles count={4} />}
      {Array.from({ length: 2 }, (_, i) => (
        <div key={i} className="space-y-4 rounded-xl border border-line bg-card p-5 shadow-sm sm:p-6">
          <Skeleton className="h-5 w-1/3" />
          <SkeletonText lines={3} />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Workshop detail / booking page: steps bar, the workshop with its photo, and the order summary. */
export function SkeletonDetail({ label = 'Memuat bengkel…' }: { label?: string }) {
  return (
    <SkeletonGroup label={label} className="flex flex-col gap-6">
      <Skeleton className="h-16 w-full rounded-xl" />
      <div className="grid gap-6 lg:grid-cols-[1fr_23.75rem]">
        <div className="overflow-hidden rounded-xl border border-line bg-card shadow-sm">
          <Skeleton className="aspect-[16/9] w-full rounded-none sm:aspect-[21/8]" />
          <div className="space-y-3 p-5 sm:p-6">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-3 w-2/3" />
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
            <div className="grid gap-3 pt-4 sm:grid-cols-2">
              <Skeleton className="h-20 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
            </div>
          </div>
        </div>
        <div className="h-fit space-y-4 rounded-xl border border-line bg-card p-5 shadow-sm">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-16 w-full rounded-lg" />
          <SkeletonText lines={3} />
          <Skeleton className="h-14 w-full rounded-lg" />
        </div>
      </div>
    </SkeletonGroup>
  );
}

export function EmptyState({ children, icon = 'inbox', action }: { children: ReactNode; icon?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-card/60 px-6 py-10 text-center text-ink-2">
      <span className="text-primary">
        <Icon name={icon} />
      </span>
      <div className="max-w-md text-sm">{children}</div>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-bold tracking-[0.04em] text-primary uppercase">{eyebrow}</p>}
        <h1 className="text-[1.625rem] leading-tight font-bold text-ink sm:text-display">{title}</h1>
        {subtitle && <div className="mt-1.5 text-subtitle text-ink-2">{subtitle}</div>}
      </div>
      {actions}
    </div>
  );
}

export function Stars({ value, count }: { value: number; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 font-label text-sm font-semibold text-ink" role="img" aria-label={value > 0 ? `Rating ${value.toFixed(1)} dari 5` : 'Belum ada rating'}>
      <StarIcon className="h-4 w-4 text-star" />
      {value > 0 ? value.toFixed(1) : 'Baru'}
      {count != null && <span className="font-normal text-ink-3">({count})</span>}
    </span>
  );
}

/** The wheel that stands for the O in the SOS logo: tyre, five spokes, hub. Source files: src/assets/brand/. */
export function BrandWheel({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 48 48" fill="none" stroke="var(--color-primary)" className={cx('shrink-0', className)}>
      <circle cx="24" cy="24" r="19.5" strokeWidth="8" />
      <path d="M24 24V9M24 24l14.27-4.64M24 24l8.82 12.14M24 24l-8.82 12.14M24 24L9.73 19.36" strokeWidth="3.5" />
      <circle cx="24" cy="24" r="5" fill="var(--color-primary)" stroke="none" />
    </svg>
  );
}

/**
 * Wordmark "SOS" (Siaga Operasional Servis) with a wheel as the O. Scales with the font size of its parent; the
 * accessible name spells the brand out so it is not confused with the SOS emergency button.
 */
export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="SOS, Siaga Operasional Servis" className={cx('inline-flex items-center leading-none font-extrabold', className)}>
      <span aria-hidden>S</span>
      <BrandWheel className="mx-[0.05em] h-[0.8em] w-[0.8em]" />
      <span aria-hidden>S</span>
    </span>
  );
}

/**
 * Rating star: a sharp five-point star drawn as SVG (the icon font's star has soft, rounded points that look toy-like
 * at small sizes). Sized by the caller with h-/w- classes, coloured with text-*.
 */
export function StarIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className={cx('inline-block shrink-0', className)}>
      <path d="M10 1.5l2.6 5.36 5.9.82-4.3 4.13 1.05 5.86L10 14.86 4.75 17.67 5.8 11.81 1.5 7.68l5.9-.82z" />
    </svg>
  );
}

/** KPI tile (Stitch owner/admin KPIs). */
export function StatCard({
  label,
  value,
  icon,
  tone = 'info',
  hint,
  aside,
  progress,
}: {
  label: string;
  value: ReactNode;
  icon: string;
  tone?: Tone;
  hint?: ReactNode;
  /** Small inline note next to the value (e.g. "Selesai", "Sisa 4 slot"). */
  aside?: ReactNode;
  /** 0–100: thin bar at the bottom. */
  progress?: number;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-ink-2">{label}</p>
        <span className={cx('grid h-9 w-9 place-items-center rounded-lg', TONES[tone].chip)}>
          <Icon name={icon} />
        </span>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2 text-3xl leading-none font-bold text-ink">
        {value}
        {aside && <span className="font-label text-xs font-semibold tracking-normal text-ink-2">{aside}</span>}
      </p>
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
      {progress != null && <ProgressBar value={progress} tone={tone} label={label} />}
    </div>
  );
}

const BAR: Record<Tone, string> = { neutral: 'bg-ink-3', info: 'bg-primary', success: 'bg-success', warning: 'bg-warning', danger: 'bg-emergency' };
export function ProgressBar({ value, tone = 'info', label }: { value: number; tone?: Tone; /** what the bar measures, for screen readers */ label: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-surface-low" role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <span className={cx('block h-full rounded-full transition-all', BAR[tone])} style={{ width: `${v}%` }} />
    </span>
  );
}

/** Key/value line used in summaries and receipts. */
export function InfoRow({ icon, label, children }: { icon?: string; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {icon && (
        <span className="shrink-0 text-primary">
          <Icon name={icon} />
        </span>
      )}
      <div className="min-w-0">
        <p className="font-label text-[0.6875rem] font-bold tracking-[0.04em] text-ink-3 uppercase">{label}</p>
        <div className="mt-0.5 font-semibold break-words text-ink">{children}</div>
      </div>
    </div>
  );
}

/** Horizontal step bar with connectors (Stitch booking header). */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="no-scrollbar flex items-center gap-2 overflow-x-auto sm:gap-3">
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s} className={cx('flex min-w-0 items-center gap-2 sm:gap-3', i < steps.length - 1 && 'flex-1')}>
            <span
              className={cx(
                'grid h-8 w-8 shrink-0 place-items-center rounded-full font-label text-sm font-bold',
                done ? 'bg-success text-on-primary' : active ? 'bg-primary text-on-primary ring-4 ring-primary-fixed' : 'border border-line-strong bg-card text-ink-3',
              )}
            >
              {done ? <Icon name="check" /> : i + 1}
            </span>
            <span className="hidden min-w-0 sm:block">
              <span className={cx('block font-label text-[0.625rem] font-bold tracking-[0.06em] uppercase', active ? 'text-primary' : 'text-ink-3')}>
                Langkah {i + 1}
                {active && ' • Aktif'}
              </span>
              <span className={cx('block truncate text-sm font-semibold', done || active ? 'text-ink' : 'text-ink-3')}>{s}</span>
            </span>
            {i < steps.length - 1 && <span className={cx('h-0.5 min-w-4 flex-1 rounded-full', done ? 'bg-success' : 'bg-line')} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Responsive table. */
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-card">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-line bg-canvas">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 font-label text-[0.6875rem] font-bold tracking-[0.04em] whitespace-nowrap text-ink-2 uppercase">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className }: { children: ReactNode; className?: string }) => <td className={cx('px-4 py-3 align-middle', className)}>{children}</td>;

/** Page numbers with previous/next; "Menampilkan 1–10 dari 20" above them. */
export function Pagination({
  page,
  pages,
  total,
  pageSize,
  onChange,
  className,
}: {
  page: number;
  pages: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const arrow = 'grid h-10 w-10 place-items-center rounded-lg border border-line bg-card text-ink transition hover:bg-sky disabled:pointer-events-none disabled:opacity-40';
  return (
    <nav aria-label="Halaman hasil" className={cx('flex flex-col items-center gap-3', className)} data-testid="pagination">
      <p className="font-label text-xs text-ink-3">
        Menampilkan {from}-{to} dari {total}
      </p>
      <div className="flex items-center gap-1.5">
        <button type="button" className={arrow} disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="Halaman sebelumnya">
          <Icon name="chevron_left" />
        </button>
        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-current={n === page ? 'page' : undefined}
            aria-label={`Halaman ${n}`}
            className={cx(
              'h-10 min-w-10 rounded-lg px-3 font-label text-sm font-bold transition',
              n === page ? 'bg-primary text-on-primary shadow-sm' : 'border border-line bg-card text-ink hover:bg-sky',
            )}
          >
            {n}
          </button>
        ))}
        <button type="button" className={arrow} disabled={page === pages} onClick={() => onChange(page + 1)} aria-label="Halaman berikutnya">
          <Icon name="chevron_right" />
        </button>
      </div>
    </nav>
  );
}

/** Section title used on the landing page (eyebrow + headline + optional action). */
export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  action,
  center,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  center?: boolean;
}) {
  return (
    <div className={cx('mb-6 flex gap-4', center ? 'flex-col items-center text-center' : 'flex-wrap items-end justify-between')}>
      <div className={cx('min-w-0', center && 'mx-auto max-w-2xl')}>
        {eyebrow && <p className="mb-1 font-label text-label-sm text-primary uppercase">{eyebrow}</p>}
        <h2 className="text-xl leading-tight font-bold text-ink sm:text-2xl">{title}</h2>
        {subtitle && <p className="mt-1 text-subtitle text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

// ---------- Modal ----------
export function Modal({
  open,
  onClose,
  title,
  icon,
  tone = 'info',
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  icon?: string;
  tone?: Tone;
  children: ReactNode;
  actions?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
    <m.div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-navy/40 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <m.div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-line bg-card p-5 shadow-float sm:p-6"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        <div className="flex items-start gap-3">
          {icon && (
            <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-full', TONES[tone].chip)}>
              <Icon name={icon} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-headline-sm text-ink">{title}</h3>
            <div className="mt-1 text-sm text-ink-2">{children}</div>
          </div>
        </div>
        {actions && <div className="mt-6 flex flex-wrap justify-end gap-2">{actions}</div>}
      </m.div>
    </m.div>
      )}
    </AnimatePresence>
  );
}

// ---------- Toast (fire-and-forget success/error notices) ----------
type ToastItem = { id: number; tone: Tone; title: string; text?: string };
let toastSeq = 0;
let toasts: ToastItem[] = [];
const toastListeners = new Set<(t: ToastItem[]) => void>();
const emitToasts = () => toastListeners.forEach((l) => l(toasts));

export function toast(title: string, opts: { tone?: Tone; text?: string } = {}) {
  const item: ToastItem = { id: ++toastSeq, tone: opts.tone ?? 'success', title, text: opts.text };
  toasts = [...toasts, item];
  emitToasts();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== item.id);
    emitToasts();
  }, 4000);
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>(toasts);
  useEffect(() => {
    toastListeners.add(setItems);
    return () => {
      toastListeners.delete(setItems);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed top-4 right-4 z-[3000] flex w-[min(92vw,23.75rem)] flex-col gap-2" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={cx('pointer-events-auto flex animate-toast items-start gap-3 rounded-xl border bg-card p-4 shadow-lift', t.tone === 'danger' ? 'border-emergency/30' : 'border-success/30')}
        >
          <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full', TONES[t.tone].chip)}>
            <Icon name={TONES[t.tone].icon} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{t.title}</p>
            {t.text && <p className="text-xs text-ink-2">{t.text}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------- Copy to clipboard ----------
export function CopyButton({ text, label = 'Salin', className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className={cx('inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-3 font-label text-xs font-semibold text-ink hover:bg-sky', className)}
      aria-label={`${label}: ${text}`}
    >
      <Icon name={done ? 'check' : 'content_copy'} className="text-[1rem]" /> {done ? 'Tersalin' : label}
    </button>
  );
}

// ---------- QR code (rendered locally from a string, e.g. the order number) ----------
export function QrCode({ value, size = 160, className }: { value: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    // The QR library is only needed on order pages, so it is downloaded the first time a code is shown.
    import('qrcode')
      .then((QRCode) => QRCode.toString(value, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#102019', light: '#F7FAF6' } }))
      .then((out) => {
        if (alive) setSvg(out);
      })
      .catch(() => {
        if (alive) setSvg('');
      });
    return () => {
      alive = false;
    };
  }, [value]);
  return <div role="img" aria-label={`Kode QR ${value}`} className={className} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
