// The fake skymail-backend's sending (fake-backend.mjs), as skymail-backend's
// docs/swagger.yaml describes ticket 15: POST /v1/me/messages (JSON or
// multipart: a part message and parts attachments) with an Idempotency-Key,
// GET /v1/me/sends and /v1/me/sends/{id}. The same key answers the first
// send again; a failed one that may pass is tried again by the same request.
// What the tests ask for is said in the subject:
//  - "e2e: sınır"     429 mail.rate_limited (messages_per_minute), Retry-After 42
//  - "e2e: exchange"  409 mail.send_as_denied
//  - "e2e: tekrar"    503 mail.graph_busy (retryable, Retry-After 1), then sent
//  - "e2e: belirsiz"  202 unknown, and it stays unknown
//  - "e2e: adres"     202 sent, then from_mismatch
//  - "e2e: yavaş"     202 sent after 1.5 s (a second press meanwhile must send nothing)
//  - anything else    202 sent, then confirmed on the first poll
// An attachment named *.exe is 400 mail.attachment_blocked with its index.
import { randomUUID } from "node:crypto";

/** Every send request: who, which key, what it asked for. */
export const sendLog = [];

const records = new Map(); // `${sub} ${key}` -> record
const bySub = new Map(); // sub -> records, newest first

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

/** The message and the attachments' names out of a multipart body. */
function multipart(raw, boundary) {
  const parts = raw.toString("latin1").split(`--${boundary}`).slice(1, -1);
  let message = null;
  const files = [];
  for (const part of parts) {
    const [head, ...rest] = part.split("\r\n\r\n");
    const body = rest.join("\r\n\r\n").replace(/\r\n$/, "");
    const name = /name="([^"]*)"/.exec(head)?.[1];
    if (name === "message") message = JSON.parse(Buffer.from(body, "latin1").toString("utf8"));
    if (name === "attachments") files.push({ name: Buffer.from(/filename="([^"]*)"/.exec(head)?.[1] ?? "", "latin1").toString("utf8"), size: Buffer.byteLength(body, "latin1") });
  }
  return { message, files };
}

function problem(json, res, status, code, params = {}, retryAfter) {
  if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
  json(res, status, { code, message: code, status, params });
}

/** Answers /v1/me/messages (POST) and /v1/me/sends(/id) (GET); false for any other path. */
export function sendRoute(req, res, url, sub, address, { json }) {
  const rest = url.pathname.slice("/v1/me".length);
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
  if (req.method !== "POST" || rest !== "/messages") return false;

  readBody(req).then((raw) => {
    const key = req.headers["idempotency-key"];
    const type = req.headers["content-type"] ?? "";
    let message;
    let files = [];
    if (type.startsWith("multipart/form-data")) ({ message, files } = multipart(raw, /boundary=(.+)$/.exec(type)?.[1] ?? ""));
    else message = JSON.parse(raw.toString("utf8") || "{}");
    sendLog.push({ sub, key, contentType: type.split(";")[0], from: message?.from, to: message?.to, subject: message?.subject, body: message?.body, files });
    if (!key) return problem(json, res, 400, "mail.idempotency_key_required");
    if (message?.from !== address) return problem(json, res, 403, "mail.from_not_allowed");
    const subject = message.subject ?? "";
    const blocked = files.findIndex((file) => file.name.toLowerCase().endsWith(".exe"));
    if (blocked >= 0) return problem(json, res, 400, "mail.attachment_blocked", { index: blocked });
    if (subject.includes("e2e: sınır")) return problem(json, res, 429, "mail.rate_limited", { limit: "messages_per_minute", max: 10, retry_after: 42 }, 42);

    let record = records.get(`${sub} ${key}`);
    if (record && record.state !== "failed") {
      res.setHeader("Idempotent-Replayed", "true");
      return json(res, 202, record);
    }
    if (!record) {
      record = { id: randomUUID(), state: "sending", from: address, subject, recipients: (message.to ?? []).length, attachments: files.length, attempts: 0, polls: 0 };
      records.set(`${sub} ${key}`, record);
      bySub.set(sub, [record, ...(bySub.get(sub) ?? [])]);
    }
    record.attempts += 1;
    if (subject.includes("e2e: exchange")) {
      record.state = "failed";
      return problem(json, res, 409, "mail.send_as_denied", { send_id: record.id, attempts: record.attempts, retryable: false });
    }
    if (subject.includes("e2e: tekrar") && record.attempts === 1) {
      record.state = "failed";
      return problem(json, res, 503, "mail.graph_busy", { send_id: record.id, attempts: 1, retryable: true }, 1);
    }
    record.state = subject.includes("e2e: belirsiz") ? "unknown" : "sent";
    if (subject.includes("e2e: yavaş")) return void setTimeout(() => json(res, 202, record), 1500);
    json(res, 202, record);
  });
  return true;
}
