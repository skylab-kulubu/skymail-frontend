/**
 * The session cookie's token (session-token.ts): roles read from the access
 * token, refreshed with the confidential client's secret, and nothing of the
 * tokens in what the browser gets.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clientRoles,
  createRefreshStore,
  endKeycloakSession,
  keycloakLogoutUrl,
  REFRESH_ERROR,
  refreshIfExpiring,
  sessionFromToken,
  sessionIdOf,
  tokenFromSignIn,
  type SessionToken,
} from "./session-token";

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwt = (claims: Record<string, unknown>) => `${b64({ alg: "none" })}.${b64(claims)}.`;
const ACCESS = jwt({ sub: "ayse", resource_access: { skymail: { roles: ["skymail:use", "skymail:manage"] }, skynotify: { roles: ["skynotify:access"] } } });
const OPTIONS = { issuer: "https://e.yildizskylab.com/realms/e-skylab", clientId: "skymail", clientSecret: "s3cret" };

function token(overrides: Partial<SessionToken> = {}): SessionToken {
  return { accessToken: ACCESS, refreshToken: "r1", idToken: "id1", expiresAt: 1_000_000, roles: [], subject: "ayse", user: { name: "Ayşe" }, ...overrides };
}

describe("the sign-in", () => {
  it("keeps the skymail roles and the subject of the access token", () => {
    const signedIn = tokenFromSignIn({ access_token: ACCESS, refresh_token: "r", id_token: "i", expires_at: 100 }, { clientId: "skymail", profile: { name: "Ayşe Yılmaz", email: "a@example.test" } });
    assert.deepEqual(signedIn.roles, ["skymail:use", "skymail:manage"]);
    assert.equal(signedIn.subject, "ayse");
    assert.equal(signedIn.expiresAt, 100_000);
    assert.equal(tokenFromSignIn({ access_token: ACCESS }, { clientId: "skymail", profile: {}, now: () => 42 }).signedInAt, 42);
    assert.deepEqual(clientRoles("not a jwt", "skymail"), []);
  });
});

describe("the Keycloak session", () => {
  it("is read from the access token's sid", () => {
    assert.equal(sessionIdOf(jwt({ sid: "kc-1" })), "kc-1");
    assert.equal(sessionIdOf(ACCESS), null);
    assert.equal(sessionIdOf("not a jwt"), null);
  });
});

describe("the refresh", () => {
  it("leaves a token with time left alone", async () => {
    const fresh = token({ expiresAt: 10_000_000 });
    const result = await refreshIfExpiring(fresh, { ...OPTIONS, now: () => 0, fetch: () => assert.fail("refreshed too early"), store: createRefreshStore() });
    assert.equal(result, fresh);
  });

  it("refreshes with the client secret in the body", async () => {
    let body = "";
    const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      body = String(init?.body);
      return Response.json({ access_token: ACCESS, refresh_token: "r2", expires_in: 300 });
    }) as typeof fetch;
    const result = await refreshIfExpiring(token({ expiresAt: 0 }), { ...OPTIONS, now: () => 5, fetch: fetchImpl, store: createRefreshStore() });
    const sent = new URLSearchParams(body);
    assert.equal(sent.get("grant_type"), "refresh_token");
    assert.equal(sent.get("client_id"), "skymail");
    assert.equal(sent.get("client_secret"), "s3cret");
    assert.equal(sent.get("refresh_token"), "r1");
    assert.equal(result.refreshToken, "r2");
    assert.equal(result.expiresAt, 5 + 300_000);
    assert.equal(result.error, undefined);
  });

  it("flags an expired token Keycloak refuses to refresh, and logs only the status and the error code", async () => {
    const lines: string[] = [];
    const refused = (async () => Response.json({ error: "invalid_grant", error_description: "Token is not active" }, { status: 400 })) as typeof fetch;
    const result = await refreshIfExpiring(token({ expiresAt: 0 }), { ...OPTIONS, now: () => 5, fetch: refused, store: createRefreshStore(), log: (line) => lines.push(line) });
    assert.equal(result.error, REFRESH_ERROR);
    assert.deepEqual(lines, ["SkyMail: token refresh failed status=400 error=invalid_grant"]);
  });

  it("logs an unreachable Keycloak by the exception's class, not its message", async () => {
    const lines: string[] = [];
    const down = (async () => {
      throw new TypeError(`fetch failed for ${OPTIONS.issuer} with r1`);
    }) as typeof fetch;
    await refreshIfExpiring(token({ expiresAt: 0 }), { ...OPTIONS, now: () => 5, fetch: down, store: createRefreshStore(), log: (line) => lines.push(line) });
    assert.deepEqual(lines, ["SkyMail: token refresh failed status=0 error=TypeError"]);
  });
});

describe("signing out", () => {
  it("ends the Keycloak session from the server with the confidential client and the refresh token", async () => {
    let seen: { url: string; body: URLSearchParams } | null = null;
    const fetch = (async (url: string, init?: RequestInit) => {
      seen = { url, body: new URLSearchParams(String(init?.body)) };
      return new Response(null, { status: 204 });
    }) as unknown as typeof globalThis.fetch;
    const ok = await endKeycloakSession("r1", { issuer: "https://kc/realms/skylab", clientId: "skymail", clientSecret: "s", fetch, log: () => undefined });
    assert.equal(ok, true);
    assert.equal(seen!.url, "https://kc/realms/skylab/protocol/openid-connect/logout");
    assert.deepEqual(Object.fromEntries(seen!.body), { client_id: "skymail", client_secret: "s", refresh_token: "r1" });
  });

  it("never stops the sign-out: a refusal or no answer is one line without the token", async () => {
    const lines: string[] = [];
    const refused = (async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })) as unknown as typeof globalThis.fetch;
    assert.equal(await endKeycloakSession("r1", { issuer: "https://kc", clientId: "skymail", clientSecret: "s", fetch: refused, log: (line) => lines.push(line) }), false);
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof globalThis.fetch;
    assert.equal(await endKeycloakSession("r1", { issuer: "https://kc", clientId: "skymail", clientSecret: "s", fetch: down, log: (line) => lines.push(line) }), false);
    assert.deepEqual(lines, ["SkyMail: keycloak logout failed status=400 error=invalid_grant", "SkyMail: keycloak logout failed status=0 error=TypeError"]);
  });
});

describe("Keycloak's end_session address", () => {
  it("carries id_token_hint for a live session, client_id alone for one Keycloak ended", () => {
    const live = new URL(keycloakLogoutUrl({ issuer: "https://kc/realms/r", clientId: "skymail", returnTo: "https://mail.yildizskylab.com", idToken: "id1" }));
    assert.equal(live.pathname, "/realms/r/protocol/openid-connect/logout");
    assert.deepEqual(Object.fromEntries(live.searchParams), { client_id: "skymail", post_logout_redirect_uri: "https://mail.yildizskylab.com", id_token_hint: "id1" });
    const ended = new URL(keycloakLogoutUrl({ issuer: "https://kc/realms/r", clientId: "skymail", returnTo: "https://mail.yildizskylab.com" }));
    assert.deepEqual(Object.fromEntries(ended.searchParams), { client_id: "skymail", post_logout_redirect_uri: "https://mail.yildizskylab.com" });
  });
});

describe("what the browser gets", () => {
  it("carries no token at all", () => {
    const exposed = sessionFromToken({ expires: "2026-12-04T00:00:00Z" }, token({ roles: ["skymail:read"], error: REFRESH_ERROR }));
    assert.deepEqual(exposed, {
      expires: "2026-12-04T00:00:00Z",
      user: { name: "Ayşe", email: null },
      subject: "ayse",
      roles: ["skymail:read"],
      error: REFRESH_ERROR,
    });
    const text = JSON.stringify(exposed);
    for (const secret of [ACCESS, "r1", "id1"]) assert.ok(!text.includes(secret), secret);
  });
});
