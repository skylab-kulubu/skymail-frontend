// The fake skymail-backend's writing (fake-backend.mjs), as skymail-backend's
// docs/swagger.yaml describes tickets 15, 16, 17 and 40:
//  - POST /v1/me/messages (JSON or multipart: a part message and parts
//    attachments) and POST /v1/me/messages/{id}/reply|reply-all|forward, each
//    with an Idempotency-Key; GET /v1/me/messages/{id}/compose?mode=.
//  - Drafts: POST/GET /v1/me/drafts, GET/PATCH/DELETE /v1/me/drafts/{id}
//    (revision: 409 mail.draft_changed), POST /v1/me/drafts/{id}/attachments,
//    DELETE …/attachments/{aid} (the id path-unescaped only: a + stays a +),
//    POST /v1/me/drafts/{id}/send?revision=. A reply's or a forward's draft
//    (answers) gets the defaults and no quote: it says quote (reply|forward)
//    and original_id, and its send quotes the original below the text (409
//    mail.original_gone when the original is no longer there). A draft's
//    files get ids with = and + in them, as Graph's do.
//  - GET /v1/me/sends and /v1/me/sends/{id}; GET/PUT /v1/me/signature.
// The same key answers the first send again; a failed one that may pass is
// tried again by the same request. What the tests ask for is said in the
// subject:
//  - "e2e: sınır"        429 mail.rate_limited (messages_per_minute), Retry-After 42
//  - "e2e: kutu sınırı"  429 mail.mailbox_rate_limited (external_recipients_per_day), Retry-After 3600
//  - "e2e: exchange"     409 mail.send_as_denied
//  - "e2e: tekrar"       503 mail.graph_busy (retryable, Retry-After 1), then sent
//  - "e2e: belirsiz"     202 unknown, and it stays unknown
//  - "e2e: adres"        202 sent, then from_mismatch
//  - "e2e: yavaş"        202 sent after 1.5 s (a second press meanwhile must send nothing)
//  - "e2e: taslak dolu"  a new draft is 409 mail.too_many_drafts
//  - "e2e: asıl yok"     a quoting draft's send is 409 mail.original_gone (the original went)
//  - "e2e: büyük metin"  a quoting draft's send is 413 mail.too_large, params.part body (the text with the quote)
//  - "e2e: büyük"        a quoting draft's send is 413 mail.too_large (past 25 MB with the quote)
//  - "e2e: uzun metin"   a send is 413 mail.body_too_large
// A save may set quote: "none" (only none: 400 mail.bad_message otherwise).
//  - anything else       202 sent, then confirmed on the first poll
// An attachment named *.exe is 400 mail.attachment_blocked with its index. One
// named düşen* fails the upload (502 mail.draft_failed): nothing of it stays on
// the draft, except files named kalan*, which could not be taken off again (the
// draft is then one revision on).
import { randomUUID } from "node:crypto";

/** Every send request: who, which key, which way, what it asked for. */
export const sendLog = [];
/** Every change of a draft: who, what (create, save, attach, detach, delete), the draft and what the request said. */
export const draftLog = [];

const records = new Map(); // `${sub} ${key}` -> record
const bySub = new Map(); // sub -> records, newest first
const drafts = new Map(); // sub -> Map(id -> draft)
const signatures = new Map(); // sub or "team" -> html
const notificationModes = new Map(); // sub -> { mode, updated_at }
let nextDraft = 500;

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

/** The message and the attachments out of a multipart body. */
function multipart(raw, boundary) {
  const parts = raw.toString("latin1").split(`--${boundary}`).slice(1, -1);
  let message = null;
  const files = [];
  for (const part of parts) {
    const [head, ...rest] = part.split("\r\n\r\n");
    const body = rest.join("\r\n\r\n").replace(/\r\n$/, "");
    const name = /name="([^"]*)"/.exec(head)?.[1];
    if (name === "message") message = JSON.parse(Buffer.from(body, "latin1").toString("utf8"));
    if (name === "attachments") {
      files.push({
        name: Buffer.from(/filename="([^"]*)"/.exec(head)?.[1] ?? "", "latin1").toString("utf8"),
        content_type: /content-type: ([^\r\n]+)/i.exec(head)?.[1] ?? "application/octet-stream",
        size: Buffer.byteLength(body, "latin1"),
      });
    }
  }
  return { message, files };
}

async function readRequest(req) {
  const raw = await readBody(req);
  const type = req.headers["content-type"] ?? "";
  if (type.startsWith("multipart/form-data")) return { type: "multipart/form-data", ...multipart(raw, /boundary=(.+)$/.exec(type)?.[1] ?? "") };
  return { type: type.split(";")[0], message: raw.length ? JSON.parse(raw.toString("utf8")) : null, files: [] };
}

function problem(json, res, status, code, params = {}, retryAfter) {
  if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
  json(res, status, { code, message: `backend: ${code}`, status, params });
}

/**
 * One send as the backend makes it: the triggers in the subject, the same key
 * answering the first send again. `answer(status, body, headers)`.
 */
function sendOne({ sub, key, address, allowed = [address], message, files }, answer) {
  const subject = message?.subject ?? "";
  if (!key) return answer(400, { code: "mail.idempotency_key_required", status: 400 });
  if (!allowed.includes(message?.from)) return answer(403, { code: "mail.from_not_allowed", status: 403 });
  const blocked = files.findIndex((file) => file.name.toLowerCase().endsWith(".exe"));
  if (blocked >= 0) return answer(400, { code: "mail.attachment_blocked", status: 400, params: { index: blocked } });
  if (subject.includes("e2e: sınır")) return answer(429, { code: "mail.rate_limited", status: 429, params: { limit: "messages_per_minute", max: 10, retry_after: 42 } }, { "Retry-After": "42" });
  if (subject.includes("e2e: kutu sınırı")) {
    return answer(429, { code: "mail.mailbox_rate_limited", status: 429, params: { limit: "external_recipients_per_day", max: 800, retry_after: 3600 } }, { "Retry-After": "3600" });
  }

  let record = records.get(`${sub} ${key}`);
  if (record && record.state !== "failed") return answer(202, record, { "Idempotent-Replayed": "true" });
  if (!record) {
    record = { id: randomUUID(), state: "sending", from: message.from, subject, recipients: (message.to ?? []).length, attachments: files.length, attempts: 0, polls: 0 };
    records.set(`${sub} ${key}`, record);
    bySub.set(sub, [record, ...(bySub.get(sub) ?? [])]);
  }
  record.attempts += 1;
  if (subject.includes("e2e: exchange")) {
    record.state = "failed";
    return answer(409, { code: "mail.send_as_denied", status: 409, params: { send_id: record.id, attempts: record.attempts, retryable: false } });
  }
  if (subject.includes("e2e: tekrar") && record.attempts === 1) {
    record.state = "failed";
    return answer(503, { code: "mail.graph_busy", status: 503, params: { send_id: record.id, attempts: 1, retryable: true } }, { "Retry-After": "1" });
  }
  record.state = subject.includes("e2e: belirsiz") ? "unknown" : "sent";
  if (subject.includes("e2e: yavaş")) return void setTimeout(() => answer(202, record), 1500);
  answer(202, record);
}

const addressOf = (a) => (a?.name ? { name: a.name, address: a.address } : { address: a.address });

/** A reply's or a forward's defaults, as GET …/compose answers them. */
function defaults(original, mode, address) {
  if (mode === "forward") {
    return {
      from: address,
      to: [],
      cc: [],
      subject: `FW: ${original.subject}`,
      attachments: original.attachments.filter((a) => !a.inline).map(({ id, name, content_type, size }) => ({ id, name, content_type, size })),
    };
  }
  const to = [addressOf(original.from)];
  const others = (list) => (list ?? []).filter((a) => a.address !== address && a.address !== original.from.address).map(addressOf);
  return { from: address, to: mode === "reply-all" ? [...to, ...others(original.to)] : to, cc: mode === "reply-all" ? others(original.cc) : [], subject: `RE: ${original.subject}`, attachments: [] };
}

/** The original quoted below a reply or a forward, as the backend writes it at the send. */
function quote(original) {
  const text = original.body.text ?? original.body.html.replace(/<[^>]*>/g, " ");
  return `<hr><div><b>Kimden:</b> ${original.from.name ?? ""} &lt;${original.from.address}&gt;<br><b>Konu:</b> ${original.subject}</div><br><div>${text}</div>`;
}

function listOf(sub) {
  if (!drafts.has(sub)) drafts.set(sub, new Map());
  return drafts.get(sub);
}

const now = () => new Date().toISOString();

/** send.Draft (list, save) or send.DraftDetail (opened, made, attachments). */
function shown(draft, { body = true, attachments = true } = {}) {
  const { content, files, ...rest } = draft;
  const out = { quote: "none", ...rest, attachment_count: files.length, size_bytes: content.length + files.reduce((sum, f) => sum + f.size, 0) };
  if (body) out.body = { content_type: "html", content };
  if (attachments) out.attachments = files.map(({ id, name, content_type, size }) => ({ id, name, content_type, size }));
  return out;
}

const revisionOf = (url) => (url.searchParams.has("revision") ? Number(url.searchParams.get("revision")) : null);

/**
 * Answers the writing routes under /v1/me and the signatures; false for any
 * other path. `box` is the caller's mail (fake-mail.mjs mailboxOf). The team
 * box (fake-team.mjs) passes base /v1/team, sub "team" (its drafts and sends
 * are all of YK's), info@ as `address` and the caller's own address in
 * `allowed`.
 */
export function sendRoute(req, res, url, sub, address, { json, box, base = "/v1/me", allowed = [address] }) {
  const rest = url.pathname.slice(base.length);
  const answer = (status, body, headers = {}) => {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    json(res, status, status >= 400 ? { message: `backend: ${body.code}`, ...body } : body);
  };

  if (req.method === "GET" && rest === "/sends") {
    const states = url.searchParams.get("state")?.split(",");
    const items = (bySub.get(sub) ?? []).filter((r) => !states || states.includes(r.state));
    json(res, 200, { items, page: 1, page_size: 50, has_more: false });
    return true;
  }
  const one = /^\/sends\/([0-9a-f-]{36})$/.exec(rest);
  if (req.method === "GET" && one) {
    const record = (bySub.get(sub) ?? []).find((r) => r.id === one[1]);
    if (!record) return json(res, 404, { code: "mail.send_not_found", status: 404 }), true;
    // The reader's check: sent becomes confirmed (or from_mismatch) once polled.
    if (record.state === "sent") record.state = record.subject.includes("e2e: adres") ? "from_mismatch" : "confirmed";
    record.polls += 1;
    json(res, 200, record);
    return true;
  }

  // New mail notices (ticket 19): daily until chosen otherwise.
  if (base === "/v1/me" && rest === "/notification-preference") {
    if (req.method === "GET") return json(res, 200, notificationModes.get(sub) ?? { mode: "daily" }), true;
    if (req.method === "PUT") {
      readBody(req).then((raw) => {
        let mode;
        try {
          mode = JSON.parse(raw.toString("utf8") || "{}").mode;
        } catch {
          mode = undefined;
        }
        if (!["daily", "instant", "off"].includes(mode)) return problem(json, res, 400, "notification_preference.bad_request");
        const kept = { mode, updated_at: now() };
        notificationModes.set(sub, kept);
        draftLog.push({ sub, action: "notification", mode });
        json(res, 200, kept);
      });
      return true;
    }
  }

  if (rest === "/signature") {
    if (req.method === "GET") return json(res, 200, { html: signatures.get(sub) ?? "" }), true;
    if (req.method === "PUT") {
      readBody(req).then((raw) => {
        const html = JSON.parse(raw.toString("utf8") || "{}").html ?? "";
        if (html.length > 10000) return problem(json, res, 400, "signature.too_long");
        signatures.set(sub, html);
        draftLog.push({ sub, action: "signature", html });
        json(res, 200, { html, updated_at: now() });
      });
      return true;
    }
  }

  // A reply's or a forward's defaults.
  let m = /^\/messages\/(\d+)\/compose$/.exec(rest);
  if (req.method === "GET" && m) {
    const original = box.find((x) => x.id === Number(m[1]));
    if (!original) return problem(json, res, 404, "mail.not_found"), true;
    return json(res, 200, defaults(original, url.searchParams.get("mode"), address)), true;
  }

  // A new message, a reply or a forward, straight away.
  m = /^\/messages(?:\/(\d+)\/(reply|reply-all|forward))?$/.exec(rest);
  if (req.method === "POST" && m) {
    readRequest(req).then(({ type, message, files }) => {
      const original = m[1] ? box.find((x) => x.id === Number(m[1])) : null;
      if (m[1] && !original) return problem(json, res, 404, "mail.not_found");
      const full = original ? { ...defaults(original, m[2], address), ...message } : message;
      const key = req.headers["idempotency-key"];
      sendLog.push({ sub, key, way: m[2] ?? "new", original: m[1] ? Number(m[1]) : undefined, contentType: type, from: full?.from, to: full?.to, subject: full?.subject, body: full?.body, files });
      sendOne({ sub, key, address, allowed, message: full, files }, answer);
    });
    return true;
  }

  // --- drafts ---------------------------------------------------------------------
  const mine = listOf(sub);
  if (rest === "/drafts" && req.method === "GET") {
    const items = [...mine.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map((d) => shown(d, { body: false, attachments: false }));
    return json(res, 200, { items, page: 1, page_size: 50, has_more: false }), true;
  }
  if (rest === "/drafts" && req.method === "POST") {
    readRequest(req).then(({ message }) => {
      const r = message ?? {};
      if ((r.subject ?? "").includes("e2e: taslak dolu")) return problem(json, res, 409, "mail.too_many_drafts");
      const draft = { id: (nextDraft += 1), revision: 1, from: r.from ?? address, to: r.to ?? [], cc: r.cc ?? [], bcc: r.bcc ?? [], subject: r.subject ?? "", kind: "new", content: r.body?.content ?? "", files: [], created_at: now(), updated_at: now() };
      if (r.answers) {
        const original = box.find((x) => x.id === r.answers.message_id);
        if (!original) return problem(json, res, 404, "mail.not_found");
        const d = defaults(original, r.answers.mode, address);
        const forward = r.answers.mode === "forward";
        Object.assign(draft, { to: r.to ?? d.to, cc: r.cc ?? d.cc, subject: r.subject ?? d.subject, kind: r.answers.mode.replace("-", "_"), original_id: original.id, quote: forward ? "forward" : "reply" });
        if (forward) {
          const carried = r.answers.original_attachments;
          draft.files = d.attachments.filter((a) => !carried || carried.includes(a.id)).map((a) => ({ ...a }));
        }
      }
      if (!allowed.includes(draft.from)) return problem(json, res, 403, "mail.from_not_allowed");
      mine.set(draft.id, draft);
      draftLog.push({ sub, base, action: "create", id: draft.id, request: r });
      json(res, 201, shown(draft));
    });
    return true;
  }
  m = /^\/drafts\/(\d+)(?:\/(attachments|send)(?:\/([^/]+))?)?$/.exec(rest);
  if (!m) return false;
  const draft = mine.get(Number(m[1]));
  if (!draft) return problem(json, res, 404, "mail.draft_not_found"), true;
  const stale = (revision) => revision !== null && revision !== undefined && revision !== draft.revision;
  const changed = () => {
    draft.revision += 1;
    draft.updated_at = now();
  };

  if (!m[2] && req.method === "GET") return json(res, 200, shown(draft)), true;
  if (!m[2] && req.method === "DELETE") {
    if (stale(revisionOf(url))) return problem(json, res, 409, "mail.draft_changed", { revision: draft.revision }), true;
    mine.delete(draft.id);
    draftLog.push({ sub, action: "delete", id: draft.id });
    res.writeHead(204).end();
    return true;
  }
  if (!m[2] && req.method === "PATCH") {
    readRequest(req).then(({ message }) => {
      const r = message ?? {};
      if (stale(r.revision)) return problem(json, res, 409, "mail.draft_changed", { revision: draft.revision });
      if ("quote" in r) {
        if (r.quote !== "none") return problem(json, res, 400, "mail.bad_message");
        draft.quote = "none";
      }
      for (const field of ["to", "cc", "bcc", "subject"]) if (field in r) draft[field] = r[field];
      if (r.body) draft.content = r.body.content;
      changed();
      draftLog.push({ sub, action: "save", id: draft.id, request: r });
      json(res, 200, shown(draft, { body: false, attachments: false }));
    });
    return true;
  }
  if (m[2] === "attachments" && req.method === "POST" && !m[3]) {
    readRequest(req).then(({ files }) => {
      const blocked = files.findIndex((file) => file.name.toLowerCase().endsWith(".exe"));
      if (blocked >= 0) return problem(json, res, 400, "mail.attachment_blocked", { index: blocked });
      const failing = files.some((file) => file.name.startsWith("düşen"));
      const put = failing ? files.filter((file) => file.name.startsWith("kalan")) : files;
      for (const file of put) draft.files.push({ id: `AAMk+ek=${randomUUID().slice(0, 8)}==`, ...file });
      if (put.length > 0) changed();
      if (failing) return problem(json, res, 502, "mail.draft_failed");
      draftLog.push({ sub, action: "attach", id: draft.id, files: files.map((f) => f.name) });
      json(res, 200, shown(draft, { body: false }));
    });
    return true;
  }
  if (m[2] === "attachments" && req.method === "DELETE" && m[3]) {
    // As the backend reads it: the path unescaped (%2B is +, a + stays a +), nothing more.
    const at = draft.files.findIndex((f) => f.id === decodeURIComponent(m[3]));
    if (at < 0) return problem(json, res, 400, "mail.bad_attachment"), true;
    draft.files.splice(at, 1);
    changed();
    draftLog.push({ sub, action: "detach", id: draft.id });
    return json(res, 200, shown(draft, { body: false })), true;
  }
  if (m[2] === "send" && req.method === "POST") {
    readBody(req).then(() => {
      if (stale(revisionOf(url))) return problem(json, res, 409, "mail.draft_changed", { revision: draft.revision });
      const key = req.headers["idempotency-key"];
      let content = draft.content;
      if (draft.subject.includes("e2e: uzun metin")) return problem(json, res, 413, "mail.body_too_large");
      if (draft.quote && draft.quote !== "none") {
        const original = box.find((x) => x.id === draft.original_id);
        if (!original || draft.subject.includes("e2e: asıl yok")) return problem(json, res, 409, "mail.original_gone");
        if (draft.subject.includes("e2e: büyük metin")) return problem(json, res, 413, "mail.too_large", { part: "body" });
        if (draft.subject.includes("e2e: büyük")) return problem(json, res, 413, "mail.too_large", { limit_bytes: 26214400 });
        content += quote(original);
      }
      const message = { from: draft.from, to: draft.to, cc: draft.cc, bcc: draft.bcc, subject: draft.subject, body: { content_type: "html", content } };
      sendLog.push({ sub, key, way: "draft", draft: draft.id, revision: draft.revision, contentType: "", from: draft.from, to: draft.to, subject: draft.subject, body: message.body, files: draft.files.map(({ name, size }) => ({ name, size })) });
      sendOne({ sub, key, address, allowed, message, files: draft.files }, (status, body, headers) => {
        // Sent (or it may have gone): no longer a draft. Failed: it stays, with its send.
        if (status === 202) mine.delete(draft.id);
        else if (body?.params?.send_id) draft.last_send_id = body.params.send_id;
        answer(status, body, headers);
      });
    });
    return true;
  }
  return false;
}

/** GET/PUT /v1/team/signature: YK edits it, DK reads it. */
export function teamSignatureRoute(req, res, roles, { json, unreadable = false }) {
  // A read that fails (session.ts ykFirst): Ayarlar must offer no save over it.
  if (req.method === "GET" && unreadable) return json(res, 503, { code: "server.unavailable", status: 503 });
  if (req.method === "GET" && (roles.includes("skymail:manage") || roles.includes("skymail:read"))) return json(res, 200, { html: signatures.get("team") ?? "" });
  if (req.method !== "PUT" || !roles.includes("skymail:manage")) return json(res, 403, { code: "server.forbidden", status: 403 });
  readBody(req).then((raw) => {
    const html = JSON.parse(raw.toString("utf8") || "{}").html ?? "";
    signatures.set("team", html);
    draftLog.push({ sub: "team", action: "signature", html });
    json(res, 200, { html, updated_at: now() });
  });
}
