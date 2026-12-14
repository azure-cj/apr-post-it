import { forwardRef, useId, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackendError } from '@/core/backend';
import { postLinkProblem } from '@/core/links';
import { keepsForRetry } from '@/core/outbox';
import { DAILY_CAP, postsOn } from '@/core/goal';
import { currentQueue } from '@/core/queues';
import { canManage, type PostStatus, type Property } from '@/core/types';
import { Button, Notice, TextInput } from '../../components';
import {
  paths,
  sentenceOf,
  useApp,
  useAssignments,
  useDirectoryList,
  useNotify,
  usePosts,
  useUser,
  type FromList,
  type NavKey,
} from '../../state';
import { useOnboarding } from '../../onboarding';
import { longDate } from './format';
import { idOf, isRowFor, nextToPost, propertyFinder, queueItems, type QueueItem } from './queueItems';
import './LogStep.css';

const FROM_QUEUE: FromList = { section: 'queue' };

type Outcome =
  | { readonly kind: 'cooldown'; readonly message: string; readonly nextAllowed: string }
  | { readonly kind: 'error'; readonly message: string };

/**
 * After posting: the FB account, the post's link, and whether it is live or
 * waiting for the group admin. Both status buttons wait for a valid link.
 * Saved, it opens the next listing in the queue.
 */
export const LogStep = forwardRef<HTMLInputElement, {
  readonly property: Pick<Property, 'id' | 'name' | 'category'> | null;
  /** Logging is off (a sold listing): the sentence is shown elsewhere. */
  readonly blocked: boolean;
  /** This step holds the screen's one gold button (once the text is copied). */
  readonly primary: boolean;
  readonly section: NavKey;
  /** On Post now (1.1.10): the next listing opens as Post now too. */
  readonly postNow?: boolean;
  /** Saved from somewhere that should stay put (a Properties row): called instead of moving on. */
  readonly onSaved?: (() => void) | undefined;
}>(function LogStep({ property, blocked, primary, section, postNow = false, onSaved }, linkRef) {
  const app = useApp();
  const user = useUser();
  const notify = useNotify();
  const navigate = useNavigate();
  const posts = usePosts();
  const queue = useAssignments();
  const list = useDirectoryList();
  const titleId = useId();
  const selectId = useId();
  const formId = useId();

  const accounts = user.fbAccounts;
  // The account you used last is usually the one you are using now.
  const lastUsed = useMemo(() => {
    const mine = (posts.data ?? []).filter((p) => p.postedBy === user.name && p.fbAccount.trim());
    return mine.at(-1)?.fbAccount.trim() ?? '';
  }, [posts.data, user.name]);

  const [typedAccount, setTypedAccount] = useState<string | null>(null);
  const account = typedAccount ?? (accounts.length > 0 ? (accounts.includes(lastUsed) ? lastUsed : accounts[0]!) : lastUsed);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [postLink, setPostLink] = useState('');
  const [saving, setSaving] = useState<PostStatus | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  // The daily cap (1.1.10): past it, a word of warning; the post is still logged.
  const today = app.today();
  const postedToday = useMemo(() => postsOn(posts.data ?? [], user.name, today).length, [posts.data, user.name, today]);
  const atCap = !canManage(user) && postedToday >= DAILY_CAP;

  const link = postLink.trim();
  const linkProblem = link ? postLinkProblem(link) : null;
  const ready = !blocked && property !== null && link !== '' && linkProblem === null;

  /**
   * The next listing to post, as My queue's Next up picks it: in your queue now
   * (the one running, else the next to start; its rows carry its start, v14),
   * not posted yet by its row or by your posts while it runs, still in the
   * property list, in the admin's order, and not this one nor a row this post
   * completes. An admin's own queue too (D31), when they came from it.
   */
  const nextUp = (): { id: string } | null => {
    if (!property || (canManage(user) && section !== 'queue')) return null;
    const rows = queue.data ?? [];
    const period = currentQueue(user.name, rows, app.today());
    if (!period) return null;
    const items = queueItems(user.name, period, rows, posts.data ?? [], propertyFinder(app.directory, list));
    // This listing: a row this post completes (as the server and My queue match them), or
    // one that opens it (a row whose id the list no longer has, found by its name).
    const isThis = ({ assignment, property: found }: QueueItem) =>
      isRowFor(assignment, property.id, property.name) || found?.id === property.id;
    const next = nextToPost(items.filter((i) => !isThis(i)), list !== null);
    return next ? { id: idOf(next) } : null;
  };

  const { complete } = useOnboarding();
  const save = async (status: PostStatus) => {
    if (!ready || !property || saving) return;
    const chosen = account.trim();
    if (!chosen) {
      setAccountError('Type the FB account you posted from.');
      return;
    }
    const next = nextUp();
    setSaving(status);
    setOutcome(null);
    const input = {
      propertyId: property.id,
      propertyName: property.name,
      fbAccount: chosen,
      postLink: link,
      status,
      // A fallback: the server takes the Property type from the Directory.
      type: property.category,
    };
    const moveOn = () => {
      if (onSaved) return onSaved();
      if (next) navigate(postNow ? paths.postNow(next.id) : paths.property(next.id), { state: FROM_QUEUE });
      else navigate(section === 'queue' || !canManage(user) ? paths.queue : paths.find);
    };
    try {
      await app.tracker.logPost(input);
      complete('log-post');
      notify(status === 'Posted' ? `Saved as posted: ${property.name}.` : `Saved as pending: ${property.name}.`);
      moveOn();
    } catch (err) {
      if (keepsForRetry(err)) {
        // It's on Facebook already: never lost. Kept on this PC and sent when the web app answers.
        await app.outbox.keep(input, user.name, err);
        complete('log-post');
        notify(`Kept on this PC: ${property.name}. It's saved when the connection is back.`, 'warn');
        moveOn();
        return;
      }
      if (err instanceof BackendError && err.code === 'cooldown') {
        // The server's own sentence: it holds the lock and the dates.
        setOutcome({ kind: 'cooldown', message: err.message, nextAllowed: err.nextAllowed });
      } else if (err instanceof BackendError && err.code === 'forbidden' && accounts.length === 0) {
        setAccountError(err.message);
      } else {
        setOutcome({ kind: 'error', message: sentenceOf(err) });
      }
      setSaving(null);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save('Posted');
  };

  return (
    <section className="log-step" aria-labelledby={titleId} data-tour="listing-log">
      {/* The title with its two buttons on the right, like the posting text above it (by request, 9 Dec). */}
      <div className="log-step__head">
        <h2 id={titleId} className="section-title">
          Log the post
        </h2>
        <div className="log-step__actions">
          <Button size="small" disabled={!ready} busy={saving === 'Pending'} onClick={() => void save('Pending')}>
            {saving === 'Pending' ? 'Saving…' : 'Pending approval'}
          </Button>
          <Button type="submit" form={formId} size="small" variant={primary ? 'primary' : 'ghost'} disabled={!ready} nudge={ready} busy={saving === 'Posted'}>
            {saving === 'Posted' ? 'Saving…' : 'Posted'}
          </Button>
        </div>
      </div>

      {outcome?.kind === 'cooldown' ? (
        <Notice tone="danger" live title="Not saved: still in its cooldown">
          <p>{outcome.message}</p>
          {outcome.nextAllowed ? (
            <p className="log-step__next">
              Next allowed: <strong>{longDate(outcome.nextAllowed)}</strong>
            </p>
          ) : null}
        </Notice>
      ) : outcome?.kind === 'error' ? (
        <Notice tone="danger" live title="Not saved">
          {outcome.message}
        </Notice>
      ) : atCap ? (
        <Notice tone="warn" title="Today's cap reached">
          You&rsquo;ve posted {postedToday} today, and the daily cap is {DAILY_CAP}. Post more only if your admin asks.
        </Notice>
      ) : null}

      <form id={formId} className="log-step__form" onSubmit={submit} noValidate aria-busy={saving !== null || undefined}>
        <fieldset className="log-step__fields" disabled={blocked || property === null}>
          {accounts.length > 0 ? (
            <div className="field">
              <label className="field__label" htmlFor={selectId}>
                FB account
              </label>
              <div className="field__control log-step__select">
                <select
                  id={selectId}
                  className="field__input"
                  value={account}
                  onChange={(event) => setTypedAccount(event.target.value)}
                >
                  {accounts.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="m6 9.5 6 6 6-6" />
                </svg>
              </div>
            </div>
          ) : (
            <TextInput
              label="FB account"
              value={account}
              autoComplete="off"
              spellCheck={false}
              readOnly={saving !== null}
              error={accountError ?? undefined}
              onChange={(event) => {
                setTypedAccount(event.target.value);
                if (accountError) setAccountError(null);
              }}
            />
          )}

          <TextInput
            ref={linkRef}
            label="Post link"
            type="url"
            inputMode="url"
            placeholder="https://www.facebook.com/…"
            autoComplete="off"
            spellCheck={false}
            value={postLink}
            readOnly={saving !== null}
            error={linkProblem ?? undefined}
            aria-keyshortcuts="Alt+L"
            onChange={(event) => setPostLink(event.target.value)}
          />
        </fieldset>

      </form>
    </section>
  );
});
