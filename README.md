# APG Post-It

A Windows and Mac desktop app for posting property listings to Facebook. An intern finds a listing,
copies **only its public text** and its photos, posts, and logs the link; an admin builds each
intern's queue and watches progress. The listings are the company's Google Drive library and
the log is the company's Google Sheets tracker, reached through a small Google Apps Script web
app. The owner's details and the commission never reach an intern: the server cuts them off
before replying (`docs/DECISIONS.md` D1, D13).

Built with Tauri 2, React and TypeScript (D10). Who can do what: `docs/ROLES.md`.

## Set up a PC to build it

1. **Node.js LTS**: <https://nodejs.org/>
2. **Rust**: <https://rustup.rs/> (accept the Visual Studio C++ build tools it offers).
3. **WebView2**: already on Windows 10 and 11. If not,
   <https://developer.microsoft.com/microsoft-edge/webview2/>

## Run, build, uninstall

* **`run.cmd`**: runs the app from source. Installs packages on the first run.
* **`build.cmd`**: installs packages, runs the tests, and builds the installer into
  `src-tauri\target\release\bundle\nsis`. Give that `.exe` to whoever needs the app.
* **`uninstall.cmd`**: removes the installed app, its settings and its saved key from this
  PC. It asks first, and never touches the Google sheets, Drive or this folder.

From a terminal in this folder: `npm test` runs the tests, `npm run tauri dev` runs the app, and
`npm run dev` runs it in a browser for development, against the real web app.

`npm run test:e2e` drives the real screens in a browser, on the real server code (`server/*.gs`) with
made-up spreadsheets, people and listings. It never reaches the live web app, the sheets or Drive. The
first time, run `npx @e2e-dev/web install chromium`. How the tests are written: `AGENTS.md`.

## The Mac version

Publishing a release starts `.github/workflows/mac.yml`, which builds that same tag on a Mac (Apple
silicon and Intel in one app) and attaches the `.dmg` to the release about 20 minutes later. For
a release that has none: Actions → **Mac release** → Run workflow, with its tag.

Once, so installed Macs update themselves: Settings → Secrets and variables → Actions, add
`TAURI_SIGNING_PRIVATE_KEY` (the text of `apg-post-it.key`) and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Without them a Mac gets a new version from the download page.
The app isn't notarized by Apple, so the first opening needs **Open Anyway** (the download page
says how).

## The website

The same app in a browser, with the same accounts, server and roles: `npm run build:web` builds it into
`dist-web/`, and Cloudflare serves it, as a Worker named `apg-post-it` (`wrangler.jsonc`; its headers are in
`_headers`). Nothing is published until someone sets it up, once:

1. On Cloudflare, under **Workers & Pages**, create a Worker with that name from the Hello World template. Under
   **Manage Account → Account API Tokens**, create a token with the role **Editor** for that Worker alone. In this
   repository, **Settings → Secrets and variables → Actions**, keep it as the secret `CLOUDFLARE_API_TOKEN`, and add the
   variable `CLOUDFLARE_ACCOUNT_ID` last. From then on each merge to `main` is published once its tests have passed.
   Then, on the Worker, **Settings → Domains & Routes**, add the address as a custom domain.
2. In the Firebase console, in the project `src/platform/firebase.ts` names: **Authentication → Settings →
   Authorized domains → Add domain**, with the site's address. If the web API key is limited to some websites
   (Google Cloud console → APIs & Services → Credentials), add the address there too.

What differs from the desktop app: saved photos, flyers and CSVs go to the browser's Downloads, named after the
listing, with no folder to open; photos come from Drive through the site's own `/api/photo` (`api/photo.ts`);
sign-in is by account only; and a page left open finds a newly published version by `version.json`, and **Restart and
update** loads it. Made for a computer's browser. It
opens on a phone too, where Settings → Team and Records scroll sideways.

## The download page

Interns install the app from **<https://azure-cj.github.io/apr-post-it/>**: one download
button for Windows and one for Mac, always the latest installers, how to install each, and what's
new. On a Mac, its own button comes first. It lives in `site/`, and
`.github/workflows/pages.yml` publishes it again on its own whenever a release is
published, edited or deleted. It shows only the **What's new** part of the release notes;
other sections ("Before updating", "Install") stay on GitHub. Once, on GitHub: Settings →
Pages → Source: **GitHub Actions**.

## Set up the server (once)

Full details, and what each action does: `server/README.md`.

1. Make a **private** spreadsheet for the Team tab, shared with nobody: it holds everyone's
   key (D3).
2. At <https://script.google.com> make a project and add **`Code.gs`** and
   **`Separators.gs`** from `server` (plus `BuildDirectory.gs`, which builds the
   listing directory, and the `appsscript.json` manifest).
3. At the top of `Code.gs`, set **`TRACKER_SHEET_ID`** (the company tracker) and
   **`ADMIN_SHEET_ID`** (the private spreadsheet). Build the directory with `START` in
   `BuildDirectory.gs`.
4. Add the first Admin: edit the name in **`ADD_PERSON`**, keep the role `Admin`, and press
   Run. The key is in the execution log. Run it again for each person.
5. Deploy: Deploy, New deployment, **Web app**, Execute as **Me**, access **Anyone**. Copy
   the `/exec` link.
6. **Build the link into the app, once, before building it.** Paste the `/exec` link into
   `PASTED_SCRIPT_URL` in **`src/config.ts`**, or put `VITE_SCRIPT_URL=<the /exec link>` in
   a **`.env.local`** file beside `package.json` (it wins over the file, and git ignores
   it). Then run `build.cmd`. The link is not a secret; the keys are.
7. Everyone signs in by pasting **only their key**. No screen shows the link (D32).

To change the script later, keep the same link: Deploy, **Manage deployments**, edit the
existing deployment and choose **New version**. A new deployment gets a new link, and every
copy of the app would have to be rebuilt with it. With no link built in (the empty
placeholder, as in development and the tests), sign-in asks for the link as well.
