import { beforeEach, test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';

// The download page (site/index.html), on made-up releases in place of the releases.json that pages.yml writes.

const PAGE = '/site/index.html';
const LATEST = 'https://github.com/azure-cj/apr-post-it/releases/latest';
const file = (version: string, name: string) => `https://github.com/azure-cj/apr-post-it/releases/download/v${version}/${name}`;
const WINDOWS = (version: string) => `APG-Post-It_${version}_x64-setup.exe`;
const MAC = (version: string) => `APG-Post-It_${version}_universal.dmg`;

function release(version: string, day: string, names: string[]) {
  return {
    tag_name: `v${version}`,
    draft: false,
    prerelease: false,
    published_at: `${day}T02:00:00Z`,
    body: `## What's new\n\n- Made-up notes for ${version}.`,
    assets: names.map((name) => ({ name, size: 10485760, browser_download_url: file(version, name) })),
  };
}

function releases(browser: Browser, list: ReturnType<typeof release>[]): Promise<void> {
  return browser.route('**/releases.json', (route) => route.fulfill({ json: list }));
}

/** What the browser says it runs on. */
function computer(browser: Browser, userAgent: string, touchPoints = 0): Promise<void> {
  return browser.addInitScript(
    (as: { userAgent: string; touchPoints: number }) => {
      Object.defineProperty(navigator, 'userAgent', { get: () => as.userAgent });
      Object.defineProperty(navigator, 'maxTouchPoints', { get: () => as.touchPoints });
    },
    { userAgent, touchPoints },
  );
}
const WINDOWS_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const A_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

const BOTH = [
  release('2.0.0', '2026-03-02', [WINDOWS('2.0.0'), MAC('2.0.0')]),
  release('1.9.0', '2026-02-02', [WINDOWS('1.9.0'), MAC('1.9.0')]),
];

beforeEach(async ({ browser }) => {
  // Nothing but this computer, so never the real releases.
  await browser.route(/^https:/, (route) => route.abort());
});

test('each button downloads the latest installer for its computer, and the page says how to open it on a Mac', async ({ app, screen, browser }) => {
  await releases(browser, BOTH);
  await computer(browser, WINDOWS_PC);
  await app.open(PAGE);

  await expect(screen.getByText('Version 2.0.0', { exact: true }).first()).toBeVisible();
  const buttons = screen.getByRole('main').getByRole('link', /^Download for/);
  await expect(buttons.nth(0)).toHaveText('Download for Windows');
  await expect(buttons.nth(0)).toHaveAttribute('href', file('2.0.0', WINDOWS('2.0.0')));
  await expect(buttons.nth(1)).toHaveText('Download for Mac');
  await expect(buttons.nth(1)).toHaveAttribute('href', file('2.0.0', MAC('2.0.0')));
  await expect(screen.getByRole('link', 'Download', { exact: true })).toHaveAttribute('href', file('2.0.0', WINDOWS('2.0.0')));

  await screen.getByRole('link', 'how to open it').tap();
  await expect(screen.getByRole('heading', 'On a Mac')).toBeVisible();
  await expect(screen.getByText(MAC('2.0.0'))).toBeVisible();
  await expect(screen.getByText('Open Anyway', { exact: true }).first()).toBeVisible();
});

test('on a Mac, the Mac download comes first and is what the header gives', async ({ app, screen, browser }) => {
  await releases(browser, BOTH);
  await computer(browser, A_MAC);
  await app.open(PAGE);

  const buttons = screen.getByRole('main').getByRole('link', /^Download for/);
  await expect(buttons.nth(0)).toHaveText('Download for Mac');
  await expect(buttons.nth(1)).toHaveText('Download for Windows');
  await expect(screen.getByRole('link', 'Download', { exact: true })).toHaveAttribute('href', file('2.0.0', MAC('2.0.0')));
});

test('an iPad, which says it is a Mac, is not taken for one', async ({ app, screen, browser }) => {
  await releases(browser, BOTH);
  await computer(browser, A_MAC, 5);
  await app.open(PAGE);

  await expect(screen.getByRole('main').getByRole('link', /^Download for/).nth(0)).toHaveText('Download for Windows');
});

test('until a new release has its Mac version, the Mac button gives the one before and says so', async ({ app, screen, browser }) => {
  await releases(browser, [release('2.1.0', '2026-03-09', [WINDOWS('2.1.0')]), ...BOTH]);
  await app.open(PAGE);

  await expect(screen.getByRole('link', 'Download for Windows')).toHaveAttribute('href', file('2.1.0', WINDOWS('2.1.0')));
  await expect(screen.getByRole('link', 'Download for Mac')).toHaveAttribute('href', file('2.0.0', MAC('2.0.0')));
  await expect(screen.getByText('Mac 10.0 MB (version 2.0.0)')).toBeVisible();
});

test('without the list of releases, both buttons still open the latest release', async ({ app, screen, browser }) => {
  await browser.route('**/releases.json', (route) => route.fulfill({ status: 404, body: '' }));
  await app.open(PAGE);

  await expect(screen.getByText(/^The buttons open the latest release on GitHub/)).toBeVisible();
  await expect(screen.getByRole('link', 'Download for Windows')).toHaveAttribute('href', LATEST);
  await expect(screen.getByRole('link', 'Download for Mac')).toHaveAttribute('href', LATEST);
});

test('on a phone, nothing is wider than the screen', async ({ app, screen, browser }) => {
  await releases(browser, BOTH);
  await browser.setViewport({ width: 320, height: 640 });
  await app.open(PAGE);

  await expect(screen.getByRole('link', 'Download for Mac')).toBeVisible();
  expect(await browser.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
});
