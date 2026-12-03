/**
 * SkyMail's Content-Security-Policy, built per request by the proxy
 * (src/proxy.ts) around a fresh nonce: SkyNotify's and Account Center's
 * pattern.
 *
 * SkyMail is a BFF: the browser talks only to this origin (the server calls
 * skymail-backend with the session's token), so connect-src is 'self' alone.
 * Scripts run only with the nonce and what they load ('strict-dynamic').
 * Styles may be inline (next/font and React style attributes). Mail bodies
 * will be shown in a sandboxed frame with a policy of their own (ticket 23).
 *
 * Until `CSP_MODE=enforce` the policy is sent as
 * Content-Security-Policy-Report-Only. X-Frame-Options (next.config.ts) keeps
 * the site out of other sites' frames either way.
 */

export type CspMode = "report-only" | "enforce";

/** The environment variable that turns the policy from reporting into blocking. */
export const CSP_MODE_ENV = "CSP_MODE";

/** `enforce` blocks; anything else, unset included, only reports. */
export function cspMode(value: string | undefined): CspMode {
  return value?.trim().toLowerCase() === "enforce" ? "enforce" : "report-only";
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
}>;

export function contentSecurityPolicy({ nonce, mode, development, https, issuer }: PolicyInput): string {
  const keycloak = originOf(issuer);
  const sources = (...list: (string | null | false)[]) => list.filter(Boolean).join(" ");

  return [
    "default-src 'self'",
    sources("script-src 'self'", `'nonce-${nonce}'`, "'strict-dynamic'", development && "'unsafe-eval'"),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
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
