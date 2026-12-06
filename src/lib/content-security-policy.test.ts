// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/lib/content-security-policy.test.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * SkyMail's policy (content-security-policy.ts): scripts only with the nonce,
 * never framed, requests only to its own origin (a BFF), forms only there and
 * to Keycloak; blocking unless CSP_MODE=report-only.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contentSecurityPolicy,
  cspHeaderName,
  cspMode,
  newNonce,
  originOf,
  type PolicyInput,
} from "./content-security-policy";
import { framePolicy } from "../components/mail/frame-document";

const PRODUCTION: PolicyInput = {
  nonce: "bm9uY2U=",
  mode: "enforce",
  development: false,
  https: true,
  issuer: "https://e.yildizskylab.com/realms/e-skylab",
  pictureOrigin: "https://cdn.yildizskylab.com",
};

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ");
      return [name, sources];
    }),
  );
}

describe("the mode", () => {
  it("blocks, unless told to report only", () => {
    for (const value of [undefined, "", "enforce", "on", "reportonly"]) assert.equal(cspMode(value), "enforce", String(value));
    for (const value of ["report-only", " Report-Only ", "REPORT-ONLY"]) assert.equal(cspMode(value), "report-only", value);
  });

  it("names the header for each", () => {
    assert.equal(cspHeaderName("report-only"), "Content-Security-Policy-Report-Only");
    assert.equal(cspHeaderName("enforce"), "Content-Security-Policy");
  });
});

describe("the policy", () => {
  const policy = directives(contentSecurityPolicy(PRODUCTION));

  it("runs scripts only with the nonce and what they load", () => {
    assert.deepEqual(policy.get("script-src"), ["'self'", "'nonce-bm9uY2U='", "'strict-dynamic'"]);
  });

  it("is never framed, embeds no plugin and moves no base URL", () => {
    assert.deepEqual(policy.get("frame-ancestors"), ["'none'"]);
    assert.deepEqual(policy.get("object-src"), ["'none'"]);
    assert.deepEqual(policy.get("base-uri"), ["'none'"]);
    assert.deepEqual(policy.get("default-src"), ["'self'"]);
  });

  it("calls only its own origin, and posts forms only there and to Keycloak", () => {
    assert.deepEqual(policy.get("connect-src"), ["'self'"]);
    assert.deepEqual(policy.get("form-action"), ["'self'", "https://e.yildizskylab.com"]);
  });

  it("loads fonts only from itself, and images from itself and the photos' CDN alone", () => {
    assert.deepEqual(policy.get("img-src"), ["'self'", "data:", "blob:", "https://cdn.yildizskylab.com"]);
    assert.deepEqual(policy.get("font-src"), ["'self'", "data:"]);
  });

  it("opens img-src to the photos' origin only, never to a path or a bad setting", () => {
    const sandbox = directives(contentSecurityPolicy({ ...PRODUCTION, pictureOrigin: "https://sandbox-cdn.yildizskylab.com/images/x" }));
    assert.deepEqual(sandbox.get("img-src"), ["'self'", "data:", "blob:", "https://sandbox-cdn.yildizskylab.com"]);
    for (const pictureOrigin of [undefined, "", "javascript:alert(1)", "cdn.yildizskylab.com"]) {
      const bare = directives(contentSecurityPolicy({ ...PRODUCTION, pictureOrigin }));
      assert.deepEqual(bare.get("img-src"), ["'self'", "data:", "blob:"], String(pictureOrigin));
    }
  });

  it("holds a mail body's remote images out even once the reader allows them (SPEC §6.6)", () => {
    // SafeHtmlFrame's srcdoc document inherits this policy beside its own, so
    // an image loads only where both allow it: this origin, where the backend's
    // image proxy and the cid: path are (ticket 23), never a sender's host.
    const page = policy.get("img-src")!;
    const frame = directives(framePolicy()).get("img-src")!;
    // The frame alone keeps them out too: a report-only page policy (CSP_MODE) blocks nothing.
    // The photos' CDN the page opens to is not the frame's: a body cannot load from it either.
    assert.deepEqual(frame, ["'self'", "data:", "blob:"]);
    assert.deepEqual(frame.filter((source) => page.includes(source)), ["'self'", "data:", "blob:"]);
    // Frames come from this origin only; the body's srcdoc frame is this document's own.
    assert.ok(!policy.has("frame-src"));
    assert.deepEqual(policy.get("default-src"), ["'self'"]);
  });

  it("upgrades insecure requests only when it enforces, over https, outside development", () => {
    assert.ok(policy.has("upgrade-insecure-requests"));
    assert.ok(!directives(contentSecurityPolicy({ ...PRODUCTION, mode: "report-only" })).has("upgrade-insecure-requests"));
    assert.ok(!directives(contentSecurityPolicy({ ...PRODUCTION, https: false })).has("upgrade-insecure-requests"));
    assert.ok(!directives(contentSecurityPolicy({ ...PRODUCTION, development: true })).has("upgrade-insecure-requests"));
  });

  it("lets next dev evaluate and reload", () => {
    const dev = directives(contentSecurityPolicy({ ...PRODUCTION, development: true }));
    assert.ok(dev.get("script-src")!.includes("'unsafe-eval'"));
    assert.deepEqual(dev.get("connect-src"), ["'self'", "ws:"]);
  });

  it("adds nothing for a malformed issuer", () => {
    const bare = directives(contentSecurityPolicy({ ...PRODUCTION, issuer: "javascript:alert(1)" }));
    assert.deepEqual(bare.get("form-action"), ["'self'"]);
  });
});

describe("the helpers", () => {
  it("gives each response a nonce of its own", () => {
    const a = newNonce();
    assert.match(a, /^[A-Za-z0-9+/]+=*$/);
    assert.notEqual(a, newNonce());
  });

  it("reads an origin from an http(s) URL only", () => {
    assert.equal(originOf("https://e.yildizskylab.com/realms/e-skylab"), "https://e.yildizskylab.com");
    assert.equal(originOf("not a url"), null);
    assert.equal(originOf("data:text/plain,x"), null);
    assert.equal(originOf(undefined), null);
  });
});
