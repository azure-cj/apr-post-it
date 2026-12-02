/**
 * Reading listings ahead of their being opened (D45): what is read, in what
 * order, and how few at a time. Against a scripted read: no server.
 */

import { createPrefetcher, MAX_PER_SOURCE, type PrefetchDeps } from './prefetch';
import type { PropertyDetail } from './types';

function detailOf(id: string, thumbs: readonly string[] = []): PropertyDetail {
  return {
    id,
    name: id,
    category: '',
    listingType: '',
    subCategory: '',
    photoCount: thumbs.length,
    hasIssues: false,
    publicText: '',
    hasInternal: true,
    cutAt: '',
    issues: '',
    live: true,
    folder: '',
    photos: thumbs.map((thumb, i) => ({ id: `p${i}`, name: `photo ${i + 1}`, url: `u${i}`, thumb })),
  };
}

/** A read that waits to be answered, keeping what was asked and what is kept. */
function harness(extra: Partial<PrefetchDeps> = {}) {
  const asked: string[] = [];
  const kept = new Set<string>();
  const waiting = new Map<string, { answer: (d: PropertyDetail) => void; fail: (e: Error) => void }>();
  const images: string[] = [];
  let clock = 1_000_000;
  const prefetch = createPrefetcher({
    read: (id) =>
      new Promise<PropertyDetail>((resolve, reject) => {
        asked.push(id);
        waiting.set(id, {
          answer: (d) => {
            kept.add(id);
            resolve(d);
          },
          fail: reject,
        });
      }),
    has: (id) => kept.has(id),
    loadImage: (url) => images.push(url),
    now: () => clock,
    ...extra,
  });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return {
    prefetch,
    asked,
    kept,
    images,
    tick: (ms: number) => (clock += ms),
    async answer(id: string, d: PropertyDetail = detailOf(id)) {
      waiting.get(id)!.answer(d);
      waiting.delete(id);
      await settle();
    },
    async fail(id: string) {
      waiting.get(id)!.fail(new Error('offline'));
      waiting.delete(id);
      await settle();
    },
  };
}

describe('reading ahead', () => {
  it('reads two at a time, in the order asked, and the next as one finishes', async () => {
    const h = harness();
    h.prefetch.want('queue', ['a', 'b', 'c', 'd']);

    expect(h.asked).toEqual(['a', 'b']);
    expect(h.prefetch.active).toBe(2);

    await h.answer('a');
    expect(h.asked).toEqual(['a', 'b', 'c']);
    await h.answer('b');
    await h.answer('c');
    await h.answer('d');
    expect(h.asked).toEqual(['a', 'b', 'c', 'd']);
    expect(h.prefetch.active).toBe(0);
  });

  it('never reads a listing already kept, or one being read', async () => {
    const h = harness();
    h.kept.add('a');
    h.prefetch.want('queue', ['a', 'b', 'b', ' c ']);
    h.prefetch.want('find', ['b', 'c']);

    expect(h.asked).toEqual(['b', 'c']);
  });

  it('serves the newest list first, and a row pointed at before any list', async () => {
    const h = harness({ concurrency: 1 });
    h.prefetch.want('queue', ['q1', 'q2']);
    h.prefetch.want('find', ['f1', 'f2']);
    h.prefetch.soon('hovered');

    expect(h.asked).toEqual(['q1']); // already under way
    await h.answer('q1');
    expect(h.asked).toEqual(['q1', 'hovered']);
    await h.answer('hovered');
    expect(h.asked).toEqual(['q1', 'hovered', 'f1']);
    await h.answer('f1');
    await h.answer('f2');
    expect(h.asked).toEqual(['q1', 'hovered', 'f1', 'f2', 'q2']);
  });

  it("drops a list's earlier wishes when it asks again, and all of them when it goes", async () => {
    const h = harness({ concurrency: 1 });
    h.prefetch.want('find', ['a', 'b', 'c']);
    h.prefetch.want('find', ['x']); // typed on
    await h.answer('a');
    expect(h.asked).toEqual(['a', 'x']);

    h.prefetch.want('find', []); // left Find
    await h.answer('x');
    expect(h.asked).toEqual(['a', 'x']);
  });

  it('takes the first few of a long list only', () => {
    const h = harness({ concurrency: 100 });
    h.prefetch.want('queue', Array.from({ length: 40 }, (_, i) => `l${i}`));

    expect(h.asked).toHaveLength(MAX_PER_SOURCE);
  });

  it('keeps only the last two rows pointed at', async () => {
    const h = harness({ concurrency: 1 });
    h.prefetch.want('queue', ['busy']);
    for (const id of ['r1', 'r2', 'r3', 'r4']) h.prefetch.soon(id);
    await h.answer('busy');
    await h.answer('r4');
    await h.answer('r3');

    expect(h.asked).toEqual(['busy', 'r4', 'r3']);
  });

  it('leaves a listing that failed alone for a while, then tries it again', async () => {
    const h = harness({ concurrency: 1, retryAfterMs: 60_000 });
    h.prefetch.want('queue', ['a', 'b']);
    await h.fail('a');
    await h.answer('b');
    h.prefetch.want('queue', ['a', 'b']);
    expect(h.asked).toEqual(['a', 'b']);

    h.tick(60_000);
    h.prefetch.want('queue', ['a', 'b']);
    expect(h.asked).toEqual(['a', 'b', 'a']);
  });

  it('starts the first few thumbnails of each listing read, and skips photos with none', async () => {
    const h = harness({ thumbsPerListing: 2 });
    h.prefetch.want('queue', ['a']);
    await h.answer('a', detailOf('a', ['t1', '', 't3', 't4']));

    expect(h.images).toEqual(['t1']); // the first two photos; the second has no thumbnail
  });

  it('starts nothing more once cleared, and a read that lands afterwards warms nothing', async () => {
    const h = harness({ concurrency: 1 });
    h.prefetch.want('queue', ['a', 'b']);
    h.prefetch.clear(); // signed out
    await h.answer('a', detailOf('a', ['t1']));

    expect(h.asked).toEqual(['a']);
    expect(h.images).toEqual([]);
    expect(h.prefetch.active).toBe(0);
  });

  it('survives a read that throws before it starts', () => {
    const prefetch = createPrefetcher({
      read: () => {
        throw new Error('no key');
      },
      has: () => false,
    });
    expect(() => prefetch.want('queue', ['a'])).not.toThrow();
  });
});
