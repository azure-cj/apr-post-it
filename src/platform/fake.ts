/**
 * The platform with no OS behind it: everything in memory. It is the test
 * double; it holds no data of its own; each test scripts the replies it needs.
 * (`npm run dev` uses platform/browser.ts, against the real web app.)
 *
 * A test scripts what the web app answers, per action, and afterwards reads
 * what was copied, opened, posted and saved:
 *
 *   const fake = createFakePlatform({
 *     replies: {
 *       ping: { ok: true, name: 'Jan Dela Cruz', role: 'Intern' },
 *       logPost: { ok: false, error: 'cooldown', nextAllowed: '2026-11-07' },
 *       property: (body) => ({ ok: true, id: body['id'], publicText: '…' }),
 *       posts: new Error('offline'),            // the trip itself fails
 *       assignments: fakeHttpError(503),        // an HTTP failure
 *     },
 *   });
 *   setPlatform(fake);
 *   …
 *   expect(fake.copied).toEqual(['FOR SALE — …']);
 *   expect(fake.posts.map((p) => p.action)).toEqual(['ping', 'property']);
 *
 * Where the real platform has rules a caller can see, the fake keeps them:
 * the body goes through JSON, photos are named and numbered the way
 * src-tauri/src/names.rs names them, only Google Drive addresses are
 * downloaded, only https:// links and the photo folders are opened, and an
 * empty key removes the key. Only PNGs are copied or saved as images, and a
 * saved image replaces a file of the same name. photoData answers with a tiny
 * real JPEG that names the photo (fakePhotoData), so it loads with no network.
 */

import { UserFacingError } from '../core/types';
import type { FirebaseAccess } from './firebase';
import type { Platform, SavedPhoto } from './index';

/**
 * What `post` answers for one action:
 * - a function: called with the request body (as the server would read it)
 *   and the address; what it returns, resolves with or throws is the answer;
 * - an Error: the trip fails with it, as when Google cannot be reached;
 * - anything else: the reply, copied fresh for each call. A string is
 *   returned as text, which is how a sign-in page arrives.
 */
export type FakeReply =
  | ((body: Readonly<Record<string, unknown>>, url: string) => unknown)
  | Error
  | string
  | number
  | boolean
  | null
  | Readonly<Record<string, unknown>>
  | readonly unknown[];

/** Every method of the platform, by name. */
export type FakeMethod = Exclude<keyof Platform, 'hasFileSystem' | 'hasWindowControls'>;

export interface FakePlatformOptions {
  /** What `post` answers, by the `action` in the request body. */
  readonly replies?: Readonly<Record<string, FakeReply>>;
  /** What `post` answers for an action with no reply of its own. Default: the call fails, naming the action. */
  readonly otherwise?: FakeReply;
  /** A key already saved, as if entered on an earlier run. */
  readonly key?: string | null;
  /** Values already kept by readLocal / writeLocal. */
  readonly local?: Readonly<Record<string, string>>;
  /** Photos whose download fails, by name or address: a partial save, or none. */
  readonly failingPhotos?: readonly string[];
  /** Methods that fail, with the sentence each fails with. */
  readonly failures?: Readonly<Partial<Record<FakeMethod, string>>>;
  /** Milliseconds every call takes, to see loading states in the browser. Default 0. */
  readonly delayMs?: number;
  /** Default false: in a browser, nothing can be saved to disk or opened in Explorer. */
  readonly hasFileSystem?: boolean;
  /** Default false: in a browser there is no window to minimize or close. True draws the controls anyway. */
  readonly hasWindowControls?: boolean;
  /** What `firebase()` gives. Default null: no Firebase. */
  readonly firebase?: FirebaseAccess | null;
  /** A newer version `checkUpdate()` offers. Default none. */
  readonly update?: { readonly version: string; readonly notes?: string };
}

/** What has happened to the fake's window. */
export interface FakeWindow {
  readonly minimized: boolean;
  readonly maximized: boolean;
  /** Closed for good, by destroy(). */
  readonly destroyed: boolean;
  /** How many times something asked to close it. */
  readonly closeRequests: number;
}

export interface FakePost {
  readonly url: string;
  /** The body as the server would read it: through JSON. */
  readonly body: unknown;
  /** The body's `action`, or '' when it has none. */
  readonly action: string;
}

export interface FakeSave {
  readonly property: string;
  readonly photos: readonly { readonly name: string; readonly url: string }[];
  /** What the call resolved with. Empty when it failed. */
  readonly saved: readonly SavedPhoto[];
}

export interface FakeImage {
  readonly name: string;
  /** A copy of the bytes as they were when the call was made. */
  readonly png: Uint8Array;
}

export interface FakeImageSave {
  readonly property: string;
  readonly images: readonly FakeImage[];
  /** What the call resolved with. '' when it failed. */
  readonly folder: string;
  /** The file each image went to, in order. Empty when it failed. */
  readonly paths: readonly string[];
}

export interface FakePlatform extends Platform {
  /** Everything copied, oldest first. */
  readonly copied: readonly string[];
  /** Every photo copied to the clipboard, by its address, oldest first. */
  readonly copiedPhotos: readonly string[];
  /** Every photo photoData answered with, by its address, oldest first. */
  readonly photosRead: readonly string[];
  /** Every image copied to the clipboard, oldest first. */
  readonly copiedImages: readonly FakeImage[];
  /** Every saveImages call, oldest first, including those that failed. */
  readonly imageSaves: readonly FakeImageSave[];
  /** Every saveRecords call that saved, oldest first. */
  readonly recordSaves: readonly { readonly name: string; readonly csv: string; readonly path: string }[];
  /** Every notification shown, oldest first. */
  readonly notified: readonly { readonly title: string; readonly body: string }[];
  /** Every version installed through checkUpdate, oldest first. */
  readonly installed: readonly string[];
  /** Every link and folder opened, oldest first. */
  readonly opened: readonly string[];
  /** Every request to the web app, oldest first. */
  readonly posts: readonly FakePost[];
  /** Every savePhotos call, oldest first, including those that failed. */
  readonly saves: readonly FakeSave[];
  /** Changes what `post` answers for an action, from the next call on. */
  reply(action: string, reply: FakeReply): void;
  /** The window, as the calls left it. */
  readonly window: FakeWindow;
  /**
   * Closing from outside the app, as Alt+F4 or the taskbar do: held and handed
   * to onCloseRequested, or the window closes when nobody is listening.
   */
  closeFromOutside(): void;
  /** Maximizing or restoring from outside the app: Win+Up, a snap, a double-click. */
  setMaximizedFromOutside(maximized: boolean): void;
}

/** Where the fake pretends the Downloads folder is. */
export const FAKE_DOWNLOADS = 'C:\\Users\\Intern\\Downloads';
/** Where the fake pretends photos go: one folder per listing inside it. */
export const FAKE_PHOTOS_FOLDER = `${FAKE_DOWNLOADS}\\APG Post-It`;

/** A real 1×1 white JPEG (greyscale, baseline; 332 bytes), base64. */
const WHITE_PIXEL_JPEG =
  '/9j/4AAQSkZJRgABAgAAAQABAAD/wAALCAABAAEBAREA/9sAQwAQCwwODAoQDg0OEhEQExgoGhgWFhgxIyUdKDozPTw5Mzg3QEhcTkBEV0U3OFBtUVdfYmdoZz5NcXlw' +
  'ZHhcZWdj/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2Jy' +
  'ggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJ' +
  'ytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APQK/9k=';

/**
 * What the fake's photoData answers for a photo: a real 1×1 white JPEG as a
 * data: address, which an <img> or a canvas loads with no network (jsdom
 * too), with the photo's address in a JPEG comment so each photo's differs.
 * A test compares what it finds with this.
 */
export function fakePhotoData(url: string): string {
  const jpeg = Uint8Array.from(atob(WHITE_PIXEL_JPEG), (c) => c.charCodeAt(0));
  const note = new TextEncoder().encode(url).subarray(0, 0xfffd); // a segment holds 65,533 bytes
  const comment = [0xff, 0xfe, (note.length + 2) >> 8, (note.length + 2) & 0xff, ...note];
  // The comment goes straight after the start-of-image marker.
  const bytes = [...jpeg.subarray(0, 2), ...comment, ...jpeg.subarray(2)];
  return `data:image/jpeg;base64,${btoa(String.fromCharCode(...bytes))}`;
}

/** An HTTP failure, for a reply: core/backend.ts reads its `status`. */
export function fakeHttpError(status: number): Error & { readonly status: number } {
  return Object.assign(new Error(`The web app answered with HTTP ${status}.`), { status });
}

export function createFakePlatform(options: FakePlatformOptions = {}): FakePlatform {
  const replies = new Map<string, FakeReply>(Object.entries(options.replies ?? {}));
  const local = new Map<string, string>(Object.entries(options.local ?? {}));
  const failing = new Set(options.failingPhotos ?? []);
  const failures = options.failures ?? {};
  const delayMs = options.delayMs ?? 0;

  let key: string | null = options.key?.trim() || null;
  const files = new Set<string>(); // lower-cased: Windows compares names that way

  const win = { minimized: false, maximized: false, destroyed: false, closeRequests: 0 };
  const closeHandlers = new Set<() => void>();
  const maximizedHandlers = new Set<(maximized: boolean) => void>();
  const setMaximized = (maximized: boolean): void => {
    if (win.maximized === maximized) return;
    win.maximized = maximized;
    for (const handler of [...maximizedHandlers]) handler(maximized);
  };
  const askToClose = (): void => {
    if (win.destroyed) return;
    win.closeRequests++;
    // As Tauri does: with nobody listening, a request to close closes.
    if (closeHandlers.size === 0) win.destroyed = true;
    for (const handler of [...closeHandlers]) handler();
  };

  const copied: string[] = [];
  const copiedPhotos: string[] = [];
  const photosRead: string[] = [];
  const copiedImages: FakeImage[] = [];
  const imageSaves: FakeImageSave[] = [];
  const recordSaves: { name: string; csv: string; path: string }[] = [];
  const opened: string[] = [];
  const installed: string[] = [];
  const notified: { title: string; body: string }[] = [];
  const posts: FakePost[] = [];
  const saves: FakeSave[] = [];

  /** Waits as a real call would, then fails if the test asked for that. */
  const begin = async (method: FakeMethod): Promise<void> => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const failure = failures[method];
    if (failure !== undefined) throw new UserFacingError(failure);
  };

  /** The path a photo would be saved to, numbered as Explorer does when the name is taken. */
  const claim = (folder: string, name: string, asJpeg = false): string => {
    const { stem, ext: own } = safeFileName(name);
    const ext = asJpeg ? 'jpg' : own;
    for (let n = 1; ; n++) {
      const path = `${folder}\\${n === 1 ? stem : `${stem} (${n})`}.${ext}`;
      if (!files.has(path.toLowerCase())) {
        files.add(path.toLowerCase());
        return path;
      }
    }
  };

  return {
    hasFileSystem: options.hasFileSystem ?? false,

    async firebase() {
      await begin('firebase');
      return options.firebase ?? null;
    },

    async notify(title, body) {
      await begin('notify');
      notified.push({ title, body });
    },
    notified,

    async checkUpdate() {
      await begin('checkUpdate');
      const offered = options.update;
      if (!offered) return null;
      return {
        version: offered.version,
        notes: offered.notes ?? '',
        async install(progress) {
          progress(0);
          progress(1);
          installed.push(offered.version);
        },
      };
    },
    installed,
    copied,
    copiedPhotos,
    photosRead,
    copiedImages,
    imageSaves,
    recordSaves,
    opened,
    posts,
    saves,

    reply(action, reply) {
      replies.set(action, reply);
    },

    hasWindowControls: options.hasWindowControls ?? false,
    window: win,
    closeFromOutside: askToClose,
    setMaximizedFromOutside: setMaximized,

    async minimize() {
      await begin('minimize');
      win.minimized = true;
    },

    async toggleMaximize() {
      await begin('toggleMaximize');
      setMaximized(!win.maximized);
    },

    async isMaximized() {
      await begin('isMaximized');
      return win.maximized;
    },

    onMaximizedChange(handler) {
      maximizedHandlers.add(handler);
      return () => maximizedHandlers.delete(handler);
    },

    async requestClose() {
      await begin('requestClose');
      askToClose();
    },

    onCloseRequested(handler) {
      closeHandlers.add(handler);
      return () => closeHandlers.delete(handler);
    },

    async destroy() {
      await begin('destroy');
      win.destroyed = true;
    },

    async copyText(text) {
      await begin('copyText');
      copied.push(text);
    },

    async copyPhoto(url, name) {
      await begin('copyPhoto');
      // As in Rust (copy_photo.rs): the address first, then the download.
      const refusal = refuse(url);
      if (refusal) throw new UserFacingError(`Refused to download "${name}": its address ${refusal}.`);
      if (failing.has(url) || failing.has(name)) throw new UserFacingError(`Could not download "${name}": the connection failed.`);
      copiedPhotos.push(url);
    },

    async photoData(url, name) {
      await begin('photoData');
      // As in Rust (images.rs): the address first, then the download.
      const refusal = refuse(url);
      if (refusal) throw new UserFacingError(`Refused to download "${name}": its address ${refusal}.`);
      if (failing.has(url) || failing.has(name)) throw new UserFacingError(`Could not download "${name}": the connection failed.`);
      photosRead.push(url);
      return fakePhotoData(url);
    },

    async copyImage(png, name) {
      await begin('copyImage');
      if (!isPng(png)) throw new UserFacingError(`Could not copy "${name}": it is not a PNG image.`);
      copiedImages.push({ name, png: png.slice() });
    },

    async saveImages(property, images) {
      const asked = images.map(({ name, png }) => ({ name, png: png.slice() }));
      try {
        await begin('saveImages');
        // As in Rust: every image is checked first, and one bad one saves none.
        if (asked.length === 0) throw new UserFacingError('There were no images to save.');
        const named: { name: string; stem: string }[] = [];
        for (const { name, png } of asked) {
          if (!isPng(png)) throw new UserFacingError(`"${name}" is not a PNG image, so nothing was saved.`);
          const { stem } = safeFileName(name);
          const first = named.find((n) => n.stem.toLowerCase() === stem.toLowerCase());
          if (first) {
            throw new UserFacingError(`"${first.name}" and "${name}" would both be saved as ${stem}.png, so nothing was saved.`);
          }
          named.push({ name, stem });
        }
        const folder = `${FAKE_PHOTOS_FOLDER}\\${safeFolderName(property)}`;
        // Replaced, not numbered. A photo saved later under the name is numbered past it.
        const paths = named.map(({ stem }) => `${folder}\\${stem}.png`);
        for (const path of paths) files.add(path.toLowerCase());
        imageSaves.push({ property, images: asked, folder, paths });
        return folder;
      } catch (err) {
        imageSaves.push({ property, images: asked, folder: '', paths: [] });
        throw err;
      }
    },

    async saveRecords(name, csv) {
      await begin('saveRecords');
      // As in Rust: nothing to save is refused, and a file of the name is replaced.
      if (csv === '') throw new UserFacingError('There was nothing to save.');
      const { stem } = safeFileName(name.trim().replace(/\.csv$/i, ''));
      const path = `${FAKE_PHOTOS_FOLDER}\\Records\\${stem}.csv`;
      files.add(path.toLowerCase());
      recordSaves.push({ name, csv, path });
      return path;
    },

    async post(url, body) {
      await begin('post');
      const sent = throughJson(body); // what Rust sends is JSON.stringify(body)
      const action = actionOf(sent);
      posts.push({ url, body: sent, action });

      const reply = replies.has(action) ? replies.get(action) : options.otherwise;
      if (reply === undefined) {
        throw new Error(`The fake platform has no reply for "${action || '(no action)'}". Add one to replies.`);
      }
      if (typeof reply === 'function') return throughJson(await reply(recordOf(sent), url));
      if (reply instanceof Error) throw reply;
      return throughJson(reply);
    },

    async savePhotos(property, photos, onProgress) {
      const asked = photos.map(({ name, url }) => ({ name, url }));
      const record = (saved: readonly SavedPhoto[]): void => {
        saves.push({ property, photos: asked, saved });
      };
      try {
        await begin('savePhotos');
        // As in Rust: every address is checked first, and one bad one saves nothing.
        for (const photo of asked) {
          const refusal = refuse(photo.url);
          if (refusal) {
            throw new UserFacingError(
              `Refused to download "${photo.name}": its address ${refusal}. Nothing was saved.`,
            );
          }
        }
      } catch (err) {
        record([]);
        throw err;
      }

      const folder = `${FAKE_PHOTOS_FOLDER}\\${safeFolderName(property)}`;
      // As in Rust: a WebP (here, one whose name or address says webp) is saved
      // as a JPG, and each step is reported as it happens.
      const saved: SavedPhoto[] = [];
      const total = asked.length;
      for (const [done, photo] of asked.entries()) {
        const step = (s: 'converting' | 'saved' | 'failed'): void => onProgress?.({ name: photo.name, step: s, done, total });
        if (failing.has(photo.name) || failing.has(photo.url)) {
          step('failed');
          continue;
        }
        const webp = /webp/i.test(photo.name) || /webp/i.test(photo.url);
        if (webp) {
          step('converting');
          if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
          saved.push({ name: photo.name, path: claim(folder, photo.name, true), converted: true });
        } else {
          saved.push({ name: photo.name, path: claim(folder, photo.name) });
        }
        step('saved');
      }
      record(saved);

      // As in Rust: the ones that worked are returned; none at all is an error.
      const first = asked[0];
      if (first && saved.length === 0) {
        const why = `Could not download "${first.name}".`;
        throw new UserFacingError(asked.length === 1 ? why : `None of the ${asked.length} photos were saved. ${why}`);
      }
      return saved;
    },

    async open(target) {
      await begin('open');
      const what = target.trim();
      // As the capability file allows: https:// links, and the photo folders.
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(what) && !/^file:/i.test(what)) {
        if (!/^https:\/\//i.test(what)) {
          throw new UserFacingError(`Post-It opens only https:// links, so it did not open ${what}.`);
        }
      } else if (!isInside(what, FAKE_PHOTOS_FOLDER)) {
        throw new UserFacingError(
          `Post-It opens only its own photo folders, in Downloads\\APG Post-It, so it did not open ${what}.`,
        );
      }
      opened.push(what);
    },

    async readLocal(name) {
      await begin('readLocal');
      return local.get(name) ?? null;
    },

    async writeLocal(name, value) {
      await begin('writeLocal');
      local.set(name, value);
    },

    async readKey() {
      await begin('readKey');
      return key;
    },

    async writeKey(value) {
      await begin('writeKey');
      // As in src-tauri/src/key.rs.
      const trimmed = value.trim();
      if ([...trimmed].length > 512) {
        throw new UserFacingError('That is too long to be a key (the most is 512 characters). Check what was pasted.');
      }
      if (/\p{Cc}/u.test(trimmed)) throw new UserFacingError('A key is one line of text. Check what was pasted.');
      key = trimmed || null;
    },
  };
}

function actionOf(body: unknown): string {
  const action = recordOf(body)['action'];
  return typeof action === 'string' ? action : '';
}

function recordOf(body: unknown): Readonly<Record<string, unknown>> {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Readonly<Record<string, unknown>>)
    : {};
}

/** A fresh copy as JSON carries it, so neither side holds the other's objects. */
function throughJson(value: unknown): unknown {
  const text = JSON.stringify(value);
  return text === undefined ? undefined : (JSON.parse(text) as unknown);
}

/** As src-tauri/src/photos.rs `sniff`: a PNG is known by its first eight bytes. */
function isPng(bytes: Uint8Array): boolean {
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
}

function isInside(path: string, folder: string): boolean {
  const norm = (p: string): string => p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  const p = norm(path);
  const f = norm(folder);
  return (p === f || p.startsWith(`${f}\\`)) && !p.split('\\').includes('..');
}

// ------------------------------------------------- the real platform's rules, in miniature

/** As src-tauri/src/hosts.rs: Google Drive's addresses, over https, and nothing else. */
function refuse(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    return 'is not a web address';
  }
  if (url.protocol !== 'https:') return 'is not an https:// address';
  const host = url.hostname;
  const isDrive =
    host === 'drive.google.com' ||
    host === 'drive.usercontent.google.com' ||
    /^([a-z0-9-]+\.)+googleusercontent\.com$/.test(host);
  if (!isDrive) {
    return `points to ${host}, and photos may only come from drive.google.com, drive.usercontent.google.com, *.googleusercontent.com`;
  }
  if (url.username || url.password) return 'carries a user name or password';
  if (url.port) return 'names a port';
  return null;
}

const FORBIDDEN = /[<>:"/\\|?*]/g;
/** Rust's char::is_whitespace: Unicode White_Space. */
const WHITESPACE = /[\t\n\v\f\r \u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g;
const INVISIBLE = /[\p{Cc}\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]/gu;
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;
const IMAGE_EXTENSION = /\.(jpe?g|jpe|jfif|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i;

/** As names.rs: what Windows refuses becomes _, and nothing is left that Windows would trim. */
function clean(raw: string, max: number): string | null {
  const mapped = raw
    .replace(FORBIDDEN, '_')
    .replace(WHITESPACE, ' ')
    .replace(INVISIBLE, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '');
  const cut = [...mapped].slice(0, max).join('').replace(/[ .]+$/, '');
  if (!cut) return null;
  return RESERVED.test(cut.split('.')[0]!.trimEnd()) ? `_${cut}` : cut;
}

/** The folder a listing's photos go in, as Rust names it. */
export function safeFolderName(property: string): string {
  return clean(property, 64) ?? 'Property';
}

function safeFileName(name: string): { stem: string; ext: string } {
  const trimmed = name.trim();
  const ext = IMAGE_EXTENSION.exec(trimmed)?.[1]?.toLowerCase();
  const stem = clean(ext ? trimmed.slice(0, -(ext.length + 1)) : trimmed, 64) ?? 'photo';
  // Rust takes the extension from the downloaded bytes; the fake has none, so it trusts the name.
  if (ext === undefined || ext === 'jpeg' || ext === 'jpe' || ext === 'jfif') return { stem, ext: 'jpg' };
  return { stem, ext: ext === 'tiff' ? 'tif' : ext };
}
