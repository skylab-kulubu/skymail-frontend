// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde tests/e2e/fixtures/session.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * A signed-in person without Keycloak: the Auth.js session cookie, minted and
 * encrypted with the test server's AUTH_SECRET (env.ts), holding what
 * src/lib/auth/session-token.ts keeps after a real sign-in. Its access token
 * is unsigned: the fake backend reads its claims as skymail-backend reads them
 * once Keycloak has accepted the token, and refuses it past its exp.
 */
import { encode } from "next-auth/jwt";
import { E2E_AUTH_SECRET, E2E_BASE_URL } from "./env";

/**
 * The people of the browser tests. Their club addresses are the fake
 * backend's (fake-backend.mjs ADDRESSES): yk, member and dkHolder hold one,
 * waiting has one still pending, ykNoAddress and outsider have none.
 */
export const PROFILES = {
  yk: { sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", name: "Ayşe Yılmaz", roles: ["skymail:use", "skymail:manage"] },
  ykNoAddress: { sub: "2b7e4a90-1c3d-4e5f-8a6b-9c0d1e2f3a4b", name: "Mert Kaya", roles: ["skymail:use", "skymail:manage"] },
  dk: { sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", name: "Zeynep Arslan", roles: ["skymail:read"] },
  // DK with an active address of their own (kagan.kivanc@): writes from it alone (ticket 24).
  dkHolder: { sub: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", name: "Kağan Kıvanç", roles: ["skymail:read"] },
  member: { sub: "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41", name: "Ali Veli", roles: [] as string[] },
  waiting: { sub: "3c5e7a9b-2d4f-4b6a-8c0e-1a3b5c7d9e2f", name: "Deniz Ak", roles: [] as string[] },
  outsider: { sub: "9e1a3c5b-7d2f-4a6e-b8c0-1f3e5a7c9b2d", name: "Can Demir", roles: [] as string[] },
} as const;

export type Profile = keyof typeof PROFILES;

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function claimsOf(profile: Profile) {
  const person = PROFILES[profile];
  return { sub: person.sub, name: person.name, aud: "skymail", resource_access: { skymail: { roles: person.roles } } };
}

/** An access token for `profile`, valid until `exp` (epoch seconds). */
export function accessToken(profile: Profile, exp = Math.floor(Date.now() / 1000) + 24 * 3600): string {
  return `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ ...claimsOf(profile), exp })}.`;
}

/** A refresh token the fake token endpoint trades for a new access token of the same person. */
export function refreshToken(profile: Profile): string {
  return `refresh.${base64url(claimsOf(profile))}`;
}

/** A refresh token the fake token endpoint refuses (invalid_grant). */
export const REVOKED_REFRESH_TOKEN = "revoked";

export const SESSION_COOKIE = "authjs.session-token";

export async function sessionCookie(profile: Profile, { expired = false, refresh = refreshToken(profile) } = {}) {
  const person = PROFILES[profile];
  const expiresAt = expired ? Date.now() - 60_000 : Date.now() + 24 * 3600_000;
  const value = await encode({
    secret: E2E_AUTH_SECRET,
    salt: SESSION_COOKIE,
    token: {
      accessToken: accessToken(profile, Math.floor(expiresAt / 1000)),
      refreshToken: refresh,
      expiresAt,
      roles: [...person.roles],
      subject: person.sub,
      user: { name: person.name },
    },
  });
  return { name: SESSION_COOKIE, value, url: E2E_BASE_URL, httpOnly: true, sameSite: "Lax" as const };
}
