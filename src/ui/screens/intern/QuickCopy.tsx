/**
 * Copy from a Properties row (by request, 9 Dec): one press copies the listing's posting text,
 * by the same rules as its own Copy, then a panel drops down under the row with the rest of the
 * post: its photos to copy one at a time (the clipboard holds one thing), Make a flyer, and Log
 * the post. A listing that can't be copied from here says why, with the way to its page.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { canManage, type Photo, type Property, type PropertyDetail } from '@/core/types';
import { postingProblem } from '@/core/summary';
import { Button, Icon, Spinner } from '../../components';
import { paths, sentenceOf, useApp, useNotify, useUser } from '../../state';
import { useOnboarding } from '../../onboarding';
import { LogStep } from './LogStep';
import { Thumb } from './PhotoPicker';
import { FlyerDialog } from './flyer/FlyerDialog';
import { quickCopy } from './PropertyScreen';
import './QuickCopy.css';

/** As fresh as the listing's own page wants its detail. */
const FRESH_MS = 30_000;
/** Photos shown in the panel to select from; more than this opens the listing. */
const PHOTO_PEEK = 12;
/** Room the panel needs under its row before it opens upward instead. */
const PANEL_ROOM = 480;

type State =
  | { readonly kind: 'copying' }
  | { readonly kind: 'copied'; readonly detail: PropertyDetail; readonly text: string }
  | { readonly kind: 'blocked'; readonly text: string }
  | { readonly kind: 'failed'; readonly text: string };

export function QuickCopy({ property, from }: { readonly property: Property; readonly from: unknown }) {
  const app = useApp();
  const user = useUser();
  const notify = useNotify();
  const { complete } = useOnboarding();
  const manager = canManage(user);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  // The photos selected, in the order clicked, and those already copied (as the listing's Photos card).
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [copied, setCopied] = useState<ReadonlySet<string>>(() => new Set());
  const [copyingPhoto, setCopyingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [flyering, setFlyering] = useState(false);

  // Sold or incomplete is known from the row already: no need to ask.
  const rowBlocked = property.availability === 'Sold' || postingProblem(property) !== undefined;

  const close = (focus = true) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const copy = async () => {
    if (state?.kind === 'copying') return;
    // A second press closes what the first opened.
    if (open) {
      close();
      return;
    }
    const box = root.current?.getBoundingClientRect();
    setUp(box ? window.innerHeight - box.bottom < PANEL_ROOM && box.top > window.innerHeight - box.bottom : false);
    setOpen(true);
    setState({ kind: 'copying' });
    setPhotoError(null);
    try {
      const detail = await app.openProperty(property.id, FRESH_MS);
      const ready = quickCopy(detail, property, manager);
      if (ready.kind !== 'ready') {
        setState({ kind: 'blocked', text: ready.text });
        return;
      }
      await app.platform.copyText(ready.text);
      complete('copy-text');
      setPicked([]);
      setCopied(new Set());
      setState({ kind: 'copied', detail, text: ready.text });
    } catch (err) {
      setState({ kind: 'failed', text: sentenceOf(err) });
    }
  };

  const detail = state?.kind === 'copied' ? state.detail : null;
  const photos = detail?.photos ?? [];
  const pickedPhotos = picked.map((pid) => photos.find((p) => p.id === pid)).filter((p): p is Photo => p !== undefined);
  const nextPhoto = pickedPhotos.find((p) => !copied.has(p.id)) ?? null;
  const toggle = (pid: string) => {
    setPicked((before) => (before.includes(pid) ? before.filter((x) => x !== pid) : [...before, pid]));
    setCopied((before) => {
      if (!before.has(pid)) return before;
      const after = new Set(before);
      after.delete(pid);
      return after;
    });
  };
  const allPicked = photos.length > 0 && picked.length === Math.min(photos.length, PHOTO_PEEK);
  const pickAll = () => {
    setPicked(allPicked ? [] : photos.slice(0, PHOTO_PEEK).map((p) => p.id));
    setCopied(new Set());
  };
  // One photo each press, the next selected (the clipboard holds one picture); after the last, from the first again.
  const copyPhoto = async () => {
    if (copyingPhoto || pickedPhotos.length === 0) return;
    const photo = nextPhoto ?? pickedPhotos[0]!;
    const label = `Photo ${photos.indexOf(photo) + 1}`;
    setCopyingPhoto(true);
    setPhotoError(null);
    try {
      await app.platform.copyPhoto(photo.url, label);
      setCopied((before) => (nextPhoto ? new Set(before).add(photo.id) : new Set([photo.id])));
      const left = pickedPhotos.filter((p) => p.id !== photo.id && !copied.has(p.id)).length;
      notify(nextPhoto && left > 0 ? `${label} copied. Paste it, then press Copy for the next.` : `${label} copied. Paste it with Ctrl+V.`);
    } catch (err) {
      setPhotoError(sentenceOf(err));
    } finally {
      setCopyingPhoto(false);
    }
  };

  const canPhoto = app.platform.hasFileSystem;
  const mayFlyer = detail !== null && canPhoto && photos.length > 0;

  return (
    <div
      className="quick"
      ref={root}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <Button
        ref={button}
        size="small"
        variant={open ? 'ghost' : 'quiet'}
        className="quick__button"
        disabled={rowBlocked}
        title={rowBlocked ? 'This listing can’t be posted yet' : 'Copy the text, then the photos'}
        aria-expanded={open}
        aria-label={`Copy ${property.name}`}
        onClick={() => void copy()}
      >
        {state?.kind === 'copying' ? 'Copying…' : 'Copy'}
      </Button>

      {open && state ? (
        <div className={up ? 'quick__panel quick__panel--up' : 'quick__panel'} role="group" aria-label={`Post ${property.name}`}>
          {state.kind === 'copying' ? (
            <p className="quick__line">
              <Spinner size="small" /> Copying the text…
            </p>
          ) : state.kind !== 'copied' ? (
            <>
              <p className={state.kind === 'failed' ? 'quick__line quick__line--bad' : 'quick__line quick__line--warn'}>
                <Icon name={state.kind === 'failed' ? 'fail' : 'warn'} size={18} />
                <span>{state.text}</span>
              </p>
              <div className="quick__foot">
                <Link className="quick__open" to={paths.property(property.id)} state={from}>
                  Open the listing
                </Link>
                {state.kind === 'failed' ? (
                  <Button size="small" onClick={() => void copy()}>
                    Try again
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div className="quick__head">
                <p className="quick__line quick__line--ok">
                  <Icon name="check" size={18} />
                  <span>Text copied. Paste it into Facebook.</span>
                </p>
                <button type="button" className="quick__close" aria-label="Close" onClick={() => close()}>
                  <Icon name="close" size={16} />
                </button>
              </div>

              {canPhoto ? (
                <section className="quick__section" aria-label="Photos">
                  <div className="quick__row">
                    <span className="quick__label">
                      Photos <span className="tabular">{photos.length === 0 ? 'none' : picked.length > 0 ? `${picked.length} selected` : photos.length}</span>
                    </span>
                    <span className="quick__actions">
                      {photos.length > 1 ? (
                        <button type="button" className="quick__all" onClick={pickAll}>
                          {allPicked ? 'Deselect all' : 'Select all'}
                        </button>
                      ) : null}
                      <Button
                        size="small"
                        disabled={pickedPhotos.length === 0 || copyingPhoto}
                        title={pickedPhotos.length === 0 ? 'Select the photos to copy first' : undefined}
                        onClick={() => void copyPhoto()}
                      >
                        {copyingPhoto ? 'Copying…' : 'Copy'}
                      </Button>
                    </span>
                  </div>
                  {photos.length > 0 ? (
                    <div className="quick__thumbs">
                      {photos.slice(0, PHOTO_PEEK).map((p, i) => {
                        const order = picked.indexOf(p.id);
                        const on = order !== -1;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className={on ? 'quick__thumb quick__thumb--on' : 'quick__thumb'}
                            aria-pressed={on}
                            aria-label={`Photo ${i + 1}`}
                            onClick={() => toggle(p.id)}
                          >
                            <Thumb photo={p} label={String(i + 1)} />
                            {on ? (
                              <span className="quick__badge tabular" aria-hidden="true">
                                {copied.has(p.id) ? <Icon name="check" size={14} /> : order + 1}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                      {photos.length > PHOTO_PEEK ? (
                        <Link className="quick__more tabular" to={paths.property(property.id)} state={from}>
                          +{photos.length - PHOTO_PEEK}
                        </Link>
                      ) : null}
                    </div>
                  ) : null}
                  {photoError ? <p className="quick__line quick__line--bad">{photoError}</p> : null}
                </section>
              ) : null}

              <div className="quick__section quick__flyer">
                <span className="quick__label">Flyer</span>
                <Button
                  variant="primary"
                  size="small"
                  disabled={!mayFlyer}
                  title={mayFlyer ? undefined : 'Needs photos'}
                  onClick={() => {
                    close(false);
                    setFlyering(true);
                  }}
                >
                  Make a flyer
                </Button>
              </div>

              <div className="quick__log">
                <LogStep property={state.detail} blocked={false} primary={false} section="find" onSaved={() => close()} />
              </div>
            </>
          )}
        </div>
      ) : null}

      {flyering && detail && state?.kind === 'copied' ? (
        <FlyerDialog detail={detail} text={state.text} onClose={() => setFlyering(false)} />
      ) : null}
    </div>
  );
}
