/** The website's way to a Drive photo's bytes (api/photo.ts): only Drive, only a photo, only for its own pages. */

import { describe, expect, it, vi } from 'vitest';
import { MAX_PHOTO_BYTES, relayPhoto } from '../../api/photo';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

const ask = (query: string, drive: (address: string) => Response, headers: Record<string, string> = {}) => {
  const doFetch = vi.fn(async (address: RequestInfo | URL) => drive(String(address)));
  return { doFetch, reply: relayPhoto(new Request(`https://post-it.example/api/photo?${query}`, { headers }), doFetch as typeof fetch) };
};
const to = (location: string) => new Response(null, { status: 302, headers: { location } });

describe('/api/photo', () => {
  it("follows Drive's redirect and gives the upload's bytes, named for what they are", async () => {
    const { doFetch, reply } = ask('id=abc_-1', (at) =>
      at.startsWith('https://drive.google.com/') ? to('https://drive.usercontent.google.com/download?id=abc_-1') : new Response(JPEG, { headers: { 'content-type': 'text/html' } }),
    );
    const answer = await reply;
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(JPEG);
    expect(String(doFetch.mock.calls[0]![0])).toBe('https://drive.google.com/uc?export=download&id=abc_-1');
  });

  it("asks for Drive's own smaller copy when given a width", async () => {
    const { doFetch, reply } = ask('id=abc&w=1600', () => new Response(JPEG));
    expect((await reply).status).toBe(200);
    expect(String(doFetch.mock.calls[0]![0])).toBe('https://drive.google.com/thumbnail?id=abc&sz=w1600');
  });

  it.each(['', 'id=', 'id=a/../b', 'id=a%26x', 'id=a&w=0', 'id=a&w=1e9'])('refuses "%s" without asking Drive', async (query) => {
    const { doFetch, reply } = ask(query, () => new Response(JPEG));
    expect((await reply).status).toBe(400);
    expect(doFetch).not.toHaveBeenCalled();
  });

  it.each(['https://example.com/a.jpg', 'http://drive.google.com/a', 'https://googleusercontent.com.example.com/a', 'https://accounts.google.com/signin', 'https://169.254.169.254/'])(
    'does not follow Drive to %s',
    async (elsewhere) => {
      const { doFetch, reply } = ask('id=abc', () => to(elsewhere));
      expect((await reply).status).toBe(502);
      expect(doFetch).toHaveBeenCalledTimes(1);
    },
  );

  it('stops a redirect that never ends', async () => {
    const { reply } = ask('id=abc', () => to('https://drive.google.com/again'));
    expect((await reply).status).toBe(502);
  });

  it('refuses a web page that says it is a photo, and passes on that a photo is gone', async () => {
    const page = ask('id=abc', () => new Response('<!doctype html><script>', { headers: { 'content-type': 'image/jpeg' } }));
    expect((await page.reply).status).toBe(502);
    expect((await ask('id=abc', () => new Response('', { status: 404 })).reply).status).toBe(404);
  });

  it('cuts off a photo over the limit', async () => {
    const big = new ReadableStream<Uint8Array>({
      start: (c) => c.enqueue(JPEG),
      pull: (c) => c.enqueue(new Uint8Array(MAX_PHOTO_BYTES)),
    });
    await expect((await ask('id=abc', () => new Response(big)).reply).arrayBuffer()).rejects.toThrow('too large');
  });

  it('refuses a photo that says it is over the limit, and passes on one that says it is not', async () => {
    const saying = (length: number) => ask('id=abc', () => new Response(JPEG, { headers: { 'content-length': String(length) } })).reply;
    expect((await saying(MAX_PHOTO_BYTES + 1)).status).toBe(502);
    expect(new Uint8Array(await (await saying(JPEG.length)).arrayBuffer())).toEqual(JPEG);
  });

  it("answers this site's pages, not another site's", async () => {
    const there = ask('id=abc', () => new Response(JPEG), { 'sec-fetch-site': 'cross-site' });
    expect((await there.reply).status).toBe(403);
    expect(there.doFetch).not.toHaveBeenCalled();
    expect((await ask('id=abc', () => new Response(JPEG), { 'sec-fetch-site': 'same-origin' }).reply).status).toBe(200);
  });
});
