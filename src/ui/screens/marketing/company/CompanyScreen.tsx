/**
 * Marketing › Company: posts about Alpha Premier Realty itself. Pick a post
 * and one of its three captions, copy it, then a poster. Make it new swaps any
 * part: Claude writes a new quote or caption (on the hub's key and within its
 * limits), and when it can't, one comes from the written list instead. Anyone
 * may make a post new, kept on this PC; only an admin edits a post by hand.
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Chip, TextInput } from '../../../components';
import { canManage } from '@/core/types';
import { sentenceOf, useApp, useNotify, useUser } from '../../../state';
import { photoUrl, PHOTOS } from '../shared';
import { Area, BackToMarketing, PhotoPicker, PickMenu, Posters, PostingText, Sparkle, useFill, type Art } from '../parts';
import { COMPANY_DESIGNS, plain } from './designs';
import { newCaption, newQuote, opening, withQuote, type Quote } from './ideas';
import { CAPTION_STYLES, COMPANY_EMAIL, COMPANY_POSTS, type CaptionStyle, type CompanyPost } from './posts';
import '../marketing.css';

const KEY = 'postit.company';
/** Where Save PNG puts the posters: Downloads\APG Post-It\Company. */
export const COMPANY_FOLDER = 'Company';

interface Kept {
  posts: CompanyPost[];
  email: string;
}
const shipped = (): Kept => ({ posts: COMPANY_POSTS.map((p) => ({ ...p })), email: COMPANY_EMAIL });

/** The posts as they were left on this PC, over the shipped ones. A post that's gone from the app is dropped. */
export function loadCompany(): Kept {
  const fresh = shipped();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Kept> | null;
    if (!saved?.posts) return fresh;
    const byKey = new Map(saved.posts.map((p) => [p.key, p]));
    const merge = (p: CompanyPost): CompanyPost => {
      const old = byKey.get(p.key);
      return old ? { ...p, ...old, key: p.key, captions: { ...p.captions, ...old.captions } } : p;
    };
    return { posts: fresh.posts.map(merge), email: saved.email || COMPANY_EMAIL };
  } catch {
    return fresh;
  }
}

type Writing = 'quote' | 'caption' | 'all' | null;

export function CompanyScreen() {
  const app = useApp();
  const notify = useNotify();
  const canEdit = canManage(useUser());
  const [data, setData] = useState<Kept>(loadCompany);
  const [pick, setPick] = useState(COMPANY_POSTS[0]!.key);
  const [designId, setDesignId] = useState(COMPANY_DESIGNS[0]!.id);
  const [style, setStyle] = useState<CaptionStyle>('story');
  const [editing, setEditing] = useState(false);
  const [writing, setWriting] = useState<Writing>(null);
  /** Each post as it was before its last swap, for Undo. */
  const [before, setBefore] = useState<Record<string, CompanyPost>>({});
  const editBtn = useRef<HTMLButtonElement>(null);
  const body = useFill<HTMLDivElement>();

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* not kept */
    }
  }, [data]);
  const opened = useRef(false);
  useEffect(() => {
    if (!editing && opened.current) editBtn.current?.focus();
    opened.current = editing;
  }, [editing]);

  const post = data.posts.find((p) => p.key === pick) ?? data.posts[0]!;
  const design = COMPANY_DESIGNS.find((d) => d.id === designId)!;
  const text = post.captions[style];
  const styleInfo = CAPTION_STYLES.find((c) => c.key === style)!;
  const firstLine = text.slice(opening(post).length).trim().split('\n').find((l) => l.trim()) ?? '';
  const arts: Art[] = COMPANY_DESIGNS.map((d) => ({ id: d.id, name: d.name, size: d.size, draw: () => d.draw({ post, email: data.email }) }));

  const change = (key: string, make: (p: CompanyPost) => CompanyPost) => setData((d) => ({ ...d, posts: d.posts.map((p) => (p.key === key ? make(p) : p)) }));
  const setPost = <K extends keyof CompanyPost>(k: K, v: CompanyPost[K]) => change(pick, (p) => ({ ...p, [k]: v }));
  const setCaption = (v: string) => change(pick, (p) => ({ ...p, captions: { ...p.captions, [style]: v } }));
  const otherPhoto = (now: string) => {
    const others = PHOTOS.filter((ph) => ph.id !== now);
    return others[Math.floor(Math.random() * others.length)]?.id ?? now;
  };

  // ---- new words: Claude's when it can, the list's when it can't
  /** The reasons Claude couldn't write, said once per press. */
  const quoteFor = async (avoid: readonly string[], missed: string[]): Promise<Quote> => {
    try {
      return await app.marketingQuote(avoid);
    } catch (err) {
      missed.push(sentenceOf(err));
      return newQuote(data.posts);
    }
  };
  const captionFor = async (p: CompanyPost, s: CaptionStyle, missed: string[]): Promise<string> => {
    try {
      const words = await app.marketingCaption({ style: s, headline: plain(p.headline), sub: p.sub, emoji: p.emoji });
      return words === p.captions[s] ? newCaption(p, s, p.captions[s]) : words;
    } catch (err) {
      missed.push(sentenceOf(err));
      return newCaption(p, s, p.captions[s]);
    }
  };
  const swap = async (what: Exclude<Writing, null>, make: (p: CompanyPost, missed: string[]) => Promise<CompanyPost>, done: string) => {
    if (writing) return;
    const key = pick;
    const was = post;
    const missed: string[] = [];
    setWriting(what);
    try {
      const next = await make(was, missed);
      setBefore((b) => ({ ...b, [key]: was }));
      change(key, () => next);
      if (missed.length) notify(`${missed[0]} ${what === 'all' ? 'Some words' : 'These words'} are from the list instead.`, 'warn');
      else notify(done);
    } finally {
      setWriting(null);
    }
  };
  const avoid = () => data.posts.map((p) => plain(p.headline));
  const quoteSwap = () => swap('quote', async (p, missed) => withQuote(p, await quoteFor(avoid(), missed)), 'New quote. The posters and captions use it now.');
  const captionSwap = () =>
    swap('caption', async (p, missed) => ({ ...p, captions: { ...p.captions, [style]: await captionFor(p, style, missed) } }), `New ${styleInfo.label} caption.`);
  const photoSwap = () => {
    setBefore((b) => ({ ...b, [pick]: post }));
    change(pick, (p) => ({ ...p, photo: otherPhoto(p.photo) }));
    notify('New photo.');
  };
  const shuffle = () =>
    swap(
      'all',
      async (p, missed) => {
        const q = withQuote(p, await quoteFor(avoid(), missed));
        const written = await Promise.all(CAPTION_STYLES.map(({ key }) => captionFor(q, key, missed)));
        const captions = Object.fromEntries(CAPTION_STYLES.map(({ key }, i) => [key, written[i]!])) as CompanyPost['captions'];
        return { ...q, captions, photo: otherPhoto(p.photo) };
      },
      'Shuffled: a new quote, captions and photo.',
    );
  const undo = () => {
    const was = before[pick];
    if (!was) return;
    change(pick, () => was);
    setBefore(({ [pick]: _gone, ...rest }) => rest);
    notify('Back to how it was.');
  };

  return (
    <div className="page mk">
      <BackToMarketing />
      <header className="page-header mk__header">
        <div className="mk__title">
          <h1 className="page-header__title" tabIndex={-1}>
            Company
          </h1>
          <p className="page-header__description">Posts about Alpha Premier Realty itself. Pick one, copy the text, then the picture.</p>
        </div>
        {canEdit ? (
          <Button ref={editBtn} aria-expanded={editing} aria-controls="mk-editor" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit the post'}
          </Button>
        ) : null}
      </header>

      <PickMenu label="Post" active={pick} onPick={setPick} choices={data.posts.map((p) => ({ key: p.key, label: p.topic }))} />

      <div className="mk__body" ref={body}>
        <div className="mk__main">
          {editing && canEdit ? (
            <section
              className="card card--tight mk-editor"
              id="mk-editor"
              aria-label="Edit the post"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
            >
              <h2 className="section-title">{post.topic}</h2>
              <div className="mk-fields">
                <TextInput label="Name on the switch" value={post.topic} onChange={(e) => setPost('topic', e.target.value)} />
                <Area label="Headline" rows={2} value={post.headline} onChange={(v) => setPost('headline', v)} hint="Put *stars* around the words to make gold." />
                <TextInput label="Line under it" value={post.sub} onChange={(e) => setPost('sub', e.target.value)} />
                <Area label={`Posting text, ${styleInfo.label}`} rows={9} value={text} onChange={setCaption} hint="Pick Story, Short or List beside it to edit that one." />
                <PhotoPicker value={post.photo} onChange={(id) => setPost('photo', id)} />
              </div>
              <h2 className="section-title">Every post</h2>
              <TextInput label="Email on the posters" value={data.email} onChange={(e) => setData((d) => ({ ...d, email: e.target.value }))} />
              <Button
                variant="link"
                onClick={() => {
                  setData(shipped());
                  setBefore({});
                  notify('Back to the original posts.');
                }}
              >
                Back to the original
              </Button>
            </section>
          ) : null}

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

          <section className="card card--tight mk-mix" aria-labelledby="mk-mix-title" data-tour="mk-mix">
            <div className="mk-text__head">
              <h2 id="mk-mix-title" className="section-title">
                Make it new
              </h2>
              <Button variant="link" disabled={!before[pick] || writing !== null} onClick={undo}>
                Undo
              </Button>
            </div>
            <p className="mk-muted">Swap any part. Claude writes the new words; every quote goes with every caption, photo and poster.</p>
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
            <div className="mk-mix__row">
              <i className="mk-mix__thumb" style={{ backgroundImage: `url("${photoUrl(post.photo)}")` }} />
              <div className="mk-mix__what">
                <span>Photo</span>
                <b>{post.photo.replace(/-/g, ' ')}</b>
              </div>
              <Button size="small" disabled={writing !== null} onClick={photoSwap}>
                New photo
              </Button>
            </div>
            <Button variant="primary" icon={<Sparkle />} busy={writing === 'all'} disabled={writing !== null && writing !== 'all'} onClick={() => void shuffle()}>
              {writing === 'all' ? 'Writing…' : 'Shuffle all'}
            </Button>
          </section>
        </div>

        <Posters arts={arts} chosen={designId} onChoose={setDesignId} folder={COMPANY_FOLDER} fileName={`${post.topic} – ${design.name}`} tour="mk-design" />
      </div>
    </div>
  );
}
