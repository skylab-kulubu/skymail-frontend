// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/lib/content-security-policy.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * SkyMail's Content-Security-Policy, built per request by the proxy
 * (src/proxy.ts) around a fresh nonce: SkyNotify's and Account Center's
 * pattern.
 *
 * SkyMail is a BFF: the browser talks only to this origin (the server calls
 * skymail-backend with the session's token), so connect-src is 'self' alone.
 * Scripts run only with the nonce and what they load ('strict-dynamic').
 * Styles may be inline (next/font and React style attributes). Mail bodies
 * show in SafeHtmlFrame's sandboxed srcdoc frame, which carries a policy of
 * its own and inherits this one: images there load only from this origin
 * (the cid: path and the backend's image proxy, ticket 23), so a sender's
 * remote image never reaches the reader's browser directly, even after
 * "Görselleri göster" (SPEC §6.6). img-src opens outward to one origin
 * alone: the media CDN the account button's photo comes from (core's public
 * media, src/lib/shell-apps.ts). The mail frame's own policy does not list it,
 * so a mail body still cannot load from there.
 *
 * The policy blocks by default; `CSP_MODE=report-only` sends it as
 * Content-Security-Policy-Report-Only instead (to diagnose). X-Frame-Options (next.config.ts) keeps
 * the site out of other sites' frames either way.
 */

export type CspMode = "report-only" | "enforce";

/** The environment variable that turns the policy from reporting into blocking. */
export const CSP_MODE_ENV = "CSP_MODE";

/** `report-only` only reports; anything else, unset included, blocks. */
export function cspMode(value: string | undefined): CspMode {
  return value?.trim().toLowerCase() === "report-only" ? "report-only" : "enforce";
}

/** The header the policy goes out in for `mode`. */
export function cspHeaderName(mode: CspMode): string {
  return mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

/** Both names, so a policy a client sent along never reaches Next.js beside ours. */
export const CSP_HEADER_NAMES = ["Content-Security-Policy", "Content-Security-Policy-Report-Only"] as const;

/** A nonce for one response. */
export function newNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

/** The origin of an absolute http(s) URL; null for anything else, so a bad setting adds nothing to the policy. */
export function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

export type PolicyInput = Readonly<{
  nonce: string;
  mode: CspMode;
  /** `next dev`: React needs eval and the dev server a websocket. */
  development: boolean;
  /** Whether the page was asked for over https (behind the edge, AUTH_URL's scheme). */
  https: boolean;
  /** The Keycloak realm sign-in and sign-out go to (KEYCLOAK_ISSUER). */
  issuer?: string;
  /** The media CDN the person's photo loads from (shell-apps.ts profilePictureOrigin). */
  pictureOrigin?: string;
}>;

export function contentSecurityPolicy({ nonce, mode, development, https, issuer, pictureOrigin }: PolicyInput): string {
  const keycloak = originOf(issuer);
  const pictures = originOf(pictureOrigin);
  const sources = (...list: (string | null | false)[]) => list.filter(Boolean).join(" ");

  return [
    "default-src 'self'",
    sources("script-src 'self'", `'nonce-${nonce}'`, "'strict-dynamic'", development && "'unsafe-eval'"),
    "style-src 'self' 'unsafe-inline'",
    sources("img-src 'self' data: blob:", pictures),
    "font-src 'self' data:",
    sources("connect-src 'self'", development && "ws:"),
    "object-src 'none'",
    "base-uri 'none'",
    sources("form-action 'self'", keycloak),
    "frame-ancestors 'none'",
    // A report-only policy cannot upgrade anything; the browser would only warn that it ignores it.
    ...(https && !development && mode === "enforce" ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
