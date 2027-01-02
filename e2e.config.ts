import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

// End-to-end tests of the app's screens in Chromium (npm run test:e2e), on the real server code (server/*.gs) with
// made-up spreadsheets, people and listings. e2e/support/start.mjs starts both; nothing reaches the live web app,
// Google Sheets, Drive or Firebase. What only the desktop has (its own way of saving and copying photos, the window, updates)
// is not covered here: src/platform/tauri.test.ts and the Mac workflow are.
//
// No model is configured, so tests use exact locators and assertions only.
//
// E2E_CDP_ENDPOINT (for example http://127.0.0.1:9222) attaches to a Chromium that is already running instead of
// launching one: useful where the browser download is blocked.
const cdpEndpoint = process.env.E2E_CDP_ENDPOINT;

export default {
  tests: ['e2e/**/*.e2e.ts'],
  // Every test starts the one server's records again (POST /reset), so two can't run at once.
  workers: 1,
  retries: 0,
  targets: [
    {
      engine: web({
        timezoneId: 'Asia/Manila',
        initScripts: [{ path: 'e2e/support/fixed-clock.js' }],
        connect: cdpEndpoint ? { cdpEndpoint: () => cdpEndpoint } : undefined,
      }),
      app: {
        url: 'http://127.0.0.1:0',
        identity: 'apg-post-it',
        // Copy and paste, which a headless browser refuses unless it is asked for.
        permissions: { 'clipboard-read': 'grant', 'clipboard-write': 'grant' },
        command: { executable: process.execPath, args: ['e2e/support/start.mjs'], env: { PORT: '{port}' }, log: '.e2e/logs/app.log' },
      },
    },
  ],
} satisfies E2EConfig;
