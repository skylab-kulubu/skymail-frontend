// A fake skymail-backend and Keycloak token endpoint for the browser tests
// (playwright.config.ts starts it). Only the SkyMail server calls it.
//  - GET /v1/me answers from the bearer's claims as skymail-backend does once
//    Keycloak has accepted the token: 401 without a token, with another aud or
//    past its exp; 403 without a SkyMail role (as before ticket 35).
//  - GET /v1/me/address answers the caller's address from ADDRESSES, as after
//    ticket 35: the address alone opens it; none is 404 for skymail:use, 403
//    for anyone else.
//  - GET /v1/addresses?state=active lists the active addresses to YK and DK.
//  - POST /realms/e2e/protocol/openid-connect/token refreshes: the client must
//    be skymail with the e2e secret; a refresh token `refresh.<claims>` gets a
//    new access token for those claims, `revoked` gets invalid_grant.
//  - "Benim postalarım" (fake-mail.mjs): /v1/me/threads, threads/{id},
//    messages/{id} (and its attachments and remote images), search, counts,
//    POST messages/batch and trash/empty, for the holder of an active address
//    (403 mail.no_active_address otherwise); DK reads the same under
//    /v1/people/{sub}/… and every write there is 403. GET /v1/people lists
//    the active addresses to DK.
//  - Writing (fake-send.mjs): POST /v1/me/messages, replies and forwards,
//    drafts, GET /v1/me/sends and /v1/me/sends/{id}, the signature, for the
//    holder of an active address; GET/PUT /v1/team/signature for YK (DK reads).
//  - POST /realms/e2e/protocol/openid-connect/logout ends a session from the
//    server (the back channel): the client must be skymail with the e2e
//    secret; the refresh token's person is written down (logouts).
//  - GET /__log (the tests only): the changes made, the most remote images
//    fetched at once, every send request and every change of a draft.
//  - GET /healthz answers 204. Nothing else exists.
import { createServer } from "node:http";
import { log, mailboxOf, mailRoute, UUID } from "./fake-mail.mjs";
import { draftLog, sendLog, sendRoute, teamSignatureRoute } from "./fake-send.mjs";

const port = Number(process.argv[2]);
const ROLES = ["skymail:use", "skymail:manage", "skymail:read"];

// The club addresses, by owner (tests/e2e/fixtures/session.ts PROFILES).
const ADDRESSES = [
  { address: "ayse.yilmaz@yildizskylab.com", owner_sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", state: "active" },
  { address: "ali.veli@yildizskylab.com", owner_sub: "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41", state: "active" },
  { address: "kagan.kivanc@yildizskylab.com", owner_sub: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", state: "active" },
  { address: "deniz.ak@yildizskylab.com", owner_sub: "3c5e7a9b-2d4f-4b6a-8c0e-1a3b5c7d9e2f", state: "pending" },
  { address: "eski.uye@yildizskylab.com", owner_sub: "5f4e3d2c-1b0a-4f9e-8d7c-6b5a4f3e2d1c", state: "released" },
];
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function claims(header) {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    return JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

function send(res, status, headers, body) {
  res.writeHead(status, headers).end(body);
}

/** The caller's claims and SkyMail roles; null after answering 401. */
function caller(req, res) {
  const c = claims(req.headers.authorization);
  const aud = Array.isArray(c?.aud) ? c.aud : [c?.aud];
  if (!c?.sub || !aud.includes("skymail") || (typeof c.exp === "number" && c.exp * 1000 < Date.now())) {
    json(res, 401, { code: "server.unauthorized", status: 401 });
    return null;
  }
  return { c, roles: ROLES.filter((role) => c.resource_access?.skymail?.roles?.includes(role)) };
}

function me(req, res) {
  const who = caller(req, res);
  if (!who) return;
  const { c, roles } = who;
  if (roles.length === 0) {
    json(res, 403, { code: "server.forbidden", status: 403 });
    return;
  }
  json(res, 200, { sub: c.sub, name: c.name, roles });
}

function myAddress(req, res) {
  const who = caller(req, res);
  if (!who) return;
  const row = ADDRESSES.find((a) => a.owner_sub === who.c.sub && (a.state === "active" || a.state === "pending"));
  if (row) return json(res, 200, row);
  if (who.roles.includes("skymail:use")) return json(res, 404, { code: "address.not_assigned", status: 404 });
  json(res, 403, { code: "server.forbidden", status: 403 });
}

function addresses(req, res, url) {
  const who = caller(req, res);
  if (!who) return;
  if (!who.roles.includes("skymail:manage") && !who.roles.includes("skymail:read")) {
    return json(res, 403, { code: "server.forbidden", status: 403 });
  }
  const states = url.searchParams.get("state")?.split(",");
  json(res, 200, ADDRESSES.filter((a) => !states || states.includes(a.state)));
}

/** /v1/me/… for the holder of an active address; /v1/people/… for DK. */
function mail(req, res, url) {
  const who = caller(req, res);
  if (!who) return;
  const people = /^\/v1\/people\/([^/]+)(\/.*)?$/.exec(url.pathname);
  if (url.pathname === "/v1/people" && req.method === "GET") {
    if (!who.roles.includes("skymail:read")) return json(res, 403, { code: "server.forbidden", status: 403 });
    return json(
      res,
      200,
      ADDRESSES.filter((a) => a.state === "active").map((a) => ({ sub: a.owner_sub, address: a.address, active_since: "2026-12-01T09:00:00Z" })),
    );
  }
  let place;
  if (people) {
    if (!who.roles.includes("skymail:read")) return json(res, 403, { code: "server.forbidden", status: 403 });
    if (req.method !== "GET") return json(res, 403, { code: "server.forbidden", status: 403 });
    const row = UUID.test(people[1]) && ADDRESSES.find((a) => a.owner_sub === people[1]);
    if (!row) return json(res, 404, { code: "mail.person_not_found", status: 404 });
    place = { box: mailboxOf(row.owner_sub, row.address), base: `/v1/people/${row.owner_sub}`, own: false, sub: who.c.sub };
  } else {
    const row = ADDRESSES.find((a) => a.owner_sub === who.c.sub && a.state === "active");
    if (!row) return json(res, 403, { code: "mail.no_active_address", status: 403 });
    if (sendRoute(req, res, url, who.c.sub, row.address, { json, box: mailboxOf(row.owner_sub, row.address) })) return;
    place = { box: mailboxOf(row.owner_sub, row.address), base: "/v1/me", own: true, sub: who.c.sub };
  }
  if (!mailRoute(req, res, url, place, { json, send })) res.writeHead(404).end();
}

/** Whose sessions were ended through the back channel. */
const logouts = [];

function logout(req, res) {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    const form = new URLSearchParams(raw);
    if (form.get("client_id") !== "skymail" || form.get("client_secret") !== "e2e-only") return json(res, 401, { error: "invalid_client" });
    const refresh = form.get("refresh_token") ?? "";
    if (!refresh.startsWith("refresh.")) return json(res, 400, { error: "invalid_grant" });
    const person = JSON.parse(Buffer.from(refresh.slice("refresh.".length), "base64url").toString("utf8"));
    logouts.push({ sub: person.sub });
    res.writeHead(204).end();
  });
}

function token(req, res) {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    const form = new URLSearchParams(raw);
    if (form.get("client_id") !== "skymail" || form.get("client_secret") !== "e2e-only") {
      json(res, 401, { error: "invalid_client" });
      return;
    }
    const refresh = form.get("refresh_token") ?? "";
    if (form.get("grant_type") !== "refresh_token" || !refresh.startsWith("refresh.")) {
      json(res, 400, { error: "invalid_grant" });
      return;
    }
    const person = JSON.parse(Buffer.from(refresh.slice("refresh.".length), "base64url").toString("utf8"));
    const exp = Math.floor(Date.now() / 1000) + 300;
    json(res, 200, {
      access_token: `${b64({ alg: "none", typ: "JWT" })}.${b64({ ...person, exp })}.`,
      refresh_token: refresh,
      expires_in: 300,
      token_type: "Bearer",
    });
  });
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://fake");
  if (req.method === "GET" && req.url === "/healthz") return void res.writeHead(204).end();
  if (req.method === "GET" && req.url === "/v1/me") return me(req, res);
  if (req.method === "GET" && req.url === "/v1/me/address") return myAddress(req, res);
  if (req.method === "GET" && url.pathname === "/v1/addresses") return addresses(req, res, url);
  if (req.method === "POST" && req.url === "/realms/e2e/protocol/openid-connect/token") return token(req, res);
  if (req.method === "POST" && req.url === "/realms/e2e/protocol/openid-connect/logout") return logout(req, res);
  if (req.method === "GET" && url.pathname === "/__log") return json(res, 200, { ...log, sends: sendLog, drafts: draftLog, logouts });
  if (url.pathname === "/v1/team/signature") {
    const who = caller(req, res);
    return who ? teamSignatureRoute(req, res, who.roles, { json }) : undefined;
  }
  if (url.pathname === "/v1/people" || url.pathname.startsWith("/v1/people/") || (url.pathname.startsWith("/v1/me/") && url.pathname !== "/v1/me/address")) return mail(req, res, url);
  res.writeHead(404).end();
}).listen(port, "127.0.0.1");
