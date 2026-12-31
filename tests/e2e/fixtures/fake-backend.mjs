// A fake skymail-backend and Keycloak token endpoint for the browser tests
// (playwright.config.ts starts it). Only the SkyMail server calls it.
//  - GET /v1/me answers from the bearer's claims as skymail-backend does once
//    Keycloak has accepted the token: 401 without a token, with another aud or
//    past its exp; 403 without a SkyMail role (as an older backend did).
//  - GET /v1/me/address answers the caller's address from ADDRESSES, as the
//    current backend does: the address alone opens it; none is 404 for skymail:use, 403
//    for anyone else.
//  - GET /v1/addresses?state=… lists the club addresses to YK, ADMIN
//    (skymail:addresses) and DK; YK and ADMIN change them ("Adresler",
//    fake-addresses below): confirm-exchange,
//    DELETE (pending), release, release-question, request-removal,
//    confirm-removed, POST /v1/addresses (given back, or a new one given:
//    "Adres ver", with GET /v1/members, GET /v1/members/yk and
//    POST /v1/addresses/suggestions),
//    exchange-plan, exchange-retry (auto mode's failed command), and
//    POST /v1/team/reassign, …/{id}/revoke and GET /v1/team/reassignments
//    (YK and DK; REASSIGNMENTS). The rows marked `e2eOnly` are
//    Adresler's to change: GET /v1/people leaves them out, so DK's Kişiler
//    list stays the same while those tests run.
//  - GET /v1/audit/mail-access: DK's reading of others' mail (MAIL_ACCESS),
//    for YK and DK.
//  - "info@ / Sahipsiz" (fake-team.mjs): /v1/team/… for YK, read-only for DK.
//    Every write refused under /v1/team and Adresler is written down in
//    __log's denied before its 403.
//  - POST /realms/e2e/protocol/openid-connect/token refreshes: the client must
//    be skymail with the e2e secret; a refresh token `refresh.<claims>` gets a
//    new access token for those claims, `revoked` gets invalid_grant.
//  - "Benim postalarım" (fake-mail.mjs): /v1/me/threads, threads/{id},
//    messages/{id} (and its attachments and remote images), search, counts,
//    POST messages/batch and trash/empty, for the holder of an active address
//    (403 mail.no_active_address otherwise); DK reads the same under
//    /v1/people/{sub}/… and every write there is 403. GET /v1/people lists
//    the active addresses to DK; include=former adds the released ones' owners.
//  - Writing (fake-send.mjs): POST /v1/me/messages, replies and forwards,
//    drafts, GET /v1/me/sends and /v1/me/sends/{id}, the signature and
//    GET/PUT /v1/me/notification-preference, for the holder of an active
//    address; GET/PUT /v1/team/signature for YK (DK reads; ykFirst's read
//    fails, 503).
//  - POST /realms/e2e/protocol/openid-connect/logout ends a session from the
//    server (the back channel): the client must be skymail with the e2e
//    secret; the refresh token's person is written down (logouts).
//  - GET /v1/users/me/shell answers as core does (SHELLS): the apps the
//    person may open and their photo. A person not in SHELLS gets 401, as
//    from core while the skymail client's token lacks core's audience;
//    ykFirst gets 503 (core down). Both leave the shell as before.
//  - GET /__log (the tests only): the changes made, the most remote images
//    fetched at once, every send request and every change of a draft.
//  - GET /healthz answers 204. Nothing else exists.
import { createServer } from "node:http";
import { log, mailboxOf, mailRoute, UUID } from "./fake-mail.mjs";
import { draftLog, sendLog, sendRoute, teamSignatureRoute } from "./fake-send.mjs";
import { teamRoute } from "./fake-team.mjs";

const port = Number(process.argv[2]);
const ROLES = ["skymail:use", "skymail:manage", "skymail:read", "skymail:addresses"];
/** core's Silinmiş kullanıcı: never listed as a person. */
const ERASED = "00000000-0000-4000-8000-000000000000";
/** Adresler's changes: YK (skymail:manage) and ADMIN (skymail:addresses), as skymail-backend. */
const CROWD = Array.from({ length: 21 }, (_, i) => String(i + 1).padStart(2, "0")).map((n) => ({
  address: `kalabalik.${n}@yildizskylab.com`, owner_sub: `4a5b6c7d-0000-4000-8000-0000000000${n}`, owner_name: `Kalabalık ${n}`, state: "active",
}));
const managesAddresses = (roles) => roles.includes("skymail:manage") || roles.includes("skymail:addresses");

// The club addresses, by owner (tests/e2e/fixtures/session.ts PROFILES).
const SINCE = { assigned_at: "2026-11-28T09:00:00Z", exchange_confirmed_at: "2026-12-01T09:00:00Z", in_yk: true, account_sync: { state: "synced", error_class: null } };
const ADDRESSES = [
  { address: "ayse.yilmaz@yildizskylab.com", owner_sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", owner_name: "Ayşe Yılmaz", state: "active", ...SINCE },
  { address: "ali.veli@yildizskylab.com", owner_sub: "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41", owner_name: "Ali Veli", state: "active", ...SINCE, in_yk: false },
  { address: "kagan.kivanc@yildizskylab.com", owner_sub: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", state: "active", ...SINCE, in_yk: null, account_sync: null },
  { address: "deniz.ak@yildizskylab.com", owner_sub: "3c5e7a9b-2d4f-4b6a-8c0e-1a3b5c7d9e2f", owner_name: "Deniz Ak", state: "pending", assigned_at: "2026-12-03T10:00:00Z", in_yk: null },
  { address: "eski.uye@yildizskylab.com", owner_sub: "5f4e3d2c-1b0a-4f9e-8d7c-6b5a4f3e2d1c", owner_name: "Eren Sönmez", state: "released", released_at: "2026-11-02T10:00:00Z", quarantine_until: "2027-11-02T10:00:00Z" },
  // Adresler's own rows (e2eOnly).
  { e2eOnly: true, address: "can.ozturk@yildizskylab.com", owner_sub: "7a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d", owner_name: "Can Öztürk", state: "active", ...SINCE, in_yk: false, release_question: { id: 4, opened_at: "2026-12-03T01:00:00Z" }, account_sync: { state: "failed", error_class: "address_taken" } },
  { e2eOnly: true, address: "selim.tas@yildizskylab.com", owner_sub: "1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a", owner_name: "Selim Taş", state: "active", ...SINCE, account_sync: { state: "pending", error_class: null } },
  { e2eOnly: true, address: "ece.kaya@yildizskylab.com", owner_sub: "2e3f4a5b-6c7d-4e8f-9a0b-1c2d3e4f5a6b", owner_name: "Ece Kaya", state: "pending", assigned_at: "2026-12-04T08:00:00Z", in_yk: true },
  { e2eOnly: true, address: "ayrilan.uye@yildizskylab.com", owner_sub: "3f4a5b6c-7d8e-4f9a-0b1c-2d3e4f5a6b7c", owner_name: "Tuna Ersoy", state: "released", released_at: "2026-12-01T10:00:00Z", quarantine_until: "2027-12-01T10:00:00Z" },
  { e2eOnly: true, address: "eski.sayman@yildizskylab.com", owner_sub: "00000000-0000-4000-8000-000000000000", state: "available", released_at: "2025-11-01T10:00:00Z", removal_requested_at: "2026-12-02T10:00:00Z", removal_requested_by: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12" },
  // Quarantine over: anyone may have it ("Bu adresi ver"); asked off Exchange first in auto mode.
  { e2eOnly: true, address: "eski.baskan@yildizskylab.com", owner_sub: "9c8d7e6f-5a4b-4c3d-8e2f-1a0b9c8d7e6f", owner_name: "Oya Kurt", state: "available", released_at: "2025-10-01T10:00:00Z", quarantine_until: "2026-10-01T10:00:00Z" },
  // Removed, its owner erased, no quarantine: free for anyone; no test changes it (accessibility.spec opens its window).
  { e2eOnly: true, address: "bos.adres@yildizskylab.com", owner_sub: "00000000-0000-4000-8000-000000000000", state: "removed", released_at: "2025-06-01T10:00:00Z", removal_requested_at: "2025-06-02T10:00:00Z", removed_at: "2025-06-03T10:00:00Z" },
  // Auto mode: the Exchange worker could not add the alias (exchange-retry sends it again).
  { e2eOnly: true, address: "mert.demir@yildizskylab.com", owner_sub: "6b7c8d9e-0f1a-4b2c-8d3e-4f5a6b7c8d9e", owner_name: "Mert Demir", state: "pending", assigned_at: "2026-12-04T09:00:00Z", in_yk: true, exchange: { state: "failed", reason: "address_in_use" } },
];
// The leavers' mail given to successors (POST /v1/team/reassign): one open
// since before the tests, from eski.uye to Ayşe; a new one gets id 9 on.
const REASSIGNMENTS = [
  { id: 7, from_sub: "5f4e3d2c-1b0a-4f9e-8d7c-6b5a4f3e2d1c", to_sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", to_address: "ayse.yilmaz@yildizskylab.com", assigned_by: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", assigned_at: "2026-12-02T10:00:00Z", revoked_by: null, revoked_at: null, messages: 2 },
];
let nextReassignment = 9;
// The Members core finds by name for "Adres ver" (GET /v1/members); none is
// in session.ts PROFILES but Ayşe, whose address the window then names.
const MEMBERS = [
  { sub: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", given_name: "Gülşen", family_name: "Öztürk", in_yk: false, school_email: "g***@std.yildiz.edu.tr" },
  { sub: "8b7c6d5e-4f3a-4b2c-9d1e-0f9a8b7c6d5e", given_name: "Gülay", family_name: "Şahin", in_yk: true, school_email: null },
  { sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", given_name: "Ayşe", family_name: "Yılmaz", in_yk: true, school_email: "a***@std.yildiz.edu.tr" },
  // In YK without an address (YK_MEMBERS): ADMIN gives him one in addresses.spec.ts.
  { sub: "7e6d5c4b-3a2f-4e1d-8c0b-9a8f7e6d5c4b", given_name: "Bora", family_name: "Yıldız", in_yk: true, school_email: null },
];
// Who core has in YK (GET /v1/members/yk, as skymail-backend answers it):
// the ones who may be given an address; those holding one are left out.
const YK_MEMBERS = [
  { sub: "8b7c6d5e-4f3a-4b2c-9d1e-0f9a8b7c6d5e", given_name: "Gülay", family_name: "Şahin" },
  { sub: "7e6d5c4b-3a2f-4e1d-8c0b-9a8f7e6d5c4b", given_name: "Bora", family_name: "Yıldız" },
  { sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", given_name: "Ayşe", family_name: "Yılmaz" },
];
const TR = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
/** A name's words as skymail-backend folds them (Turkish letters to ASCII). */
const fold = (text) => text.toLocaleLowerCase("tr-TR").replace(/[çğıöşü]/g, (c) => TR[c]).normalize("NFD").replace(/\p{Mn}/gu, "").split(/[^a-z0-9]+/).filter(Boolean);
const RESERVED = ["info", "admin", "postmaster", "yk", "dk", "mail", "bildirim", "kvkk"];
const CLUB = /^[a-z0-9]+([.-][a-z0-9]+)*@yildizskylab\.com$/;

// core's GET /v1/users/me/shell, by person (session.ts PROFILES): the
// catalog's rows (core config/shell-apps.json) each may open, and the photo.
const APP = {
  admin: { id: "admin", name: "Yönetim", description: "Üyeler ve etkinlikler", icon: "shield-check", url: "https://admin.yildizskylab.com" },
  forms: { id: "forms", name: "Forms", description: "Formlar ve başvurular", icon: "clipboard-list", url: "https://forms.yildizskylab.com/admin" },
  notify: { id: "notify", name: "Notify", description: "E-posta ve bildirim gönderimi", icon: "send", url: "https://notify.yildizskylab.com" },
  mail: { id: "mail", name: "Mail", description: "Kulüp e-postası", icon: "mail", url: "https://mail.yildizskylab.com" },
  account: { id: "account", name: "Hesap merkezi", description: "Profil, giriş ve güvenlik", icon: "circle-user", url: "https://my.yildizskylab.com" },
};
const PHOTO = (name) => ({ url: `https://cdn.example.test/images/${name}/card.jpg` });
const SHELLS = {
  // yk: everything, with a photo.
  "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12": { apps: [APP.admin, APP.forms, APP.notify, APP.mail, APP.account], profilePicture: PHOTO("ayse") },
  // ykNoAddress: no photo.
  "2b7e4a90-1c3d-4e5f-8a6b-9c0d1e2f3a4b": { apps: [APP.admin, APP.notify, APP.mail, APP.account], profilePicture: null },
  // dk: the panel and Mail, a photo.
  "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64": { apps: [APP.admin, APP.mail, APP.account], profilePicture: PHOTO("zeynep") },
  // member (an address, no role): Mail and the account center.
  "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41": { apps: [APP.mail, APP.account], profilePicture: PHOTO("ali") },
  // waiting (address still pending, so no clubEmail yet): core leaves Mail out.
  "3c5e7a9b-2d4f-4b6a-8c0e-1a3b5c7d9e2f": { apps: [APP.account], profilePicture: null },
  // admin (skymail:addresses alone): the panel and the account center. core's Mail
  // rule (skymail:use|manage|read, or clubEmail) leaves them out: Mail adds its own row.
  "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d": { apps: [APP.admin, APP.account], profilePicture: PHOTO("yusuf") },
  // outsider (neither a role nor an address): no Mail, but Forms and the account center (the 403 page lists them).
  "9e1a3c5b-7d2f-4a6e-b8c0-1f3e5a7c9b2d": { apps: [APP.forms, APP.account], profilePicture: null },
  // pilotOut: Mail alone, the plain brand.
  "1f2e3d4c-5b6a-4978-8a6b-5c4d3e2f1a0b": { apps: [APP.mail], profilePicture: null },
};
const YK_FIRST = "5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f8a";

/** GET /v1/users/me/shell, as core answers a person's token. */
function shell(req, res) {
  const c = claims(req.headers.authorization);
  if (!c?.sub || (typeof c.exp === "number" && c.exp * 1000 < Date.now())) return json(res, 401, { code: "server.unauthorized", status: 401 });
  if (c.sub === YK_FIRST) return json(res, 503, { code: "server.unavailable", status: 503 });
  const answer = SHELLS[c.sub];
  if (!answer) return json(res, 401, { code: "server.unauthorized", status: 401 });
  res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "private, max-age=60" }).end(JSON.stringify(answer));
}

/** A row as the backend shows it: without the fake's own marks. */
const shown = ({ e2eOnly, ...row }) => row;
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

// session.ts pilotOut: not on the pilot list; the gate answers before any route.
const PILOT_OUT = "1f2e3d4c-5b6a-4978-8a6b-5c4d3e2f1a0b";
const pilotClosed = (res) => send(res, 403, { "Content-Type": "application/problem+json" }, JSON.stringify({ type: "about:blank", title: "Forbidden", status: 403, code: "pilot.closed" }));

function me(req, res) {
  const who = caller(req, res);
  if (!who) return;
  if (who.c.sub === PILOT_OUT) return pilotClosed(res);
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
  if (who.c.sub === PILOT_OUT) return pilotClosed(res);
  const row = ADDRESSES.find((a) => a.owner_sub === who.c.sub && (a.state === "active" || a.state === "pending"));
  if (row) return json(res, 200, shown(row));
  if (who.roles.includes("skymail:use")) return json(res, 404, { code: "address.not_assigned", status: 404 });
  json(res, 403, { code: "server.forbidden", status: 403 });
}

function addresses(req, res, url) {
  const who = caller(req, res);
  if (!who) return;
  if (!managesAddresses(who.roles) && !who.roles.includes("skymail:read")) {
    return json(res, 403, { code: "server.forbidden", status: 403 });
  }
  // session.ts ykFirst: a SkyMail that has given no address yet; Ata's list of the active ones cannot be read (503).
  if (who.c.sub === "5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f8a") {
    return url.searchParams.get("state") === "active" ? json(res, 503, { code: "server.unavailable", status: 503 }) : json(res, 200, []);
  }
  const states = url.searchParams.get("state")?.split(",");
  // session.ts ykNoAddress: enough active addresses for Ata's limit (20 at a time).
  const crowd = who.c.sub === "2b7e4a90-1c3d-4e5f-8a6b-9c0d1e2f3a4b" && url.searchParams.get("state") === "active" ? CROWD : [];
  json(res, 200, [...ADDRESSES.filter((a) => !states || states.includes(a.state)), ...crowd].map(shown));
}

/** Adresler's changes (YK) and the Exchange plan (YK and DK). */
function addressChange(req, res, url) {
  const who = caller(req, res);
  if (!who) return;
  const yk = managesAddresses(who.roles);
  if (url.pathname === "/v1/addresses/exchange-plan" && req.method === "GET") {
    if (!yk && !who.roles.includes("skymail:read")) return json(res, 403, { code: "server.forbidden", status: 403 });
    return json(res, 200, {
      mailbox: "info@yildizskylab.com",
      // The rows carry auto mode's commands; ykFirst (no address yet) is auto
      // with none, which the mode must not be guessed from.
      exchange_mode: "auto",
      generated_at: "2026-12-04T09:00:00Z",
      add: ADDRESSES.filter((a) => a.state === "pending").map(({ address, owner_sub, assigned_at }) => ({ address, owner_sub, assigned_at })),
      remove: ADDRESSES.filter((a) => a.removal_requested_at && !a.removed_at && a.state !== "removed").map(({ address, state, removal_requested_at }) => ({ address, state, removal_requested_at })),
    });
  }
  if (url.pathname === "/v1/team/reassignments" && req.method === "GET") {
    if (!yk && !who.roles.includes("skymail:read")) return json(res, 403, { code: "server.forbidden", status: 403 });
    const state = url.searchParams.get("state");
    return json(res, 200, REASSIGNMENTS.filter((r) => !state || (state === "open") === (r.revoked_at === null)).sort((a, b) => b.id - a.id));
  }
  if (!yk) {
    log.denied.push({ sub: who.c.sub, method: req.method, path: url.pathname });
    return json(res, 403, { code: "server.forbidden", status: 403 });
  }
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    const problem = (status, code, params) => json(res, status, { code, status, message: "backend", ...(params ? { params } : {}) });
    const done = (row, action) => {
      log.changes.push({ sub: "addresses", by: who.c.sub, action, address: row?.address });
      return row ? json(res, 200, shown(row)) : res.writeHead(204).end();
    };
    if (url.pathname === "/v1/team/reassign" && req.method === "POST") {
      const leaver = ADDRESSES.find((a) => a.owner_sub === body.from_sub);
      if (!leaver) return problem(404, "mail.person_not_found");
      if (ADDRESSES.some((a) => a.owner_sub === body.from_sub && (a.state === "active" || a.state === "pending"))) return problem(409, "mail.person_still_active");
      if (!ADDRESSES.some((a) => a.owner_sub === body.to_sub && a.state === "active")) return problem(409, "mail.assignee_not_active");
      log.changes.push({ sub: "addresses", by: who.c.sub, action: "reassign", from_sub: body.from_sub, to_sub: body.to_sub });
      const to = ADDRESSES.find((a) => a.owner_sub === body.to_sub && a.state === "active");
      const id = nextReassignment++;
      REASSIGNMENTS.push({ id, from_sub: body.from_sub, to_sub: body.to_sub, to_address: to.address, assigned_by: who.c.sub, assigned_at: new Date().toISOString(), revoked_by: null, revoked_at: null, messages: 3 });
      return json(res, 200, { id, assigned: 3 });
    }
    const revoke = /^\/v1\/team\/reassign\/(\d+)\/revoke$/.exec(url.pathname);
    if (revoke && req.method === "POST") {
      const open = REASSIGNMENTS.find((r) => r.id === Number(revoke[1]) && r.revoked_at === null);
      if (!open) return problem(404, "mail.reassignment_not_found");
      Object.assign(open, { revoked_by: who.c.sub, revoked_at: new Date().toISOString(), messages: 0 });
      return done(null, `revoke ${revoke[1]}`);
    }
    if (url.pathname === "/v1/addresses/suggestions" && req.method === "POST") {
      const given = fold(body.given_name ?? "");
      const family = fold(body.family_name ?? "");
      const locals = given.length && family.length ? [[...given, ...family].join("."), `${given[0]}.${family.at(-1)}`] : [];
      const suggestions = [...new Set(locals)].map((local) => {
        const address = `${local}@yildizskylab.com`;
        const row = ADDRESSES.find((a) => a.address === address);
        if (!row || row.state === "removed" || ((row.state === "released" || row.state === "available") && row.owner_sub === body.owner_sub)) return { address, available: true };
        if (row.state === "released") return { address, available: false, reason: "address.quarantined", quarantine_until: row.quarantine_until };
        return { address, available: false, reason: "address.taken" };
      });
      return json(res, 200, { suggestions });
    }
    if (url.pathname === "/v1/addresses" && req.method === "POST") {
      const row = ADDRESSES.find((a) => a.address === body.address);
      if (!row) {
        // A new address: pending until the alias is in Exchange (Adres ver).
        const local = String(body.address ?? "").split("@")[0];
        if (!CLUB.test(body.address ?? "")) return problem(400, "address.invalid");
        if (RESERVED.includes(local)) return problem(400, "address.reserved");
        if (ADDRESSES.some((a) => a.owner_sub === body.owner_sub && (a.state === "active" || a.state === "pending"))) {
          return problem(409, "address.owner_has_address", { address: ADDRESSES.find((a) => a.owner_sub === body.owner_sub && (a.state === "active" || a.state === "pending")).address });
        }
        const member = MEMBERS.find((m) => m.sub === body.owner_sub);
        if (!member) return problem(422, "address.not_a_member", { reason: "not_a_member" });
        const created = { e2eOnly: true, address: body.address, owner_sub: body.owner_sub, owner_name: `${member.given_name} ${member.family_name}`, state: "pending", assigned_at: new Date().toISOString(), in_yk: member.in_yk };
        ADDRESSES.push(created);
        log.changes.push({ sub: "addresses", by: who.c.sub, action: "give", address: created.address, owner_sub: created.owner_sub });
        return json(res, 201, shown(created));
      }
      if (row.state === "pending" || row.state === "active") return problem(409, "address.taken");
      if (ADDRESSES.some((a) => a.owner_sub === body.owner_sub && (a.state === "active" || a.state === "pending"))) return problem(409, "address.owner_has_address");
      if (row.state === "released" && row.owner_sub !== body.owner_sub) return problem(409, "address.quarantined");
      // As skymail-backend: pending again when the alias may be off Exchange (removed, or asked off).
      const member = MEMBERS.find((m) => m.sub === body.owner_sub);
      Object.assign(row, {
        owner_sub: body.owner_sub,
        ...(member ? { owner_name: `${member.given_name} ${member.family_name}` } : {}),
        state: row.state === "removed" || row.removal_requested_at ? "pending" : "active",
        released_at: undefined,
        quarantine_until: undefined,
        removal_requested_at: undefined,
      });
      return done(row, "assign");
    }
    const m = /^\/v1\/addresses\/([^/]+)(?:\/(confirm-exchange|release|release-question|request-removal|confirm-removed|exchange-retry))?$/.exec(url.pathname);
    const row = m && ADDRESSES.find((a) => a.address === decodeURIComponent(m[1]));
    if (!m) return res.writeHead(404).end();
    if (!row) return problem(404, "address.not_found");
    const wrong = () => problem(409, "address.wrong_state", { state: row.state });
    switch (`${req.method} ${m[2] ?? ""}`) {
      case "DELETE ":
        if (row.state !== "pending") return wrong();
        ADDRESSES.splice(ADDRESSES.indexOf(row), 1);
        return done(null, `cancel ${row.address}`);
      case "POST confirm-exchange":
        if (row.state !== "pending") return wrong();
        Object.assign(row, { state: "active", exchange_confirmed_at: new Date().toISOString(), account_sync: { state: "pending", error_class: null } });
        return done(row, "confirm-exchange");
      case "POST release":
        if (row.state !== "active") return wrong();
        Object.assign(row, { state: "released", released_at: new Date().toISOString(), quarantine_until: "2027-12-04T09:00:00Z", release_question: null, account_sync: null, in_yk: null });
        return done(row, "release");
      case "POST release-question":
        if (!row.release_question) return problem(409, "address.no_release_question");
        if (body.answer === "release") Object.assign(row, { state: "released", released_at: new Date().toISOString(), quarantine_until: "2027-12-04T09:00:00Z", account_sync: null, in_yk: null });
        row.release_question = null;
        return done(row, `release-question ${body.answer}`);
      case "POST request-removal":
        if (row.state !== "released" && row.state !== "available") return wrong();
        row.removal_requested_at ??= new Date().toISOString();
        return done(row, "request-removal");
      case "POST exchange-retry":
        if (row.exchange?.state !== "failed" && row.exchange?.state !== "expired") return problem(409, "address.no_exchange_work");
        row.exchange = { state: "pending", reason: null };
        return done(row, "exchange-retry");
      case "POST confirm-removed":
        if (!row.removal_requested_at) return wrong();
        Object.assign(row, { state: "removed", removed_at: new Date().toISOString() });
        return done(row, "confirm-removed");
    }
    res.writeHead(404).end();
  });
}

/** "Adres ver"'s search (YK, ADMIN): every word of q starts a word of the name. */
function members(req, res, url) {
  const who = caller(req, res);
  if (!who) return;
  if (!managesAddresses(who.roles)) {
    log.denied.push({ sub: who.c.sub, method: req.method, path: url.pathname });
    return json(res, 403, { code: "server.forbidden", status: 403 });
  }
  const words = fold(url.searchParams.get("q") ?? "");
  if (!words.some((w) => w.length >= 2)) return json(res, 400, { code: "members.bad_query", status: 400 });
  log.searches.push(url.searchParams.get("q"));
  const found = MEMBERS.filter((m) => {
    const name = fold(`${m.given_name} ${m.family_name}`);
    return words.every((w) => name.some((n) => n.startsWith(w)));
  });
  json(
    res,
    200,
    found.map((m) => {
      const held = ADDRESSES.find((a) => a.owner_sub === m.sub && (a.state === "active" || a.state === "pending"));
      return { ...m, name: `${m.given_name} ${m.family_name}`, address: held?.address ?? null, address_state: held?.state ?? null };
    }),
  );
}

// DK's reading of others' mail (GET /v1/audit/mail-access), newest first.
const MAIL_ACCESS = [
  { id: 14, at: "2026-12-05T11:42:00Z", actor_sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", actor_name: "Zeynep Arslan", action: "mail.attachment_opened", box: "person", person_sub: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", person_name: "Kağan Kıvanç", message_id: 1002, details: { attachment: "AAMkAD-sunum" } },
  { id: 13, at: "2026-12-05T11:41:00Z", actor_sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", actor_name: "Zeynep Arslan", action: "mail.message_opened", box: "person", person_sub: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", person_name: "Kağan Kıvanç", message_id: 1002, details: {} },
  { id: 12, at: "2026-12-05T11:40:00Z", actor_sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", actor_name: "Zeynep Arslan", action: "mail.searched", box: "person", person_sub: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", person_name: "Kağan Kıvanç", details: { q: "sponsor", folder: "all", page: 1, page_size: 50, has_attachments: true } },
  { id: 11, at: "2026-12-05T09:15:00Z", actor_sub: "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64", actor_name: "Zeynep Arslan", action: "mail.threads_listed", box: "team", details: { folder: "open", page: 1, page_size: 50 } },
  { id: 10, at: "2026-12-04T16:05:00Z", actor_sub: "5f4e3d2c-1b0a-4f9e-8d7c-6b5a4f3e2d1c", action: "mail.thread_opened", box: "person", person_sub: "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12", person_name: "Ayşe Yılmaz", thread_id: 101, details: {} },
];

/** GET /v1/audit/mail-access: YK and DK read it. */
function mailAccess(req, res, url) {
  const who = caller(req, res);
  if (!who) return;
  if (!who.roles.includes("skymail:manage") && !who.roles.includes("skymail:read")) return json(res, 403, { code: "server.forbidden", status: 403 });
  const page = Number(url.searchParams.get("page") ?? "1");
  const size = Number(url.searchParams.get("page_size") ?? "50");
  const items = MAIL_ACCESS.slice((page - 1) * size, page * size);
  json(res, 200, { items, page, page_size: size, has_more: MAIL_ACCESS.length > page * size });
}

/** GET /v1/members/yk: YK without a pending or active address, for "Adres ver" (YK's and ADMIN's). */
function ykWithoutAddress(req, res) {
  const who = caller(req, res);
  if (!who) return;
  if (!managesAddresses(who.roles)) {
    log.denied.push({ sub: who.c.sub, method: req.method, path: "/v1/members/yk" });
    return json(res, 403, { code: "server.forbidden", status: 403 });
  }
  const held = (sub) => ADDRESSES.some((a) => a.owner_sub === sub && (a.state === "active" || a.state === "pending"));
  json(
    res,
    200,
    YK_MEMBERS.filter((m) => !held(m.sub))
      .map((m) => ({ ...m, name: `${m.given_name} ${m.family_name}`, in_yk: true, school_email: null, address: null, address_state: null }))
      .sort((a, b) => a.family_name.localeCompare(b.family_name, "tr")),
  );
}

/** /v1/me/… for the holder of an active address; /v1/people/… for DK. */
function mail(req, res, url) {
  const who = caller(req, res);
  if (!who) return;
  const people = /^\/v1\/people\/([^/]+)(\/.*)?$/.exec(url.pathname);
  if (url.pathname === "/v1/people" && req.method === "GET") {
    if (!who.roles.includes("skymail:read")) return json(res, 403, { code: "server.forbidden", status: 403 });
    const include = url.searchParams.get("include");
    if (include !== null && include !== "former") return json(res, 400, { code: "mail.bad_query", status: 400 });
    const shown = ADDRESSES.filter((a) => !a.e2eOnly && a.owner_sub !== ERASED);
    const active = shown.filter((a) => a.state === "active").map((a) => ({ sub: a.owner_sub, address: a.address, active_since: "2026-12-01T09:00:00Z" }));
    if (include !== "former") return json(res, 200, active);
    // As skymail-backend: who had an address and has no active one now, their last address and when it stopped.
    const former = shown
      .filter((a) => ["released", "available", "removed"].includes(a.state) && !active.some((p) => p.sub === a.owner_sub))
      .map((a) => ({ sub: a.owner_sub, address: a.address, former: true, active_until: a.released_at }));
    return json(res, 200, [...active, ...former]);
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
  if (req.method === "GET" && req.url === "/v1/users/me/shell") return shell(req, res);
  if (req.method === "GET" && url.pathname === "/v1/addresses") return addresses(req, res, url);
  if (req.method === "GET" && url.pathname === "/v1/members") return members(req, res, url);
  if (req.method === "GET" && url.pathname === "/v1/audit/mail-access") return mailAccess(req, res, url);
  if (req.method === "GET" && url.pathname === "/v1/members/yk") return ykWithoutAddress(req, res);
  if (url.pathname.startsWith("/v1/addresses") || url.pathname.startsWith("/v1/team/reassign")) return addressChange(req, res, url);
  if (req.method === "POST" && req.url === "/realms/e2e/protocol/openid-connect/token") return token(req, res);
  if (req.method === "POST" && req.url === "/realms/e2e/protocol/openid-connect/logout") return logout(req, res);
  if (req.method === "GET" && url.pathname === "/__log") return json(res, 200, { ...log, sends: sendLog, drafts: draftLog, logouts });
  if (url.pathname === "/v1/team/signature") {
    const who = caller(req, res);
    // ykFirst's read of info@'s signature fails: Ayarlar's unread state.
    return who ? teamSignatureRoute(req, res, who.roles, { json, unreadable: who.c.sub === "5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f8a" }) : undefined;
  }
  if (url.pathname.startsWith("/v1/team/")) {
    const who = caller(req, res);
    if (!who) return;
    const own = ADDRESSES.find((a) => a.owner_sub === who.c.sub && a.state === "active")?.address;
    const isActive = (address) => ADDRESSES.some((a) => a.address === address && a.state === "active");
    if (!teamRoute(req, res, url, { sub: who.c.sub, roles: who.roles, own }, { json, isActive })) res.writeHead(404).end();
    return;
  }
  if (url.pathname === "/v1/people" || url.pathname.startsWith("/v1/people/") || (url.pathname.startsWith("/v1/me/") && url.pathname !== "/v1/me/address")) return mail(req, res, url);
  res.writeHead(404).end();
}).listen(port, "127.0.0.1");
