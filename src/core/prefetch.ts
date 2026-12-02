/**
 * Reading listings before they are opened (D45), so a page opens on what is
 * already kept rather than waiting for the server.
 *
 * Screens say which listings they show, in order of how likely each is to be
 * opened next (My queue's Next up first, Find's top rows); a row pointed at
 * jumps the line. The Apps Script server is shared and slow, so this is
 * polite by design:
 *
 * - at most `concurrency` reads at a time (two by default), one after another;
 * - a listing already kept, stale or not, is never read again here: opening
 *   it shows what is kept and reads it again then;
 * - a listing whose read failed is left alone for a while;
 * - each screen's wishes replace its earlier ones, and go when it does, so
 *   moving on stops what it asked for that has not started.
 *
 * Only reads: nothing here writes or posts anything.
 */

import type { PropertyDetail } from './types';

export interface PrefetchDeps {
  /** Reads one listing and keeps it (the directory's `detail`). */
  read(id: string): Promise<PropertyDetail>;
  /** Already kept, or being read: nothing to do. */
  has(id: string): boolean;
  /** Starts a photo thumbnail loading, so the page shows it from the cache. Optional. */
  loadImage?: ((url: string) => void) | undefined;
  /** At most this many reads at once. Default 2. */
  readonly concurrency?: number;
  /** Thumbnails started for each listing read: the first few, as the page shows them. Default 4. */
  readonly thumbsPerListing?: number;
  /** How long a listing that failed is left before it is tried again (ms). Default 5 minutes. */
  readonly retryAfterMs?: number;
  readonly now?: () => number;
}

export interface Prefetcher {
  /**
   * The listings a screen shows, most likely opened first. Replaces what that
   * `source` asked for before; an empty list takes its wishes back.
   */
  want(source: string, ids: readonly string[]): void;
  /** One listing ahead of everything waiting: a row pointed at. */
  soon(id: string): void;
  /** Forgets every wish and every failure, on sign-out. Reads under way finish, and start nothing more. */
  clear(): void;
  /** How many reads are under way (for tests and the curious). */
  readonly active: number;
}

/** Wishes kept per screen, at most: a screen of forty rows reads its first few. */
export const MAX_PER_SOURCE = 10;
/** Rows pointed at, kept at most: running the mouse down a list does not queue the list. */
const MAX_SOON = 2;

export function createPrefetcher(deps: PrefetchDeps): Prefetcher {
  const concurrency = Math.max(1, deps.concurrency ?? 2);
  const thumbs = Math.max(0, deps.thumbsPerListing ?? 4);
  const retryAfterMs = deps.retryAfterMs ?? 5 * 60_000;
  const now = deps.now ?? Date.now;

  /** Newest last: the most recent wish is served first. */
  const sources = new Map<string, readonly string[]>();
  let soonest: string[] = [];
  const running = new Set<string>();
  const failedAt = new Map<string, number>();
  let generation = 0;

  function waiting(id: string): boolean {
    if (!id || running.has(id) || deps.has(id)) return false;
    const failed = failedAt.get(id);
    return failed === undefined || now() - failed >= retryAfterMs;
  }

  /** The next listing to read: pointed at first, then the newest screen's rows in order. */
  function next(): string | undefined {
    for (const id of soonest) if (waiting(id)) return id;
    const order = [...sources.values()].reverse();
    for (const ids of order) for (const id of ids) if (waiting(id)) return id;
    return undefined;
  }

  function pump(): void {
    while (running.size < concurrency) {
      const id = next();
      if (id === undefined) return;
      start(id);
    }
  }

  function start(id: string): void {
    const started = generation;
    running.add(id);
    soonest = soonest.filter((s) => s !== id);
    let read: Promise<PropertyDetail>;
    try {
      read = deps.read(id);
    } catch (err) {
      read = Promise.reject(err);
    }
    read.then(
      (detail) => {
        if (started !== generation) return;
        failedAt.delete(id);
        warmThumbs(detail);
      },
      () => {
        if (started === generation) failedAt.set(id, now());
      },
    ).finally(() => {
      if (started !== generation) return; // cleared meanwhile: not counted any more
      running.delete(id);
      pump();
    });
  }

  function warmThumbs(detail: PropertyDetail): void {
    const load = deps.loadImage;
    if (!load || thumbs === 0) return;
    for (const photo of detail.photos.slice(0, thumbs)) {
      if (!photo.thumb) continue;
      try {
        load(photo.thumb);
      } catch {
        // A thumbnail that can't start loading loads when the page shows it.
      }
    }
  }

  return {
    want(source, ids) {
      const wanted = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, MAX_PER_SOURCE);
      sources.delete(source); // to the end: the newest wish
      if (wanted.length > 0) sources.set(source, wanted);
      pump();
    },
    soon(id) {
      const wanted = id.trim();
      if (!wanted) return;
      soonest = [wanted, ...soonest.filter((s) => s !== wanted)].slice(0, MAX_SOON);
      pump();
    },
    clear() {
      generation++;
      sources.clear();
      soonest = [];
      failedAt.clear();
      running.clear();
    },
    get active() {
      return running.size;
    },
  };
}
