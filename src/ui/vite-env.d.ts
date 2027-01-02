/// <reference types="vite/client" />
// Vite's client types: import.meta.env (the UI kit route is development-only)
// and CSS/asset imports.

interface ImportMetaEnv {
  /** The web app's /exec link to build in (src/config.ts). Optional. */
  readonly VITE_SCRIPT_URL?: string;
  /** '1': this is the website (.env.web), not the desktop app. */
  readonly VITE_WEB?: string;
  /** 'live': a development run signs in to live Firebase instead of the emulator. 'off': the website signs in by key (the end-to-end tests). */
  readonly VITE_FIREBASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Which build of the website this is, put in by vite.config.ts. */
declare const __BUILD__: string;
