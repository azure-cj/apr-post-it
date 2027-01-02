/** The website's platform: where a photo is fetched from, what files are called, and the site's own settings (vercel.json). */

import { describe, expect, it, vi } from 'vitest';
import { UserFacingError } from '../core/types';
import tauri from '../../src-tauri/tauri.conf.json';
import { version } from '../../package.json';
import vercel from '../../vercel.json';
import { createWebPlatform, fileName, photoAddress } from './web';

describe('a photo on the website', () => {
  it("is fetched through the website for both of Drive's addresses, and for nothing else", () => {
    expect(photoAddress('https://drive.google.com/uc?export=download&id=a_1')).toBe('/api/photo?id=a_1');
    expect(photoAddress('https://drive.google.com/thumbnail?id=a_1&sz=w1600')).toBe('/api/photo?id=a_1&w=1600');
    for (const other of ['', 'photo', 'https://example.com/uc?id=1', 'http://drive.google.com/uc?id=1', 'https://drive.google.com/uc', 'https://drive.google.com/open?id=1']) {
      expect(photoAddress(other)).toBeNull();
    }
  });

  it('is named after its listing, with nothing a computer refuses in a name', () => {
    expect(fileName('Casa Amara', 'photo 1.webp', 'jpg')).toBe('Casa Amara - photo 1.jpg');
    expect(fileName('Lot 9/10: "A"', '00 Poster.png', 'png')).toBe('Lot 9_10_ _A_ - 00 Poster.png');
    expect(fileName(' .. ', '???', 'png')).toBe('___.png');
  });

  it('says so when none could be saved', async () => {
    const steps: string[] = [];
    const platform = createWebPlatform({ accounts: false, fetch: vi.fn(async () => new Response('', { status: 502 })) as typeof fetch });
    const saving = platform.savePhotos('Lot 9', [{ name: 'photo 1', url: 'https://drive.google.com/uc?export=download&id=1' }], (p) => steps.push(p.step));
    await expect(saving).rejects.toThrow(new UserFacingError('Could not read photo 1. It may have been moved in Drive, or not be shared.'));
    expect(steps).toEqual(['failed']);
  });
});

describe('a new version of the website', () => {
  const published = (answer: Response) => createWebPlatform({ accounts: false, fetch: vi.fn(async () => answer) as typeof fetch }).checkUpdate();

  it('is offered when another build is published, by its version or its commit', async () => {
    expect(await published(Response.json({ version, build: __BUILD__ }))).toBeNull();
    expect(await published(Response.json({ version, build: 'abc1234' }))).toMatchObject({ version: `${version} (abc1234)` });
    expect(await published(Response.json({ version: '99.0.0', build: 'abc1234' }))).toMatchObject({ version: '99.0.0' });
  });

  it('is not guessed at when the website does not answer', async () => {
    await expect(published(new Response('', { status: 503 }))).rejects.toThrow('503');
  });
});

describe("the website's content policy", () => {
  const policy = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')!.value;
  const website = new Map(policy.split('; ').map((rule) => [rule.split(' ')[0], rule.split(' ').slice(1)]));

  it('allows everything the desktop app is allowed, so a new server or map is added to both', () => {
    for (const [rule, sources] of Object.entries(tauri.app.security.csp)) {
      const wanted = sources.split(' ').filter((s) => !/^ipc:$|ipc\.localhost/.test(s));
      expect(website.get(rule), rule).toEqual(expect.arrayContaining(wanted));
    }
  });

  it('runs only its own scripts, in no other page', () => {
    expect(website.get('script-src')).toEqual(["'self'"]);
    expect(website.get('frame-ancestors')).toEqual(["'none'"]);
  });
});
