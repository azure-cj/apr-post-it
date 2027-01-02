import { relayPhoto } from './photo';

/** The website's code on Cloudflare (wrangler.jsonc): `/api/photo`, and nothing else under `/api/`. The files don't come here. */
export default {
  fetch(request: Request): Response | Promise<Response> {
    if (new URL(request.url).pathname !== '/api/photo') return new Response('Not found', { status: 404 });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET' } });
    return relayPhoto(request, fetch);
  },
};
