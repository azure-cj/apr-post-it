import { readFile } from 'node:fs/promises';
import { beforeEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { JAN, MARIA, signIn, startAgain } from './support/post-it.ts';

// What only the website does: a browser keeps the files and the clipboard, so photos come through /api/photo and are
// named after their listing. The made-up Drive (support/start.mjs) gives every photo the same small picture.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

beforeEach(startAgain);

test('the photos of a listing are saved to Downloads, named after it, with no folder to open', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-casa');
  await screen.getByRole('button', 'Save', { exact: true }).tap();
  const photos = screen.getByRole('dialog', 'Photos');
  const files = await browser.waitForDownloads(() => photos.getByRole('button', 'Download 2 photos').tap(), { count: 2 });

  expect(files.map((f) => f.suggestedFilename)).toEqual(['Casa Amara - photo 1.png', 'Casa Amara - photo 2.png']);
  for (const file of files) expect((await readFile(file.absolutePath)).subarray(0, 4)).toEqual(PNG);
  await expect(screen.getByText('2 photos saved.')).toBeVisible();
  await expect(screen.getByRole('button', 'Open folder')).toHaveCount(0);
});

test('a photo is copied as a picture, ready to paste into Facebook', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-casa');
  await screen.getByRole('button', 'Save', { exact: true }).tap();
  await screen.getByRole('button', 'Copy photo 2').tap();

  await expect(screen.getByText(/Photo 2 copied/)).toBeVisible();
  // The page's own clipboard, which these files' types (no DOM) don't know.
  const copied = await browser.evaluate("navigator.clipboard.read().then((items) => items.flatMap((item) => [...item.types]).join())");
  expect(String(copied)).toBe('image/png');
});

test('a flyer is made from the photos and saved', async ({ app, screen, browser }) => {
  await signIn({ app, screen }, JAN);
  await app.open('/#/property/F-casa');
  await screen.getByRole('button', 'Make a flyer').tap();
  const flyer = screen.getByRole('dialog', /flyer/i);
  const file = await browser.waitForDownload(() => flyer.getByRole('button', /^Save/).tap(), { timeout: 30_000 });

  expect(file.suggestedFilename).toMatch(/^Casa Amara - Flyer.*\.png$/);
  expect((await readFile(file.absolutePath)).subarray(0, 4)).toEqual(PNG);
  await expect(flyer.getByRole('status')).toContainText('saved to Downloads.');
});

test("an admin's records are saved as a spreadsheet", async ({ app, screen, browser }) => {
  await signIn({ app, screen }, MARIA);
  await app.open('/#/records');
  const file = await browser.waitForDownload(() => screen.getByRole('button', /CSV/).tap());

  expect(file.suggestedFilename).toMatch(/\.csv$/);
  expect(await readFile(file.absolutePath, 'utf8')).toContain('Jan Dela Cruz');
  await expect(screen.getByText(/in Downloads\./)).toBeVisible();
});

test('an open page is told of a new version, and loads it', async ({ app, screen, browser }) => {
  let build = 'dev';
  await browser.route('**/version.json', (route) => route.fulfill({ json: { version: '9.9.9', build } }));
  await signIn({ app, screen }, JAN);
  await screen.getByRole('button', /^Check for updates/).tap();
  await expect(screen.getByText(/^You're on the latest version/)).toBeVisible();

  build = 'abc1234';
  await screen.getByRole('button', /^Check for updates/).tap();
  await expect(screen.getByText('Version 9.9.9 is ready')).toBeVisible();

  build = 'dev';
  await browser.evaluate("document.documentElement.dataset.before = 'yes'");
  await screen.getByRole('button', 'Restart and update').tap();
  await expect.poll(() => browser.evaluate("document.documentElement.dataset.before ?? 'loaded again'")).toBe('loaded again');
  await expect(screen.getByText('Version 9.9.9 is ready')).toHaveCount(0);
});
