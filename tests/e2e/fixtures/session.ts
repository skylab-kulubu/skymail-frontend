/**
 * A signed-in person without Keycloak: the Auth.js session cookie, minted and
 * encrypted with the test server's AUTH_SECRET (env.ts), holding what
 * src/lib/auth/session-token.ts keeps after a real sign-in. Its access token
 * is unsigned: the fake backend reads its claims as skymail-backend reads them
 * once Keycloak has accepted the token.
 */
import { encode } from "next-auth/jwt";
import { E2E_AUTH_SECRET, E2E_BASE_URL } from "./env";

export const PROFILES = {
  yk: { sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", name: "Ayşe Yılmaz", roles: ["skymail:use", "skymail:manage"] },
  dk: { sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", name: "Zeynep Arslan", roles: ["skymail:read"] },
  member: { sub: "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41", name: "Ali Veli", roles: [] as string[] },
} as const;

export type Profile = keyof typeof PROFILES;

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function accessToken(profile: Profile): string {
  const person = PROFILES[profile];
  const claims = { sub: person.sub, name: person.name, aud: "skymail", resource_access: { skymail: { roles: person.roles } } };
  return `${base64url({ alg: "none", typ: "JWT" })}.${base64url(claims)}.`;
}

export const SESSION_COOKIE = "authjs.session-token";

export async function sessionCookie(profile: Profile) {
  const person = PROFILES[profile];
  const value = await encode({
    secret: E2E_AUTH_SECRET,
    salt: SESSION_COOKIE,
    token: {
      accessToken: accessToken(profile),
      refreshToken: "not-a-refresh-token",
      expiresAt: Date.now() + 24 * 3600_000,
      roles: [...person.roles],
      subject: person.sub,
      user: { name: person.name },
    },
  });
  return { name: SESSION_COOKIE, value, url: E2E_BASE_URL, httpOnly: true, sameSite: "Lax" as const };
}
