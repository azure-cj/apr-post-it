/**
 * The platform of the website (`npm run build:web`): the same screens, server and accounts as the desktop app, in an
 * ordinary browser. It is the development browser platform (browser.ts) plus what people need to post: signing in
 * with an account, and photos and images that copy and save.
 *
 * What a browser can't do differs in one way a person sees: files go to the browser's own Downloads, named after the
 * listing, and there is no folder to open. So no path is given back (see `saveImages` in index.ts).
 *
 * Drive doesn't let a page read its photos, so they come through the website's own /api/photo (api/photo.ts).
 */

import { UserFacingError } from '../core/types';
import { version } from '../../package.json';
import { createBrowserPlatform, type BrowserPlatformOptions } from './browser';
import type { FirebaseAccess } from './firebase';
import type { Platform, SavedPhoto } from './index';

/** As src-tauri/src/copy_photo.rs MAX_SIDE and images.rs: the longest side of a copied photo, and of one drawn on a flyer. */
const COPY_SIDE = 2048;
const DRAW_SIDE = 2000;

/** Which build of the website this is (vite.config.ts). */
const BUILD: string = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
/** How long the page has to go once it is asked to load again. */
const RELOAD_MS = 10_000;

export interface WebPlatformOptions extends Omit<BrowserPlatformOptions, 'firebase'> {
  /** Sign in with an account. False only in the end-to-end tests, which sign in with a key and reach no Firebase. */
  readonly accounts: boolean;
}

export function createWebPlatform({ accounts, ...options }: WebPlatformOptions): Platform {
  const doFetch = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
  let firebase: Promise<FirebaseAccess> | null = null;

  const fetchPhoto = async (url: string, name: string): Promise<Blob> => {
    const address = photoAddress(url);
    if (!address) throw new UserFacingError(`Could not read ${name}: its address is not a Google Drive photo.`);
    let response: Response;
    try {
      response = await doFetch(address);
    } catch (err) {
      throw new UserFacingError(`Could not read ${name}. Check your connection, then try again.`, err);
    }
    if (!response.ok) throw new UserFacingError(`Could not read ${name}. It may have been moved in Drive, or not be shared.`);
    try {
      return await response.blob();
    } catch (err) {
      throw new UserFacingError(`Could not read ${name}. Check your connection, then try again.`, err);
    }
  };

  const copyPicture = async (png: Blob | Promise<Blob>, name: string): Promise<void> => {
    try {
      // Given as a promise, so Safari still counts it as part of the click that asked.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    } catch (err) {
      // The photo itself failing says more than the clipboard does.
      await png;
      throw new UserFacingError(`This browser did not let Post-It copy ${name}. Use Save instead.`, err);
    }
  };

  return {
    ...createBrowserPlatform(options),
    hasFileSystem: true,

    firebase() {
      if (!accounts) return Promise.resolve(null);
      firebase ??= import('./firebase').then((m) => m.createFirebase(m.firebaseTarget()));
      return firebase;
    },

    copyPhoto: (url, name) => copyPicture(fetchPhoto(url, name).then((photo) => redraw(photo, name, COPY_SIDE, 'image/png')), name),

    async photoData(url, name) {
      return dataUrl(await redraw(await fetchPhoto(url, name), name, DRAW_SIDE, 'image/jpeg'));
    },

    copyImage: (png, name) => copyPicture(pngBlob(png), name),

    async saveImages(property, images) {
      for (const { name, png } of images) download(pngBlob(png), fileName(property, name, 'png'));
      return '';
    },

    async saveRecords(name, csv) {
      download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${clean(name.replace(/\.csv$/, '')) || 'Records'}.csv`);
      return '';
    },

    // Each merge publishes the website again, with its build named in version.json. A page left open since before
    // offers it in the update banner, and loads again.
    async checkUpdate() {
      const response = await doFetch('/version.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`The website answered ${response.status}.`);
      const published = (await response.json()) as { version: string; build: string };
      if (published.build === BUILD) return null;
      return {
        version: published.version === version ? `${version} (${published.build})` : published.version,
        notes: '',
        install() {
          globalThis.location.reload();
          // Still here when the person chose to stay on the page, or it couldn't load.
          return new Promise((_, reject) => setTimeout(() => reject(new Error('The page is still open.')), RELOAD_MS));
        },
      };
    },

    async savePhotos(property, photos, onProgress) {
      const saved: SavedPhoto[] = [];
      let firstError: unknown = null;
      const total = photos.length;
      for (const [done, { name, url }] of photos.entries()) {
        try {
          const photo = await fetchPhoto(url, name);
          const converted = photo.type === 'image/webp';
          if (converted) onProgress?.({ name, step: 'converting', done, total });
          const file = converted ? await redraw(photo, name, Infinity, 'image/jpeg') : photo;
          const as = fileName(property, name, EXTENSIONS[file.type] ?? 'jpg');
          download(file, as);
          saved.push({ name, path: as, ...(converted ? { converted } : {}) });
          onProgress?.({ name, step: 'saved', done, total });
        } catch (err) {
          firstError ??= err;
          onProgress?.({ name, step: 'failed', done, total });
        }
      }
      if (saved.length === 0 && firstError !== null) throw firstError;
      return saved;
    },
  };
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
};

/** The website's own address for a Drive photo's bytes, or null when `url` isn't one of Drive's two photo addresses. */
export function photoAddress(url: string): string | null {
  let at: URL;
  try {
    at = new URL(url.trim());
  } catch {
    return null;
  }
  const id = at.searchParams.get('id');
  if (at.origin !== 'https://drive.google.com' || !id) return null;
  if (at.pathname === '/uc') return `/api/photo?id=${encodeURIComponent(id)}`;
  const width = /^w(\d+)$/.exec(at.searchParams.get('sz') ?? '')?.[1];
  return at.pathname === '/thumbnail' && width ? `/api/photo?id=${encodeURIComponent(id)}&w=${width}` : null;
}

/** "Casa Amara - photo 1.jpg": with no folder per listing, the name says whose photo it is. */
export function fileName(property: string, name: string, extension: string): string {
  const stem = clean(name.replace(/\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i, '')) || 'photo';
  const listing = clean(property);
  return `${listing ? `${listing} - ` : ''}${stem}.${extension}`;
}

/** What no computer allows in a file's name, taken out. */
function clean(text: string): string {
  return text
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/\p{C}/gu, '')
    .slice(0, 80)
    .replace(/^[ .]+|[ .]+$/g, '');
}

/** The photo upright (the browser turns it as the camera held it), no side over `side`, on white where it is see-through. */
async function redraw(photo: Blob, name: string, side: number, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  let pixels: ImageBitmap;
  try {
    pixels = await createImageBitmap(photo);
  } catch (err) {
    throw new UserFacingError(`This browser can't open ${name}. Use Save instead.`, err);
  }
  const scale = Math.min(1, side / Math.max(pixels.width, pixels.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(pixels.width * scale));
  canvas.height = Math.max(1, Math.round(pixels.height * scale));
  const pen = canvas.getContext('2d');
  if (pen) {
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(pixels, 0, 0, canvas.width, canvas.height);
  }
  pixels.close();
  const made = pen ? await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.92)) : null;
  if (!made) throw new UserFacingError(`This browser can't open ${name}. Use Save instead.`);
  return made;
}

function pngBlob(png: Uint8Array): Blob {
  return new Blob([png], { type: 'image/png' });
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function download(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  // After the browser has begun to read it.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
