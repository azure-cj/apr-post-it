/// <reference types="vite/client" />
// Vite's client types: import.meta.env (the UI kit route is development-only)
// and CSS/asset imports.

interface ImportMetaEnv {
  /** The web app's /exec link to build in (src/config.ts). Optional. */
  readonly VITE_SCRIPT_URL?: string;
  /** 'live': a development run signs in to live Firebase instead of the emulator. */
  readonly VITE_FIREBASE?: string;
  /** 'keystone' or 'list-it': whose accounts this build signs in with (src/config.ts). Optional. */
  readonly VITE_ACCOUNTS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
