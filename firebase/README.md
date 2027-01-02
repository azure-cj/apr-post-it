# Post-It's Firebase functions

Post-It's own functions on the Listing Hub's Firebase project (`apr-listing-live`), and since
Dec 15, 2026 also in Keystone's (`apg-keystone`), deployed as the codebase **`post-it`**. The hub's functions are the codebase `default`, deployed from the
hub's repo. Each repo deploys only its own codebase, so neither deletes the other's functions
(D29 in `docs/DECISIONS.md`).

| Function | What it does |
|---|---|
| `paraphrase` | Rewords a post with Claude (`claude-haiku-5-5`) as a fresh Facebook caption in Alpha Premier Realty's style (`functions/src/prompt.ts`), asked through Keystone's server (D53) and within the hub's limits in `config/claude`. Each call is added to `claudeUsage` under the job `paraphrase`. |
| `marketingWords` | Writes new words for Marketing › Company, the brand posts about Alpha Premier Realty itself (`functions/src/marketing-prompt.ts`): `{ kind: "quote", avoid? }` returns a poster quote `{ topic, headline, sub, emoji }`, and `{ kind: "caption", style, headline, sub, emoji }` (style `story`, `short` or `list`) returns `{ text }`, its Facebook caption. Either may carry `about` (`warehouse`, `office`, `commercial`, `condo` or `virtual`) for Marketing › Property showcase: the same quote or caption about that kind of property, kept general (no places, sizes or prices) because the app adds the listing's details after the caption; the caption is asked for the type's hashtag too, but only `#AlphaPremierRealty` is checked. Same model, server and limits as `paraphrase`; each call is added to `claudeUsage` under the job `marketing`. Claude's words are checked before they are returned (no digits, one gold part, the email line, `#AlphaPremierRealty`), and words that break a rule are refused but still counted, as they were paid for. |

What every function that asks Claude shares (who may call, the limits, the call, the record) is in
`functions/src/claude.ts`.

The caption ends with the agency's phone numbers and may show a per-sqm rate, and the app only accepts those
new numbers from version 1.1.5's rebuild on (`src/core/reword.ts`). Deploy a prompt change after the app that
accepts it is out, or the app refuses every caption. The agency's numbers are written in both files; change both.

This folder deploys **functions only**. Firestore and Storage rules and indexes are the hub's:
`firebase.json` here has no `firestore` or `storage` section, so a deploy from here can't
change them.

## Tests

Needs Java (for the Firestore emulator) and Node 22 or newer.

```bash
npm ci
npm --prefix functions ci
npm test
```

`tests/limits.test.ts`, `tests/marketing-checks.test.ts` and `tests/keystone.test.ts` need no emulator: `npx vitest run
tests/limits.test.ts tests/marketing-checks.test.ts tests/keystone.test.ts` runs them without Java. The last one runs the call to Claude as
it is on live, signing in to Keystone's server, with Google and Keystone stood in for.

`npm test` builds the functions and runs them on the emulator (project `demo-apr-listing`, which
never reaches a real one). Claude is a stand-in on port 8799, started by the tests:
`scripts/local-env.mjs` writes `functions/.env.local` (pointing `CLAUDE_URL` there), which
git ignores. The function refuses to call
anything but `127.0.0.1` or `localhost` while it runs in the emulator, so the tests and the
emulator never reach Keystone's server or Anthropic's API.

`npm run emulators` starts the same emulators on the hub's ports (auth 9099, functions 5001,
Firestore 8080), for the app in development. It has only Post-It's functions. To have the hub's
functions too, add this folder's codebase to the hub's `firebase.json` **on your PC only**, and
undo it before committing in the hub's repo. Never deploy Post-It's functions from the hub's
folder: they deploy from here, with `--only functions:post-it`.

## Deploying (the owner)

The functions hold no Claude key. They ask through Keystone's server (`CLAUDE_URL` in
`functions/.env`), signed in as the service account they run as, which Keystone's
`apps/server/src/relay.ts` names: `277080072295-compute@developer.gserviceaccount.com`, the default
one of `apr-listing-live`. Keystone's function `claudeForSystems` has to be deployed first (it is, since
Jan 2, 2027). From this folder:

```bash
npm ci
npm --prefix functions ci
firebase deploy --only functions:post-it --project apr-listing-live
```

In Keystone's project, where the accounts are moving (D49), the functions run as an account of
Post-It's own, `post-it-functions@apg-keystone.iam.gserviceaccount.com` (`functions/src/project.ts`). Its
default one is Keystone's functions' too, so `relay.ts` doesn't answer it. **Don't deploy there before
both of these are done**, or Reword and Marketing's new words stop working:

1. Deign86/apg-keystone#194, which lets that account in, is merged and `claudeForSystems` deployed
   again. Nothing here stops a deploy before it.
2. The account exists in `apg-keystone`, with no key, and has: Cloud Datastore User on the database
   `list-it` only, Firebase Authentication Viewer, and Logs Writer. Without the account the deploy fails.

Then the same with its name:

```bash
firebase deploy --only functions:post-it --project apg-keystone
```

There the functions use List-It's database, `list-it`, never the default one, which holds Keystone's
records (`functions/src/project.ts`). List-It's owner agreed to that (D49). After the deploy, check that a
new caption in Marketing comes back: it shows the account may use that database and is answered by
Keystone's server. Only then remove its `CLAUDE_API_KEY`, which was Post-It's alone (List-It's is
`LIST_IT_CLAUDE_API_KEY`).

`functions:post-it` names the codebase, so only Post-It's functions are deployed, and only
Post-It's are ever deleted. The hub's (`default`) are left as they are.

A new Claude key is pasted in Keystone, under Settings › Claude API Key, and counts from the next
question. Nothing is deployed here for it.

`paraphrase` and `marketingWords` are deployed with `invoker: "public"`, so Cloud Run lets the app's call in; the
function itself then refuses anyone not signed in as an agent or admin. It asks Firebase about
the account on every call, so an account turned off, signed out everywhere or stripped of its
role on the hub's People screen is refused at once, not when its sign-in runs out (D30). Every
new Post-It function should do the same. Without it, Cloud Run
turns every call away before the function runs ("The request was not authenticated" in the
function's log), and the app can only say it couldn't reach Claude.

Before the first deploy, check the hub has no function called `paraphrase` or `marketingWords`
of its own (the Functions list in the Firebase console). The limits are set on the hub, in `config/claude`:
`on`, `dailyUsd` (per person per Manila day, default 5) and `monthlyBudgetUsd` (default 50).
