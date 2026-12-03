import { NextResponse, type NextRequest } from 'next/server';
import { BACKEND_TIMEOUT_MS } from '@/lib/api/backend';
import { fileRequest, MAIL_FILE_PREFIX, messageFrom, type BackendMessageDetail } from '@/lib/api/mail';
import { sessionToken } from '@/lib/auth/server-token';
import { backendUrl } from '@/lib/runtime-config';
import { MAX_SEND_REQUEST_BYTES, retryAfterSeconds, SEND_PATH, SEND_RECORD_PATH, sendProblemFrom, sendRecordFrom, validIdempotencyKey } from '@/lib/send';

/**
 * The backend's files and message bodies, for the browser (SkyMail is a BFF:
 * the browser never reaches skymail-backend). Only three shapes pass
 * (src/lib/api/mail.ts fileRequest), each read as the signed-in person, whose
 * access the backend checks:
 *
 * - a message with its body, as the reading pane draws it (JSON);
 * - an attachment, with its type, disposition and sandbox as the backend set
 *   them (SPEC §6.6: allow-listed type, nosniff, inline only for images);
 * - a remote image through the backend's proxy (ticket 23's 03.12 decision).
 *
 * - a send's record (GET /v1/me/sends/{id}), polled after a send (ticket 24).
 *
 * A GET changes nothing: the backend marks nothing read on one. A request
 * another site starts (Sec-Fetch-Site same-site or cross-site) is 403.
 *
 * One POST passes: a new message (POST /v1/me/messages, JSON or multipart,
 * with its Idempotency-Key), from this site's own pages only
 * (Sec-Fetch-Site: same-origin).
 */
export const dynamic = 'force-dynamic';

/** The policy of an answer that is data, not a page (the proxy leaves this route's answers to it). */
const NOTHING = "default-src 'none'; frame-ancestors 'none'; sandbox";

/** An answer without a body. */
const empty = (status: number) => new NextResponse(null, { status, headers: { 'Content-Security-Policy': NOTHING, 'Cache-Control': 'no-store' } });

const PASSED_HEADERS = ['content-type', 'content-disposition', 'content-length', 'content-security-policy'];

/** JSON the browser may read, never a page. */
const data = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { 'Content-Security-Policy': NOTHING, 'Cache-Control': 'no-store', ...headers } });

/** How long a send may take here: the backend gives Graph up to 10 minutes; past this the window polls the record instead. */
const SEND_TIMEOUT_MS = 5 * 60_000;

/** A send's record: what the window polls after a send, never the POST again. */
async function sendRecord(path: string, accessToken: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${path}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
  } catch {
    return empty(502);
  }
  if (!response.ok) return empty(response.status === 401 || response.status === 403 || response.status === 404 ? response.status : 502);
  const record = sendRecordFrom(await response.json().catch(() => null));
  return record ? data(200, record) : empty(502);
}

export async function GET(request: NextRequest): Promise<Response> {
  const url = new URL(request.url);
  const sendPath = url.pathname.slice(MAIL_FILE_PREFIX.length);
  if (url.pathname.startsWith(`${MAIL_FILE_PREFIX}/`) && SEND_RECORD_PATH.test(sendPath) && (url.search === '' || url.search === '?')) {
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') return empty(403);
    const token = await sessionToken();
    if (!token?.accessToken || token.error) return empty(401);
    return sendRecord(sendPath, token.accessToken);
  }
  const asked = fileRequest(url.pathname, url.search);
  if (!asked) return empty(404);
  // Only this site's own pages ask (or the person, typing the address): another
  // site's image or link would otherwise log DK opening a message and fetch a
  // remote image (the sender's tracking pixel) as the signed-in person.
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return empty(403);
  const token = await sessionToken();
  if (!token?.accessToken || token.error) return empty(401);

  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${asked.path}`, {
      headers: { Authorization: `Bearer ${token.accessToken}`, Accept: asked.kind === 'message' ? 'application/json' : '*/*' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(asked.kind === 'message' ? BACKEND_TIMEOUT_MS : 60_000),
    });
  } catch {
    return empty(502);
  }
  if (!response.ok) return empty(response.status === 401 || response.status === 403 || response.status === 404 ? response.status : 502);

  if (asked.kind === 'message') {
    let detail: BackendMessageDetail;
    try {
      detail = (await response.json()) as BackendMessageDetail;
    } catch {
      return empty(502);
    }
    return NextResponse.json(messageFrom(detail, detail), { headers: { 'Cache-Control': 'private, no-store', 'Content-Security-Policy': NOTHING } });
  }

  const headers = new Headers({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  for (const name of PASSED_HEADERS) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has('content-type')) headers.set('content-type', 'application/octet-stream');
  // The backend sandboxes every file but a PDF, which only downloads (attachment); none may be framed.
  if (!headers.has('content-security-policy')) headers.set('content-security-policy', "frame-ancestors 'none'");
  return new NextResponse(response.body, { status: 200, headers });
}

/** A stream of `body` that fails once more than `limit` bytes have passed; `over()` says it did. */
function capped(body: ReadableStream<Uint8Array>, limit: number) {
  let seen = 0;
  let over = false;
  const stream = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > limit) {
          over = true;
          controller.error(new Error('send body over the limit'));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  return { stream, over: () => over };
}

const TOO_LARGE = { code: 'mail.too_large', status: 413, params: {} };

/**
 * A new message (ticket 24): the body streams to POST /v1/me/messages as it
 * came (JSON, or multipart with the files), cut at 32 MB, with the window's
 * Idempotency-Key. The proxy does not run here (src/proxy.ts): it would
 * buffer the body and cut it at 10 MB; the session is checked here. The
 * answer comes back as data: the send's record (202), or the refusal's code
 * and the params the window reads, with Retry-After (never the backend's
 * message). No answer from the backend is 504: the message may have gone,
 * and the same key again is safe (the backend never sends it twice).
 */
export async function POST(request: NextRequest): Promise<Response> {
  const url = new URL(request.url);
  // Every other path here is read only.
  if (url.pathname !== `${MAIL_FILE_PREFIX}${SEND_PATH}` || (url.search !== '' && url.search !== '?')) return empty(405);
  // A form on another site, or a page without the header, never sends as the signed-in person.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return empty(403);
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!type.startsWith('application/json') && !type.startsWith('multipart/form-data')) return empty(415);
  const length = Number(request.headers.get('content-length') ?? '0');
  if (!Number.isFinite(length) || length >= MAX_SEND_REQUEST_BYTES) return data(413, TOO_LARGE);
  const token = await sessionToken();
  if (!token?.accessToken || token.error) return empty(401);
  if (!request.body) return empty(400);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.accessToken}`,
    Accept: 'application/json',
    'Content-Type': request.headers.get('content-type') ?? '',
  };
  if (length > 0) headers['Content-Length'] = String(length);
  const key = request.headers.get('idempotency-key')?.trim() ?? '';
  // An unusable key is left out: the backend answers mail.idempotency_key_required.
  if (validIdempotencyKey(key)) headers['Idempotency-Key'] = key;

  const body = capped(request.body, MAX_SEND_REQUEST_BYTES);
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${SEND_PATH}`, {
      method: 'POST',
      headers,
      body: body.stream,
      // Node's fetch streams a request body only half-duplex.
      duplex: 'half',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    } as RequestInit & { duplex: 'half' });
  } catch {
    // Cut by the limit here: the backend never saw a whole message, so nothing went.
    if (body.over()) return data(413, TOO_LARGE);
    return data(504, { code: '', status: 504, params: {} });
  }
  if (response.status === 401) return empty(401);
  const answer = await response.json().catch(() => null);
  const out: Record<string, string> = {};
  const wait = retryAfterSeconds(response.headers.get('retry-after'));
  if (wait !== null) out['Retry-After'] = String(wait);
  if (response.headers.get('idempotent-replayed') === 'true') out['Idempotent-Replayed'] = 'true';
  if (response.status === 202) {
    const record = sendRecordFrom(answer);
    return record ? data(202, record, out) : data(504, { code: '', status: 504, params: {} });
  }
  const problem = sendProblemFrom(response.status, answer);
  // 5xx without a problem body is the backend not answering for the send: it may have gone.
  const status = response.status >= 500 && !problem.code ? 504 : response.status;
  return data(status, problem, out);
}
