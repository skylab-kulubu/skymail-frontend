import { NextResponse, type NextRequest } from 'next/server';
import { BACKEND_TIMEOUT_MS } from '@/lib/api/backend';
import { dataRoute, JSON_BODY_KINDS, LARGE_BODY_KINDS, MAX_DRAFT_REQUEST_BYTES, type DataRoute } from '@/lib/api/data-routes';
import { fileRequest, MAIL_FILE_PREFIX, messageFrom, type BackendMessageDetail } from '@/lib/api/mail';
import { sessionToken } from '@/lib/auth/server-token';
import { composeDefaultsFrom, draftWire } from '@/lib/drafts';
import { backendUrl } from '@/lib/runtime-config';
import { MAX_SEND_REQUEST_BYTES, retryAfterSeconds, sendProblemFrom, sendRecordFrom, validIdempotencyKey } from '@/lib/send';

/**
 * The backend's files and message bodies, for the browser (SkyMail is a BFF:
 * the browser never reaches skymail-backend). Only three shapes pass
 * (src/lib/api/mail.ts fileRequest), each read as the signed-in person, whose
 * access the backend checks:
 *
 * - a message with its body, as the reading pane draws it (JSON);
 * - an attachment, with its type, disposition and sandbox as the backend set
 *   them (SPEC §6.6: allow-listed type, nosniff, inline only for images);
 * - a remote image through the backend's proxy, so the sender never sees the reader.
 *
 * And the writing window's calls (ticket 24; src/lib/api/data-routes.ts), under
 * /v1/me and /v1/team: a send's record, a reply's defaults and a draft read
 * (GET); a send, a reply or a forward, a draft's send (POST); a draft made,
 * saved and deleted, its files put on and taken off (POST, PATCH, DELETE).
 * Their answers come back as data the window reads: the record, the draft,
 * or a refusal's code and params with Retry-After, never the backend's
 * message.
 *
 * A GET changes nothing: the backend marks nothing read on one. A request
 * another site starts (Sec-Fetch-Site same-site or cross-site) is 403; a
 * change is taken from this site's own pages only (Sec-Fetch-Site:
 * same-origin).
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
/** A draft made or saved goes to Graph (a reply's quote, its files): longer than a read, shorter than a send. */
const DRAFT_TIMEOUT_MS = 60_000;

const NO_ANSWER = { code: '', status: 504, params: {} };
const TOO_LARGE = { code: 'mail.too_large', status: 413, params: {} };

function timeoutOf(route: DataRoute): number {
  switch (route.kind) {
    case 'send':
    case 'draftSend':
    case 'draftAttach':
      return SEND_TIMEOUT_MS;
    case 'sendRecord':
    case 'composeDefaults':
      return BACKEND_TIMEOUT_MS;
    default:
      return DRAFT_TIMEOUT_MS;
  }
}

/** Whether a send's answer is missing: then it may have gone, and the same key again is safe. */
const isSend = (route: DataRoute) => route.kind === 'send' || route.kind === 'draftSend';

/** The answer of a call that went through, as the window reads it; null when it is not what the call answers. */
function answerData(route: DataRoute, body: unknown): unknown {
  switch (route.kind) {
    case 'sendRecord':
    case 'send':
    case 'draftSend':
      return sendRecordFrom(body);
    case 'composeDefaults':
      return composeDefaultsFrom(body);
    default:
      return draftWire(body);
  }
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
          controller.error(new Error('request body over the limit'));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  return { stream, over: () => over };
}

/**
 * One of the writing window's calls, as the signed-in person. A body (a
 * send's or a draft's) streams on as it came, cut at its limit; the proxy
 * does not buffer the large ones (src/proxy.ts). No answer from a send is
 * 504: it may have gone, and the same key again is safe (the backend never
 * sends it twice).
 */
async function passData(route: DataRoute, request: NextRequest): Promise<Response> {
  const method = request.method;
  const hasBody = LARGE_BODY_KINDS.has(route.kind) || JSON_BODY_KINDS.has(route.kind);
  const type = (request.headers.get('content-type') ?? '').toLowerCase();
  const limit = JSON_BODY_KINDS.has(route.kind) ? MAX_DRAFT_REQUEST_BYTES : MAX_SEND_REQUEST_BYTES;
  const length = Number(request.headers.get('content-length') ?? '0');
  if (hasBody) {
    const json = type.startsWith('application/json');
    const multipart = type.startsWith('multipart/form-data');
    const typeOk = route.kind === 'send' ? json || multipart : route.kind === 'draftAttach' ? multipart : json;
    if (!typeOk) return empty(415);
    if (!Number.isFinite(length) || length >= limit) return data(413, TOO_LARGE);
  }
  const token = await sessionToken();
  if (!token?.accessToken || token.error) return empty(401);
  if (hasBody && !request.body) return empty(400);

  const headers: Record<string, string> = { Authorization: `Bearer ${token.accessToken}`, Accept: 'application/json' };
  const key = request.headers.get('idempotency-key')?.trim() ?? '';
  // An unusable key is left out: the backend answers mail.idempotency_key_required.
  if (isSend(route) && validIdempotencyKey(key)) headers['Idempotency-Key'] = key;
  const body = hasBody && request.body ? capped(request.body, limit) : null;
  if (body) {
    headers['Content-Type'] = request.headers.get('content-type') ?? '';
    if (length > 0) headers['Content-Length'] = String(length);
  }

  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${route.path}`, {
      method,
      headers,
      body: body?.stream,
      // Node's fetch streams a request body only half-duplex.
      ...(body ? { duplex: 'half' } : {}),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutOf(route)),
    } as RequestInit & { duplex?: 'half' });
  } catch {
    // Cut by the limit here: the backend never saw the whole request, so nothing changed.
    if (body?.over()) return data(413, TOO_LARGE);
    return data(isSend(route) ? 504 : 502, { ...NO_ANSWER, status: isSend(route) ? 504 : 502 });
  }
  if (response.status === 401) return empty(401);
  const out: Record<string, string> = {};
  const wait = retryAfterSeconds(response.headers.get('retry-after'));
  if (wait !== null) out['Retry-After'] = String(wait);
  if (response.headers.get('idempotent-replayed') === 'true') out['Idempotent-Replayed'] = 'true';
  if (response.status === 204) return empty(204);
  const answer = await response.json().catch(() => null);
  if (response.ok) {
    const shown = answerData(route, answer);
    if (shown) return data(response.status, shown, out);
    return isSend(route) ? data(504, NO_ANSWER) : data(502, { ...NO_ANSWER, status: 502 });
  }
  const problem = sendProblemFrom(response.status, answer);
  // 5xx without a problem body is the backend not answering for the send: it may have gone.
  const status = isSend(route) && response.status >= 500 && !problem.code ? 504 : response.status;
  return data(status, { ...problem, status }, out);
}

/** The data route for this request, or null when it asks for something else. */
function dataRouteOf(request: NextRequest): DataRoute | null {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(`${MAIL_FILE_PREFIX}/`)) return null;
  return dataRoute(request.method, url.pathname.slice(MAIL_FILE_PREFIX.length), url.search);
}

export async function GET(request: NextRequest): Promise<Response> {
  const url = new URL(request.url);
  const route = dataRouteOf(request);
  if (route) {
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') return empty(403);
    return passData(route, request);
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
  // The backend sandboxes every file, a PDF too (it only downloads, as an attachment); none may be framed.
  if (!headers.has('content-security-policy')) headers.set('content-security-policy', "frame-ancestors 'none'");
  return new NextResponse(response.body, { status: 200, headers });
}

/**
 * A change (a send, a draft made, saved or deleted, a file put on or taken
 * off): one of the shapes of src/lib/api/data-routes.ts, from this site's own
 * pages only. A form on another site, or a page without the header, never
 * changes anything as the signed-in person.
 */
async function change(request: NextRequest): Promise<Response> {
  const route = dataRouteOf(request);
  if (!route) return empty(405);
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return empty(403);
  return passData(route, request);
}

export const POST = change;
export const PATCH = change;
export const DELETE = change;
