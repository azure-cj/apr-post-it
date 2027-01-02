/**
 * The only way from the screens and the rules to the OS.
 *
 * Four versions: Tauri's (tauri.ts), the desktop app; the website's (web.ts);
 * a plain browser's (browser.ts), for development against the real web app;
 * and a fake
 * (fake.ts), which is how the screens are tested — no Windows, no WebView,
 * no Rust.
 */

import type { FirebaseAccess } from './firebase';

/** A newer version, signed with the app's key, ready to download. */
export interface AppUpdate {
  readonly version: string;
  /** What changed, as the release says it. Blank when it says nothing. */
  readonly notes: string;
  /**
   * Downloads and installs it, then restarts the app. `progress` gets 0 to 1,
   * or null while the size isn't known. Resolves only if the app didn't close.
   */
  install(progress: (share: number | null) => void): Promise<void>;
}

export interface SavedPhoto {
  readonly name: string;
  readonly path: string;
  /** Drive had it as a WebP; the copy saved is a JPG. Drive's file is unchanged. */
  readonly converted?: boolean;
}

/**
 * One step of a save, as it happens. `done` counts the photos finished before
 * this one, so the step is about photo `done + 1` of `total`.
 */
export interface PhotoProgress {
  readonly name: string;
  /** `converting`: a WebP has arrived and is being turned into a JPG. */
  readonly step: 'converting' | 'saved' | 'failed';
  readonly done: number;
  readonly total: number;
}

export interface Platform {
  /** Put text on the clipboard. The one button that matters. */
  copyText(text: string): Promise<void>;

  /**
   * Put one photo from Drive on the clipboard, as an image to paste into
   * Facebook (AID-245). `name` is how the person knows it ("Photo 3"), for the
   * message when it can't be copied.
   */
  copyPhoto(url: string, name: string): Promise<void>;

  /**
   * One photo from Drive as a `data:image/jpeg;base64,…` address, to draw on
   * a canvas that can still be saved: a canvas a Drive address is drawn on
   * can't be read back, because Drive doesn't allow it. Fetched as copyPhoto
   * fetches it, turned upright, scaled to 2000 px on its longest side at
   * most, and a JPEG whatever Drive had it as. `name` ("Photo 3") is for the
   * message when it can't be read. In a browser (development) it is the
   * address itself: it shows, but a canvas it is drawn on can't be saved.
   */
  photoData(url: string, name: string): Promise<string>;

  /**
   * Put a PNG the page made (a flyer page) on the clipboard, as an image to
   * paste into Facebook. `name` ("Flyer 1") is for the message when it can't
   * be copied.
   */
  copyImage(png: Uint8Array, name: string): Promise<void>;

  /**
   * Save PNGs the page made into Downloads\APG Post-It\<property>, the folder
   * savePhotos uses. Each is named after its `name` (made safe as a photo's
   * is, always .png) and replaces a file of that name: a flyer made again is
   * the newest flyer, not a copy. Returns the folder, or '' on the website,
   * where files go to the browser's Downloads and no folder opens. One that isn't a PNG,
   * or two that would get the same name, and none are saved.
   */
  saveImages(property: string, images: readonly { name: string; png: Uint8Array }[]): Promise<string>;

  /**
   * Save Records' numbers as `<name>.csv` in Downloads\APG Post-It\Records,
   * replacing a file of that name (the same period saved again is the newest).
   * `name` is made safe as a photo's is. Returns the file's full path, or '' on
   * the website, as saveImages does. Through
   * Rust, because the WebView saves one download and quietly refuses the next.
   */
  saveRecords(name: string, csv: string): Promise<string>;

  /** POST JSON to the Apps Script web app, through Rust so cross-site limits don't apply. */
  post(url: string, body: unknown): Promise<unknown>;

  /**
   * Download every photo to Downloads\APG Post-It\<property>. Returns where they
   * went. A WebP is saved as a JPG; only the downloaded copy is converted.
   * `onProgress` hears each step as it happens.
   */
  savePhotos(
    property: string,
    photos: readonly { name: string; url: string }[],
    onProgress?: (progress: PhotoProgress) => void,
  ): Promise<readonly SavedPhoto[]>;

  /** Open a folder in Explorer, or a link in the browser. */
  open(target: string): Promise<void>;

  /** Per-viewer values that may be lost without harm: the last signed-in name, a filter. */
  readLocal(key: string): Promise<string | null>;
  writeLocal(key: string, value: string): Promise<void>;

  /** The key is kept by the OS, never in the WebView. */
  readKey(): Promise<string | null>;
  writeKey(key: string): Promise<void>;

  /**
   * The shared Firebase server: the live project in the installed app, the
   * emulator on this PC in development, and null where there is none. Made on
   * first use, once per window.
   */
  firebase(): Promise<FirebaseAccess | null>;

  /**
   * A newer version of the app from the releases repo, or null when this is
   * the newest or there is nowhere to update from (the browser, development).
   * Rejects only when the check itself failed.
   */
  checkUpdate(): Promise<AppUpdate | null>;

  /**
   * A Windows notification. Asks for permission the first time; resolves
   * quietly when it isn't given or there is none to show (never rejects).
   */
  notify(title: string, body: string): Promise<void>;

  /** True where photos and images can be copied and saved: the desktop app and the website. */
  readonly hasFileSystem: boolean;

  // ---- the window ---------------------------------------------------------
  // The desktop window has no frame of its own (decorations: false), so the
  // app draws minimize, maximize and close. In a browser there is no window
  // to control: `hasWindowControls` is false and these do nothing.

  /** True where the app draws the window's controls. */
  readonly hasWindowControls: boolean;
  minimize(): Promise<void>;
  /** Maximize, or restore if it already is. */
  toggleMaximize(): Promise<void>;
  isMaximized(): Promise<boolean>;
  /** Calls `handler` when the window is maximized or restored, however that happened. Returns a stop function. */
  onMaximizedChange(handler: (maximized: boolean) => void): () => void;
  /**
   * Asks to close, the way Alt+F4 and the taskbar do, so it reaches
   * `onCloseRequested` like they do.
   */
  requestClose(): Promise<void>;
  /**
   * Holds every request to close (the close button, Alt+F4, the taskbar) and
   * calls `handler` instead. The window then closes only through `destroy()`.
   * Returns a stop function.
   */
  onCloseRequested(handler: () => void): () => void;
  /** Closes the window now, without asking again. */
  destroy(): Promise<void>;
}

let current: Platform | null = null;

export function setPlatform(p: Platform): void {
  current = p;
}

export function platform(): Platform {
  if (!current) throw new Error('No platform set. Call setPlatform() at start-up.');
  return current;
}
