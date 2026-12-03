import "server-only";
import { cookies, headers } from "next/headers";
import { getToken } from "next-auth/jwt";
import type { SessionToken } from "@/lib/auth/session-token";

/**
 * The session cookie's token, read on the server only: the access token
 * skymail-backend is called with, which the browser never sees. The proxy
 * (src/proxy.ts) runs Auth.js on every page request and writes a refreshed
 * token back to the cookie, so the one read here is the current one.
 */
export async function sessionToken(): Promise<Partial<SessionToken> | null> {
  const cookieStore = await cookies();
  const secureCookie = cookieStore.getAll().some((cookie) => cookie.name.startsWith("__Secure-authjs.session-token"));
  return (await getToken({
    req: { headers: await headers() },
    secret: process.env.AUTH_SECRET,
    secureCookie,
  })) as Partial<SessionToken> | null;
}
