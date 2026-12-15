import { useEffect, useId, useRef, useState, type ClipboardEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { BackendError } from '@/core/backend';
import { runChecks } from '@/core/checks';
import { cooldown, lastPostedOn, RECENT_POST_DAYS } from '@/core/cooldown';
import { normalize } from '@/core/matcher';
import { copyTextFor, cutPasted, flaggedLinesOf, wholePasted, withoutDriveLinks, linesOf, STANDARD_SEPARATOR } from '@/core/posting-text';
import { callToAction, withCallToAction } from '@/core/flyer';
import { PROBLEM_FIX, postingProblem, type PostingProblem } from '@/core/summary';
import {
  canManage,
  type CheckResult,
  type CooldownState,
  type Photo,
  type PostLogEntry,
  type Property,
  type PropertyDetail,
} from '@/core/types';
import type { PhotoProgress } from '@/platform';
import { Button, Card, CategoryDot, CheckList, Icon, Notice, Pill, Spinner, categoryKind, categoryLabel } from '../../components';
import {
  manilaTime,
  paths,
  sectionOf,
  sentenceOf,
  useApp,
  useDirectoryList,
  useNotify,
  usePosts,
  useSavedFolder,
  useUser,
  type NavKey,
} from '../../state';
import { useOnboarding } from '../../onboarding';
import {
  count,
  dayMonth,
  daysAgo,
  daysBetween,
  firstName,
  folderName,
  folderOf,
  friendlyFolder,
  longDate,
  shortDate,
} from './format';
import { HighlightControl } from './HighlightControl';
import { LogStep } from './LogStep';
import { CheckStrip } from './CheckStrip';
import { PhotoPicker, Thumb } from './PhotoPicker';
import { FlyerDialog, PostNowFlyer } from './flyer/FlyerDialog';
import { FlyerPreview } from './flyer/FlyerPreview';
import { BackLink, Waiting } from './shared';
import './PropertyScreen.css';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly detail: PropertyDetail }
  | { readonly status: 'failed'; readonly error: string; readonly gone: boolean };

const backLabels: Record<NavKey, string> = {
  queue: 'My queue',
  find: 'Results',
  tracker: 'Tracker',
  assign: 'Assign',
  interns: 'Agents',
  records: 'Records',
  marketing: 'Marketing',
  settings: 'Settings',
};

const backPaths: Record<NavKey, string> = {
  queue: paths.queue,
  find: paths.find,
  tracker: paths.tracker,
  assign: paths.assign,
  interns: paths.interns,
  records: paths.records,
  marketing: paths.marketing,
  settings: paths.settings,
};

/** A listing read less than this long ago (ms) is shown without asking the server again (D45). */
const DETAIL_FRESH_MS = 30_000;

/** The same listing, field for field: a read behind the kept copy that changed nothing re-renders nothing. */
function sameDetail(a: PropertyDetail, b: PropertyDetail): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Alt+key shortcuts, by KeyboardEvent.code so they hold whatever the keyboard layout. */
const SHORTCUTS = { copy: 'KeyC', photos: 'KeyP', log: 'KeyL', flyer: 'KeyF' } as const;

/** How many photos the side pane shows; the last says how many more there are. */
const PHOTO_PEEK = 4;

/**
 * One listing, the whole job on one screen: its public text with Copy, the
 * pre-post checks (any failure blocks Copy), the photos, when it was last posted, and
 * the log step under the text. Keyed by the listing, so opening the next one
 * starts clean.
 *
 * Post now (1.1.10, `/property/:id/post`): the same listing as one page of
 * flyer. Pick a design, and one Copy puts the posting text and the flyer on
 * the clipboard together; Log the post sits under it.
 */
export function PropertyScreen({ postNow = false }: { readonly postNow?: boolean } = {}) {
  const { id = '' } = useParams();
  return <PropertyPage key={postNow ? `${id}:post` : id} id={id} postNow={postNow} />;
}

function PropertyPage({ id, postNow }: { readonly id: string; readonly postNow: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const app = useApp();
  const user = useUser();
  const notify = useNotify();
  const manager = canManage(user);
  const section = sectionOf(location.state);
  const { complete, start: startTour, seen } = useOnboarding();

  // Getting started: a listing opened.
  useEffect(() => {
    if (id) complete('open-listing');
  }, [id, complete]);

  useDirectoryList(); // re-render when the list arrives, for the name below
  const summary = app.directory.get(id);

  // What is kept (read ahead, or opened before) shows at once; the server is
  // asked again behind it when it is older than DETAIL_FRESH_MS (D45).
  const { openProperty, keptProperty } = app;
  const [load, setLoad] = useState<Load>(() => {
    const kept = keptProperty(id, DETAIL_FRESH_MS);
    return kept ? { status: 'ready', detail: kept.detail } : { status: 'loading' };
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    // Try again asks the server, whatever is kept.
    const kept = attempt === 0 ? keptProperty(id, DETAIL_FRESH_MS) : null;
    setLoad((shown) => (kept ? (shown.status === 'ready' ? shown : { status: 'ready', detail: kept.detail }) : { status: 'loading' }));
    openProperty(id, DETAIL_FRESH_MS).then(
      (detail) => {
        // The same as shown: nothing moves under the person's hands.
        if (current) setLoad((shown) => (shown.status === 'ready' && sameDetail(shown.detail, detail) ? shown : { status: 'ready', detail }));
      },
      (err: unknown) => {
        if (!current) return;
        const gone = err instanceof BackendError && err.code === 'notfound';
        // A read behind a kept copy that failed leaves the copy: the next open tries again.
        if (kept && !gone) return;
        setLoad({ status: 'failed', error: sentenceOf(err), gone });
      },
    );
    return () => {
      current = false;
    };
  }, [openProperty, keptProperty, id, attempt]);

  const posts = usePosts();
  const loaded = load.status === 'ready' ? load.detail : null;

  // ---- text pasted by hand (1.1.8) -------------------------------------------
  // When the app has no text to show (a Word file it can't read, no separator
  // from an older server, no document), the agent may paste the document's
  // text from Drive. It is cut and flagged as a document is, and only kept
  // on this screen: never saved, never sent anywhere.
  const [draft, setDraft] = useState('');
  const [pasted, setPasted] = useState<string | null>(null);
  const loadedWithheld = loaded !== null && !manager && !isUnseparated(loaded, manager) && isWithheld(loaded);
  // Incomplete (1.1.10): the directory found a problem that stops it being posted. Nothing is copied or
  // logged, and no text may be pasted in its place, until the listing is fixed.
  const problem = postingProblem(loaded ?? summary ?? {});
  const pasteable =
    loaded !== null && !problem && !isSold(loaded) && !isSold(summary) && (loadedWithheld || !loaded.publicText.trim());
  const detail = loaded !== null && pasteable && pasted !== null ? fromPasted(loaded, pasted) : loaded;
  const name = detail?.name ?? summary?.name ?? '';
  const known: Property | undefined = detail ?? summary;

  useEffect(() => {
    document.title = `${name || 'Property'} · APG Post-It`;
  }, [name]);

  // ---- what may be copied ----------------------------------------------------

  // Sold, by the listing checker: neither copied nor logged.
  const sold = isSold(detail) || isSold(summary);

  // A document nobody has separated is shown, to be checked before posting
  // (D15): to an intern only when the server says `unseparated`, to an admin
  // whenever it has text. Its flagged lines are marked and never copied, and
  // the checks run on what would be copied.
  const unseparated = detail !== null && isUnseparated(detail, manager);
  const flagged = unseparated ? flaggedLinesOf(detail) : NONE;
  const copyText = detail === null ? '' : unseparated ? copyTextFor(detail) : detail.publicText;

  // Otherwise an intern is never sent the text of a document nobody has
  // separated (D13): a folder with no document, or an older server. The server
  // says so with its `withheld` flag; when a reply has no flag, it is judged
  // here from `hasInternal`. Either way forViewer has already emptied the text.
  const withheld = detail !== null && !manager && !unseparated && isWithheld(detail);
  const noDocument = withheld && /\bno document\b/i.test(detail.issues);
  const checks: readonly CheckResult[] =
    detail && !withheld ? runChecks(unseparated ? { publicText: copyText, hasInternal: false, unseparated: true } : detail) : [];
  // A commission word the flags missed, on the line it is on, so it can be shown.
  const hitLine = unseparated ? commissionLine(detail.publicText, checks, flagged) : null;

  // "I checked it": once per listing, since the page is keyed by it.
  const [checked, setChecked] = useState(false);

  const mine = posts.data && name ? postsOf(posts.data, { id, name }) : [];
  // Your own posts, and (v19) anyone's latest from the listing's detail: the later of the two.
  const ownLast = posts.data && name ? lastPostedOn(posts.data, { id, name }) : undefined;
  const anyLast = detail?.lastPosted?.date;
  const lastAny = ownLast === undefined ? anyLast : anyLast === undefined || ownLast >= anyLast ? ownLast : anyLast;
  const cool: CooldownState | null = posts.data && name ? cooldown(lastAny, app.today(), { cooldownDays: RECENT_POST_DAYS }) : null;
  // Who, when someone else's post is the later one.
  const lastBy = lastAny !== undefined && lastAny === anyLast && lastAny !== ownLast ? detail?.lastPosted?.by || undefined : undefined;

  const gate = copyGate({
    detail,
    problem,
    copyText: copyText,
    sold,
    withheld,
    noDocument,
    unseparated,
    checked,
    hitLine,
    checks: checks,
    manager,
  });
  const canCopy = gate.kind === 'ready';

  // ---- actions ---------------------------------------------------------------

  const [copying, setCopying] = useState(false);
  // An optional last line asking for a viewing: words only, so nothing new goes into the post.
  const [withCta, setWithCta] = useState(false);
  const [copiedAt, setCopiedAt] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyRef = useRef<HTMLButtonElement>(null);

  const copy = async () => {
    if (!detail || !canCopy || copying) return;
    setCopying(true);
    setCopyError(null);
    try {
      // The public text and nothing else: never the internal section, never a flagged line.
      await app.platform.copyText(withCta ? withCallToAction(copyText, detail.onRequest === true) : copyText);
      setCopiedAt(manilaTime(app.now()));
      complete('copy-text');
      notify('Copied. Paste it into Facebook.');
    } catch (err) {
      setCopyError(sentenceOf(err));
    } finally {
      setCopying(false);
    }
  };

  // An admin fixing a document with no separator: the marker to paste where its public text ends (AID-176).
  const copySeparator = async () => {
    try {
      await app.platform.copyText(STANDARD_SEPARATOR);
      notify('Separator copied. Paste it on its own line where the public text ends.');
    } catch (err) {
      notify(sentenceOf(err), 'danger');
    }
  };

  const [savedFolder, rememberFolder] = useSavedFolder(id);
  const [saving, setSaving] = useState(false);
  // The step the save is on, as Rust reports it: shows a WebP being turned into a JPG.
  const [saveStep, setSaveStep] = useState<PhotoProgress | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photosRef = useRef<HTMLButtonElement>(null);
  const photos = detail?.photos ?? [];
  const [picking, setPicking] = useState(false);
  const [flyering, setFlyering] = useState(false);
  const flyerRef = useRef<HTMLButtonElement>(null);
  const mayFlyer = detail !== null && canCopy && app.platform.hasFileSystem && photos.length > 0;

  const download = async (chosen: readonly Photo[]) => {
    setPicking(false);
    if (!detail || saving || chosen.length === 0) return;
    setSaving(true);
    setSaveStep(null);
    setPhotoError(null);
    try {
      const saved = await app.platform.savePhotos(detail.name, chosen, setSaveStep);
      const first = saved[0];
      const folder = first ? folderOf(first.path) : null;
      if (folder) rememberFolder(folder);
      const where = folder ? ` to ${friendlyFolder(folder)}` : '';
      const missing = chosen.length - saved.length;
      const converted = convertedWords(saved.filter((s) => s.converted).length);
      if (missing > 0) {
        notify(`${saved.length} of ${count(chosen.length, 'photo', 'photos')} saved${where}. ${count(missing, 'photo', 'photos')} could not be downloaded.${converted}`, 'warn');
      } else {
        notify(`${count(saved.length, 'photo', 'photos')} saved${where}.${converted}`);
      }
    } catch (err) {
      setPhotoError(sentenceOf(err));
    } finally {
      setSaving(false);
      setSaveStep(null);
    }
  };

  // The photos clicked in the Photos card, in the order clicked (by request, 9 Dec): Copy puts
  // them on the clipboard one at a time, the next each press, since it holds one picture.
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [copiedPhotos, setCopiedPhotos] = useState<ReadonlySet<string>>(() => new Set());
  const [copyingPhoto, setCopyingPhoto] = useState(false);
  const pickedPhotos = picked.map((pid) => photos.find((p) => p.id === pid)).filter((p): p is Photo => p !== undefined);
  const nextPhoto = pickedPhotos.find((p) => !copiedPhotos.has(p.id)) ?? null;
  const togglePhoto = (pid: string) => {
    setPicked((before) => (before.includes(pid) ? before.filter((x) => x !== pid) : [...before, pid]));
    setCopiedPhotos((before) => {
      if (!before.has(pid)) return before;
      const next = new Set(before);
      next.delete(pid);
      return next;
    });
  };
  const copyPhotos = async () => {
    if (copyingPhoto || pickedPhotos.length === 0) return;
    const photo = nextPhoto ?? pickedPhotos[0]!;
    const label = `Photo ${photos.indexOf(photo) + 1}`;
    setCopyingPhoto(true);
    setPhotoError(null);
    try {
      await app.platform.copyPhoto(photo.url, label);
      setCopiedPhotos((before) => (nextPhoto ? new Set(before).add(photo.id) : new Set([photo.id])));
      const left = pickedPhotos.filter((p) => p.id !== photo.id && !copiedPhotos.has(p.id)).length;
      notify(left > 0 && nextPhoto ? `${label} copied. Paste it with Ctrl+V, then press Copy for the next.` : `${label} copied. Paste it with Ctrl+V.`);
    } catch (err) {
      setPhotoError(sentenceOf(err));
    } finally {
      setCopyingPhoto(false);
    }
  };
  // Just "Copy" (by request, 9 Dec): the badges on the photos show which is next.
  const copyLabel = copyingPhoto ? 'Copying…' : 'Copy';

  const openFolder = async () => {
    if (!savedFolder) return;
    setPhotoError(null);
    try {
      await app.platform.open(savedFolder);
    } catch (err) {
      setPhotoError(sentenceOf(err));
    }
  };

  // The pasted text, used or taken back to change: each starts the checks afresh.
  const usePasted = () => {
    if (!draft.trim()) return;
    setPasted(draft);
    setChecked(false);
    setCopiedAt(null);
  };
  const changePasted = () => {
    setPasted(null);
    setChecked(false);
  };

  const openInDrive = async () => {
    if (!detail?.folder) return;
    try {
      await app.platform.open(detail.folder);
    } catch (err) {
      notify(sentenceOf(err), 'danger');
    }
  };

  const linkRef = useRef<HTMLInputElement>(null);

  // Alt+C copies, Alt+P opens the photo picker (Enter there downloads them all), Alt+L goes to the post link:
  // the day's path without the mouse. Through the controls, so a blocked one stays blocked.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.code === SHORTCUTS.copy) copyRef.current?.click();
      else if (event.code === SHORTCUTS.photos) photosRef.current?.click();
      else if (event.code === SHORTCUTS.log) linkRef.current?.focus();
      else if (event.code === SHORTCUTS.flyer && flyerRef.current) flyerRef.current.click();
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const reasonId = useId();
  const checkId = useId();
  const textTitleId = useId();
  const photosTitleId = useId();

  // ---- the screen --------------------------------------------------------------

  if (load.status === 'failed') {
    return (
      <div className="page property">
        <BackLink to={backPaths[section]}>{backLabels[section]}</BackLink>
        <header className="page-header property__header">
          <h1 className="page-header__title" tabIndex={-1}>
            {name || 'This listing'}
          </h1>
        </header>
        <Notice
          tone="danger"
          live
          title={load.gone ? 'This listing is gone' : "This listing didn't open"}
          action={
            load.gone ? (
              <Button size="small" onClick={() => void app.refreshDirectory().then(() => navigate(paths.find))}>
                Refresh the list
              </Button>
            ) : (
              <Button size="small" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            )
          }
        >
          {load.error}
        </Notice>
      </div>
    );
  }

  if (postNow) {
    const postText = withCta && detail ? withCallToAction(copyText, detail.onRequest === true) : copyText;
    const cta =
      detail && !withheld && copyText.trim() !== '' ? (
        // As on the listing page: the box and its label on one line, the words it adds after them.
        <label className={`post-text__cta${withCta ? ' post-text__cta--on' : ''}`}>
          <input type="checkbox" checked={withCta} onChange={(e) => setWithCta(e.target.checked)} />
          <span className="post-text__cta-label">Add a closing line</span>
          <span className="post-text__cta-line">“{callToAction(copyText, detail.onRequest === true)}”</span>
        </label>
      ) : null;
    const copied = () => {
      setCopiedAt(manilaTime(app.now()));
      complete('copy-text');
    };
    return (
      <div className="page property post-now">
        <BackLink to={backPaths[section]}>{backLabels[section]}</BackLink>
        <header className="page-header property__header property__header--top">
          <div className="property__heading">
            <h1 className="page-header__title" tabIndex={-1}>
              {name || 'Opening…'}
            </h1>
            {known ? <Facts property={known} checker={summary} /> : null}
          </div>
          <CheckStrip
            checks={checks}
            waiting={detail === null ? <Waiting>Waiting for the document…</Waiting> : withheld ? 'Run once the document is separated.' : undefined}
          />
        </header>

        {sold ? (
          <Notice tone="danger" title="Sold" className="property__sold">
            Don’t post or log this listing.
          </Notice>
        ) : null}

        {gate.kind === 'waiting' ? (
          <Waiting>{gate.text}</Waiting>
        ) : gate.kind !== 'ready' ? (
          <Notice
            tone={gate.kind === 'confirm' ? 'warn' : 'danger'}
            title="Not ready to post"
            action={
              <Button size="small" onClick={() => navigate(paths.property(id), { state: location.state })}>
                Open the listing
              </Button>
            }
          >
            {gate.kind === 'confirm' ? 'This document has no separator. Check it on the listing first.' : gate.text}
          </Notice>
        ) : mayFlyer && detail ? (
          <PostNowFlyer detail={detail} text={copyText} postText={postText} onCopied={copied} extra={cta} />
        ) : detail ? (
          <section className="post-text post-text--ready post-now__text" aria-labelledby={textTitleId}>
            <div className="post-text__head">
              <div className="post-text__heading">
                <h2 id={textTitleId} className="section-title">
                  Posting text
                </h2>
                <p className="meta">{photos.length === 0 ? 'No photos, so no flyer.' : 'The flyer is made in the desktop app.'}</p>
              </div>
              <Button
                ref={copyRef}
                variant={copiedAt ? 'ghost' : 'primary'}
                className="post-text__copy"
                nudge={copiedAt === null}
                busy={copying}
                onClick={() => void copy()}
              >
                {copying ? 'Copying…' : 'Copy'}
              </Button>
            </div>
            {cta}
            <PostText
              detail={detail}
              withheld={withheld}
              noDocument={noDocument}
              blocked={false}
              copyable
              unseparated={unseparated}
              flagged={flagged}
              hitLine={hitLine?.index ?? null}
            />
          </section>
        ) : null}

        {copyError ? (
          <Notice tone="danger" live>
            {copyError}
          </Notice>
        ) : null}

        <LogStep ref={linkRef} property={known ?? null} blocked={sold || problem !== undefined} primary={copiedAt !== null} section={section} postNow />
      </div>
    );
  }

  const wholeDocument = detail !== null && !detail.hasInternal && manager && !unseparated;
  // The directory's "No separator line" is what the notice on the text already says.
  const issues = detail ? detail.issues.split(/\s+·\s+/).filter((i) => i.trim() !== '' && !(unseparated && /no separator/i.test(i))) : [];

  return (
    <div className="page property">
      <BackLink to={backPaths[section]}>{backLabels[section]}</BackLink>

      <header className="page-header property__header property__header--top">
        <div className="property__heading">
          <div className="property__name-row">
            <h1 className="page-header__title" tabIndex={-1}>
              {name || 'Opening…'}
            </h1>
            {issues.length > 0 && !withheld ? <Flags issues={issues} /> : null}
          </div>
          {known ? <Facts property={known} checker={summary} /> : null}
        </div>
        {id && name ? <HighlightControl propertyId={id} property={name} manager={manager} onRequest={Boolean(detail?.onRequest ?? summary?.onRequest)} /> : null}
        {/* Always the same three steps (by request, 9 Dec); quiet when the listing can't be posted. */}
        <Steps
          blocked={sold || problem !== undefined}
          steps={[
            { label: 'Copy the text', done: copiedAt !== null, go: () => copyRef.current?.focus() },
            ...(app.platform.hasFileSystem
              ? [{ label: 'Copy photos', done: copiedPhotos.size > 0 || Boolean(savedFolder), go: () => photosRef.current?.focus() }]
              : []),
            { label: 'Log the post', done: false, go: () => linkRef.current?.focus() },
          ]}
        />
      </header>

      {sold ? (
        <Notice tone="danger" title="Sold" className="property__sold">
          Don’t post or log this listing.
        </Notice>
      ) : null}

      <div className="two-pane">
        <div className="two-pane__main">
          {/* ---- the public text: the one bounded box ---- */}
          <section className={`post-text${canCopy ? ' post-text--ready' : ''}`} aria-labelledby={textTitleId} data-tour="listing-text">
            <div className="post-text__head">
              <div className="post-text__heading">
                <h2 id={textTitleId} className="section-title">
                  {wholeDocument ? 'Whole document' : 'Posting text'}
                </h2>
                {wholeDocument ? <p className="meta">Not separated: may hold owner and commission details.</p> : null}
              </div>
              <Button
                ref={copyRef}
                variant={copiedAt ? 'ghost' : 'primary'}
                size="small"
                className="post-text__copy"
                data-tour="listing-copy"
                disabled={!canCopy}
                nudge={copiedAt === null}
                busy={copying}
                aria-describedby={unseparated ? `${reasonId} ${checkId}` : reasonId}
                aria-keyshortcuts="Alt+C"
                title="Alt+C"
                onClick={() => void copy()}
              >
                {copying ? 'Copying…' : 'Copy'}
              </Button>
            </div>

            <div id={reasonId} className="post-text__status" role="status">
              {gate.kind === 'confirm' ? (
                <p className="post-text__confirm">
                  <Icon name="warn" size={18} />
                  <span>{gate.text}</span>
                </p>
              ) : gate.kind === 'waiting' ? (
                <Waiting>{gate.text}</Waiting>
              ) : gate.kind === 'blocked' ? (
                <p className="post-text__blocked">
                  <Icon name="fail" size={18} />
                  <span>{gate.text}</span>
                </p>
              ) : copiedAt ? (
                <p className="post-text__done">
                  <Icon name="pass" size={18} />
                  <span>Copied at {copiedAt}.</span>
                </p>
              ) : (
                <p className="post-text__ok">
                  <Icon name="pass" size={18} />
                  <span>{unseparated ? 'Ready to copy. Marked lines stay out.' : 'Ready to copy.'}</span>
                </p>
              )}
            </div>

            {copyError ? (
              <Notice tone="danger" live>
                {copyError}
              </Notice>
            ) : null}


            {pasteable && pasted !== null ? (
              <p className="post-text__pasted meta">
                <span>Pasted by you. Not saved.</span>
                <Button variant="link" onClick={changePasted}>
                  Change it
                </Button>
              </p>
            ) : null}

            {unseparated ? (
              <Notice
                tone="warn"
                id={checkId}
                className="post-text__check-notice"
                title="No separator. Check before posting."
                action={
                  <label className="post-text__check">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={gate.kind === 'blocked' && !checked}
                      onChange={(event) => setChecked(event.target.checked)}
                    />
                    I checked it
                  </label>
                }
              >
                Lines that may hold owner or commission details are marked and won’t be copied.
                {manager ? (
                  <>
                    {' Add a separator to fix it: '}
                    <Button variant="link" onClick={() => void copySeparator()}>
                      Copy separator
                    </Button>
                    , then paste it on its own line in the document, where the public text ends.
                  </>
                ) : null}
              </Notice>
            ) : null}

            <PostText
              detail={detail}
              withheld={withheld}
              noDocument={noDocument}
              blocked={gate.kind === 'blocked'}
              copyable={canCopy}
              unseparated={unseparated}
              flagged={flagged}
              hitLine={hitLine?.index ?? null}
            />

            {/* The closing line, under the text it ends (by request, 9 Dec): its words shown, so it says what it adds. */}
            {detail && !withheld && copyText.trim() !== '' ? (
              <label data-tour="listing-cta" className={`post-text__cta${withCta ? ' post-text__cta--on' : ''}`}>
                <input type="checkbox" checked={withCta} onChange={(e) => setWithCta(e.target.checked)} />
                <span className="post-text__cta-label">Add a closing line</span>
                <span className="post-text__cta-line">“{callToAction(copyText, detail.onRequest === true)}”</span>
              </label>
            ) : null}

            {pasteable && pasted === null ? (
              <PasteBox
                noDocument={noDocument}
                draft={draft}
                onDraft={setDraft}
                onUse={usePasted}
                onOpenDrive={detail?.folder ? () => void openInDrive() : null}
                onHelp={() => startTour('paste')}
                helpNew={!seen('paste')}
              />
            ) : null}

            {/* Always the last row (by request, 9 Dec): a quiet "None" when the document has no internal part. */}
            {detail?.hasInternal && detail.internalText !== undefined ? (
              <InternalSection detail={detail} />
            ) : (
              <div className="internal internal--none">
                <Icon name="warn" size={18} className="internal__icon" />
                <span className="internal__title">Internal notes</span>
                <span className="internal__note">{detail === null ? 'Opening…' : 'None'}</span>
              </div>
            )}
          </section>

          {/* ---- after posting ---- */}
          <LogStep
            ref={linkRef}
            property={known ?? null}
            blocked={sold || problem !== undefined}
            primary={copiedAt !== null}
            section={section}
          />

        </div>

        <aside className="two-pane__side" aria-label="Before you post">
          {/* ---- the checks, always open, so nothing under them moves (by request, 9 Dec) ---- */}
          <ChecksCard
            checks={checks}
            waiting={detail === null ? 'Waiting for the document…' : withheld ? 'Run once the document is separated.' : undefined}
          />

          {/* ---- photos: a look at them, and the way to save them ---- */}
          <Card
            data-tour="listing-photos"
            className="property-card photos"
            padding="tight"
            title={
              <>
                Photos<span className="photos__count tabular"> {detail === null ? '' : photos.length}</span>
              </>
            }
            actions={
              app.platform.hasFileSystem ? (
                <Button
                  ref={photosRef}
                  size="small"
                  busy={copyingPhoto}
                  disabled={detail === null || pickedPhotos.length === 0 || saving}
                  nudge={copiedAt !== null && pickedPhotos.length > 0 && copiedPhotos.size === 0}
                  aria-keyshortcuts="Alt+P"
                  title={pickedPhotos.length === 0 ? 'Click the photos to copy first' : 'Alt+P'}
                  onClick={() => void copyPhotos()}
                >
                  {copyLabel}
                </Button>
              ) : null
            }
          >
            {/* Always four slots (by request, 9 Dec): a listing with fewer photos, or none, keeps the
                same card, its empty slots shown as placeholders. */}
            <ul className="photos__grid" aria-label="Photos">
              {photos.slice(0, PHOTO_PEEK).map((photo, index) => {
                const more = index === PHOTO_PEEK - 1 && photos.length > PHOTO_PEEK ? photos.length - PHOTO_PEEK + 1 : 0;
                const order = picked.indexOf(photo.id);
                const on = order >= 0 && !more;
                return (
                  <li key={photo.id} className="photos__item">
                    {app.platform.hasFileSystem ? (
                      <button
                        type="button"
                        className={`photos__open photos__open--pick${on ? ' photos__open--on' : ''}`}
                        aria-label={more ? `${more} more photos` : `Photo ${index + 1}`}
                        aria-pressed={more ? undefined : on}
                        onClick={() => (more ? setPicking(true) : togglePhoto(photo.id))}
                      >
                        <Thumb photo={photo} label={String(index + 1)} />
                        {more ? <span className="photos__more tabular">+{more}</span> : null}
                        {on ? (
                          <span className="photos__badge tabular" aria-hidden="true">
                            {copiedPhotos.has(photo.id) ? <Icon name="check" size={14} /> : order + 1}
                          </span>
                        ) : null}
                      </button>
                    ) : (
                      <span className="photos__open photos__open--still">
                        <Thumb photo={photo} label={String(index + 1)} />
                      </span>
                    )}
                  </li>
                );
              })}
              {Array.from({ length: Math.max(0, PHOTO_PEEK - photos.length) }, (_, i) => (
                <li key={`empty-${i}`} className="photos__item" aria-hidden="true">
                  <span className={`photos__empty${detail === null ? ' photos__empty--loading' : ''}`} />
                </li>
              ))}
            </ul>
            {saving ? <SaveProgress step={saveStep} /> : null}
            {/* One short row of links under the photos (by request, 9 Dec). */}
            <p className="photos__links">
                {detail === null ? (
                  <span className="meta" role="status">Reading the folder…</span>
                ) : photos.length === 0 ? (
                  <span className="meta">No photos in the folder</span>
                ) : app.platform.hasFileSystem ? (
                  <Button variant="link" title="Save the photos to a folder" onClick={() => setPicking(true)}>
                    Save
                  </Button>
                ) : null}
                {savedFolder ? (
                  <Button variant="link" title={`Saved to ${friendlyFolder(savedFolder)}`} onClick={() => void openFolder()}>
                    Open folder
                  </Button>
                ) : null}
                {manager && detail?.folder ? (
                  <Button variant="link" onClick={() => void openInDrive()}>
                    Open in Drive
                  </Button>
                ) : null}
              </p>
            {!app.platform.hasFileSystem && detail !== null && photos.length > 0 ? (
              <p className="meta">Saving photos works in the desktop app only.</p>
            ) : null}
            {photoError ? (
              <Notice tone="danger" live>
                {photoError}
              </Notice>
            ) : null}
            {/* The flyer, made from these photos and the text: the card's last row (by request, 9 Dec).
                It shows once the text may be copied, so nothing above it moves. */}
            {app.platform.hasFileSystem ? (
              <div data-tour="listing-flyer" className={`flyer-offer${mayFlyer ? '' : ' flyer-offer--off'}`}>
                <button type="button" className="flyer-offer__peek" aria-hidden="true" tabIndex={-1} disabled={!mayFlyer} onClick={() => setFlyering(true)}>
                  {mayFlyer && detail ? <FlyerPreview detail={detail} text={copyText} width={36} /> : <span className="flyer-offer__blank" />}
                </button>
                <div className="flyer-offer__body">
                  <span className="flyer-offer__title">Flyer</span>
                  <span className="meta">
                    {mayFlyer ? 'From these photos' : detail === null ? 'Opening…' : photos.length === 0 ? 'Needs photos' : 'Once the text can be copied'}
                  </span>
                </div>
                <Button ref={flyerRef} variant="primary" size="small" disabled={!mayFlyer} aria-keyshortcuts="Alt+F" title="Alt+F" onClick={() => setFlyering(true)}>
                  Make a flyer
                </Button>
              </div>
            ) : null}
          </Card>

          <Card data-tour="listing-cooldown" className="property-card" title="Last posted" headingLevel={2} padding="tight">
            <CooldownLines
              posts={posts.data}
              loading={posts.loading}
              error={posts.error}
              cool={cool}
              by={lastBy}
              history={mine}
              manager={manager}
              today={app.today()}
              onRetry={posts.reload}
            />
          </Card>


        </aside>
      </div>

      {flyering && detail ? <FlyerDialog detail={detail} text={copyText} onClose={() => setFlyering(false)} /> : null}
      {picking && detail ? (
        <PhotoPicker
          property={detail.name}
          photos={photos}
          onDownload={(chosen) => void download(chosen)}
          onClose={() => setPicking(false)}
          onCopy={(photo, label) => app.platform.copyPhoto(photo.url, label)}
        />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ the header

/** "Sold" from the listing checker, whatever its case. */
function isSold(p: Property | null | undefined): boolean {
  return p?.availability === 'Sold';
}

/**
 * Category, city, size, sale or lease: what the listing is, at a glance. Each
 * only when known. The checker's fields come with the detail; the list's row
 * stands in while it loads, or for a server that does not send them yet.
 */
function Facts({ property, checker }: { readonly property: Property; readonly checker: Property | undefined }) {
  const size = (property.size ?? checker?.size ?? '').trim();
  const deal = (property.dealType ?? checker?.dealType ?? '').trim() || property.listingType;
  const facts = [
    (property.city ?? checker?.city ?? '').trim(),
    size && /^[\d.,\s]+$/.test(size) ? `${size} sqm` : size,
    folderName(deal),
  ].filter((f) => f !== '');
  return (
    <p className="meta-row property__facts">
      <span className="property__category">
        <CategoryDot kind={categoryKind(property.category)} />
        {categoryLabel(property.category)}
      </span>
      {facts.map((fact) => (
        <span key={fact} className="property__fact">
          {fact}
        </span>
      ))}
    </p>
  );
}

// ------------------------------------------------------------------ pieces

/** Whether Copy may be used now, and if not, the sentence that says why. */
type CopyGate =
  | { readonly kind: 'ready' }
  | { readonly kind: 'waiting'; readonly text: string }
  /** Nothing blocks, but nobody has separated the document: it waits for "I checked it" (D15). */
  | { readonly kind: 'confirm'; readonly text: string }
  | { readonly kind: 'blocked'; readonly cause: 'sold' | 'incomplete' | 'no-document' | 'withheld' | 'check' | 'empty'; readonly text: string };

/**
 * Every failed check blocks Copy; so do a sold listing, a withheld or missing
 * document, and an empty text. The cooldown doesn't (1.1.6): a listing posted
 * inside it is shown as posted recently, and may be posted again.
 */
function copyGate(input: {
  detail: PropertyDetail | null;
  /** What makes the listing incomplete (1.1.10), if anything. */
  problem: PostingProblem | undefined;
  /** What Copy would copy: the public text, less any flagged lines. */
  copyText: string;
  sold: boolean;
  withheld: boolean;
  noDocument: boolean;
  unseparated: boolean;
  checked: boolean;
  hitLine: CommissionLine | null;
  checks: readonly CheckResult[];
  manager: boolean;
}): CopyGate {
  const { detail, withheld, noDocument, checks, manager } = input;
  if (input.sold) return { kind: 'blocked', cause: 'sold', text: 'Copy is blocked: this listing is sold.' };
  if (input.problem) {
    return { kind: 'blocked', cause: 'incomplete', text: `Can't be posted until ${PROBLEM_FIX[input.problem]}.` };
  }
  if (!detail) return { kind: 'waiting', text: 'Reading the document…' };
  if (noDocument) {
    return { kind: 'blocked', cause: 'no-document', text: 'Copy is blocked: this listing has no posting document yet.' };
  }
  if (withheld) {
    return { kind: 'blocked', cause: 'withheld', text: 'Copy is blocked: paste the document’s text below first.' };
  }
  const failed = checks.filter((c) => c.status === 'fail');
  const first = failed[0];
  if (first) {
    const more = failed.length > 1 ? ` ${failed.length - 1} more ${failed.length === 2 ? 'check' : 'checks'} failed too.` : '';
    return { kind: 'blocked', cause: 'check', text: `Copy is blocked: ${failReason(first, manager, input.hitLine)}${more}` };
  }
  if (!input.copyText.trim()) {
    const why = input.unseparated
      ? 'every line is marked, so nothing is left to copy.'
      : detail.hasInternal
        ? 'there is no public text above the separator.'
        : 'the document is empty.';
    return { kind: 'blocked', cause: 'empty', text: `Copy is blocked: ${why}` };
  }
  if (input.unseparated && !input.checked) return { kind: 'confirm', text: 'Select “I checked it” to copy.' };
  return { kind: 'ready' };
}

/**
 * Copy from the list's row (by request, 9 Dec): the same rules as the listing's own Copy, with no
 * "I checked it" (that needs the page) and no rephrase or closing line. Ready gives the text to
 * copy; otherwise the sentence that says why, worded for the list.
 */
export function quickCopy(
  detail: PropertyDetail,
  summary: Property | undefined,
  manager: boolean,
): { readonly kind: 'ready'; readonly text: string } | { readonly kind: 'blocked'; readonly text: string } {
  const problem = postingProblem(detail);
  const sold = isSold(detail) || isSold(summary);
  const unseparated = isUnseparated(detail, manager);
  const flagged = unseparated ? flaggedLinesOf(detail) : NONE;
  const copyText = unseparated ? copyTextFor(detail) : detail.publicText;
  const withheld = !manager && !unseparated && isWithheld(detail);
  const noDocument = withheld && /no document/i.test(detail.issues);
  const checks: readonly CheckResult[] = withheld
    ? []
    : runChecks(unseparated ? { publicText: copyText, hasInternal: false, unseparated: true } : detail);
  const hitLine = unseparated ? commissionLine(detail.publicText, checks, flagged) : null;
  const gate = copyGate({ detail, problem, copyText, sold, withheld, noDocument, unseparated, checked: false, hitLine, checks, manager });
  if (gate.kind === 'ready') return { kind: 'ready', text: copyText };
  if (gate.kind === 'confirm') return { kind: 'blocked', text: 'Nobody has separated this document yet. Open the listing to check it first.' };
  if (gate.kind === 'blocked' && gate.cause === 'withheld') return { kind: 'blocked', text: 'Open the listing and paste the document’s text there first.' };
  return { kind: 'blocked', text: gate.text };
}

/**
 * Withheld when the server says so OR no separator was found. Either is enough:
 * a server flag of false never unlocks text nobody has separated. Asked only
 * of a document that is not shown to be checked (isUnseparated).
 */
function isWithheld(detail: PropertyDetail): boolean {
  return detail.withheld === true || !detail.hasInternal;
}

/**
 * Shown whole, to be checked (D15): nobody has separated it and it has text.
 * An intern only on a v7 server's word (`unseparated`, not `withheld`), so an
 * older server's reply is still withheld; an admin is sent it whole either way.
 */
function isUnseparated(detail: PropertyDetail, manager: boolean): boolean {
  if (detail.hasInternal || !detail.publicText.trim()) return false;
  return manager || (detail.unseparated === true && detail.withheld !== true);
}

/**
 * The listing with text pasted by hand in place of its document's (1.1.8). Cut
 * where the server would cut it; with no separator it is an unseparated
 * document, its owner lines flagged by the app and never copied (D15). The
 * internal section, if any came, is dropped: none of the server's text is kept.
 */
function fromPasted(detail: PropertyDetail, raw: string): PropertyDetail {
  const { internalText: _internal, ...rest } = detail;
  // A virtual office post is all for posting (D35): kept whole, nothing cut or flagged.
  const cut = detail.onRequest ? { publicText: wholePasted(raw), separated: true } : cutPasted(raw);
  return {
    ...rest,
    publicText: withoutDriveLinks(cut.publicText).text,
    hasInternal: cut.separated,
    unseparated: !cut.separated,
    withheld: false,
    flaggedLines: [],
    cutAt: '',
  };
}

/** Where the agent pastes a document's text the app couldn't show (1.1.8). */
function PasteBox({
  noDocument,
  draft,
  onDraft,
  onUse,
  onOpenDrive,
  onHelp,
  helpNew,
}: {
  readonly noDocument: boolean;
  readonly draft: string;
  readonly onDraft: (text: string) => void;
  readonly onUse: () => void;
  /** Opens the listing's folder in Drive; null when there is no folder. */
  readonly onOpenDrive: (() => void) | null;
  /** Starts the walkthrough of this box. */
  readonly onHelp: () => void;
  /** Not taken yet: Show me how glows, and is the one thing that does. */
  readonly helpNew: boolean;
}) {
  const boxId = useId();
  const ready = draft.trim() !== '';
  return (
    <div className="post-text__paste">
      <div className="post-text__paste-head">
        <label htmlFor={boxId} className="post-text__paste-label">
          {noDocument ? 'Write or paste the post' : 'Paste the document’s text'}
        </label>
        <Button size="small" icon={<Icon name="help" size={16} />} nudge={helpNew && !ready} onClick={onHelp}>
          Show me how
        </Button>
      </div>
      <textarea
        id={boxId}
        data-tour="paste-box"
        className="post-text__paste-box"
        rows={7}
        value={draft}
        spellCheck={false}
        placeholder="Paste everything. Owner and commission lines are marked and left out."
        onChange={(event) => onDraft(event.target.value)}
      />
      <div className="post-text__paste-foot">
        <p className="meta">Not saved: it stays on this screen.</p>
        {onOpenDrive ? (
          <Button data-tour="paste-drive" size="small" variant={ready ? 'ghost' : 'primary'} nudge={!ready && !helpNew} onClick={onOpenDrive}>
            Open in Drive
          </Button>
        ) : null}
        <Button data-tour="paste-use" size="small" variant="primary" disabled={!ready} nudge={ready} onClick={onUse}>
          Use this text
        </Button>
      </div>
    </div>
  );
}

const NONE: ReadonlySet<number> = new Set();

/** A commission word left in the copy, and the line of the text it is on. */
interface CommissionLine {
  /** 0-based, in the text as shown. */
  readonly index: number;
  readonly quoted: string;
}

function commissionLine(text: string, checks: readonly CheckResult[], flagged: ReadonlySet<number>): CommissionLine | null {
  const check = checks.find((c) => c.name === 'No commission wording' && c.status === 'fail');
  const quoted = check ? /"([^"]+)"/.exec(check.detail)?.[1] : undefined;
  if (!quoted) return null;
  const index = linesOf(text).findIndex((line, i) => !flagged.has(i) && line.includes(quoted));
  return index === -1 ? null : { index, quoted };
}

function failReason(check: CheckResult, manager: boolean, hit: CommissionLine | null = null): string {
  if (check.name === 'No commission wording') {
    const quoted = /"([^"]+)"/.exec(check.detail)?.[1];
    const what = quoted ? `“${quoted}”` : 'commission wording';
    if (hit) {
      return manager
        ? `line ${hit.index + 1} mentions “${hit.quoted}”. Move it below a separator in the document.`
        : `line ${hit.index + 1} mentions “${hit.quoted}”. Ask your admin to remove it from the document.`;
    }
    return manager
      ? `the public text mentions ${what}. Move it below the separator in the document.`
      : `the public text mentions ${what}. Ask your admin to remove it from the document.`;
  }
  if (check.name === 'Internal section hidden') {
    return "the document has no separator yet. Add one above the owner's details.";
  }
  return `${check.name.toLowerCase()}: ${check.detail}.`;
}

function PostText({
  detail,
  withheld,
  noDocument,
  blocked,
  copyable,
  unseparated,
  flagged,
  hitLine,
}: {
  readonly detail: PropertyDetail | null;
  readonly withheld: boolean;
  readonly noDocument: boolean;
  /** Something stops Copy outright: the text is shown as blocked. */
  readonly blocked: boolean;
  /** Copy may be used now. Until then, copying by hand is refused too. */
  readonly copyable: boolean;
  readonly unseparated: boolean;
  readonly flagged: ReadonlySet<number>;
  /** A line with commission wording on it, marked as what blocks. */
  readonly hitLine: number | null;
}) {
  if (detail === null) {
    return (
      <div className="post-text__body post-text__body--loading" aria-hidden="true">
        <span className="post-text__line" />
        <span className="post-text__line" />
        <span className="post-text__line post-text__line--short" />
      </div>
    );
  }

  if (withheld) {
    // None of the text: not hidden, absent (D13).
    return noDocument ? (
      <Notice tone="warn" title="There's no posting document yet" className="post-text__withheld">
        Write the post below, or tell your admin.
      </Notice>
    ) : (
      <Notice tone="warn" title="There's nothing safe to show yet" className="post-text__withheld">
        Open the document in Drive, copy its text, and paste it below.
      </Notice>
    );
  }

  if (!detail.publicText.trim()) {
    return (
      <p className="post-text__empty meta">
        {detail.hasInternal ? 'The document has nothing above its separator.' : 'The document is empty.'}
      </p>
    );
  }

  // Text that may not be copied yet can't be copied by hand either: the safe action is the only one offered.
  const refuse = (event: ClipboardEvent) => {
    if (!copyable) event.preventDefault();
  };
  const state = blocked ? ' post-text__body--blocked' : unseparated && !copyable ? ' post-text__body--check' : '';
  return (
    <>
      <div
        className={`post-text__body${state}`}
        onCopy={refuse}
        onCut={refuse}
        tabIndex={0}
        role="document"
        aria-label={blocked ? 'Public text, blocked from copying' : unseparated ? 'Whole document, marked lines not copied' : 'Public text'}
      >
        {unseparated
          ? linesOf(detail.publicText).map((line, i) =>
              flagged.has(i) ? (
                <span key={i} className="post-text__row post-text__row--flag" data-note="Not copied">
                  <span className="post-text__sr">Not copied: </span>
                  {line}
                </span>
              ) : (
                <span key={i} className={`post-text__row${i === hitLine ? ' post-text__row--hit' : ''}`}>
                  {i === hitLine ? <span className="post-text__sr">Blocks Copy: </span> : null}
                  {line}
                </span>
              ),
            )
          : detail.publicText}
      </div>
      {detail.live ? null : <p className="meta post-text__source">From the directory’s last rebuild: the document didn’t open.</p>}
    </>
  );
}

/**
 * The part that is never posted, folded away under a warning, and where the cut
 * was made. Everyone may read it (D1); nobody can select or copy it.
 */
/**
 * The job in order, beside the title (by request, 9 Dec): copy the text, save the photos, log the post.
 * A step done is ticked; the next one is gold. Each takes you to its control.
 */
function Steps({
  steps,
  blocked = false,
}: {
  readonly steps: readonly { readonly label: string; readonly done: boolean; readonly go: () => void }[];
  /** The listing can't be posted: the steps show, but none is next and none is pressed. */
  readonly blocked?: boolean;
}) {
  const next = blocked ? -1 : steps.findIndex((s) => !s.done);
  return (
    <ol className={`property-steps${blocked ? ' property-steps--blocked' : ''}`} aria-label="Steps">
      {steps.map((step, index) => (
        <li key={step.label} className="property-steps__item">
          <button
            type="button"
            className={`property-steps__step${step.done ? ' property-steps__step--done' : ''}${index === next ? ' property-steps__step--next' : ''}`}
            aria-current={index === next ? 'step' : undefined}
            disabled={blocked}
            onClick={step.go}
          >
            <span className="property-steps__mark tabular" aria-hidden="true">
              {step.done ? <Icon name="check" size={14} /> : index + 1}
            </span>
            <span>{step.label}</span>
            {step.done ? <span className="visually-hidden">, done</span> : null}
          </button>
        </li>
      ))}
    </ol>
  );
}

const CHECK_ICON: Record<CheckResult['status'], 'pass' | 'warn' | 'fail'> = { pass: 'pass', warn: 'warn', fail: 'fail' };
const CHECK_WORD: Record<CheckResult['status'], string> = { pass: 'passed', warn: 'look again', fail: 'failed' };

/** The widths of the placeholder rows in Checks, so they read as lines of text. */
const CHECK_PLACEHOLDERS = [64, 48, 56, 44] as const;

/**
 * The pre-post checks as a card in the side pane, always open (by request, 9 Dec): one phrase each, its name
 * when it passed and what's wrong when not, and how many passed at the top. Any fail blocks Copy.
 */

function ChecksCard({ checks, note, waiting }: { readonly checks: readonly CheckResult[]; readonly note?: string | undefined; readonly waiting?: string | undefined }) {
  const passed = checks.filter((c) => c.status === 'pass').length;
  const worst = checks.some((c) => c.status === 'fail') ? 'fail' : checks.some((c) => c.status === 'warn') ? 'warn' : 'pass';
  return (
    <Card
      data-tour="listing-checks"
      className="property-card property-checks"
      padding="tight"
      title="Checks"
      actions={
        waiting === undefined && checks.length > 0 ? (
          <span className={`property-checks__count property-checks__count--${worst} tabular`}>
            {passed} of {checks.length} passed{note ? ` · ${note}` : ''}
          </span>
        ) : waiting !== undefined ? (
          <span className="property-checks__count meta" role="status">
            {waiting.endsWith('…') ? 'Checking…' : 'Not run yet'}
          </span>
        ) : null
      }
    >
      {/* While there's nothing to check yet, four placeholder rows (by request, 9 Dec): the card keeps its size. */}
      {waiting !== undefined ? (
        <ul className="property-checks__list" aria-label={waiting}>
          {CHECK_PLACEHOLDERS.map((width) => (
            <li key={width} className="property-checks__item property-checks__item--empty" aria-hidden="true">
              <span className="property-checks__dot" />
              <span className={`property-checks__bar${waiting.endsWith('…') ? ' property-checks__bar--loading' : ''}`} style={{ inlineSize: `${width}%` }} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="property-checks__list" aria-label="Pre-post checks">
          {checks.map((check, index) => (
            <li key={`${index}-${check.name}`} className={`property-checks__item property-checks__item--${check.status}`}>
              <Icon name={CHECK_ICON[check.status]} size={18} className="property-checks__icon" />
              <span>
                {check.status === 'pass' || !check.detail ? check.name : check.detail}
                <span className="visually-hidden">: {CHECK_WORD[check.status]}.</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The directory's flags: an alert icon by the name, the list on hover or focus (by request, 9 Dec). */
function Flags({ issues }: { readonly issues: readonly string[] }) {
  const tipId = useId();
  return (
    <span className="property-flags" tabIndex={0} aria-label={`Flagged: ${issues.join(', ')}`} aria-describedby={tipId}>
      <Icon name="warn" size={20} />
      <span className="property-flags__tip" id={tipId} role="tooltip">
        <span className="property-flags__card">
          {issues.map((issue) => (
            <span key={issue}>{issue}</span>
          ))}
        </span>
      </span>
    </span>
  );
}

/**
 * The internal section: one quiet row; its text shows on hover or focus, above the row,
 * so nothing on the page moves (by request, 9 Dec). Never selectable, never copied.
 */
function InternalSection({ detail }: { readonly detail: PropertyDetail }) {
  const popId = useId();
  return (
    <div className="internal" tabIndex={0} aria-describedby={popId} onCopy={(e) => e.preventDefault()}>
      <Icon name="warn" size={18} className="internal__icon" />
      <span className="internal__title">Internal notes</span>
      <span className="internal__note">Hover to read</span>
      <div className="internal__pop" id={popId} role="tooltip">
        <div className="internal__card internal__text">{detail.internalText || 'Nothing after the cut.'}</div>
      </div>
    </div>
  );
}

/** The big answer, first thing in the side pane: may this listing be posted now? */
/** Rows in Last posted: the newest posts, always this many, placeholders filling the rest. */
const HISTORY_ROWS = 2;

function CooldownLines({
  posts,
  loading,
  error,
  cool,
  by,
  history,
  manager,
  today,
  onRetry,
}: {
  readonly posts: readonly PostLogEntry[] | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly cool: CooldownState | null;
  /** Who posted it last, when it wasn't you. */
  readonly by?: string | undefined;
  readonly history: readonly PostLogEntry[];
  readonly manager: boolean;
  readonly today: string;
  readonly onRetry: () => void;
}) {
  if (posts === null) {
    if (loading) return <Waiting>Checking when it was last posted…</Waiting>;
    return (
      <Notice
        tone="warn"
        action={
          <Button size="small" onClick={onRetry}>
            Try again
          </Button>
        }
      >
        {error ?? 'The posts did not load.'}
      </Notice>
    );
  }

  const last = cool?.lastPosted;
  return (
    <div className="cooldown">
      {last ? (
        <p className="cooldown__line">
          <Icon name="pass" size={18} className="cooldown__ok" />
          <span>
            Last posted {dayMonth(last)}{by ? ` by ${by}` : ''}, {daysAgo(daysBetween(last, today))}.
          </span>
        </p>
      ) : (
        <p className="cooldown__line">
          <Icon name="pass" size={18} className="cooldown__ok" />
          <span>{manager ? 'Never posted.' : "You haven't posted it before."}</span>
        </p>
      )}

      {/* Always two rows (by request, 9 Dec): the newest two, or placeholders when there are fewer. */}
      <ul className="cooldown__history" aria-label={manager ? 'Posts of this listing' : 'Your posts of this listing'}>
        {history.slice(0, HISTORY_ROWS).map((p, i) => (
          <li key={`${p.date}-${p.time}-${i}`} className="cooldown__post">
            <span className="tabular">{shortDate(p.date)}</span>
            <span className="cooldown__who">
              {manager ? `${firstName(p.postedBy)} · ` : ''}
              {p.fbAccount || 'No account'}
            </span>
            {p.status === 'Pending' ? <Pill tone="warn">Pending</Pill> : <Pill tone="ok">Posted</Pill>}
          </li>
        ))}
        {Array.from({ length: Math.max(0, HISTORY_ROWS - history.length) }, (_, i) => (
          <li key={`empty-${i}`} className="cooldown__post cooldown__post--empty" aria-hidden="true">
            <span className="tabular">–</span>
            <span className="cooldown__who">{i === 0 && history.length === 0 ? (manager ? 'No posts yet' : 'None of yours yet') : ''}</span>
            <span />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** This listing's posts, newest first: by folder id where both have one, else by name, as the cooldown matches them. */
function postsOf(posts: readonly PostLogEntry[], property: { readonly id: string; readonly name: string }): PostLogEntry[] {
  const key = normalize(property.name);
  return posts
    .map((post, index) => ({ post, index }))
    .filter(({ post }) =>
      property.id !== '' && post.propertyId !== '' ? post.propertyId === property.id : normalize(post.title) === key,
    )
    .sort((a, b) => b.post.date.localeCompare(a.post.date) || b.post.time.localeCompare(a.post.time) || b.index - a.index)
    .map(({ post }) => post);
}

/**
 * While photos download: how far it has got, and, while a WebP is being turned
 * into a JPG, a line of its own in the accent colour so the wait is explained.
 */
function SaveProgress({ step }: { readonly step: PhotoProgress | null }) {
  const converting = step?.step === 'converting';
  return (
    <p className={`photos__progress${converting ? ' photos__progress--converting' : ''}`} role="status">
      <Spinner size="small" />
      <span>{saveStepWords(step)}</span>
    </p>
  );
}

export function saveStepWords(step: PhotoProgress | null): string {
  if (!step) return 'Downloading photos…';
  if (step.step === 'converting') {
    return `Converting photo ${step.done + 1} of ${step.total} from WebP to JPG… The file on Drive is not changed.`;
  }
  return `Downloading… ${step.done + 1} of ${step.total} done.`;
}

/** Added to the "saved" message when some were WebP. */
export function convertedWords(converted: number): string {
  if (converted === 0) return '';
  return ` ${converted === 1 ? '1 WebP photo was' : `${converted} WebP photos were`} saved as JPG; the files on Drive are not changed.`;
}
