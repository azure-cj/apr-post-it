/**
 * The transport. Every byte between Post-It and Google goes through `call`:
 * one POST to the Apps Script web app (server/Code.gs), whose reply
 * is always `{ ok: true, ... }` or `{ ok: false, error, message? }`.
 *
 * Ported from PostIt.Core/Infrastructure/Google/ScriptClient.cs. Three rules
 * come with it:
 *
 * - The key travels in the BODY. Never a header — Apps Script answers with a
 *   302 to script.googleusercontent.com and headers are dropped across that
 *   hop — and never the address, which ends up in logs.
 * - Nothing leaves this file as an HTTP code or a stack trace. Every refusal,
 *   and every way a call can fail, becomes a BackendError (a UserFacingError)
 *   whose message is a sentence a person can act on.
 * - Missing settings are reported before any request is made.
 *
 * I/O comes in as parameters, so this runs in the app, in tests, and later in
 * a Cloud Function.
 */

import { isDate } from './dates';
import { UserFacingError } from './types';
import { isWeekKey, weekOf } from './week';

/** What Code.gs answers to. Anything else it refuses as an "unknown action". */
export type Action =
  | 'ping'
  | 'properties'
  | 'property'
  | 'posts'
  | 'assignments'
  | 'team'
  | 'logPost'
  | 'addLink'
  | 'saveQueue'
  | 'setStatus'
  | 'addPerson'
  | 'setActive'
  | 'updatePerson'
  | 'newKey'
  | 'saveQueues'
  | 'indexCheck'
  | 'setRules'
  | 'rebuildDirectory'
  | 'directoryStatus'
  | 'spotChecks'
  | 'saveSpotCheck'
  | 'refusedPosts'
  | 'handleRefused'
  | 'highlights'
  | 'setHighlight'
  | 'locationRing';

/** Where the web app is, and who is asking. Blank, null or missing means "not set". */
export interface BackendConfig {
  /** The deployment's /exec link. */
  readonly url?: string | null | undefined;
  /** This person's key from the Team tab. It is their identity (DECISIONS D2). */
  readonly key?: string | null | undefined;
  /**
   * v10: a Firebase account's sign-in token, sent instead of the key. The web
   * app asks Google whose it is and finds them by the Team tab's Email.
   */
  readonly idToken?: string | null | undefined;
  /** With idToken: the account it is for. Tokens renew every hour; the account stays who is asking. */
  readonly who?: string | null | undefined;
}

export interface BackendDeps {
  /**
   * One POST of `body`, as JSON, to `url`. Resolves with the reply — parsed
   * JSON, the raw text, or the fetch Response itself, any is fine — and
   * rejects when nothing came back. An error carrying a numeric `status` is
   * read as an HTTP failure. Platform.post fits.
   */
  readonly post: (url: string, body: unknown) => Promise<unknown>;
  /** Read before every call, so a link or key from a new sign-in applies at once. */
  readonly getConfig: () => BackendConfig | Promise<BackendConfig>;
  /** Stop waiting after this long. Default 60 s: a cold start plus Code.gs's 20 s lock wait. */
  readonly timeoutMs?: number;
}

/** Fields sent alongside `action` and `key`. Undefined values are left out. */
export type Payload = Readonly<Record<string, unknown>>;

/** A reply as it came off the wire: `ok` is true, everything else unchecked. */
export type Reply = Readonly<Record<string, unknown>>;

export interface Backend {
  /**
   * Sends one request and resolves with the reply when the server said ok.
   * Rejects with a BackendError — always a UserFacingError — otherwise. The
   * reply is unchecked JSON: read its fields with asText / asList / asRecord.
   */
  call<T extends object = Reply>(action: Action, payload?: Payload): Promise<T>;

  /** True once a link and a key are both set. Makes no request. */
  isConfigured(): Promise<boolean>;

  /**
   * Who is asking, as an opaque value — never the key itself. It changes
   * whenever this backend has seen the link or key change since, even if it
   * has changed back: two equal values mean every call in between was made as
   * the same person. So a cache of what one person may see can be kept for
   * them alone. Blank when not configured.
   */
  identity(): Promise<string>;
}

/** Which way a call failed, for a screen that wants more than the sentence. */
export type BackendErrorCode =
  // Before any request.
  | 'not-configured'
  | 'bad-url'
  // On the way.
  | 'unreachable'
  | 'timeout'
  | 'http'
  // What came back.
  | 'sign-in-page'
  | 'old-deployment'
  | 'needs-authorization'
  | 'google-page'
  | 'empty'
  | 'unexpected'
  // What the server refused.
  | 'unauthorized'
  | 'forbidden'
  | 'cooldown'
  | 'busy'
  | 'notfound'
  | 'outdated'
  | 'incomplete'
  | 'link-required'
  | 'bad-link'
  // logPost and addLink: someone else logged that post, or the link isn't a post's.
  | 'link-taken'
  | 'not-a-post'
  | 'bad-profile-link'
  | 'bad-status'
  | 'duplicate'
  | 'self'
  | 'unknown-person'
  | 'bad-intern'
  | 'bad-queues'
  | 'bad-date'
  // saveQueue(s), v6: the week must be a Monday.
  | 'bad-week'
  // saveQueue(s), v14: the start and due dates, and one queue at a time.
  | 'bad-period'
  | 'overlap'
  | 'bad-role'
  | 'bad-active'
  | 'bad-accounts'
  | 'name-required'
  | 'bad-rules'
  // saveQueue(s): a listing is held by an intern until it is posted.
  | 'held'
  // rebuildDirectory: BuildDirectory.gs is not in the Apps Script project.
  | 'no-builder'
  // The listing checker's index (indexCheck): not a failure of ours, nothing to fix here.
  | 'checker-off'
  | 'checker-unavailable'
  | 'server';

/** One queue item the server refused because an intern holds it (`error:'held'`). */
export interface HeldItem {
  /** As the request named it. */
  readonly propertyName: string;
  /** Its folder id; blank when unknown. */
  readonly propertyId: string;
  /** Who holds it, as the Team tab spells the name. */
  readonly heldBy: string;
  /** The Date of the queue row that holds it, yyyy-MM-dd: a week key, or an older row's day. */
  readonly date: string;
  /** v6: the week of the queue that holds it, as its Monday. '' when the server sent neither. */
  readonly week: string;
}

/** A failed call. The message is the sentence to show; `code` says which way it failed. */
export class BackendError extends UserFacingError {
  readonly code: BackendErrorCode;
  readonly action: Action;
  /** For a cooldown refusal, the server's own dates (yyyy-MM-dd). Blank otherwise. */
  readonly lastPosted: string;
  readonly nextAllowed: string;
  /** v18: for a retry refused for the cooldown, who posted the listing last ('' when not said). */
  readonly lastPostedBy: string;
  /** v18: the server wrote the refused retry down for the admin (the Refused posts tab). */
  readonly reported: boolean;
  /** For a `held` refusal, every item refused, in request order. Empty otherwise. */
  readonly held: readonly HeldItem[];

  constructor(
    code: BackendErrorCode,
    action: Action,
    message: string,
    extra: {
      readonly cause?: unknown;
      readonly lastPosted?: string;
      readonly nextAllowed?: string;
      readonly lastPostedBy?: string;
      readonly reported?: boolean;
      readonly held?: readonly HeldItem[];
    } = {},
  ) {
    super(message, extra.cause);
    this.code = code;
    this.action = action;
    this.lastPosted = extra.lastPosted ?? '';
    this.nextAllowed = extra.nextAllowed ?? '';
    this.lastPostedBy = extra.lastPostedBy ?? '';
    this.reported = extra.reported ?? false;
    this.held = extra.held ?? [];
  }
}

/** A `held` reply's list, read leniently: entries without a listing or a holder are dropped. */
function readHeld(value: unknown): HeldItem[] {
  const out: HeldItem[] = [];
  for (const entry of asList(value) ?? []) {
    const row = asRecord(entry);
    if (!row) continue;
    const date = asText(row['date']).trim();
    const sent = asText(row['week']).trim();
    const item: HeldItem = {
      propertyName: asText(row['propertyName']).trim(),
      propertyId: asText(row['propertyId']).trim(),
      heldBy: asText(row['heldBy']).trim(),
      date,
      // A server before v6 sends no week: the date's.
      week: isWeekKey(sent) ? sent : isDate(date) ? weekOf(date) : '',
    };
    if ((item.propertyName || item.propertyId) && item.heldBy) out.push(item);
  }
  return out;
}

// ------------------------------------------------------------------ reading replies

/** A reply field as text: strings as they are, numbers and booleans spelled out, anything else blank. */
export function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return '';
}

/** A reply field that should be a list, or null when it is not one. */
export function asList(value: unknown): readonly unknown[] | null {
  return Array.isArray(value) ? value : null;
}

/** A reply field that should be an object, or null when it is not one. */
export function asRecord(value: unknown): Reply | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Reply) : null;
}

/** For an ok reply missing what it should carry: the web app and the app disagree. */
export function unreadableReply(action: Action, cause?: unknown): BackendError {
  return new BackendError(
    'unexpected',
    action,
    `Google sent ${WHAT[action]} in a form Post-It could not read. ` +
      'The web app may be out of date: ask your admin to check it.',
    { cause },
  );
}

// ------------------------------------------------------------------ the client

const DEFAULT_TIMEOUT_MS = 60_000;

/** Completes "Google could not …" and "… and could not …". */
const DOING: Readonly<Record<Action, string>> = {
  ping: 'sign you in',
  properties: 'load the property list',
  property: 'open that property',
  posts: 'load the posts',
  assignments: 'load the queues',
  team: 'load the team',
  logPost: 'log the post',
  addLink: 'add the link',
  saveQueue: 'save the queue',
  setStatus: 'update the queue',
  addPerson: 'add that person',
  setActive: 'change who is active',
  updatePerson: 'save that person',
  newKey: 'make a new key',
  saveQueues: 'save the queues',
  indexCheck: 'compare the directory with the checker',
  setRules: 'save the rules',
  rebuildDirectory: 'start rebuilding the directory',
  directoryStatus: 'check the directory rebuild',
  spotChecks: 'load the spot checks',
  saveSpotCheck: 'save the spot check',
  refusedPosts: 'load the refused posts',
  handleRefused: 'mark it handled',
  highlights: 'load the highlighted listings',
  setHighlight: 'save the highlight',
  locationRing: 'make the location map',
};

/** Completes "Google sent … in a form Post-It could not read". */
const WHAT: Readonly<Record<Action, string>> = {
  ping: 'your sign-in details',
  properties: 'the property list',
  property: 'that property',
  posts: 'the posts',
  assignments: 'the queues',
  team: 'the team',
  logPost: 'its answer',
  addLink: 'its answer',
  saveQueue: 'its answer',
  setStatus: 'its answer',
  addPerson: 'the new person',
  setActive: 'that person',
  updatePerson: 'that person',
  newKey: 'the new key',
  saveQueues: 'its answer',
  indexCheck: 'the comparison',
  setRules: 'the rules',
  rebuildDirectory: 'its answer',
  directoryStatus: 'the rebuild\'s progress',
  spotChecks: 'the spot checks',
  saveSpotCheck: 'its answer',
  refusedPosts: 'the refused posts',
  handleRefused: 'its answer',
  highlights: 'the highlighted listings',
  setHighlight: 'its answer',
  locationRing: 'the location map',
};

/** Calls that change the sheet. When one times out it may still have gone through. */
const WRITES: ReadonlySet<Action> = new Set<Action>([
  'logPost',
  'addLink',
  'saveQueue',
  'setStatus',
  'addPerson',
  'setActive',
  'updatePerson',
  'newKey',
  'saveQueues',
  'setRules',
  'rebuildDirectory',
  'saveSpotCheck',
  'handleRefused',
  'setHighlight',
]);

const TIMED_OUT = Symbol('timed out');

export function createBackend(deps: BackendDeps): Backend {
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  // Every read of the settings is noted, so identity() can tell "the same
  // person throughout" from "someone else, then back again".
  let lastSeen: string | null = null;
  let changes = 0;

  /** The link and key, trimmed — blank when not set — and their fingerprint. */
  async function readConfig(action: Action): Promise<{ url: string; key: string; idToken: string; seen: string }> {
    let config: BackendConfig;
    try {
      config = await deps.getConfig();
    } catch (err) {
      if (err instanceof UserFacingError) throw err;
      throw new BackendError(
        'not-configured',
        action,
        'Post-It could not read its web app link and key on this computer. ' +
          'Restart Post-It, and sign in again if that does not help.',
        { cause: err },
      );
    }
    const url = (config.url ?? '').trim();
    const key = (config.key ?? '').trim();
    const idToken = (config.idToken ?? '').trim();
    // A signed-in account is the same person however often its token renews.
    const credential = idToken ? `account:${(config.who ?? '').trim()}` : key;
    const seen = url && (key || idToken) ? fingerprint(`${url}\n${credential}`) : '';
    if (seen !== lastSeen) {
      lastSeen = seen;
      changes++;
    }
    return { url, key, idToken, seen };
  }

  /** The link and key, or a sentence saying which is missing — before anything is sent. */
  async function settings(action: Action): Promise<{ url: string; key: string; idToken: string }> {
    const { url, key, idToken } = await readConfig(action);
    if (!url && !key && !idToken) {
      throw new BackendError('not-configured', action,
        'Post-It is not connected yet. Sign in with the web app link and your key.');
    }
    if (!url) {
      throw new BackendError('not-configured', action,
        'Post-It does not have the web app link yet. Sign in with it and your key.');
    }
    if (!key && !idToken) {
      throw new BackendError('not-configured', action,
        'Post-It does not have your key yet. Sign in with the key your admin gave you.');
    }
    if (!isAddress(url)) {
      throw new BackendError('bad-url', action,
        'The web app link is not a complete web address. ' +
          'Copy the whole /exec link again, starting with https://.');
    }
    return { url, key, idToken };
  }

  /** One trip, bounded by the timeout. Anything that goes wrong comes back as a sentence. */
  async function send(url: string, body: Record<string, unknown>, action: Action): Promise<unknown> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(TIMED_OUT), timeoutMs);
    });
    try {
      // Through then(), so a post that throws synchronously is handled the same
      // way. A Response's body is read inside the timeout too.
      const trip = Promise.resolve()
        .then(() => deps.post(url, body))
        .then((reply) => (isResponse(reply) ? readResponse(reply) : reply));
      return await Promise.race([trip, expired]);
    } catch (err) {
      throw failedTrip(err, action);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async call<T extends object = Reply>(action: Action, payload?: Payload): Promise<T> {
      const { url, key, idToken } = await settings(action);

      // action and the credential go last, so nothing in the payload can stand in for them.
      const body: Record<string, unknown> = {};
      if (payload) {
        for (const name of Object.keys(payload)) {
          const value = payload[name];
          if (value !== undefined) body[name] = value;
        }
      }
      body['action'] = action;
      delete body['idToken'];
      if (idToken) {
        delete body['key'];
        body['idToken'] = idToken;
      } else {
        body['key'] = key;
      }

      const reply = readBody(await send(url, body, action), action);
      if (reply['ok'] === true) return reply as T;
      if (reply['ok'] === false) throw refusal(reply, action);
      throw unexpected(action);
    },

    async isConfigured(): Promise<boolean> {
      const { url, key, idToken } = await readConfig('ping');
      return url !== '' && (key !== '' || idToken !== '');
    },

    async identity(): Promise<string> {
      const { seen } = await readConfig('ping');
      return seen ? `${seen}-${changes}` : '';
    },
  };
}

// ------------------------------------------------------------------ translation

/** Reads what `post` resolved with: an object, or text that should be JSON. */
function readBody(raw: unknown, action: Action): Reply {
  let value: unknown = raw;
  if (typeof value === 'string') {
    const text = value.trim(); // also drops a byte-order mark
    if (text === '') throw empty(action);
    // A web page instead of JSON: Google's own page about what is wrong.
    if (text.startsWith('<')) throw googlePage(action, text);
    try {
      value = JSON.parse(text);
    } catch (err) {
      throw unexpected(action, err);
    }
  }
  if (value === null || value === undefined) throw empty(action);
  const reply = asRecord(value);
  if (!reply) throw unexpected(action);
  return reply;
}

/** A server refusal, as the sentence the person should read. */
function refusal(reply: Reply, action: Action): BackendError {
  const error = asText(reply['error']).trim();
  const message = asText(reply['message']).trim();
  const theirs = (fallback: string): string => sentence(message || fallback);

  switch (error) {
    case 'unauthorized':
      return new BackendError('unauthorized', action,
        theirs('Your key was not recognised. Ask your admin for a new one.'));
    case 'forbidden':
      return new BackendError('forbidden', action, theirs('Your account is not allowed to do that.'));
    case 'cooldown': {
      // The server's own sentence: it holds the lock and the dates, so it knows best.
      const lastPosted = asText(reply['lastPosted']).trim();
      const nextAllowed = asText(reply['nextAllowed']).trim();
      const fallback = nextAllowed
        ? `This property was posted too recently. It can be posted again on ${nextAllowed}.`
        : 'This property is still inside its cooldown.';
      const lastPostedBy = asText(reply['lastPostedBy']).trim();
      const reported = reply['reported'] === true;
      return new BackendError('cooldown', action, theirs(fallback), { lastPosted, nextAllowed, lastPostedBy, reported });
    }
    case 'busy':
      // A rebuild already running is not a moment's wait: say so, with the server's count.
      if (action === 'rebuildDirectory') {
        return new BackendError('busy', action, theirs('The directory is already being rebuilt.'));
      }
      return new BackendError('busy', action, 'Someone else is saving right now. Try again in a moment.');
    case 'notfound':
      return new BackendError('notfound', action,
        theirs(`Google could not find what it needed to ${DOING[action]}. Reload and try again.`));
    // Ours, not the server's wording: short, and the same as the app's own checks (links.ts).
    case 'link-required':
      return new BackendError('link-required', action, "Paste the post's link.");
    case 'bad-link':
      return new BackendError('bad-link', action, "That isn't a Facebook link.");
    // The server's sentence says who logged it and when, or how to copy a post's own address.
    case 'link-taken':
      return new BackendError('link-taken', action, theirs('That post is already logged.'));
    case 'not-a-post':
      return new BackendError('not-a-post', action, theirs("That's a Facebook link, but not a post's."));
    case 'bad-profile-link':
      return new BackendError('bad-profile-link', action, "That isn't a Facebook profile link.");
    case 'bad-status':
      return new BackendError('bad-status', action, 'Choose Posted or Pending.');
    case 'duplicate':
      return new BackendError('duplicate', action, 'Someone on the team already has that name.');
    case 'self':
      return new BackendError('self', action, "You can't deactivate yourself.");
    // The server's sentence names the person or the item; ours is the fallback.
    case 'unknown-person':
      return new BackendError('unknown-person', action, theirs("That person isn't active on the team."));
    case 'bad-intern':
      return new BackendError('bad-intern', action, theirs("That person isn't active on the team."));
    case 'bad-queues':
      return new BackendError('bad-queues', action, theirs("The queues couldn't be read. Check them and save again."));
    case 'bad-accounts':
      return new BackendError('bad-accounts', action, theirs("The FB accounts couldn't be read. Check them and try again."));
    case 'bad-date':
      return new BackendError('bad-date', action, 'Pick a valid date.');
    case 'bad-week':
      return new BackendError('bad-week', action, 'Pick a week: its Monday, written yyyy-MM-dd.');
    // The server's sentences name the dates.
    case 'bad-period':
      return new BackendError('bad-period', action, theirs('Pick when the queue starts and when it is due.'));
    case 'overlap':
      return new BackendError('overlap', action, theirs('That agent already has a queue then. One queue at a time.'));
    case 'bad-role':
      return new BackendError('bad-role', action, 'Choose Intern or Admin.');
    case 'bad-active':
      return new BackendError('bad-active', action, 'Choose active or not.');
    case 'name-required':
      return new BackendError('name-required', action, "Type the person's name.");
    // The server's sentence names the rule and its range.
    case 'bad-rules':
      return new BackendError('bad-rules', action, theirs('Each rule must be a whole number in its range.'));
    case 'no-builder':
      return new BackendError('no-builder', action,
        theirs('BuildDirectory.gs is missing from the Apps Script project, so the directory cannot be rebuilt from here.'));
    case 'held': {
      // Ours, naming the first: the screen marks every row from `held`.
      const held = readHeld(reply['held']);
      const first = held[0];
      const text = first
        ? `${first.propertyName || 'That listing'} is already with ${first.heldBy}. Remove it from their queue first.`
        : theirs("A listing in this queue is already in another intern's queue. Remove it from their queue first.");
      return new BackendError('held', action, text, { held });
    }
    case 'checker-off':
      return new BackendError('checker-off', action, 'The listings check is turned off.');
    case 'checker-unavailable':
      return new BackendError('checker-unavailable', action, "The listing checker can't be reached right now. Try again later.");
  }

  // Code.gs throws these as plain text, with no message of their own.
  if (/^property not found\b/i.test(error)) {
    return new BackendError('notfound', action,
      'That property is no longer in the directory. Refresh the list and look for it again.');
  }
  if (/^unknown action\b/i.test(error)) {
    return new BackendError('outdated', action,
      `The web app is out of date and cannot ${DOING[action]}. Ask your admin to deploy the latest version.`);
  }
  const missing = /^missing:\s*(.+)$/i.exec(error);
  if (missing) {
    return new BackendError('incomplete', action,
      `Post-It sent an incomplete request (${missing[1]} missing) and could not ${DOING[action]}. ` +
        'This is a bug in Post-It: tell your admin.');
  }
  if (message) return new BackendError('server', action, sentence(message));
  if (error) {
    // A setup problem ('No "Directory" tab…', 'Tab "Posts" has no column for…')
    // or an Apps Script failure. Its own words are the useful part.
    return new BackendError('server', action,
      `Google could not ${DOING[action]}: ${sentence(error.replace(/^exception:\s*/i, ''))} ` +
        'If it keeps happening, show this to your admin.');
  }
  return new BackendError('server', action,
    `Google refused to ${DOING[action]}. Try again, and tell your admin if it keeps happening.`);
}

/** Why the trip itself failed: no connection, too slow, an HTTP error, or not JSON. */
function failedTrip(err: unknown, action: Action): UserFacingError {
  if (err instanceof UserFacingError) return err;

  if (err === TIMED_OUT || isTimeout(err)) {
    const cause = err === TIMED_OUT ? undefined : err;
    return new BackendError('timeout', action, WRITES.has(action)
      ? 'Google did not answer in time, so Post-It cannot tell whether that was saved. ' +
        'Reload and check before trying again.'
      : 'Google did not answer in time. Check your connection and try again.', { cause });
  }

  const status = httpStatus(err);
  if (status !== null) {
    let message: string;
    if (status < 400) {
      // Apps Script always answers with a 302; whatever sent this did not follow it.
      message = `Google redirected Post-It and it did not follow (error ${status}). ` +
        'This is a bug in Post-It: tell your admin.';
    } else if (status === 404) {
      message = 'Google could not find the web app (error 404). Check the web app link.';
    } else if (status === 401 || status === 403) {
      message = `Google would not let Post-It in (error ${status}). ` +
        'Ask your admin to check the web app is deployed with access set to "Anyone".';
    } else if (status === 429 || status >= 500) {
      message = `Google is having trouble right now (error ${status}). Try again in a minute.`;
    } else {
      message = `Google answered with error ${status}. Check the web app link.`;
    }
    return new BackendError('http', action, message, { cause: err });
  }

  // The platform tried to parse the body as JSON and could not.
  if (err instanceof SyntaxError) return unexpected(action, err);

  return new BackendError('unreachable', action,
    'Could not reach Google. Check your connection and try again.', { cause: err });
}

/**
 * Google answers with a web page, not JSON, for four setup mistakes. Each gets
 * its own sentence, because the fixes differ.
 */
function googlePage(action: Action, html: string): BackendError {
  if (/Script function not found|doPost|doGet/i.test(html)) {
    return new BackendError('old-deployment', action,
      'The web app is running old code. In Apps Script: Deploy → Manage deployments → pencil → ' +
        'Version: New version → Deploy.');
  }
  if (/authori[sz]ation is required|needs your permission|requires authori[sz]ation/i.test(html)) {
    return new BackendError('needs-authorization', action,
      'The script needs permission. In Apps Script, run any function once and click Allow.');
  }
  if (/accounts\.google\.com|ServiceLogin|Sign in/i.test(html)) {
    return new BackendError('sign-in-page', action,
      'Google asked for a sign-in, so the web app is not open to Post-It. ' +
        'Redeploy it with "Who has access" set to "Anyone".');
  }
  const title = /<title>([^<]{1,120})<\/title>/i.exec(html)?.[1]?.trim();
  return new BackendError('google-page', action,
    `Google sent a web page instead of Post-It's data${title ? ` ("${title}")` : ''}. ` +
      'Check the deployment in Apps Script.');
}

function empty(action: Action): BackendError {
  return new BackendError('empty', action, 'Google sent an empty reply. Try again in a moment.');
}

function unexpected(action: Action, cause?: unknown): BackendError {
  return new BackendError('unexpected', action,
    'Google sent something Post-It does not understand. Check the web app link.', { cause });
}

/** A fetch Response, by shape: a JSON reply can never carry a function. */
interface ResponseLike {
  readonly ok: boolean;
  readonly status: number;
  text(): Promise<string>;
}

function isResponse(value: unknown): value is ResponseLike {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Partial<Record<keyof ResponseLike, unknown>>;
  return typeof r.text === 'function' && typeof r.status === 'number' && typeof r.ok === 'boolean';
}

/** The body as text, or an HTTP failure when the status says so. */
async function readResponse(response: ResponseLike): Promise<string> {
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  return response.text();
}

function isTimeout(err: unknown): boolean {
  // Tauri's invoke rejects with a plain string, so read that too.
  if (typeof err === 'string') return /\btimed?[\s-]?out\b/i.test(err);
  if (!(err instanceof Error)) return false;
  return err.name === 'TimeoutError' || err.name === 'AbortError' || /\btimed?[\s-]?out\b/i.test(err.message);
}

/** The HTTP status a failed `post` carries, when it carries one. */
function httpStatus(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) return null;
  const status = (err as { status?: unknown }).status;
  return typeof status === 'number' && Number.isInteger(status) && status >= 300 && status <= 599
    ? status
    : null;
}

function isAddress(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/** Ends a server's wording with a full stop when it has none. */
function sentence(text: string): string {
  return /[.!?…"”')\]]$/.test(text) ? text : `${text}.`;
}

/** Two FNV-1a passes: 64 bits that say "same link and key" without holding either. */
function fingerprint(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
