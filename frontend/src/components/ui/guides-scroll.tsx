// Scroll-driven guide (after the Floo landing on 21st.dev): the section pins under the header while the page
// scrolls through the guides. Each guide has a progress bar under its tab, its photo crossfades in, and its four
// steps light up one after another. Built on CSS sticky + framer-motion useScroll, so there is no scroll hijacking:
// the page scrolls normally and the tabs jump to their part of the scroll. Works from phones up (two columns from
// 1024px); very short screens (landscape phones) and "reduce motion" get the plain tabbed layout from the caller.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMotionValueEvent, useScroll } from 'framer-motion';
import { cx } from './index';
import { useMediaQuery } from '@/hooks/useMediaQuery';

export const GUIDES_SCROLL_QUERY = '(min-height: 520px) and (prefers-reduced-motion: no-preference)';

export type ScrollGuide = {
  id: string;
  label: string;
  intro: string;
  steps: { title: string; text: string; note: string }[];
  cta: { label: string; to: string; className: string };
  photo: { src: string; srcSm: string; alt: string };
  accent: string;
};

/** Height of the sticky site header (56px on phones, 80px on desktop), so the stage pins right under it. */
function useHeaderHeight() {
  const [h, setH] = useState(() => document.querySelector('header')?.getBoundingClientRect().height ?? 64);
  useEffect(() => {
    const el = document.querySelector('header');
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return Math.round(h);
}
/** Scroll distance given to each guide, in viewport heights. */
const PER_GUIDE = 0.9;

export function GuidesScroll({ guides, heading }: { guides: ScrollGuide[]; heading: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const HEADER = useHeaderHeight();
  const wide = useMediaQuery('(min-width: 1024px)');
  // short desktop windows (under 760px tall) get a tighter two-column stage: no intro line and smaller gaps
  const tall = useMediaQuery('(min-height: 760px)');
  const [pos, setPos] = useState({ i: 0, t: 0 });
  const { scrollYProgress } = useScroll({ target: root, offset: [`start ${HEADER}px`, 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    const x = Math.min(0.9999, Math.max(0, v)) * guides.length;
    const i = Math.floor(x);
    setPos((p) => (p.i === i && Math.abs(p.t - (x - i)) < 0.004 ? p : { i, t: x - i }));
  });

  const g = guides[pos.i];
  // steps light up (from muted grey to full colour, never by opacity, so contrast stays AA) across the first 80% of a guide's scroll, the rest is a pause before the next guide
  const lit = Math.min(g.steps.length, Math.floor((pos.t / 0.8) * g.steps.length) + 1);

  const jump = (i: number) => {
    const el = root.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - HEADER;
    const distance = el.offsetHeight - (window.innerHeight - HEADER);
    window.scrollTo({ top: top + distance * ((i + 0.02) / guides.length), behavior: 'smooth' });
  };

  const tabs = (
    <div role="tablist" aria-label="Panduan" className={cx('grid grid-cols-3', wide ? 'mt-6 gap-3' : 'mt-4 gap-2')}>
      {guides.map((x, i) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          id={`guide-tab-${x.id}`}
          aria-selected={i === pos.i}
          aria-controls="guide-panel"
          onClick={() => jump(i)}
          className={cx('group flex min-h-11 flex-col justify-end gap-2 text-left font-bold transition', wide ? 'text-sm' : 'text-xs leading-tight', i === pos.i ? 'text-ink' : 'text-ink-3 hover:text-ink-2')}
        >
          {x.label}
          <span className="block h-1 overflow-hidden rounded-full bg-surface-high">
            <span
              className={cx('block h-full origin-left rounded-full', i === pos.i ? 'bg-primary' : 'bg-ink-3')}
              style={{ transform: `scaleX(${i < pos.i ? 1 : i === pos.i ? pos.t : 0})` }}
            />
          </span>
        </button>
      ))}
    </div>
  );
  const photos = guides.map((x, i) => (
    <img
      key={x.id}
      src={x.photo.src}
      srcSet={`${x.photo.srcSm} 640w, ${x.photo.src} 1600w`}
      sizes={wide ? '520px' : '100vw'}
      alt={i === pos.i ? x.photo.alt : ''}
      aria-hidden={i !== pos.i}
      loading="lazy"
      decoding="async"
      className={cx('absolute inset-0 h-full w-full object-cover transition-opacity duration-700', i === pos.i ? 'opacity-100' : 'opacity-0')}
    />
  ));
  const step = g.steps[lit - 1];

  if (!wide) {
    // phones and tablets: heading, tabs, then the photo with the current step on it, then the action
    return (
      <div ref={root} style={{ height: `calc(100svh - ${HEADER}px + ${guides.length * PER_GUIDE * 100}svh)` }}>
        <div className="sticky flex flex-col py-4" style={{ top: HEADER, height: `calc(100svh - ${HEADER}px)` }}>
          {heading}
          {tabs}
          <div id="guide-panel" role="tabpanel" aria-labelledby={`guide-tab-${g.id}`} className="mt-4 flex min-h-0 flex-1 flex-col">
            <figure className="relative min-h-[7.5rem] flex-1 overflow-hidden rounded-2xl bg-surface-low">{photos}</figure>
            <div key={`${g.id}-${lit}`} className="animate-guide-in mt-3 rounded-2xl border border-line bg-card p-4">
              <span className="flex items-center justify-between gap-3">
                <span className={cx('text-xs font-bold', g.accent)}>
                  Langkah {lit} dari {g.steps.length}
                </span>
                <span className="flex gap-1" aria-hidden>
                  {g.steps.map((_, k) => (
                    <span key={k} className={cx('h-1.5 w-5 rounded-full', k < lit ? 'bg-primary' : 'bg-surface-high')} />
                  ))}
                </span>
              </span>
              <span className="mt-1.5 block font-bold text-ink">{step.title}</span>
              <span className="mt-1 line-clamp-3 block text-sm leading-relaxed text-ink-2">{step.text}</span>
            </div>
            <Link to={g.cta.to} className={cx('mt-3 inline-flex h-12 w-full items-center justify-center rounded-lg px-6 text-sm font-bold transition', g.cta.className)}>
              {g.cta.label}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={root} style={{ height: `calc(100svh - ${HEADER}px + ${guides.length * PER_GUIDE * 100}svh)` }}>
      <div className={cx('sticky flex flex-col justify-center', tall ? 'py-8' : 'py-4')} style={{ top: HEADER, height: `calc(100svh - ${HEADER}px)` }}>
        <div className="grid h-full max-h-[41.25rem] grid-cols-[1fr_1.05fr] gap-10">
          <div className="flex min-h-0 flex-col">
            <div className={cx(!tall && '[&_p]:hidden')}>{heading}</div>
            {tabs}
            <div id="guide-panel" role="tabpanel" aria-labelledby={`guide-tab-${g.id}`} className={cx('flex min-h-0 flex-1 flex-col', tall ? 'mt-6' : 'mt-3')}>
              {tall && (
                <p key={g.id} className="animate-guide-in text-subtitle text-ink-2">
                  {g.intro}
                </p>
              )}
              <ol className={cx('flex flex-col gap-1', tall && 'mt-5')}>
                {g.steps.map((s, k) => (
                  <li
                    key={`${g.id}-${s.title}`}
                    data-lit={k < lit}
                    className={cx('grid grid-cols-[2rem_1fr] gap-x-3 rounded-xl px-3 transition-colors duration-300', tall ? 'py-2.5' : 'py-1.5', k === lit - 1 && 'bg-card')}
                  >
                    <span className={cx('pt-0.5 text-sm font-bold tabular-nums transition-colors', k < lit ? g.accent : 'text-ink-3')}>0{k + 1}</span>
                    <span>
                      <span className={cx('block font-bold transition-colors', k < lit ? 'text-ink' : 'text-ink-3')}>{s.title}</span>
                      {k === lit - 1 && <span className="animate-guide-in mt-1 block text-sm leading-relaxed text-ink-2">{s.text}</span>}
                    </span>
                  </li>
                ))}
              </ol>
              <Link to={g.cta.to} className={cx('mt-auto inline-flex h-12 w-fit shrink-0 items-center justify-center rounded-lg px-6 text-sm font-bold transition', g.cta.className)}>
                {g.cta.label}
              </Link>
            </div>
          </div>

          <figure className="relative min-h-0 overflow-hidden rounded-[1.75rem] bg-surface-low">
            {photos}
            {/* the step being read, over the photo; the shadow lifts it off the picture */}
            <figcaption key={`${g.id}-${lit}`} className="animate-guide-in absolute right-5 bottom-5 left-5 rounded-2xl border border-line bg-card/95 p-4 shadow-[0_20px_40px_-18px_rgb(0_0_0/0.85)]">
              <span className={cx('text-xs font-bold', g.accent)}>
                Langkah {lit} dari {g.steps.length}
              </span>
              <span className="mt-1 block font-bold text-ink">{step.title}</span>
              <span className="mt-0.5 block text-xs text-ink-2">{step.note}</span>
            </figcaption>
          </figure>
        </div>
      </div>
    </div>
  );
}
