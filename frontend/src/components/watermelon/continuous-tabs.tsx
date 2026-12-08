// Adapted from Watermelon UI "Continuous Tabs" (ui.watermelon.sh/animated-components/continuous-tabs):
// framer-motion `m` instead of motion/react, the app's colour tokens, and tab semantics for screen readers.
import { LayoutGroup, m } from 'framer-motion';
import { useId } from 'react';
import { Icon, cx } from '@/components/ui';

export type ContinuousTab<T extends string> = { id: T; label: string; icon?: string };

export function ContinuousTabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
  className,
}: {
  tabs: ContinuousTab<T>[];
  active: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  const pill = useId();
  return (
    <LayoutGroup id={pill}>
      <div role="tablist" aria-label={label} className={cx('relative inline-flex items-center gap-1 rounded-full border border-line bg-surface-low p-1', className)}>
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(t.id)}
              className="relative inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-5"
            >
              {on && <m.span layoutId="pill" transition={{ type: 'spring', stiffness: 380, damping: 30, mass: 0.9 }} className="absolute inset-0 rounded-full bg-primary" />}
              <m.span layout="position" className={cx('relative z-10 inline-flex items-center gap-2 transition-colors', on ? 'text-on-primary' : 'text-ink-2 hover:text-ink')}>
                {t.icon && <Icon name={t.icon} className="text-[1.125rem]" />}
                {t.label}
              </m.span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
