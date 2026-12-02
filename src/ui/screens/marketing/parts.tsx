/**
 * What Hiring and Company share, laid out as Virtual office is: the posting
 * text in a slim column on the left with its one gold Copy, the poster as big
 * as fits on the right with Save PNG and Copy image, and the other designs in
 * a rail beside it. A row of pills on top picks the role or the post.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { toBlob } from 'html-to-image';
import { Button, Chip } from '../../components';
import { BackLink } from '../intern/shared';
import { paths } from '../../state/routes';
import { sentenceOf, useApp, useNotify } from '../../state';
import { PHOTOS, SIZE, type Size } from './shared';
import './marketing.css';

/** An element's inner size, kept current as it changes. */
export function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 400, h: 400 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

/**
 * The page fills the window below its header, as Virtual office does, so the
 * poster is as big as it can be and each side scrolls on its own. A narrow
 * window stacks them and scrolls as a page.
 */
export function useFill<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const size = () => {
      const b = ref.current;
      if (!b) return;
      b.style.height = window.innerWidth < 960 ? '' : `${Math.max(520, window.innerHeight - b.getBoundingClientRect().top - 20)}px`;
    };
    size();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(size);
    ro.observe(document.documentElement);
    return () => ro.disconnect();
  }, []);
  return ref;
}

/** A poster at its real size, scaled to fit a box. */
export function ScaledArt({ size, box, children, artRef }: { size: Size; box: { w: number; h: number }; children: ReactNode; artRef?: Ref<HTMLDivElement> }) {
  const s = SIZE[size];
  const scale = Math.max(0.01, Math.min(box.w / s.w, box.h / s.h));
  return (
    <div className="mk-scaled" style={{ width: s.w * scale, height: s.h * scale }}>
      <div ref={artRef} className="mk-scaled__art" style={{ width: s.w, height: s.h, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

/** Back to Marketing (or another of its pages), above the page's title: the way back a listing has to its list. */
export function BackToMarketing({ to = paths.marketing, label = 'Marketing' }: { to?: string; label?: string } = {}) {
  return (
    <div className="mk-back">
      <BackLink to={to}>{label}</BackLink>
    </div>
  );
}

const Arrow = ({ left }: { left?: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={left ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
  </svg>
);

export const Sparkle = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
    <path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9z" />
    <path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z" />
  </svg>
);

export interface Pill {
  readonly key: string;
  readonly label: string;
  readonly icon?: ReactNode;
}

/**
 * A row of choices on one line, with no scroll bar. When they don't all fit,
 * the edge fades and an arrow at that end shows the rest; the mouse wheel moves
 * the row too, and the chosen one always slides into view. Arrow keys move
 * between them, as tabs do.
 */
export function PillRow({ label, pills, active, onPick }: { label: string; pills: readonly Pill[]; active: string; onPick: (key: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const read = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, []);

  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    read();
    // A mouse wheel turns up and down; here it moves the row sideways.
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('scroll', read, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      el.removeEventListener('scroll', read);
      el.removeEventListener('wheel', wheel);
    };
  }, [read]);

  // The chosen one in view, with a little of its neighbours.
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !on || typeof el.scrollTo !== 'function') return;
    const pad = 56;
    const start = on.offsetLeft; // the row is the pills' offset parent (position: relative)
    if (start - pad < el.scrollLeft) el.scrollTo({ left: start - pad, behavior: 'smooth' });
    else if (start + on.offsetWidth + pad > el.scrollLeft + el.clientWidth) el.scrollTo({ left: start + on.offsetWidth + pad - el.clientWidth, behavior: 'smooth' });
  }, [active]);

  const page = (dir: 1 | -1) => {
    const el = row.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.75, behavior: 'smooth' });
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    let to = i;
    if (e.key === 'ArrowRight') to = (i + 1) % pills.length;
    else if (e.key === 'ArrowLeft') to = (i - 1 + pills.length) % pills.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = pills.length - 1;
    else return;
    e.preventDefault();
    onPick(pills[to]!.key);
    row.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };

  return (
    <div className={`mk-pills${more.left ? ' mk-pills--left' : ''}${more.right ? ' mk-pills--right' : ''}`}>
      {more.left ? (
        <button type="button" className="mk-pills__arrow mk-pills__arrow--left" tabIndex={-1} aria-label="Show the ones before" onClick={() => page(-1)}>
          <Arrow left />
        </button>
      ) : null}
      <div className="mk-pills__row" role="tablist" aria-label={label} ref={row}>
        {pills.map((p, i) => (
          <button
            key={p.key}
            type="button"
            role="tab"
            aria-selected={active === p.key}
            tabIndex={active === p.key ? 0 : -1}
            className={`mk-pill${active === p.key ? ' mk-pill--on' : ''}`}
            onClick={() => onPick(p.key)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {p.icon}
            {p.label}
          </button>
        ))}
      </div>
      {more.right ? (
        <button type="button" className="mk-pills__arrow mk-pills__arrow--right" tabIndex={-1} aria-label="Show more" onClick={() => page(1)}>
          <Arrow />
        </button>
      ) : null}
    </div>
  );
}

/** A labelled text box of a few lines. */
export function Area({ label, value, onChange, rows, hint }: { label: string; value: string; onChange: (v: string) => void; rows: number; hint?: string }) {
  return (
    <label className="field mk-area">
      <span className="field__label">{label}</span>
      <textarea className="field__input" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint ? <span className="field__hint">{hint}</span> : null}
    </label>
  );
}

/** The office's photos to pick one from. */
export function PhotoPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <fieldset className="mk-choice">
      <legend className="field__label">Photo</legend>
      <div className="mk-photos">
        {PHOTOS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-label={p.id.replace(/-/g, ' ')}
            title={p.id.replace(/-/g, ' ')}
            aria-pressed={value === p.id}
            className="mk-photo"
            style={{ backgroundImage: `url("${p.url}")` }}
            onClick={() => onChange(p.id)}
          />
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The posting text, with its one gold Copy. What's shown is what Copy copies:
 * the empty lines stay in the text, hidden, and the paragraphs take a short gap
 * instead.
 */
export function PostingText({ text, ready, above, below, tour }: { text: string; ready: string; above?: ReactNode; below?: ReactNode; tour?: string }) {
  const app = useApp();
  const notify = useNotify();
  const titleId = useId();
  const [copied, setCopied] = useState(false);
  // A changed text has not been copied yet.
  useEffect(() => setCopied(false), [text]);
  const copy = async () => {
    try {
      await app.platform.copyText(text);
      setCopied(true);
      notify('Posting text copied. Paste it into your post with Ctrl+V.');
    } catch (err) {
      notify(sentenceOf(err), 'danger');
    }
  };
  return (
    <section className="mk-text" aria-labelledby={titleId} data-tour={tour}>
      <div className="mk-text__head">
        <h2 id={titleId} className="section-title">
          Posting text
        </h2>
        <Button variant={copied ? 'ghost' : 'primary'} className="mk-text__copy" nudge={!copied} onClick={() => void copy()}>
          {copied ? 'Copy again' : 'Copy'}
        </Button>
      </div>
      {above}
      <p className="mk-text__status" role="status">
        {copied ? 'Copied. Paste it into your post, then copy the picture.' : ready}
      </p>
      <div className="mk-text__body" tabIndex={0} role="group" aria-label="The posting text">
        {text.split(/(\n{2,})/).map((part, i) => (i % 2 ? <span key={i} hidden>{part}</span> : <p key={i}>{part}</p>))}
      </div>
      {below}
    </section>
  );
}

/** A poster to pick: drawn at its real size, named, and badged when it's not the usual kind. */
export interface Art {
  readonly id: string;
  readonly name: string;
  readonly size: Size;
  readonly badge?: string;
  readonly draw: () => ReactNode;
}

type Filter = 'all' | Size;
const FILTERS: readonly { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'feed', label: 'Feed' },
  { key: 'square', label: 'Square' },
  { key: 'story', label: 'Story' },
];

/** Arrow keys belong to these when they have focus: typing, the kind tabs, a list or a dialog. */
const KEEPS_ARROWS = 'input, textarea, select, [contenteditable="true"], [role="tab"], [role="tablist"], [role="listbox"], [role="menu"], [role="slider"], [role="dialog"]';

/**
 * The chosen poster as big as fits, Save PNG and Copy image over it, and a
 * carousel under it: the arrows (or the Left and Right keys) go through the
 * designs, and a dot for each goes straight to it. A size filter narrows
 * them. Save PNG puts it in Downloads\APG Post-It\<folder>.
 */
export function Posters({
  arts,
  chosen,
  onChoose,
  folder,
  fileName,
  tour,
  wait,
}: {
  arts: readonly Art[];
  chosen: string;
  onChoose: (id: string) => void;
  folder: string;
  fileName: string;
  tour?: string;
  /** Why the poster can't be made yet ("Getting the photo…"): Save PNG and Copy image wait for it. */
  wait?: string | null;
}) {
  const app = useApp();
  const notify = useNotify();
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<'copy' | 'save' | null>(null);
  /** Which way the last move went, so the poster slides in from that side. */
  const [went, setWent] = useState<1 | -1 | 0>(0);
  const [stageRef, stageBox] = useBox<HTMLDivElement>();
  const art = useRef<HTMLDivElement>(null);
  const design = arts.find((a) => a.id === chosen) ?? arts[0]!;
  const filtered = arts.filter((a) => filter === 'all' || a.size === filter);
  const shown = filtered.length ? filtered : arts;
  const at = shown.findIndex((a) => a.id === design.id);

  const go = (to: number, way: 1 | -1) => {
    const next = shown[(to + shown.length) % shown.length];
    if (!next || next.id === design.id) return;
    setWent(way);
    onChoose(next.id);
  };
  const step = (way: 1 | -1) => go(at < 0 ? (way > 0 ? 0 : -1) : at + way, way);
  const pickFilter = (f: Filter) => {
    setFilter(f);
    const inIt = arts.filter((a) => f === 'all' || a.size === f);
    if (inIt.length && !inIt.some((a) => a.id === design.id)) {
      setWent(0);
      onChoose(inIt[0]!.id);
    }
  };

  // Left and Right anywhere on the page, unless something else uses them.
  const stepRef = useRef(step);
  stepRef.current = step;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(KEEPS_ARROWS) || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      stepRef.current(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The chosen poster at its real size, as a PNG.
  const render = async () => {
    const node = art.current?.firstElementChild as HTMLElement | null;
    if (!node) throw new Error('Pick a design first.');
    await document.fonts?.ready;
    const s = SIZE[design.size];
    const blob = await toBlob(node, { width: s.w, height: s.h, pixelRatio: 1, cacheBust: true });
    if (!blob) throw new Error('That design could not be made. Try again.');
    return new Uint8Array(await blob.arrayBuffer());
  };
  const name = `${fileName.replace(/[<>:"/\\|?*’']/g, '').trim()}.png`;

  const copyPng = async () => {
    if (busy) return;
    setBusy('copy');
    try {
      await app.platform.copyImage(await render(), design.name);
      notify(`${design.name} copied. Paste it into your post with Ctrl+V.`);
    } catch (err) {
      notify(sentenceOf(err), 'danger');
    } finally {
      setBusy(null);
    }
  };
  const savePng = async () => {
    if (busy) return;
    setBusy('save');
    try {
      const where = await app.platform.saveImages(folder, [{ name, png: await render() }]);
      notify(
        <>
          {name} saved.{' '}
          <Button variant="link" onClick={() => void app.platform.open(where)}>
            Open the folder
          </Button>
        </>,
      );
    } catch (err) {
      notify(sentenceOf(err), 'danger');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mk-preview" aria-label="Designs" data-tour={tour}>
      <div className="mk-bar">
        <p>
          <b>{design.name}</b> <span className="mk-muted">{SIZE[design.size].label}</span>
          {design.badge ? <span className="mk-badge">{design.badge}</span> : null}
          {wait ? <span className="mk-muted" role="status">{wait}</span> : null}
        </p>
        <div className="mk-filter" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <Chip key={f.key} selected={filter === f.key} onSelectedChange={() => pickFilter(f.key)}>
              {f.label}
            </Chip>
          ))}
        </div>
        <span className="mk-actions">
          <Button size="small" busy={busy === 'save'} disabled={busy === 'copy' || Boolean(wait)} onClick={() => void savePng()}>
            {busy === 'save' ? 'Saving…' : 'Save PNG'}
          </Button>
          <Button variant="primary" size="small" busy={busy === 'copy'} disabled={busy === 'save' || Boolean(wait)} onClick={() => void copyPng()}>
            {busy === 'copy' ? 'Copying…' : 'Copy image'}
          </Button>
        </span>
      </div>
      <div className="mk-stage" ref={stageRef}>
        <div key={design.id} className={`mk-slide${went > 0 ? ' mk-slide--next' : went < 0 ? ' mk-slide--prev' : ''}`}>
          <ScaledArt size={design.size} box={{ w: stageBox.w - 8, h: stageBox.h - 8 }} artRef={art}>
            {design.draw()}
          </ScaledArt>
        </div>
      </div>
      <div className="mk-nav">
        <button type="button" className="mk-nav__arrow" aria-label="Previous design" title="Previous design (←)" disabled={shown.length < 2} onClick={() => step(-1)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="mk-nav__middle">
          <div className="mk-dots" role="group" aria-label="Choose a design">
            {shown.map((a, i) => (
              <button
                key={a.id}
                type="button"
                className="mk-dot"
                aria-pressed={a.id === design.id}
                aria-label={a.name}
                title={a.name}
                onClick={() => go(i, i < at ? -1 : 1)}
              />
            ))}
          </div>
          <span className="mk-nav__count" aria-live="polite">
            {at < 0 ? '' : `${at + 1} of ${shown.length}`}
          </span>
        </div>
        <button type="button" className="mk-nav__arrow" aria-label="Next design" title="Next design (→)" disabled={shown.length < 2} onClick={() => step(1)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </section>
  );
}
