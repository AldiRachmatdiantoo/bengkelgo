// Adapted from Watermelon UI "Card Split Accordion" (ui.watermelon.sh/animated-components/card-split-accordian):
// the open item splits away from its neighbours with a spring. framer-motion `m`, a ResizeObserver in place of
// react-use-measure, the app's tokens, and aria-expanded / aria-controls on each question.
import { MotionConfig, m, type Transition } from 'framer-motion';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/ui';

const SPRING: Transition = { type: 'spring', stiffness: 600, damping: 50, mass: 1 };
const R = 16;

export type SplitAccordionItem = { id: string; title: string; content: string; icon?: string };

function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [h, setH] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setH(e.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, h] as const;
}

function Item({ item, index, total, openIndex, toggle }: { item: SplitAccordionItem; index: number; total: number; openIndex: number; toggle: () => void }) {
  const [ref, height] = useHeight<HTMLDivElement>();
  const id = useId();
  const open = index === openIndex;
  const first = index === 0;
  const last = index === total - 1;
  const before = index === openIndex - 1;
  const after = index === openIndex + 1;
  const alone = (after && last) || (before && first);
  const top = open || alone || after || first ? R : 0;
  const bottom = open || alone || before || last ? R : 0;
  return (
    <m.li layout>
      <m.div
        animate={{ borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom }}
        className="overflow-hidden border-line bg-card"
        style={{
          borderStyle: 'solid',
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderTopWidth: first || after || open ? 1 : 0,
          borderBottomWidth: last || before || open ? 1 : 0,
          marginBlock: open ? 10 : 0,
        }}
      >
        <button type="button" onClick={toggle} aria-expanded={open} aria-controls={id} className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-surface-low/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary">
          <span className="flex items-center gap-3">
            {item.icon && <Icon name={item.icon} className="shrink-0 text-primary" />}
            <span className="text-sm font-bold text-ink sm:text-subtitle">{item.title}</span>
          </span>
          <m.span animate={{ rotate: open ? 180 : 0 }} className="shrink-0 text-ink-2">
            <Icon name="expand_more" />
          </m.span>
        </button>
        <m.div id={id} role="region" initial={false} animate={{ height: open ? height : 0, opacity: open ? 1 : 0 }} className="overflow-hidden" inert={!open}>
          <div ref={ref}>
            <p className="px-5 pb-5 text-sm leading-relaxed text-ink-2">{item.content}</p>
          </div>
        </m.div>
      </m.div>
    </m.li>
  );
}

export function SplitAccordion({ items, className }: { items: SplitAccordionItem[]; className?: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openIndex = items.findIndex((i) => i.id === openId);
  return (
    <MotionConfig transition={SPRING}>
      <ul className={className}>
        {items.map((it, i) => (
          <Item key={it.id} item={it} index={i} total={items.length} openIndex={openIndex} toggle={() => setOpenId(openId === it.id ? null : it.id)} />
        ))}
      </ul>
    </MotionConfig>
  );
}
