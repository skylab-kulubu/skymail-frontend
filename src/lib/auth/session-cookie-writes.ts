/**
 * Which responses may write the session cookie (src/proxy.ts).
 *
 * Auth.js re-issues the session cookie on every request the proxy lets
 * through: the JWT is encrypted again with a later expiry even when nothing
 * in it changed. Its writes from background requests (a link's prefetch, a
 * server action, a page's RSC fetch) race the cookie's other writers: one
 * that left before the person signed out and answers after it puts the old
 * session back in the browser (seen as the e2e tests switched accounts, 04.12;
 * the same holds for "Çıkış yap" on a shared computer). So a background
 * response writes the session cookie only when the session in it changed (a
 * refreshed or refused token); a page the person opens still slides the
 * expiry as before. Pure, for the tests: the proxy passes in how to read a
 * cookie's session.
 */

/** What decides whether two sessions are the same: the tokens and a refusal. */
export type SessionFingerprint = Readonly<{ accessToken?: unknown; refreshToken?: unknown; error?: unknown }>;

/** Whether the request is a page the person opens (a document), not a background fetch of one. */
export function isDocumentRequest(headers: Headers): boolean {
  // Without Fetch Metadata (an old browser, a script) the request counts as a page: nothing changes for it.
  const dest = headers.get("sec-fetch-dest");
  return dest === null || dest === "document";
}

/** A Set-Cookie line's cookie name and value. */
function parse(line: string): { name: string; value: string } {
  const pair = line.split(";")[0] ?? "";
  const at = pair.indexOf("=");
  return at < 0 ? { name: pair.trim(), value: "" } : { name: pair.slice(0, at).trim(), value: pair.slice(at + 1).trim() };
}

const isSessionCookie = (name: string, cookieName: string) => name === cookieName || name.startsWith(`${cookieName}.`);

/**
 * The Set-Cookie lines a background response keeps: all of them but a
 * session write that carries the same session as the request's cookie. A
 * chunked session (name.0, name.1), a cleared one and one that cannot be read
 * are kept as they are.
 */
export async function keptSetCookies(
  lines: readonly string[],
  cookieName: string,
  requestCookie: string | undefined,
  read: (value: string) => Promise<SessionFingerprint | null>,
): Promise<string[]> {
  const session = lines.filter((line) => isSessionCookie(parse(line).name, cookieName));
  if (session.length !== 1 || !requestCookie) return [...lines];
  const written = parse(session[0]);
  if (written.name !== cookieName || !written.value) return [...lines];
  const [before, after] = await Promise.all([read(requestCookie), read(written.value)]);
  if (!before || !after) return [...lines];
  const same = before.accessToken === after.accessToken && before.refreshToken === after.refreshToken && before.error === after.error;
  return same ? lines.filter((line) => line !== session[0]) : [...lines];
}
