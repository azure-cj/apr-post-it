// The app and its server for the end-to-end tests, in one process on one port:
//
//   /        the app's own screens, from Vite's dev server (the browser platform is left out of a production build)
//   /exec    the real server code, server/*.gs, on the made-up spreadsheets of src/server-tests/world.ts
//   /reset   POST: throws the spreadsheets away and starts again. Every test begins with it (support/post-it.ts)
//
// VITE_SCRIPT_URL is set to this /exec, which wins over the live link in src/config.ts and over a .env.local, so the
// app under test never reaches the company's web app, its Google Sheets or its Drive.
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'vite';

const port = Number(process.env.PORT);
if (!port) throw new Error('Set PORT.');
const host = '127.0.0.1';
process.env.VITE_SCRIPT_URL = `http://${host}:${port}/exec`;

const http = createHttpServer();
const vite = await createServer({
  // A cache of its own, so a copy already running from `npm run dev` or `tauri dev` is left alone.
  cacheDir: 'node_modules/.vite-e2e',
  appType: 'spa',
  server: { middlewareMode: true, hmr: false, watch: null },
});
const { createWorld, LISTINGS } = await vite.ssrLoadModule('/src/server-tests/world.ts');
const { MORE_LISTINGS } = await vite.ssrLoadModule('/e2e/support/listings.ts');

const start = () => createWorld({ listings: [...LISTINGS, ...MORE_LISTINGS] });
let world = start();

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

http.on('request', async (request, response) => {
  try {
    if (request.method === 'POST' && request.url === '/reset') {
      world = start();
      response.writeHead(204).end();
    } else if (request.method === 'POST' && request.url === '/exec') {
      const reply = world.project.postText(JSON.parse(await bodyOf(request)));
      response.writeHead(200, { 'content-type': 'application/json' }).end(reply);
    } else {
      vite.middlewares(request, response);
    }
  } catch (error) {
    console.error(error);
    response.writeHead(500).end(String(error));
  }
});
http.listen(port, host, () => console.log(`Post-It for the tests: http://${host}:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
