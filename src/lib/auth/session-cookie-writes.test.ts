import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDocumentRequest, keptSetCookies, type SessionFingerprint } from "./session-cookie-writes";

const NAME = "authjs.session-token";
const sessions: Record<string, SessionFingerprint> = {
  eskiAyse: { accessToken: "a1", refreshToken: "r1" },
  yeniAyse: { accessToken: "a1", refreshToken: "r1" },
  yenilenmis: { accessToken: "a2", refreshToken: "r2" },
  reddedilmis: { accessToken: "a1", refreshToken: "r1", error: "RefreshTokenError" },
};
const read = async (value: string) => sessions[value] ?? null;
const csrf = "authjs.csrf-token=x; Path=/; HttpOnly";

describe("which responses write the session cookie", () => {
  it("tells a page from a background fetch", () => {
    assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "document" })), true);
    assert.equal(isDocumentRequest(new Headers()), true);
    assert.equal(isDocumentRequest(new Headers({ "sec-fetch-dest": "empty", "next-router-prefetch": "1" })), false);
  });

  it("drops a background write that only slides the expiry, keeping the other cookies", async () => {
    const lines = [csrf, `${NAME}=yeniAyse; Path=/; HttpOnly; SameSite=Lax`];
    assert.deepEqual(await keptSetCookies(lines, NAME, "eskiAyse", read), [csrf]);
  });

  it("keeps a write whose session changed: a refreshed or a refused token", async () => {
    for (const value of ["yenilenmis", "reddedilmis"]) {
      const lines = [`${NAME}=${value}; Path=/`];
      assert.deepEqual(await keptSetCookies(lines, NAME, "eskiAyse", read), lines, value);
    }
  });

  it("keeps a cleared, chunked or unreadable session, and anything when the request had none", async () => {
    const cleared = [`${NAME}=; Path=/; Max-Age=0`];
    assert.deepEqual(await keptSetCookies(cleared, NAME, "eskiAyse", read), cleared);
    const chunked = [`${NAME}.0=yeniAyse; Path=/`, `${NAME}.1=yeniAyse; Path=/`];
    assert.deepEqual(await keptSetCookies(chunked, NAME, "eskiAyse", read), chunked);
    const unreadable = [`${NAME}=bozuk; Path=/`];
    assert.deepEqual(await keptSetCookies(unreadable, NAME, "eskiAyse", read), unreadable);
    const fresh = [`${NAME}=yeniAyse; Path=/`];
    assert.deepEqual(await keptSetCookies(fresh, NAME, undefined, read), fresh);
  });
});
