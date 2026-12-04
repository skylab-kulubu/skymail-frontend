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

  it("posts a change as JSON, never as a GET", async () => {
    let seen: RequestInit | undefined;
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen = init;
      return new Response(JSON.stringify({ changed: 2 }), { status: 200 });
    }) as typeof fetch;
    const result = await callBackend("http://x", "/v1/me/messages/batch", "t", fetchImpl, { action: "read", thread_ids: [7] });
    assert.deepEqual(result, { ok: true, data: { changed: 2 } });
    assert.equal(seen?.method, "POST");
    assert.equal(new Headers(seen?.headers).get("Content-Type"), "application/json");
    assert.equal(seen?.body, JSON.stringify({ action: "read", thread_ids: [7] }));
  });

  it("keeps a refusal's problem code and plain params, never its message", async () => {
    const refusal = { code: "address.not_a_member", message: "backend says", status: 422, params: { reason: "disabled", nested: { x: 1 } } };
    assert.deepEqual(await callBackend("http://x", "/v1/addresses", "t", answering(422, refusal), { address: "a@b", owner_sub: "s" }), {
      ok: false,
      failure: "unavailable",
      status: 422,
      code: "address.not_a_member",
      params: { reason: "disabled" },
    });
    assert.deepEqual(await callBackend("http://x", "/v1/x", "t", answering(409, { code: "<script>" })), { ok: false, failure: "unavailable", status: 409 });
  });

  it("deletes without a body, and an empty answer is still an answer", async () => {
    let seen: RequestInit | undefined;
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen = init;
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    assert.deepEqual(await callBackend("http://x", "/v1/addresses/a%40b", "t", fetchImpl, undefined, "DELETE"), { ok: true, data: undefined });
    assert.equal(seen?.method, "DELETE");
    assert.equal(seen?.body, undefined);
  });
});
