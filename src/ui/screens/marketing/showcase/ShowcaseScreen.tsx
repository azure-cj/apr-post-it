/**
 * Marketing › Property showcase: a post for each kind of property (Warehouse,
 * Office space, Commercial space, Condo / house and lot, Virtual office), in
 * the Company posts' voice and posters. Each is filled from a real listing of
 * its kind: one of its photos on the posters, and, when ticked, where it is,
 * how big and whether it's for sale or lease. The listing's name and its
 * document never go into the post. Make it new swaps the words: Claude writes
 * them for the kind, and the written list stands in when it can't. Virtual
 * office uses the office's own photos and leads to the full offer page.
 * Warehouse picks one of the big warehouses at random, and one of its photos,
 * each time the page opens; Another warehouse picks again. The listings each
 * kind uses are read ahead, and the posters get Drive's 1600 px copy of the
 * photo, not the original upload, so the picture is ready sooner.
 * What's chosen and made new is kept on this PC.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Chip, Notice, categoryKind } from '../../../components';
import type { Photo, Property, PropertyDetail } from '@/core/types';
import { paths, sentenceOf, useApp, useDirectoryList, useNotify, usePrefetch } from '../../../state';
import { dealOf, dealWords } from '../../intern/findListing';
import { photoUrl } from '../shared';
import { BackToMarketing, PhotoPicker, PickMenu, Posters, PostingText, Sparkle, useFill, type Art } from '../parts';
import { COMPANY_DESIGNS, plain } from '../company/designs';
import { withQuote } from '../company/ideas';
import { CAPTION_STYLES, COMPANY_EMAIL, type CaptionStyle, type CompanyPost } from '../company/posts';
import { newShowcaseCaption, newShowcaseQuote, opening, SHOWCASE_TYPES, startOf, typeOf, withFacts, type Quote, type ShowcaseKind } from './types';
import '../marketing.css';

const KEY = 'postit.showcase';
/** Where Save PNG puts the posters: Downloads\APG Post-It\Property showcase. */
export const SHOWCASE_FOLDER = 'Property showcase';
/** A listing's photos read within this long are used as they are (ms). */
const DETAIL_FRESH_MS = 5 * 60_000;

interface Kept {
  posts: Record<ShowcaseKind, CompanyPost>;
  /** The listing each kind is filled from, by id. */
  listing: Partial<Record<ShowcaseKind, string>>;
  /** The chosen photo of that listing, by id. */
  photo: Partial<Record<ShowcaseKind, string>>;
  /** Whether the listing's facts go into the posting text. */
  details: boolean;
}
const KINDS = SHOWCASE_TYPES.map((t) => t.kind);
const fresh = (): Kept => ({ posts: Object.fromEntries(KINDS.map((k) => [k, startOf(k)])) as Kept['posts'], listing: {}, photo: {}, details: true });

/** What was left on this PC, over each kind's starting post. */
export function loadShowcase(): Kept {
  const start = fresh();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Kept> | null;
    if (!saved) return start;
    const posts = { ...start.posts };
    for (const k of KINDS) {
      const old = saved.posts?.[k];
      if (old) posts[k] = { ...posts[k], ...old, key: k, captions: { ...posts[k].captions, ...old.captions } };
    }
    return { posts, listing: { ...saved.listing }, photo: { ...saved.photo }, details: saved.details !== false };
  } catch {
    return start;
  }
}

/** The listings a kind can be filled from: of that kind, with photos, not sold. */
export function listingsOf(list: readonly Property[] | null, kind: ShowcaseKind): Property[] {
  return (list ?? [])
    .filter((p) => categoryKind(p.category) === kind && p.photoCount > 0 && p.availability !== 'Sold')
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A size in square metres: "1,200 sqm" → 1200, "2.5 hectares" → 25000. Null when it gives no number. */
export function areaOf(size: string | undefined): number | null {
  const t = (size ?? '').replace(/,/g, '').toLowerCase();
  const m = /\d+(?:\.\d+)?/.exec(t);
  if (!m) return null;
  const n = Number(m[0]);
  return /hectare|\bha\b/.test(t) ? n * 10_000 : n;
}

/** A warehouse this big or bigger is a big one (sqm). */
export const BIG_WAREHOUSE_SQM = 1000;

/**
 * The big warehouses, biggest first: 1,000 sqm and up, or, when fewer than
 * three are, the five biggest that give their size. All of them when none does.
 */
export function bigWarehouses(list: readonly Property[]): Property[] {
  const sized = list
    .map((p) => ({ p, area: areaOf(p.size) }))
    .filter((x): x is { p: Property; area: number } => x.area !== null)
    .sort((a, b) => b.area - a.area);
  const big = sized.filter((x) => x.area >= BIG_WAREHOUSE_SQM);
  const chosen = (big.length >= 3 ? big : sized.slice(0, 5)).map((x) => x.p);
  return chosen.length ? chosen : [...list];
}

/** The photo for the posters: Drive's own 1600 px copy, much quicker to fetch than the upload itself. */
export function posterPhotoUrl(photo: Photo): string {
  return /^https:\/\/drive\.google\.com\/thumbnail\?/.test(photo.thumb) && /[?&]sz=w\d+/.test(photo.thumb)
    ? photo.thumb.replace(/([?&]sz=)w\d+/, '$1w1600')
    : photo.url;
}

const anyOf = <T,>(items: readonly T[], not?: T): T | undefined => {
  const pool = items.length > 1 && not !== undefined ? items.filter((x) => x !== not) : items;
  return pool[Math.floor(Math.random() * pool.length)];
};

/** "120" → "120 sqm"; a size with its own unit stays as it is. */
const sizeText = (size: string | undefined): string | null => {
  const t = size?.trim();
  if (!t) return null;
  return /sqm|m²|hectare|ha\b/i.test(t) ? t : `${t} sqm`;
};

/** A listing's facts, as said in the post: where, how big, for sale or lease. Never its name. */
export function factsOf(p: Property | undefined): { icon: string; text: string }[] {
  if (!p) return [];
  const out: { icon: string; text: string }[] = [];
  if (p.city?.trim()) out.push({ icon: '📍', text: p.city.trim() });
  const size = sizeText(p.size);
  if (size) out.push({ icon: '📐', text: size });
  const deal = dealWords(dealOf(p));
  if (deal) out.push({ icon: '🏷️', text: deal });
  return out;
}

type Writing = 'quote' | 'caption' | 'all' | null;
type Detail = { status: 'idle' } | { status: 'loading'; id: string } | { status: 'ready'; id: string; detail: PropertyDetail } | { status: 'failed'; id: string; error: string };

export function ShowcaseScreen() {
  const app = useApp();
  const notify = useNotify();
  const list = useDirectoryList();
  const [data, setData] = useState<Kept>(loadShowcase);
  const [kind, setKind] = useState<ShowcaseKind>('warehouse');
  const [designId, setDesignId] = useState(COMPANY_DESIGNS[0]!.id);
  const [style, setStyle] = useState<CaptionStyle>('story');
  const [writing, setWriting] = useState<Writing>(null);
  const [before, setBefore] = useState<Partial<Record<ShowcaseKind, CompanyPost>>>({});
  const [detail, setDetail] = useState<Detail>({ status: 'idle' });
  const [pixels, setPixels] = useState<ReadonlyMap<string, string>>(new Map());
  const asked = useRef(new Set<string>());
  const body = useFill<HTMLDivElement>();

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* not kept */
    }
  }, [data]);
  // The list is read at launch; ask for it if it isn't here yet.
  useEffect(() => {
    if (list === null) void app.directory.list().catch(() => undefined);
  }, [list, app.directory]);

  const type = typeOf(kind);
  const post = data.posts[kind];
  const virtual = kind === 'virtual';
  const warehouse = kind === 'warehouse';
  const listings = useMemo(() => {
    if (virtual) return [];
    const all = listingsOf(list, kind);
    return warehouse ? bigWarehouses(all) : all;
  }, [list, kind, virtual, warehouse]);
  const listing = listings.find((p) => p.id === data.listing[kind]) ?? listings[0];

  // Warehouse: a big one at random each time the page opens, and again on Another warehouse.
  const rolled = useRef(false);
  const anotherWarehouse = (not?: string) => {
    const next = anyOf(listings.map((p) => p.id), not);
    if (!next) return;
    setData(({ photo: { warehouse: _was, ...photo }, ...d }) => ({ ...d, listing: { ...d.listing, warehouse: next }, photo }));
  };
  useEffect(() => {
    if (!warehouse || rolled.current || listings.length === 0) return;
    rolled.current = true;
    anotherWarehouse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouse, listings]);

  // Each kind's listing is read ahead, the one shown first, so switching kinds doesn't wait.
  const ahead = useMemo(() => {
    const ids = SHOWCASE_TYPES.filter((t) => t.kind !== 'virtual').map((t) => {
      const of = t.kind === 'warehouse' ? bigWarehouses(listingsOf(list, t.kind)) : listingsOf(list, t.kind);
      return (of.find((p) => p.id === data.listing[t.kind]) ?? of[0])?.id;
    });
    return [listing?.id, ...ids].filter((id, i, all): id is string => Boolean(id) && all.indexOf(id) === i);
  }, [list, data.listing, listing?.id]);
  usePrefetch('showcase', ahead);

  // The listing's photos, read when it's chosen.
  const listingId = listing?.id;
  const { openProperty } = app;
  useEffect(() => {
    if (!listingId) {
      setDetail({ status: 'idle' });
      return;
    }
    let live = true;
    setDetail({ status: 'loading', id: listingId });
    openProperty(listingId, DETAIL_FRESH_MS).then(
      (d) => live && setDetail({ status: 'ready', id: listingId, detail: d }),
      (err: unknown) => live && setDetail({ status: 'failed', id: listingId, error: sentenceOf(err) }),
    );
    return () => {
      live = false;
    };
  }, [listingId, openProperty]);
  const photos: readonly Photo[] = detail.status === 'ready' && detail.id === listing?.id ? detail.detail.photos : [];
  // A warehouse's photo is one of its own at random, until one is picked.
  const photoKey = photos.map((p) => p.id).join(' ');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const randomPhoto = useMemo(() => anyOf(photos), [photoKey]);
  const photo = photos.find((p) => p.id === data.photo[kind]) ?? (warehouse ? randomPhoto : photos[0]);

  // The chosen photo as pixels the poster can be made from (a Drive link can't be drawn on a canvas).
  useEffect(() => {
    if (!photo || pixels.has(photo.id) || asked.current.has(photo.id)) return;
    asked.current.add(photo.id);
    const name = `${type.label} photo`;
    const quick = posterPhotoUrl(photo);
    // Drive's 1600 px copy first; the upload itself only when that can't be had.
    const read = quick === photo.url ? app.platform.photoData(photo.url, name) : app.platform.photoData(quick, name).catch(() => app.platform.photoData(photo.url, name));
    read.then(
      (src) => setPixels((m) => new Map(m).set(photo.id, src)),
      (err: unknown) => {
        asked.current.delete(photo.id);
        notify(sentenceOf(err), 'danger');
      },
    );
  }, [photo, pixels, app.platform, type.label, notify]);

  const src = virtual ? photoUrl(post.photo) : photo ? (pixels.get(photo.id) ?? photo.thumb) : photoUrl(post.photo);
  const wait = virtual
    ? null
    : list === null
      ? 'Reading the listings…'
      : listing && !photo
        ? 'Getting its photos…'
        : photo && !pixels.has(photo.id)
          ? 'Getting the photo…'
          : null;
  const facts = virtual ? [] : factsOf(listing);
  const deal = facts.find((f) => f.icon === '🏷️')?.text;
  const kicker = virtual ? 'Virtual office · Ortigas' : [type.label, deal].filter(Boolean).join(' · ');
  const posterFacts = facts.filter((f) => f.icon !== '🏷️').map((f) => f.text);
  const text = withFacts(post.captions[style], data.details ? facts : []);
  const styleInfo = CAPTION_STYLES.find((c) => c.key === style)!;
  const firstLine = post.captions[style].slice(opening(post).length).trim().split('\n').find((l) => l.trim()) ?? '';
  const arts: Art[] = COMPANY_DESIGNS.map((d) => ({
    id: d.id,
    name: d.name,
    size: d.size,
    draw: () => d.draw({ post, email: COMPANY_EMAIL, photo: src, kicker, facts: posterFacts }),
  }));
  const design = COMPANY_DESIGNS.find((d) => d.id === designId)!;

  const change = (k: ShowcaseKind, make: (p: CompanyPost) => CompanyPost) => setData((d) => ({ ...d, posts: { ...d.posts, [k]: make(d.posts[k]) } }));
  const chooseListing = (id: string) => setData((d) => ({ ...d, listing: { ...d.listing, [kind]: id }, photo: { ...d.photo, [kind]: undefined } }));
  const choosePhoto = (id: string) => setData((d) => ({ ...d, photo: { ...d.photo, [kind]: id } }));

  // ---- new words: Claude's for this kind when it can, the list's when it can't
  const quoteFor = async (k: ShowcaseKind, now: CompanyPost, missed: string[]): Promise<Quote> => {
    try {
      return await app.marketingQuote([plain(now.headline)], k);
    } catch (err) {
      missed.push(sentenceOf(err));
      return newShowcaseQuote(k, now.headline);
    }
  };
  const captionFor = async (k: ShowcaseKind, p: CompanyPost, s: CaptionStyle, missed: string[]): Promise<string> => {
    try {
      const words = await app.marketingCaption({ style: s, headline: plain(p.headline), sub: p.sub, emoji: p.emoji, about: k });
      return words === p.captions[s] ? newShowcaseCaption(k, p, s, p.captions[s]) : words;
    } catch (err) {
      missed.push(sentenceOf(err));
      return newShowcaseCaption(k, p, s, p.captions[s]);
    }
  };
  const swap = async (what: Exclude<Writing, null>, make: (k: ShowcaseKind, p: CompanyPost, missed: string[]) => Promise<CompanyPost>, done: string) => {
    if (writing) return;
    const k = kind;
    const was = post;
    const missed: string[] = [];
    setWriting(what);
    try {
      const next = await make(k, was, missed);
      setBefore((b) => ({ ...b, [k]: was }));
      change(k, () => next);
      if (missed.length) notify(`${missed[0]} ${what === 'all' ? 'Some words' : 'These words'} are from the list instead.`, 'warn');
      else notify(done);
    } finally {
      setWriting(null);
    }
  };
  const quoteSwap = () => swap('quote', async (k, p, missed) => withQuote(p, await quoteFor(k, p, missed)), 'New quote. The posters and captions use it now.');
  const captionSwap = () =>
    swap('caption', async (k, p, missed) => ({ ...p, captions: { ...p.captions, [style]: await captionFor(k, p, style, missed) } }), `New ${styleInfo.label} caption.`);
  const shuffle = () =>
    swap(
      'all',
      async (k, p, missed) => {
        const q = withQuote(p, await quoteFor(k, p, missed));
        const written = await Promise.all(CAPTION_STYLES.map(({ key }) => captionFor(k, q, key, missed)));
        return { ...q, captions: Object.fromEntries(CAPTION_STYLES.map(({ key }, i) => [key, written[i]!])) as CompanyPost['captions'] };
      },
      'Shuffled: a new quote and captions.',
    );
  const undo = () => {
    const was = before[kind];
    if (!was) return;
    change(kind, () => was);
    setBefore(({ [kind]: _gone, ...rest }) => rest);
    notify('Back to how it was.');
  };

  return (
    <div className="page mk">
      <BackToMarketing />
      <header className="page-header mk__header">
        <div className="mk__title">
          <h1 className="page-header__title" tabIndex={-1}>
            Property showcase
          </h1>
          <p className="page-header__description">A post for each kind of property, made from a real listing. Copy the text, then the picture.</p>
        </div>
      </header>

      <PickMenu label="Kind of property" active={kind} onPick={(k) => setKind(k as ShowcaseKind)} choices={SHOWCASE_TYPES.map((t) => ({ key: t.kind, label: t.label }))} />

      <div className="mk__body" ref={body}>
        <div className="mk__main">
          {virtual ? (
            <section className="card card--tight mk-source" aria-labelledby="sc-source-title" data-tour="sc-source">
              <h2 id="sc-source-title" className="section-title">
                The office
              </h2>
              <PhotoPicker value={post.photo} onChange={(id) => change('virtual', (p) => ({ ...p, photo: id }))} />
              <p className="mk-muted">
                The plans, prices and the twelve ready-made designs are on the offer's own page.{' '}
                <Link to={paths.virtualOffice}>Open the Virtual office offer</Link>
              </p>
            </section>
          ) : (
            <section className="card card--tight mk-source" aria-labelledby="sc-source-title" data-tour="sc-source">
              <h2 id="sc-source-title" className="section-title">
                From a listing
              </h2>
              {list === null ? (
                <p className="mk-muted" role="status">
                  Reading the listings…
                </p>
              ) : listings.length === 0 ? (
                <p className="mk-muted">No {type.label.toLowerCase()} listing has photos yet. The posters use an office photo for now.</p>
              ) : (
                <>
                  <label className="field">
                    <span className="field__label">Listing</span>
                    <select className="field__input mk-select" value={listing?.id ?? ''} onChange={(e) => chooseListing(e.target.value)}>
                      {listings.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <span className="field__hint">
                      {warehouse
                        ? `Picked at random from ${listings.length === 1 ? 'the one' : `${listings.length}`}${listings.some((p) => areaOf(p.size) !== null) ? ' big' : ''} ${listings.length === 1 ? 'warehouse' : 'warehouses'} with photos.`
                        : `${listings.length === 1 ? 'The one' : `${listings.length}`} ${type.label.toLowerCase()} ${listings.length === 1 ? 'listing' : 'listings'} with photos.`}{' '}
                      Its name never goes in the post.
                    </span>
                  </label>
                  {warehouse && listings.length > 1 ? (
                    <Button size="small" onClick={() => anotherWarehouse(listing?.id)}>
                      Another warehouse
                    </Button>
                  ) : null}
                  <fieldset className="mk-choice">
                    <legend className="field__label">Photo</legend>
                    {detail.status === 'failed' ? (
                      <Notice tone="warn" title="No photos">
                        {detail.error}
                      </Notice>
                    ) : photos.length === 0 ? (
                      <p className="mk-muted" role="status">
                        Getting its photos…
                      </p>
                    ) : (
                      <div className="mk-photos">
                        {photos.map((p, i) => (
                          <button
                            key={p.id}
                            type="button"
                            aria-label={`Photo ${i + 1}`}
                            aria-pressed={photo?.id === p.id}
                            className="mk-photo"
                            style={{ backgroundImage: `url("${p.thumb}")` }}
                            onClick={() => choosePhoto(p.id)}
                          />
                        ))}
                      </div>
                    )}
                  </fieldset>
                  <label className="mk-check">
                    <input type="checkbox" checked={data.details} onChange={(e) => setData((d) => ({ ...d, details: e.target.checked }))} />
                    Add where, how big and sale or lease to the text
                  </label>
                  {listing ? (
                    <Link className="mk-link" to={paths.property(listing.id)}>
                      Open the listing
                    </Link>
                  ) : null}
                </>
              )}
            </section>
          )}

          <PostingText
            text={text}
            ready={`${styleInfo.hint} Ready to copy.`}
            tour="mk-text"
            above={
              <div className="mk-styles" role="group" aria-label="Caption">
                {CAPTION_STYLES.map((c) => (
                  <Chip key={c.key} selected={style === c.key} onSelectedChange={() => setStyle(c.key)}>
                    {c.label}
                  </Chip>
                ))}
              </div>
            }
          />

          <section className="card card--tight mk-mix" aria-labelledby="sc-mix-title" data-tour="mk-mix">
            <div className="mk-text__head">
              <h2 id="sc-mix-title" className="section-title">
                Make it new
              </h2>
              <Button variant="link" disabled={!before[kind] || writing !== null} onClick={undo}>
                Undo
              </Button>
            </div>
            <p className="mk-muted">Claude writes new words for a {type.label.toLowerCase()} post. The listing's details stay as they are.</p>
            <div className="mk-mix__row">
              <div className="mk-mix__what">
                <span>Quote</span>
                <b>{plain(post.headline)}</b>
              </div>
              <Button size="small" icon={<Sparkle />} busy={writing === 'quote'} disabled={writing !== null && writing !== 'quote'} onClick={() => void quoteSwap()}>
                {writing === 'quote' ? 'Writing…' : 'New quote'}
              </Button>
            </div>
            <div className="mk-mix__row">
              <div className="mk-mix__what">
                <span>Caption, {styleInfo.label}</span>
                <b>{firstLine}</b>
              </div>
              <Button size="small" icon={<Sparkle />} busy={writing === 'caption'} disabled={writing !== null && writing !== 'caption'} onClick={() => void captionSwap()}>
                {writing === 'caption' ? 'Writing…' : 'New caption'}
              </Button>
            </div>
            <Button variant="primary" icon={<Sparkle />} busy={writing === 'all'} disabled={writing !== null && writing !== 'all'} onClick={() => void shuffle()}>
              {writing === 'all' ? 'Writing…' : 'Shuffle all'}
            </Button>
          </section>
        </div>

        <Posters
          arts={arts}
          chosen={designId}
          onChoose={setDesignId}
          folder={SHOWCASE_FOLDER}
          fileName={`${type.label.replace(/\//g, 'and')} – ${design.name}`}
          tour="mk-design"
          wait={wait}
        />
      </div>
    </div>
  );
}
