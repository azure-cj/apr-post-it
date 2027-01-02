import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

/** The website as Cloudflare serves it: the built files with their headers, and /api/photo on its server. */

test('the page opens under its own content policy, and asks who you are', async ({ app, screen, browser }) => {
  await app.open('/');
  await expect(screen.getByRole('button', 'Sign in')).toBeVisible();
  const page = await fetch(app.baseUrl);
  expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  expect(page.headers.get('cache-control')).toBe('no-cache');
  const script = await browser.evaluate<string>(`document.querySelector("script[src*='/assets/']").src`);
  expect((await fetch(script)).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
});

test("photos are for Post-It's own pages, and nothing else is under /api/", async ({ app }) => {
  const ask = (path: string, init?: RequestInit) => fetch(new URL(path, app.baseUrl), init);
  const elsewhere = await ask('/api/photo?id=abc', { headers: { 'sec-fetch-site': 'cross-site' } });
  expect(elsewhere.status).toBe(403);
  expect(elsewhere.headers.get('cache-control')).toBe('no-store');
  const wrong = await ask('/api/photo?id=a/../b');
  expect(wrong.status).toBe(400);
  expect(await wrong.text()).toBe('That is not a photo’s id.');
  expect((await ask('/api/photo?id=abc', { method: 'POST' })).status).toBe(405);
  expect((await ask('/api/other')).status).toBe(404);
});
