import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

// The website as it is built (npm run build:web first) and as Cloudflare serves it, with its headers and its server code,
// on this computer (npm run test:e2e:published). Nobody signs in there, and no test asks Drive for a photo.
const cdpEndpoint = process.env.E2E_CDP_ENDPOINT;

export default {
  tests: ['e2e/published/*.e2e.ts'],
  workers: 1,
  retries: 0,
  targets: [
    {
      engine: web({ connect: cdpEndpoint ? { cdpEndpoint: () => cdpEndpoint } : undefined }),
      app: {
        url: 'http://127.0.0.1:0',
        identity: 'apg-post-it-published',
        command: {
          executable: process.execPath,
          args: ['node_modules/wrangler/bin/wrangler.js', 'dev', '--ip', '127.0.0.1', '--port', '{port}', '--inspector-port', '0', '--show-interactive-dev-session=false'],
          startupTimeout: 90_000,
          log: '.e2e/logs/published.log',
        },
      },
    },
  ],
} satisfies E2EConfig;
