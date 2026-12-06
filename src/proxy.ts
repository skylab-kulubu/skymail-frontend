// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/proxy.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * Every page but the sign-in screen needs a live session; the rule itself is
 * the `authorized` callback in src/auth.ts. Running it here also lets Auth.js
 * write a refreshed token back to the session cookie on navigation.
 *
 * A request it lets through gets SkyMail's Content-Security-Policy
 * (src/lib/content-security-policy.ts) around a fresh nonce. The policy goes
 * to Next.js in the request's headers, so it puts the nonce on its own
 * scripts, and to the root layout as `x-nonce`; and to the browser in the
 * response's, as Content-Security-Policy (Report-Only with CSP_MODE=report-only).
 * A redirect to /login carries none: it has no content. The mail file route
 * (/api/mail/…) sends its own (an attachment's sandbox), never the page's.
 */
import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { decode } from "next-auth/jwt";
import { auth } from "@/auth";
import { isDocumentRequest, keptSetCookies, type SessionFingerprint } from "@/lib/auth/session-cookie-writes";
import { isMalformedPath } from "@/lib/mail-routes";
import {
  contentSecurityPolicy,
  CSP_HEADER_NAMES,
  CSP_MODE_ENV,
  cspHeaderName,
  cspMode,
  newNonce,
} from "@/lib/content-security-policy";
import { sessionCookieName } from "@/lib/settings";
import { profilePictureOrigin } from "@/lib/shell-apps";

type Proxy = (request: NextRequest, event: NextFetchEvent) => Promise<Response>;

/** The mail file route (src/app/api/mail) sets a policy of its own: a page's would replace the backend's sandbox. */
const OWN_POLICY_PREFIX = "/api/mail/";

function withContentSecurityPolicy(request: NextRequest): Response {
  if (request.nextUrl.pathname.startsWith(OWN_POLICY_PREFIX)) return NextResponse.next();
  const nonce = newNonce();
  const mode = cspMode(process.env[CSP_MODE_ENV]);
  const header = cspHeaderName(mode);
  const policy = contentSecurityPolicy({
    nonce,
    mode,
    development: process.env.NODE_ENV === "development",
    // Auth.js has already put AUTH_URL's origin on the request when it is set.
    https: request.nextUrl.protocol === "https:",
    issuer: process.env.KEYCLOAK_ISSUER,
    pictureOrigin: profilePictureOrigin(),
  });

  const headers = new Headers(request.headers);
  for (const name of CSP_HEADER_NAMES) headers.delete(name);
  headers.set(header, policy);
  headers.set("x-nonce", nonce);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set(header, policy);
  return response;
}

// With a per-request config (src/auth.ts), `auth(handler)` hands the wrapped
// handler back in a promise rather than as a function, which Next.js would
// reject as a proxy; resolved once here, it is called for every request.
const sessionThenPolicy = Promise.resolve(auth(withContentSecurityPolicy) as unknown as Proxy | Promise<Proxy>);

/** The session a session cookie's value holds, as much of it as tells two apart; null when it cannot be read. */
async function readSession(value: string): Promise<SessionFingerprint | null> {
  const name = sessionCookieName();
  try {
    const token = await decode({ token: value, secret: process.env.AUTH_SECRET ?? "", salt: name });
    return token ? { accessToken: token.accessToken, refreshToken: token.refreshToken, error: token.error } : null;
  } catch {
    return null;
  }
}

/**
 * A background request's answer (a prefetch, a server action, an RSC fetch)
 * writes the session cookie only when the session changed
 * (src/lib/auth/session-cookie-writes.ts): one that answers after "Çıkış yap"
 * must not put the old session back.
 */
async function quietSessionWrites(request: NextRequest, response: Response): Promise<Response> {
  if (isDocumentRequest(request.headers)) return response;
  const lines = response.headers.getSetCookie();
  if (lines.length === 0) return response;
  const name = sessionCookieName();
  const kept = await keptSetCookies(lines, name, request.cookies.getAll(), readSession);
  if (kept.length === lines.length) return response;
  try {
    response.headers.delete("set-cookie");
    for (const line of kept) response.headers.append("set-cookie", line);
    return response;
  } catch {
    // A response whose headers cannot change (Response.redirect): the same answer, made again.
    const headers = new Headers(response.headers);
    headers.delete("set-cookie");
    for (const line of kept) headers.append("set-cookie", line);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}

export async function proxy(request: NextRequest, event: NextFetchEvent): Promise<Response> {
  // A path that is not valid percent-encoding: Next.js would answer it with a bare 500.
  if (isMalformedPath(request.nextUrl.pathname)) return new NextResponse(null, { status: 400 });
  return quietSessionWrites(request, await (await sessionThenPolicy)(request, event));
}

export const config = {
  // Auth.js's own routes, the container health check (/api/health, no
  // session) and the static assets pass unchecked. So do the requests whose
  // body may carry files (src/lib/api/data-routes.ts LARGE_BODY_KINDS): a
  // send, a reply or a forward (…/messages, …/messages/{id}/reply|reply-all|forward)
  // and files put on a draft (…/drafts/{id}/attachments), under /v1/me and
  // /v1/team. The proxy would buffer their body (up to 25 MB of attachments)
  // and cut it past 10 MB; the route checks the session itself and streams
  // the body on (src/app/api/mail).
  matcher: [
    "/((?!api/auth|api/health$|api/mail/v1/(?:me|team)/messages(?:/[0-9]+/(?:reply|reply-all|forward))?$|api/mail/v1/(?:me|team)/drafts/[0-9]+/attachments$|_next/static|_next/image|favicon.ico).*)",
  ],
};
