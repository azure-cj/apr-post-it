/**
 * `GET /api/photo?id=<Drive file id>[&w=<width>]`, on the website's own address: one listing photo's bytes from Google
 * Drive. Drive shows a photo on another site's page but doesn't let the page read it, which copying, saving and
 * drawing on a flyer all need. The desktop app fetches the same addresses itself, in Rust (src-tauri/src/hosts.rs,
 * photos.rs), and the same rules hold here: only Drive, at every redirect, and only bytes that are a photo.
 *
 * It holds no key and signs in to nothing, so it reaches only what anyone with the link can open already.
 * A Vercel function (vercel.json). With `w`, Drive's own copy that wide; without, the photo as it was uploaded.
 */

/** As MAX_PHOTO_BYTES in src-tauri/src/photos.rs. */
export const MAX_PHOTO_BYTES = 50 * 1024 * 1024;
const MAX_REDIRECTS = 5;

export function GET(request: Request): Promise<Response> {
  return relayPhoto(request, fetch);
}

export async function relayPhoto(request: Request, doFetch: typeof fetch): Promise<Response> {
  // For this site's own pages, not a way for other sites to serve photos. Browsers send this header themselves.
  const from = request.headers.get('sec-fetch-site');
  if (from !== null && from !== 'same-origin') return refuse(403, 'Only Post-It’s own pages may ask for a photo.');

  const asked = new URL(request.url).searchParams;
  const id = asked.get('id') ?? '';
  const width = asked.get('w');
  if (!/^[\w-]{1,128}$/.test(id)) return refuse(400, 'That is not a photo’s id.');
  if (width !== null && !/^[1-9]\d{1,3}$/.test(width)) return refuse(400, 'That is not a width.');

  let address = new URL(
    width === null ? `https://drive.google.com/uc?export=download&id=${id}` : `https://drive.google.com/thumbnail?id=${id}&sz=w${width}`,
  );
  let answer: Response;
  try {
    for (let hop = 0; ; hop += 1) {
      answer = await doFetch(address, { redirect: 'manual', signal: request.signal });
      const next = answer.status >= 300 && answer.status < 400 ? answer.headers.get('location') : null;
      if (next === null) break;
      await answer.body?.cancel();
      address = new URL(next, address);
      if (hop === MAX_REDIRECTS || !isDrive(address)) return refuse(502, 'Drive did not give the photo.');
    }
  } catch {
    return refuse(502, 'Google Drive could not be reached.');
  }
  if (!answer.ok || !answer.body) {
    await answer.body?.cancel();
    return refuse(answer.status === 404 ? 404 : 502, 'Drive did not give the photo.');
  }

  // Look at the first bytes before passing any on: a sign-in page is not a photo, whatever it says it is.
  const reader = answer.body.getReader();
  let head = new Uint8Array(0);
  while (head.length < 12) {
    const { done, value } = await reader.read();
    if (done) break;
    const joined = new Uint8Array(head.length + value.length);
    joined.set(head);
    joined.set(value, head.length);
    head = joined;
  }
  const type = photoType(head);
  if (!type) {
    await reader.cancel();
    return refuse(502, 'Drive did not give a photo. It may not be shared with anyone who has the link.');
  }

  let size = head.length;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(head);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) return controller.close();
      size += value.length;
      if (size > MAX_PHOTO_BYTES) {
        await reader.cancel();
        controller.error(new Error('The photo is too large.'));
        return;
      }
      controller.enqueue(value);
    },
    cancel: (why) => reader.cancel(why),
  });
  return new Response(body, {
    headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=3600' },
  });
}

/** As src-tauri/src/hosts.rs `check`. */
function isDrive(address: URL): boolean {
  const { hostname } = address;
  return (
    address.protocol === 'https:' &&
    address.port === '' &&
    address.username === '' &&
    address.password === '' &&
    (hostname === 'drive.google.com' || hostname === 'drive.usercontent.google.com' || /^([\w-]+\.)+googleusercontent\.com$/.test(hostname))
  );
}

function photoType(b: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && text(1, 8) === 'PNG\r\n\x1a\n') return 'image/png';
  if (text(0, 6) === 'GIF87a' || text(0, 6) === 'GIF89a') return 'image/gif';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  if (text(4, 8) === 'ftyp') {
    const brand = text(8, 12);
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (/^(hei[cxms]|hev[cx]|mif1|msf1)$/.test(brand)) return 'image/heic';
  }
  return null;
}

function refuse(status: number, why: string): Response {
  return new Response(why, { status, headers: { 'content-type': 'text/plain;charset=utf-8', 'cache-control': 'no-store' } });
}
