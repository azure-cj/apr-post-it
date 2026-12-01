import { useEffect, useId, useRef, useState, type ClipboardEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { BackendError } from '@/core/backend';
import { runChecks } from '@/core/checks';
import { cooldown, lastPostedOn } from '@/core/cooldown';
import { normalize } from '@/core/matcher';
import { copyTextFor, cutPasted, flaggedLinesOf, wholePasted, withoutDriveLinks, linesOf, STANDARD_SEPARATOR } from '@/core/posting-text';
import { callToAction, withCallToAction } from '@/core/flyer';
import { rewordProblem } from '@/core/reword';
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
import { PhotoPicker, Thumb } from './PhotoPicker';
import { FlyerDialog } from './flyer/FlyerDialog';
import { FlyerPreview } from './flyer/FlyerPreview';
import { CheckStrip } from './CheckStrip';
import { PhotoViewer } from './PhotoViewer';
import { BackLink, Key, Waiting } from './shared';
import './PropertyScreen.css';

/** Claude's reword of the public text (AID-129). `from` is the text it reworded. */
type RewordState =
  | { readonly status: 'idle' }
  | { readonly status: 'asking' }
  | { readonly status: 'failed'; readonly error: string }
  | { readonly status: 'ready'; readonly from: string; readonly text: string };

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
  'virtual-office': 'Virtual office',
  settings: 'Settings',
};

const backPaths: Record<NavKey, string> = {
  queue: paths.queue,
  find: paths.find,
  tracker: paths.tracker,
  assign: paths.assign,
  interns: paths.interns,
  records: paths.records,
  'virtual-office': paths.virtualOffice,
  settings: paths.settings,
};

/** Alt+key shortcuts, by KeyboardEvent.code so they hold whatever the keyboard layout. */
const SHORTCUTS = { copy: 'KeyC', photos: 'KeyP', log: 'KeyL', flyer: 'KeyF' } as const;

/**
 * One listing, the whole job on one screen: its public text with Copy, the
 * pre-post checks (any failure blocks Copy), the photos, when it was last posted, and
 * the log step under the text. Keyed by the listing, so opening the next one
 * starts clean.
 */
export function PropertyScreen() {
  const { id = '' } = useParams();
  return <PropertyPage key={id} id={id} />;
}

function PropertyPage({ id }: { readonly id: string }) {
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

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { openProperty } = app;
  useEffect(() => {
    let current = true;
    setLoad({ status: 'loading' });
    openProperty(id).then(
      (detail) => {
        if (current) setLoad({ status: 'ready', detail });
      },
      (err: unknown) => {
        if (current) {
          setLoad({ status: 'failed', error: sentenceOf(err), gone: err instanceof BackendError && err.code === 'notfound' });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [openProperty, id, attempt]);

  const posts = usePosts();
  const loaded = load.status === 'ready' ? load.detail : null;

  // ---- text pasted by hand (1.1.8) -------------------------------------------
  // When the app has no text to show (a Word file it can't read, no separator
  // from an older server, no document), the agent may paste the document's
  // text from Drive. It is cut and flagged as a document is, and only kept
  // on this screen: never saved, never sent anywhere but a reword.
  const [draft, setDraft] = useState('');
  const [pasted, setPasted] = useState<string | null>(null);
  const loadedWithheld = loaded !== null && !manager && !isUnseparated(loaded, manager) && isWithheld(loaded);
  const pasteable = loaded !== null && !isSold(loaded) && !isSold(summary) && (loadedWithheld || !loaded.publicText.trim());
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

  // ---- a reword from Claude (AID-129) ---------------------------------------
  // Offered for a separated document whose public text passes every check: only
  // what Copy would copy is sent, never the internal section. The reword gets
  // the same checks, and one whose numbers differ from the original's can't be
  // chosen. Copy takes whichever the person chooses. Pasted text with no
  // separator only once it is ticked as checked, and without its marked lines.
  const [reword, setReword] = useState<RewordState>({ status: 'idle' });
  const [chooseReword, setChooseReword] = useState(false);
  const mayReword =
    app.usesAccounts &&
    detail !== null &&
    ((detail.hasInternal && !unseparated) || (pasted !== null && unseparated && checked)) &&
    !withheld &&
    !sold &&
    copyText.trim() !== '' &&
    checks.every((c) => c.status !== 'fail');
  // A reword of text that has since changed (the document re-read) is dropped.
  const rewordText = reword.status === 'ready' && reword.from === copyText ? reword.text : null;
  const rewordChecks: readonly CheckResult[] = rewordText === null ? [] : runChecks({ publicText: rewordText, hasInternal: true });
  const rewordBlocked = rewordText === null ? null : rewordProblem(copyText, rewordText, rewordChecks);
  const usingReword = mayReword && chooseReword && rewordText !== null && rewordBlocked === null;
  const chosenText = usingReword ? rewordText : copyText;
  const chosenChecks = usingReword ? rewordChecks : checks;

  const mine = posts.data && name ? postsOf(posts.data, { id, name }) : [];
  // Your own posts, and (v19) anyone's latest from the listing's detail: the later of the two.
  const ownLast = posts.data && name ? lastPostedOn(posts.data, { id, name }) : undefined;
  const anyLast = detail?.lastPosted?.date;
  const lastAny = ownLast === undefined ? anyLast : anyLast === undefined || ownLast >= anyLast ? ownLast : anyLast;
  const cool: CooldownState | null = posts.data && name ? cooldown(lastAny, app.today(), app.settings) : null;
  // Who, when someone else's post is the later one.
  const lastBy = lastAny !== undefined && lastAny === anyLast && lastAny !== ownLast ? detail?.lastPosted?.by || undefined : undefined;

  const gate = copyGate({
    detail,
    copyText: chosenText,
    sold,
    withheld,
    noDocument,
    unseparated,
    checked,
    hitLine,
    checks: chosenChecks,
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
      // The public text, or its checked reword, and nothing else: never the internal section, never a flagged line.
      await app.platform.copyText(withCta ? withCallToAction(chosenText, detail.onRequest === true) : chosenText);
      setCopiedAt(manilaTime(app.now()));
      complete('copy-text');
      notify(usingReword ? 'Copied the reword. Paste it into Facebook.' : 'Copied. Paste it into Facebook.');
    } catch (err) {
      setCopyError(sentenceOf(err));
    } finally {
      setCopying(false);
    }
  };

  const askReword = async () => {
    if (!mayReword || reword.status === 'asking') return;
    const from = copyText;
    setReword({ status: 'asking' });
    try {
      const text = await app.reword(from);
      setReword({ status: 'ready', from, text });
      setChooseReword(false);
      setCopiedAt(null);
    } catch (err) {
      setReword({ status: 'failed', error: sentenceOf(err) });
    }
  };

  const choose = (useIt: boolean) => {
    setChooseReword(useIt);
    setCopiedAt(null);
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
  const [viewing, setViewing] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [flyering, setFlyering] = useState(false);
  const flyerRef = useRef<HTMLButtonElement>(null);
  const flyerTitleId = useId();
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

  const openFolder = async () => {
    if (!savedFolder) return;
    setPhotoError(null);
    try {
      await app.platform.open(savedFolder);
    } catch (err) {
      setPhotoError(sentenceOf(err));
    }
  };

  // The pasted text, used or taken back to change: each starts the checks and any reword afresh.
  const usePasted = () => {
    if (!draft.trim()) return;
    setPasted(draft);
    setChecked(false);
    setReword({ status: 'idle' });
    setChooseReword(false);
    setCopiedAt(null);
  };
  const changePasted = () => {
    setPasted(null);
    setChecked(false);
    setReword({ status: 'idle' });
    setChooseReword(false);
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
  const choiceName = useId();
  const rewordWhyId = useId();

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

  const wholeDocument = detail !== null && !detail.hasInternal && manager && !unseparated;
  // The directory's "No separator line" is what the notice on the text already says.
  const issues = detail ? detail.issues.split(/\s+·\s+/).filter((i) => i.trim() !== '' && !(unseparated && /no separator/i.test(i))) : [];

  return (
    <div className="page property">
      <BackLink to={backPaths[section]}>{backLabels[section]}</BackLink>

      <header className="page-header property__header property__header--top">
        <div className="property__heading">
          <h1 className="page-header__title" tabIndex={-1}>
            {name || 'Opening…'}
          </h1>
          {known ? <Facts property={known} checker={summary} /> : null}
        </div>
        {id && name ? <HighlightControl propertyId={id} property={name} manager={manager} onRequest={Boolean(detail?.onRequest ?? summary?.onRequest)} /> : null}
      </header>

      <CheckStrip
        checks={chosenChecks}
        note={usingReword ? 'On the reword' : undefined}
        waiting={detail === null ? <Waiting>Waiting for the document…</Waiting> : withheld ? 'Run once the document is separated.' : undefined}
      />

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
              {mayReword ? (
                <Button
                  className="post-text__reword"
                  data-tour="listing-reword"
                  busy={reword.status === 'asking'}
                  onClick={() => void askReword()}
                >
                  {reword.status === 'asking' ? 'Rewording…' : rewordText !== null ? 'Reword again' : 'Reword'}
                </Button>
              ) : null}
              <Button
                ref={copyRef}
                variant={copiedAt ? 'ghost' : 'primary'}
                className="post-text__copy"
                data-tour="listing-copy"
                disabled={!canCopy}
                nudge={copiedAt === null}
                busy={copying}
                aria-describedby={unseparated ? `${reasonId} ${checkId}` : reasonId}
                aria-keyshortcuts="Alt+C"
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
                  <span>Copied at {copiedAt}. Paste it into Facebook.</span>
                </p>
              ) : (
                <p className="post-text__ok">
                  <Icon name="pass" size={18} />
                  <span>{unseparated ? 'Ready to copy. Marked lines stay out.' : 'Ready to copy. Every check passed.'}</span>
                </p>
              )}
            </div>

            {copyError ? (
              <Notice tone="danger" live>
                {copyError}
              </Notice>
            ) : null}

            {detail && !withheld && copyText.trim() !== '' ? (
              <label data-tour="listing-cta" className="post-text__cta meta">
                <input type="checkbox" checked={withCta} onChange={(e) => setWithCta(e.target.checked)} />
                <span>
                  End with a call to action <small>“{callToAction(chosenText, detail.onRequest === true)}”</small>
                </span>
              </label>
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

            {mayReword && reword.status === 'failed' ? (
              <Notice tone="warn" live title="No reword">
                {reword.error}
              </Notice>
            ) : null}

            {mayReword && rewordText !== null ? (
              <div className="post-text__compare">
                <fieldset className="post-text__choices">
                  <legend className="post-text__sr">Which text Copy takes</legend>
                  <div className={`post-text__option${usingReword ? '' : ' post-text__option--chosen'}`}>
                    <label className="post-text__choice">
                      <input type="radio" name={choiceName} checked={!usingReword} onChange={() => choose(false)} />
                      Original
                    </label>
                    <PostText
                      detail={detail}
                      withheld={withheld}
                      noDocument={noDocument}
                      blocked={gate.kind === 'blocked'}
                      copyable={canCopy && !usingReword}
                      unseparated={unseparated}
                      flagged={flagged}
                      hitLine={hitLine?.index ?? null}
                    />
                  </div>
                  <div className={`post-text__option${usingReword ? ' post-text__option--chosen' : ''}`}>
                    <label className="post-text__choice">
                      <input
                        type="radio"
                        name={choiceName}
                        checked={usingReword}
                        disabled={rewordBlocked !== null}
                        aria-describedby={rewordBlocked !== null ? rewordWhyId : undefined}
                        onChange={() => choose(true)}
                      />
                      Reword <span className="meta">by Claude</span>
                    </label>
                    <RewordText text={rewordText} copyable={canCopy && usingReword} blocked={rewordBlocked !== null} />
                    {rewordBlocked !== null ? (
                      <p id={rewordWhyId} className="post-text__reword-blocked">
                        <Icon name="fail" size={18} />
                        <span>Can’t be posted. {rewordBlocked} Post the original, or reword again.</span>
                      </p>
                    ) : null}
                  </div>
                </fieldset>
              </div>
            ) : (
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
            )}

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
          </section>

          {detail?.hasInternal && detail.internalText !== undefined ? <InternalSection detail={detail} /> : null}

          {/* ---- after posting ---- */}
          <LogStep
            ref={linkRef}
            property={known ?? null}
            blocked={sold}
            primary={copiedAt !== null}
            section={section}
          />

          <p className="keys meta">
            <Key>Alt</Key>+<Key>C</Key> copy · <Key>Alt</Key>+<Key>P</Key> save photos · <Key>Alt</Key>+<Key>L</Key> post link{mayFlyer ? <> · <Key>Alt</Key>+<Key>F</Key> flyer</> : null}
          </p>
        </div>

        <aside className="two-pane__side" aria-label="Before you post">
          <Verdict gate={gate} cool={cool} manager={manager} />

          {/* ---- the flyer, first: the picture that leads the post ---- */}
          {mayFlyer && detail ? (
            <section data-tour="listing-flyer" className="flyer-offer" aria-labelledby={flyerTitleId}>
              <FlyerPreview detail={detail} text={copyText} />
              <div className="flyer-offer__body">
                <h2 id={flyerTitleId} className="section-title">
                  Flyer <span className="flyer-offer__new">New</span>
                </h2>
                <p className="meta">The main facts and your choice of photos as pictures to post first, with a map if you like. Optional.</p>
                <Button ref={flyerRef} size="small" aria-keyshortcuts="Alt+F" onClick={() => setFlyering(true)}>
                  Make a flyer
                </Button>
              </div>
            </section>
          ) : null}

          {/* ---- photos ---- */}
          <section className="photos" aria-labelledby={photosTitleId} data-tour="listing-photos">
            <div className="photos__head">
              <h2 id={photosTitleId} className="section-title">
                Photos{photos.length > 0 ? <span className="photos__count tabular"> {photos.length}</span> : null}
              </h2>
              <div className="photos__actions">
                {app.platform.hasFileSystem ? (
                  <Button
                    ref={photosRef}
                    size="small"
                    busy={saving}
                    disabled={detail === null || photos.length === 0}
                    nudge={copiedAt !== null && !savedFolder}
                    aria-keyshortcuts="Alt+P"
                    onClick={() => setPicking(true)}
                  >
                    {saving ? 'Downloading…' : savedFolder ? 'Download again' : 'Download photos'}
                  </Button>
                ) : null}
                {savedFolder ? (
                  <Button size="small" onClick={() => void openFolder()}>
                    Open folder
                  </Button>
                ) : null}
                {manager && detail?.folder ? (
                  <Button size="small" variant="quiet" onClick={() => void openInDrive()}>
                    Open in Drive
                  </Button>
                ) : null}
              </div>
            </div>
            {saving ? <SaveProgress step={saveStep} /> : null}
            {savedFolder ? <p className="meta">Saved to {friendlyFolder(savedFolder)}</p> : null}
            {!app.platform.hasFileSystem && detail !== null && photos.length > 0 ? (
              <p className="meta">Saving photos works in the desktop app only.</p>
            ) : null}
            {photoError ? (
              <Notice tone="danger" live>
                {photoError}
              </Notice>
            ) : null}
            {detail === null ? (
              <Waiting>Reading the folder…</Waiting>
            ) : photos.length === 0 ? (
              <p className="meta">No photos in the folder.</p>
            ) : (
              <ul className="photos__grid">
                {photos.map((photo, i) => (
                  <li key={photo.id} className="photos__item">
                    <button type="button" className="photos__open" aria-label={`Photo ${i + 1} of ${photos.length}, view large`} onClick={() => setViewing(i)}>
                      <Thumb photo={photo} label={`Photo ${i + 1}`} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Card data-tour="listing-cooldown" title="Cooldown" headingLevel={2} padding="tight">
            <CooldownLines
              posts={posts.data}
              loading={posts.loading}
              error={posts.error}
              cool={cool}
              by={lastBy}
              history={mine}
              manager={manager}
              today={app.today()}
              cooldownDays={app.settings.cooldownDays}
              onRetry={posts.reload}
            />
          </Card>

          {issues.length > 0 && !withheld ? (
            <Notice tone="warn" title="Flagged by the directory">
              <ul className="issues">
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </Notice>
          ) : null}
        </aside>
      </div>

      {viewing !== null ? (
        <PhotoViewer photos={photos} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />
      ) : null}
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
  | { readonly kind: 'blocked'; readonly cause: 'sold' | 'no-document' | 'withheld' | 'check' | 'empty'; readonly text: string };

/**
 * Every failed check blocks Copy; so do a sold listing, a withheld or missing
 * document, and an empty text. The cooldown doesn't (1.1.6): a listing posted
 * inside it is shown as posted recently, and may be posted again.
 */
function copyGate(input: {
  detail: PropertyDetail | null;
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
  if (input.unseparated && !input.checked) return { kind: 'confirm', text: 'Tick “I checked it” to copy.' };
  return { kind: 'ready' };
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
/** Claude's reword, beside the original. Like it, not copied by hand until Copy may take it. */
function RewordText({ text, copyable, blocked }: { readonly text: string; readonly copyable: boolean; readonly blocked: boolean }) {
  const refuse = (event: ClipboardEvent) => {
    if (!copyable) event.preventDefault();
  };
  return (
    <div
      className={`post-text__body post-text__body--reword${blocked ? ' post-text__body--blocked' : ''}`}
      onCopy={refuse}
      onCut={refuse}
      tabIndex={0}
      role="document"
      aria-label={blocked ? 'Reword, blocked from copying' : 'Reword'}
    >
      {text}
    </div>
  );
}

function InternalSection({ detail }: { readonly detail: PropertyDetail }) {
  return (
    <details className="internal" onCopy={(e) => e.preventDefault()}>
      <summary className="internal__summary">
        <Icon name="warn" className="internal__icon" />
        <span className="internal__label">
          <span className="internal__title">Internal section: never posted, never copied</span>
          <span className="meta">For you to read. Never in a post or a copy.</span>
        </span>
        <span className="internal__toggle" aria-hidden="true">
          <span className="internal__show">Show</span>
          <span className="internal__hide">Hide</span>
        </span>
      </summary>
      <div className="internal__body">
        <p className="meta">
          Cut at <span className="internal__cut">{detail.cutAt || 'no marker'}</span>
        </p>
        <div className="internal__text">{detail.internalText ?? ''}</div>
      </div>
    </details>
  );
}

/** The big answer, first thing in the side pane: may this listing be posted now? */
function Verdict({
  gate,
  cool,
  manager,
}: {
  readonly gate: CopyGate;
  readonly cool: CooldownState | null;
  readonly manager: boolean;
}) {
  const [tone, word, line] = ((): readonly ['ok' | 'warn' | 'danger' | 'neutral', string, string] => {
    if (gate.kind === 'ready' && cool?.blocked && cool.daysAgo !== undefined) {
      return ['warn', 'Posted recently', `Last posted ${daysAgo(cool.daysAgo)}. You can still post it.`];
    }
    if (gate.kind === 'ready') return ['ok', 'Ready to post', 'Copy, post, then log the link.'];
    if (gate.kind === 'waiting') return ['neutral', 'Checking…', gate.text];
    if (gate.kind === 'confirm') return ['warn', 'Check before posting', 'The document has no separator.'];
    switch (gate.cause) {
      case 'sold':
        return ['danger', 'Sold', 'Not to be posted.'];
      case 'no-document':
        return ['warn', 'No document', 'Write the post, or tell your admin.'];
      case 'withheld':
        return ['warn', 'No text yet', 'Paste it from the document.'];
      case 'empty':
        return ['danger', 'Nothing to post', 'The document has no public text.'];
      case 'check':
        return ['danger', 'Copy is blocked', manager ? 'Fix the document. See the failed check.' : 'Ask your admin to fix the document.'];
    }
  })();
  return (
    <div data-tour="listing-verdict" className={`verdict verdict--${tone}`}>
      <p className="verdict__word">{word}</p>
      <p className="verdict__line">{line}</p>
    </div>
  );
}

function CooldownLines({
  posts,
  loading,
  error,
  cool,
  by,
  history,
  manager,
  today,
  cooldownDays,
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
  readonly cooldownDays: number;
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
      {cool?.blocked && last ? (
        <Notice tone="warn" title="Posted recently">
          Last posted {dayMonth(last)}{by ? ` by ${by}` : ''}, {daysAgo(daysBetween(last, today))}, inside the {cooldownDays}-day cooldown. You can still post it.
        </Notice>
      ) : last ? (
        <p className="cooldown__line">
          <Icon name="pass" size={18} className="cooldown__ok" />
          <span>
            Last posted {dayMonth(last)}{by ? ` by ${by}` : ''}, {daysAgo(daysBetween(last, today))}. Outside the {cooldownDays}-day cooldown.
          </span>
        </p>
      ) : (
        <p className="cooldown__line">
          <Icon name="pass" size={18} className="cooldown__ok" />
          <span>{manager ? 'Never posted.' : "You haven't posted it before."}</span>
        </p>
      )}

      {history.length > 0 ? (
        <ul className="cooldown__history" aria-label={manager ? 'Posts of this listing' : 'Your posts of this listing'}>
          {history.slice(0, 4).map((p, i) => (
            <li key={`${p.date}-${p.time}-${i}`} className="cooldown__post">
              <span className="tabular">{shortDate(p.date)}</span>
              <span className="cooldown__who">
                {manager ? `${firstName(p.postedBy)} · ` : ''}
                {p.fbAccount || 'No account'}
              </span>
              {p.status === 'Pending' ? <Pill tone="warn">Pending</Pill> : <Pill tone="ok">Posted</Pill>}
            </li>
          ))}
        </ul>
      ) : null}

      {!manager ? <p className="meta">Your posts only. The server checks everyone's.</p> : null}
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
