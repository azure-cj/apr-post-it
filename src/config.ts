/**
 * The web app link built into this version of the app, so nobody types it.
 *
 * Where it comes from: the Apps Script project, Deploy → Manage deployments.
 * Copy the Web app URL that ends in /exec and paste it into PASTED_SCRIPT_URL
 * below, or put it in a `.env.local` file beside package.json as
 *
 *     VITE_SCRIPT_URL=https://script.google.com/macros/s/…/exec
 *
 * before building. VITE_SCRIPT_URL wins when both are set.
 *
 * How to keep it stable: when the script changes, open Deploy → Manage
 * deployments, edit the existing deployment (the pencil) and pick "New
 * version". That keeps the same /exec link. Deploy → New deployment makes a
 * new link, and every installed copy of the app would need rebuilding.
 *
 * The link is not a secret: on its own it does nothing. Each person's key is
 * the secret, and that is never built in; people paste their own at sign-in.
 *
 * Empty means no link is built in: sign-in then asks for the link as well as
 * the key, as in development and in the tests.
 */
const PASTED_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwWTEWS4OJ43wxj0YAlFax1re27Yl6uML4mvxxC4fTYv1VV6UtOfKs3IncOxCThkNjg/exec';

const fromEnv = typeof import.meta.env.VITE_SCRIPT_URL === 'string' ? import.meta.env.VITE_SCRIPT_URL.trim() : '';

/** The web app's /exec link for this build, or '' when none is built in. */
export const BUILT_IN_SCRIPT_URL: string = fromEnv || PASTED_SCRIPT_URL.trim();

/**
 * The server version this app was built against: SERVER_VERSION at the top of
 * server/Code.gs, which ping sends. Change both together (a test holds them
 * equal). A server older than this is told to be redeployed (serverVersionStatus).
 */
export const EXPECTED_SERVER_VERSION = '2026-12-28.2';

/** Whose accounts Post-It signs in with: List-It's old Firebase project, or Keystone's (D49). */
export type AccountsFrom = 'list-it' | 'keystone';

/**
 * The accounts this version signs in with. List-It's moved into Keystone's
 * project on Dec 24, 2026, and the old ones can no longer be added or turned off.
 *
 * 'keystone' since Dec 27, 2026: the next release moves everyone, and anyone
 * without a Keystone account can't sign in to it (docs/DECISIONS.md, D49, has
 * the list to do first). To release something else before then, set it back to
 * 'list-it', or build with VITE_ACCOUNTS=list-it.
 */
const ACCOUNTS: AccountsFrom = 'keystone';

/** `wanted` (VITE_ACCOUNTS) when it names one of the two, else what is set above. */
export function accountsFrom(wanted: unknown = import.meta.env.VITE_ACCOUNTS): AccountsFrom {
  return wanted === 'keystone' || wanted === 'list-it' ? wanted : ACCOUNTS;
}
