// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/auth.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * Auth.js v5 with Keycloak's `skymail` client, a confidential client: SkyMail
 * is a BFF (SPEC §3.2). The code exchange and the refreshes send the client
 * secret from the server; the tokens live in Auth.js's encrypted session
 * cookie, and what reaches the browser (sessionFromToken) carries none.
 * `AUTH_SECRET` encrypts that cookie and is never shown to Keycloak.
 *
 * The configuration is built per request so that the image carries no
 * environment: sandbox and production differ only in the variables Dokploy
 * passes to the container.
 */
import "server-only";
import { NextResponse } from "next/server";
import NextAuth from "next-auth";
import Keycloak from "next-auth/providers/keycloak";
import { endedSessions } from "@/lib/auth/backchannel-logout";
import {
  refreshIfExpiring,
  sessionFromToken,
  tokenFromSignIn,
  type ExposedSession,
  type SessionToken,
} from "@/lib/auth/session-token";
import { keycloakSettings, sessionCookieName } from "@/lib/runtime-config";

declare module "next-auth" {
  // What /api/auth/session gives the browser: built by sessionFromToken.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the augmentation is the shape itself
  interface Session extends ExposedSession {}
}

declare module "next-auth/jwt" {
  // What the encrypted session cookie holds once someone has signed in.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the augmentation is the shape itself
  interface JWT extends SessionToken {}
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const { issuer, clientId, clientSecret } = keycloakSettings();
  const cookieName = sessionCookieName();

  return {
    providers: [
      Keycloak({
        issuer,
        clientId,
        clientSecret,
        checks: ["pkce", "state"],
      }),
    ],
    session: { strategy: "jwt" },
    // __Host- over https (sessionCookieName): Secure, Path=/, no Domain.
    cookies: {
      sessionToken: {
        name: cookieName,
        options: { httpOnly: true, sameSite: "lax", path: "/", secure: cookieName.startsWith("__Host-") },
      },
    },
    pages: { signIn: "/login", error: "/login" },
    callbacks: {
      /**
       * The proxy's rule: every page but `/login` needs a live session. A
       * visitor without one — or whose token Keycloak refused to refresh —
       * goes to `/login`, which brings them back to the address they asked for;
       * a request to the site's /api/ routes gets 401 instead.
       */
      authorized({ request, auth: session }) {
        const { pathname, search } = request.nextUrl;
        if (pathname === "/login") return true;
        if (session && !session.error) return true;
        // The site's data routes answer 401, not a redirect to a sign-in page
        // the window would take for an answer (a send would read as "may have gone").
        if (pathname.startsWith("/api/")) return new NextResponse(null, { status: 401, headers: { "Cache-Control": "no-store" } });

        const login = new URL("/login", request.nextUrl);
        login.searchParams.set("callbackUrl", `${pathname}${search}`);
        if (session?.error) login.searchParams.set("error", "SessionExpired");
        return NextResponse.redirect(login);
      },
      async jwt({ token, account, profile }) {
        if (account) return tokenFromSignIn(account, { clientId, profile: profile ?? {} });
        // Keycloak ended this session (back-channel logout): null makes Auth.js remove the cookie.
        if (endedSessions().ended(token, Date.now())) return null;
        return refreshIfExpiring(token, { issuer, clientId, clientSecret });
      },
      // What reaches the browser: no token at all.
      async session({ session, token }) {
        return sessionFromToken(session, token);
      },
    },
  };
});
