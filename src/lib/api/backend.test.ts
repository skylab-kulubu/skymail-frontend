import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { callBackend } from "./backend";

function answering(status: number, body: unknown, seen?: { url?: string; auth?: string | null }): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (seen) {
      seen.url = String(input);
      seen.auth = new Headers(init?.headers).get("Authorization");
    }
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("a call to skymail-backend", () => {
  it("sends the session's access token as the bearer and reads the answer", async () => {
    const seen: { url?: string; auth?: string | null } = {};
    const result = await callBackend("http://skymail-backend:3000", "/v1/me", "token-1", answering(200, { sub: "a", roles: ["skymail:use"] }, seen));
    assert.deepEqual(result, { ok: true, data: { sub: "a", roles: ["skymail:use"] } });
    assert.equal(seen.url, "http://skymail-backend:3000/v1/me");
    assert.equal(seen.auth, "Bearer token-1");
  });

  it("does not call without a token", async () => {
    const result = await callBackend("http://x", "/v1/me", undefined, () => assert.fail("called without a token"));
    assert.deepEqual(result, { ok: false, failure: "unauthorized", status: 401 });
  });

  it("tells a refused token, a missing role, a missing record and an outage apart", async () => {
    assert.equal((await callBackend("http://x", "/v1/me", "t", answering(401, {}))).ok, false);
    assert.deepEqual(await callBackend("http://x", "/v1/me", "t", answering(403, {})), { ok: false, failure: "forbidden", status: 403 });
    assert.deepEqual(await callBackend("http://x", "/v1/me/address", "t", answering(404, {})), { ok: false, failure: "notFound", status: 404 });
    assert.deepEqual(await callBackend("http://x", "/v1/me", "t", answering(503, {})), { ok: false, failure: "unavailable", status: 503 });
    assert.deepEqual(await callBackend("http://x", "/v1/me", "t", answering(200, "not json")), { ok: false, failure: "unavailable", status: 200 });
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    assert.deepEqual(await callBackend("http://x", "/v1/me", "t", down), { ok: false, failure: "unavailable", status: 0 });
  });
});
