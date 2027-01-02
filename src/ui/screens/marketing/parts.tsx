/**
 * What Hiring and Company share, laid out as Virtual office is: the posting
 * text in a slim column on the left with its one gold Copy, the poster as big
 * as fits on the right with Save PNG and Copy image, and the other designs in
 * a rail beside it. A dropdown on top picks the role, the post or the kind.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { toBlob } from 'html-to-image';
import { Button, Icon } from '../../components';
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

export const Sparkle = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
    <path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9z" />
    <path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z" />
  </svg>
);

export interface Choice {
  readonly key: string;
  readonly label: string;
  /** Shown beside the dropdown while it is the one chosen. */
  readonly icon?: ReactNode;
}

/** The page's one choice, as a dropdown: "Kind of property [Warehouse]". */
export function PickMenu({ label, choices, active, onPick }: { label: string; choices: readonly Choice[]; active: string; onPick: (key: string) => void }) {
  const id = useId();
  const icon = choices.find((c) => c.key === active)?.icon;
  return (
    <div className="mk-pick">
      <label className="mk-pick__label visually-hidden" htmlFor={id}>
        {label}
      </label>
      <span className="mk-pick__box">
        {icon}
        <select id={id} className="field__input mk-pick__select" value={active} onChange={(e) => onPick(e.target.value)}>
          {choices.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}

/** A small dropdown in place of a row of pills (by request, 9 Dec): Story / Short / List, All sizes / Feed… */
export function SmallSelect<K extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: K;
  options: readonly { key: K; label: string }[];
  onChange: (key: K) => void;
}) {
  return (
    <select className="field__input mk-small-select" aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value as K)}>
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </select>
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
export function PostingText({
  text,
  tools,
  above,
  below,
  tour,
}: {
  text: string;
  /** Kept for the callers; the line it filled is gone (by request, 9 Dec: less text). */
  ready?: string;
  /** Beside Copy in the head: the caption's style. */
  tools?: ReactNode;
  above?: ReactNode;
  below?: ReactNode;
  tour?: string;
}) {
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
        <h2 id={titleId} className="visually-hidden">
          Posting text
        </h2>
        <span className="mk-text__tools">
          {tools}
          <Button size="small" className="mk-text__copy" icon={<Icon name={copied ? 'check' : 'copy'} size={16} />} onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </span>
      </div>
      {above}
      <p className="visually-hidden" role="status">
        {copied ? 'Copied. Paste it into your post, then copy the picture.' : ''}
      </p>
      <div className="mk-text__body" tabIndex={0} role="group" aria-label="The posting text">
        {text.split(/(\n{2,})/).map((part, i) => (i % 2 ? <span key={i} hidden>{part}</span> : <p key={i}>{withTags(part)}</p>))}
      </div>
      {below}
    </section>
  );
}

/** Hashtags in gold, as they stand out on Facebook (by request, 9 Dec). The text itself is unchanged. */
function withTags(line: string): ReactNode {
  const parts = line.split(/(#[\p{L}\p{N}_]+)/u);
  return parts.length === 1 ? line : parts.map((p, i) => (i % 2 ? <span key={i} className="mk-tag">{p}</span> : p));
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
  { key: 'all', label: 'All sizes' },
  { key: 'feed', label: 'Feed' },
  { key: 'square', label: 'Square' },
  { key: 'story', label: 'Story' },
];

/** Arrow keys belong to these when they have focus: typing, a dropdown, a list or a dialog. */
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
  // A poster chosen from outside (a role switch in Hiring) may not be in the size shown:
  // show all sizes then, so its dot and the arrows still reach it.
  if (filtered.length && !filtered.some((a) => a.id === design.id)) setFilter('all');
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
          {where ? (
            <Button variant="link" onClick={() => void app.platform.open(where)}>
              Open the folder
            </Button>
          ) : null}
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
        <span className="mk-actions">
          <SmallSelect label="Show" value={filter} options={FILTERS} onChange={pickFilter} />
          <Button
            size="small"
            icon={<Icon name="download" size={16} />}
            title="Save it as a PNG in Downloads"
            busy={busy === 'save'}
            disabled={busy === 'copy' || Boolean(wait)}
            onClick={() => void savePng()}
          >
            {busy === 'save' ? 'Saving…' : 'Save'}
          </Button>
          <Button variant="primary" size="small" icon={<Icon name="copy" size={16} />} busy={busy === 'copy'} disabled={busy === 'save' || Boolean(wait)} onClick={() => void copyPng()}>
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
        {/* On the poster's sides, as a gallery has them (by request, 9 Dec). */}
        <button type="button" className="mk-nav__arrow mk-nav__arrow--prev" aria-label="Previous design" title="Previous design (←)" disabled={shown.length < 2} onClick={() => step(-1)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button type="button" className="mk-nav__arrow mk-nav__arrow--next" aria-label="Next design" title="Next design (→)" disabled={shown.length < 2} onClick={() => step(1)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className="mk-nav">
        <div className="mk-nav__pill">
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
            {at < 0 ? '' : `${at + 1} / ${shown.length}`}
          </span>
        </div>
      </div>
    </section>
  );
}
