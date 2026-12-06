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
 * waiting has one still pending, ykNoAddress and outsider have none; ykFirst
 * is listed no address at all.
 */
export const PROFILES = {
  yk: { sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", name: "Ayşe Yılmaz", roles: ["skymail:use", "skymail:manage"] },
  ykNoAddress: { sub: "2b7e4a90-1c3d-4e5f-8a6b-9c0d1e2f3a4b", name: "Mert Kaya", roles: ["skymail:use", "skymail:manage"] },
  // YK of a SkyMail that has given no address yet: the fake backend lists none to them ("Henüz adres yok").
  ykFirst: { sub: "5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f8a", name: "Ece Demir", roles: ["skymail:use", "skymail:manage"] },
  dk: { sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", name: "Zeynep Arslan", roles: ["skymail:read"] },
  // DK with an active address of their own (kagan.kivanc@): writes from it alone (ticket 24).
  dkHolder: { sub: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", name: "Kağan Kıvanç", roles: ["skymail:read"] },
  member: { sub: "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41", name: "Ali Veli", roles: [] as string[] },
  waiting: { sub: "3c5e7a9b-2d4f-4b6a-8c0e-1a3b5c7d9e2f", name: "Deniz Ak", roles: [] as string[] },
  outsider: { sub: "9e1a3c5b-7d2f-4a6e-b8c0-1f3e5a7c9b2d", name: "Can Demir", roles: [] as string[] },
  // ADMIN (Yusuf, 2026-12-06): skymail:addresses alone, Adresler and no mail.
  admin: { sub: "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d", name: "Yusuf Admin", roles: ["skymail:addresses"] },
  // YK, but not on the pilot list (SKYMAIL_PILOT_SUBS): every /v1 route is 403 pilot.closed.
  pilotOut: { sub: "1f2e3d4c-5b6a-4978-8a6b-5c4d3e2f1a0b", name: "Pınar Ekin", roles: ["skymail:use", "skymail:manage"] },
} as const;

export type Profile = keyof typeof PROFILES;

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/**
 * A token's claims as Keycloak writes them for the `skymail` client: besides
 * what the fake backend reads (sub, aud, the client roles), the realm's roles,
 * the scope, the session and the person's names. With an RS256 signature the
 * session (access, refresh and id token) comes to the size of a real one,
 * past what one cookie holds: the session cookie is split in parts
 * (sessionCookies), as Auth.js splits a real Keycloak session.
 */
function claimsOf(profile: Profile) {
  const person = PROFILES[profile];
  const username = person.name.toLocaleLowerCase("tr-TR").replace(/\s+/g, ".");
  return {
    iss: `${E2E_BASE_URL.replace(/:\d+$/, "")}/realms/e2e`,
    sub: person.sub,
    typ: "Bearer",
    azp: "skymail",
    sid: "3f1c9a52-7b4e-4d21-9c8a-5e6f7a8b9c0d",
    acr: "1",
    scope: "openid profile email offline_access",
    name: person.name,
    preferred_username: username,
    given_name: person.name.split(" ")[0],
    family_name: person.name.split(" ").slice(1).join(" "),
    email: `${username}@std.yildiz.edu.tr`,
    email_verified: true,
    "allowed-origins": ["https://mail.yildizskylab.com", "https://sandbox-mail.yildizskylab.com"],
    aud: "skymail",
    realm_access: { roles: ["default-roles-skylab", "offline_access", "uma_authorization", "member"] },
    resource_access: { skymail: { roles: person.roles }, account: { roles: ["manage-account", "manage-account-links", "view-profile"] } },
  };
}

/** An RS256 signature's length of made-up bytes: the fake backend never checks it. */
const SIGNATURE = Buffer.alloc(256, 7).toString("base64url");
const HEADER = { alg: "RS256", typ: "JWT", kid: "Xk3vD9qL2mN8pR4tW6yZ1aB5cE7fH0jK" };

/** An access token for `profile`, valid until `exp` (epoch seconds). */
export function accessToken(profile: Profile, exp = Math.floor(Date.now() / 1000) + 24 * 3600): string {
  return `${base64url(HEADER)}.${base64url({ ...claimsOf(profile), exp, iat: exp - 300, jti: "e2e-access" })}.${SIGNATURE}`;
}

/** An id token for `profile` (Auth.js keeps it for id_token_hint). */
function idToken(profile: Profile, exp: number): string {
  const id: Record<string, unknown> = { ...claimsOf(profile) };
  for (const name of ["resource_access", "realm_access", "scope"]) delete id[name];
  return `${base64url(HEADER)}.${base64url({ ...id, typ: "ID", exp, iat: exp - 300, auth_time: exp - 600, at_hash: "q9Zr2pX0vL4mN7kB1cD3fA" })}.${SIGNATURE}`;
}

/** A refresh token the fake token endpoint trades for a new access token of the same person. */
export function refreshToken(profile: Profile): string {
  return `refresh.${base64url(claimsOf(profile))}`;
}

/** A refresh token the fake token endpoint refuses (invalid_grant). */
export const REVOKED_REFRESH_TOKEN = "revoked";

export const SESSION_COOKIE = "authjs.session-token";

/** How much of the session one cookie carries, as Auth.js splits it (4096 less an empty cookie's 160). */
const CHUNK_SIZE = 4096 - 160;

/** The session's cookies: one, or its parts (`name.0`, `name.1`, …) when it is larger than a cookie holds. */
export async function sessionCookies(profile: Profile, { expired = false, refresh = refreshToken(profile) } = {}) {
  const person = PROFILES[profile];
  const expiresAt = expired ? Date.now() - 60_000 : Date.now() + 24 * 3600_000;
  const exp = Math.floor(expiresAt / 1000);
  const value = await encode({
    secret: E2E_AUTH_SECRET,
    salt: SESSION_COOKIE,
    token: {
      accessToken: accessToken(profile, exp),
      refreshToken: refresh,
      idToken: idToken(profile, exp),
      expiresAt,
      roles: [...person.roles],
      subject: person.sub,
      user: { name: person.name },
    },
  });
  const cookie = (name: string, part: string) => ({ name, value: part, url: E2E_BASE_URL, httpOnly: true, sameSite: "Lax" as const });
  if (value.length <= CHUNK_SIZE) return [cookie(SESSION_COOKIE, value)];
  const parts: string[] = [];
  for (let at = 0; at < value.length; at += CHUNK_SIZE) parts.push(value.slice(at, at + CHUNK_SIZE));
  return parts.map((part, i) => cookie(`${SESSION_COOKIE}.${i}`, part));
}
