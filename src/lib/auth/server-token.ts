import "server-only";
import { headers } from "next/headers";
import { getToken } from "next-auth/jwt";
import { endedSessions } from "@/lib/auth/backchannel-logout";
import { refreshIfExpiring, type SessionToken } from "@/lib/auth/session-token";
import { keycloakSettings, sessionCookieName } from "@/lib/runtime-config";

/**
 * The session's token on the server: the access token skymail-backend is
 * called with, which the browser never sees.
 *
 * The proxy (src/proxy.ts) refreshes an expiring token, but the refreshed
 * cookie goes out on the response: this request still carries the old one.
 * So the token read here is refreshed again when it is expiring, through the
 * same refresh store (session-token.ts), which hands every read the result of
 * one refresh per refresh token. A token Keycloak refused to refresh comes back
 * with `error` set; the caller sends the person to sign in again. A session
 * Keycloak ended (back-channel logout, backchannel-logout.ts) is no session.
 */
export async function sessionToken({ refresh = true }: { refresh?: boolean } = {}): Promise<Partial<SessionToken> | null> {
  const cookieName = sessionCookieName();
  const token = (await getToken({
    req: { headers: await headers() },
    secret: process.env.AUTH_SECRET,
    cookieName,
    salt: cookieName,
    secureCookie: cookieName.startsWith("__Host-"),
  })) as SessionToken | null;
  if (token && endedSessions().ended(token, Date.now())) return null;
  if (!token || !refresh || !token.accessToken) return token;
  const { issuer, clientId, clientSecret } = keycloakSettings();
  return refreshIfExpiring(token, { issuer, clientId, clientSecret });
}
