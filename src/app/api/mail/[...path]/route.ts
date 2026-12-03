import { NextResponse, type NextRequest } from 'next/server';
import { BACKEND_TIMEOUT_MS } from '@/lib/api/backend';
import { fileRequest, messageFrom, type BackendMessageDetail } from '@/lib/api/mail';
import { sessionToken } from '@/lib/auth/server-token';
import { backendUrl } from '@/lib/runtime-config';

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
 * A GET changes nothing: the backend marks nothing read on one. A request
 * another site starts (Sec-Fetch-Site same-site or cross-site) is 403.
 */
export const dynamic = 'force-dynamic';

/** The policy of an answer that is data, not a page (the proxy leaves this route's answers to it). */
const NOTHING = "default-src 'none'; frame-ancestors 'none'; sandbox";

/** An answer without a body. */
const empty = (status: number) => new NextResponse(null, { status, headers: { 'Content-Security-Policy': NOTHING, 'Cache-Control': 'no-store' } });

const PASSED_HEADERS = ['content-type', 'content-disposition', 'content-length', 'content-security-policy'];

export async function GET(request: NextRequest): Promise<Response> {
  const url = new URL(request.url);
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
