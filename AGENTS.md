# Notes for coding agents

What the app does and how to run and build it: `README.md`. Why it is the way it is: `docs/DECISIONS.md`. The
server: `server/README.md`.

## Checks

```
npm test                 # unit, screen and server tests (vitest)
npm run typecheck:e2e    # the end-to-end tests' types; `npm run build` checks the app's
npm run test:e2e         # the app in a real browser, on made-up data
```

GitHub runs all of them, and the app's typecheck, on every pull request (`.github/workflows/tests.yml`).

## End-to-end tests

Load the `e2e` skill (`.claude/skills/e2e`, the upstream text, unchanged) before writing, running or fixing one. What
is particular to this repo:

- `e2e/download-page.e2e.ts` is the download page, `site/`, on made-up releases.
- `e2e/sign-in.e2e.ts`, `e2e/agent.e2e.ts` and `e2e/admin.e2e.ts` drive the real screens. `e2e/support/start.mjs`
  serves them with the real `server/*.gs` behind them, run by the harness the server tests use (`src/server-tests`).
  It points the app at itself, so a test never reaches the live web app, the company's sheets, Drive or Firebase.
  Keep it that way: never put a real link or key in a test.
- Every test starts with new spreadsheets (`startAgain`), so tests don't affect each other and run one at a time.
  Set up what a test needs with `ask`, and check the outcome on screen.
- The clock is 10:00 on Monday, March 9, 2026 in Manila, in the page and on the server.
- `npx e2e run e2e/agent.e2e.ts` runs one file, and `--grep "duplicate"` one test. The first time,
  `npx @e2e-dev/web install chromium`. After a failure, read `.e2e/results/<test>/trace.md` before changing anything.
- Exact locators by role and label, and assertions on what a person sees. No `agent.*` steps (there is no model key),
  no sleeps, no skips.
- The app under test is the website's (`VITE_WEB`, `src/platform/web.ts`), with the real `api/photo.ts` on a made-up
  Drive. `e2e/web.e2e.ts` is what only the website does: saving and copying photos, flyers and the CSV.
- `e2e/published/` is the built website as Cloudflare serves it, its headers and `/api/photo`: `npm run build:web`, then
  `npm run test:e2e:published`.
- They sign in with a key. Signing in with an account, and what only the desktop does (its own way of saving and copying
  photos, the window, updates), are covered by `src/ui/AccountSignIn.test.tsx`, `src/platform/tauri.test.ts` and the Mac workflow.
- A new screen or flow gets a test, and a bug fix gets the test that would have caught it.
