// The fake skymail-backend's team box (fake-backend.mjs), "info@ / Sahipsiz",
// as skymail-backend's docs/swagger.yaml describes ticket 18:
//  - GET /v1/team/threads?view=open|assigned|starred|sent|drafts|archive|junk|trash&source=info|unowned,
//    /search, /threads/{id}, /messages/{id}, /counts: YK and DK. Each message
//    has its hint (bcc, released_address, info) and assigned_to; rows have
//    assigned_to (addresses).
//  - POST /v1/team/messages/batch, /trash/empty, /messages/{id}/assign and
//    /unassign ({"addresses"}; 409 mail.assignee_not_active for an address
//    that is not active): YK only, DK 403. One state for all of YK.
//  - Writing under /v1/team (fake-send.mjs sendRoute with sub "team"): from
//    info@ or the caller's own active address.
// Every name and address here is invented.
import { log } from "./fake-mail.mjs";
import { sendRoute } from "./fake-send.mjs";

export const TEAM_ADDRESS = "info@yildizskylab.com";

const info = { name: "SKY LAB", address: TEAM_ADDRESS };
const selin = { name: "Selin Koç", address: "selin@ornek-dernek.org" };
const burak = { address: "burak.k@ornek.net" };
const basin = { name: "Basın Masası", address: "haber@ornek-gazete.com" };
const mert = { name: "Mert Demir", address: "mert@ornek-universite.edu.tr" };
const promo = { name: "Kampanya", address: "kampanya@ornek-reklam.com" };

function seed() {
  const msg = (id, thread, date, from, to, subject, text, { hint = "info", state = {}, assigned = [], sent = false, junk = false } = {}) => ({
    id,
    thread_id: thread,
    received_at: date,
    subject,
    preview: text.slice(0, 120),
    from,
    to,
    cc: [],
    sent,
    has_attachments: false,
    importance: "normal",
    junk,
    hint: sent ? undefined : hint,
    assigned: [...assigned],
    text,
    body: { text },
    attachments: [],
    state: { read: false, starred: false, archived: false, trashed: false, ...state },
  });
  return [
    msg(2000, 201, "2026-12-02T08:00:00Z", selin, [info], "Ortak etkinlik önerisi", "Merhaba, bahar döneminde ortak bir atölye yapmak ister misiniz?", { state: { read: true } }),
    msg(2001, 201, "2026-12-03T11:20:00Z", selin, [info], "Re: Ortak etkinlik önerisi", "Tarih olarak mart başını öneriyoruz. Salon bizden."),
    msg(2002, 202, "2026-12-03T09:05:00Z", burak, [{ address: "eski.uye@yildizskylab.com" }], "Geçen ayki atölye", "Atölyenin sunumunu paylaşabilir misiniz?", { hint: "released_address" }),
    msg(2003, 203, "2026-12-02T14:40:00Z", basin, [{ address: "duyuru@ornek-gazete.com" }], "Röportaj isteği", "Kulübünüzle kısa bir röportaj yapmak istiyoruz.", { hint: "bcc" }),
    msg(2004, 204, "2026-12-01T16:10:00Z", mert, [info], "Salon değişikliği", "Perşembe günkü etkinlik B salonuna alındı.", { assigned: ["ali.veli@yildizskylab.com"], state: { read: true } }),
    msg(2005, 205, "2026-12-01T10:00:00Z", info, [selin], "Sponsorluk dosyası", "Dosyayı ekte bulabilirsiniz.", { sent: true, state: { read: true } }),
    msg(2006, 206, "2026-12-02T20:00:00Z", promo, [info], "Tebrikler, kazandınız", "Hemen tıklayın.", { junk: true }),
    msg(2007, 207, "2026-10-12T09:00:00Z", mert, [info], "Geçen dönem salon listesi", "Liste ekte.", { state: { read: true, archived: true } }),
  ];
}

const box = seed();

const inView = (m, view) => {
  const s = m.state;
  if (s.hidden) return view === "trash" && s.trashed;
  switch (view) {
    case "open":
      return !m.sent && !m.junk && !s.archived && !s.trashed && m.assigned.length === 0;
    case "assigned":
      return m.assigned.length > 0 && !s.archived && !s.trashed;
    case "starred":
      return s.starred && !s.trashed;
    case "sent":
      return m.sent && !s.trashed;
    case "archive":
      return s.archived && !s.trashed && !m.junk;
    case "junk":
      return m.junk && !s.trashed;
    case "trash":
      return s.trashed;
    case "all":
      return !m.junk && !s.trashed;
  }
  return false;
};

const fold = (text) => (text ?? "").toLocaleLowerCase("tr");
const whoOf = (a) => `${a?.name ?? ""} ${a?.address ?? ""}`;

function matches(m, f) {
  if (f.source === "info" && !(m.sent || m.hint === "info")) return false;
  if (f.source === "unowned" && !(m.hint === "bcc" || m.hint === "released_address")) return false;
  if (f.unread && m.state.read) return false;
  if (f.q && !fold(f.q).split(/\s+/).every((word) => fold(`${m.subject} ${whoOf(m.from)} ${m.text}`).includes(word))) return false;
  return true;
}

const plain = (m) => {
  const { text, assigned, body, attachments, ...rest } = m;
  const out = { ...rest, state: { ...m.state }, assigned_to: assigned.map((address) => ({ address, assigned_at: "2026-12-03T12:00:00Z" })) };
  if (!out.hint) delete out.hint;
  if (!out.state.hidden) delete out.state.hidden;
  return out;
};

function threadsOf(view, f) {
  const seen = box.filter((m) => inView(m, view) && matches(m, f));
  const ids = [...new Set(seen.map((m) => m.thread_id))];
  return ids
    .map((id) => {
      const all = box.filter((m) => m.thread_id === id);
      const latest = seen.filter((m) => m.thread_id === id).sort((a, b) => b.received_at.localeCompare(a.received_at))[0];
      return {
        id,
        latest_message_id: latest.id,
        subject: latest.subject,
        preview: latest.preview,
        from: latest.from,
        to: latest.to,
        last_message_at: latest.received_at,
        message_count: all.length,
        unread_count: all.filter((m) => !m.state.read && !m.sent).length,
        starred: all.some((m) => m.state.starred),
        has_attachments: false,
        assigned_to: [...new Set(all.flatMap((m) => m.assigned))],
      };
    })
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
}

const VIEWS = ["open", "assigned", "starred", "sent", "drafts", "archive", "junk", "trash"];

function readJson(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

/**
 * Answers a /v1/team route (but the signature), or returns false. `who` is
 * { sub, roles, own } (own: the caller's active address, if any);
 * `isActive(address)` says whether a club address is active now.
 */
export function teamRoute(req, res, url, who, { json, isActive }) {
  const rest = url.pathname.slice("/v1/team".length);
  const yk = who.roles.includes("skymail:manage");
  // Every write refused is written down first (__log denied): DK's tests check that none ever came.
  const deny = () => (log.denied.push({ sub: who.sub, method: req.method, path: url.pathname }), json(res, 403, { code: "server.forbidden", status: 403 }), true);
  if (!yk && !who.roles.includes("skymail:read")) return deny();
  const q = Object.fromEntries(url.searchParams);

  if (req.method !== "GET" || /^\/(drafts|sends|messages\/\d+\/compose)/.test(rest)) {
    if (!yk && req.method !== "GET") return deny();
    if (req.method === "POST" && rest === "/messages/batch") {
      readJson(req).then((body) => {
        const ids = new Set(body.message_ids ?? []);
        const threads = new Set(body.thread_ids ?? []);
        const targets = box.filter((m) => !m.state.hidden && (ids.has(m.id) || threads.has(m.thread_id)));
        if (targets.length === 0) return json(res, 404, { code: "mail.not_found", status: 404 });
        for (const m of targets) {
          const s = m.state;
          ({ read: () => (s.read = true), unread: () => (s.read = false), star: () => (s.starred = true), unstar: () => (s.starred = false), archive: () => (s.archived = true), unarchive: () => (s.archived = false), trash: () => (s.trashed = true), restore: () => (s.trashed = false) })[body.action]?.();
        }
        log.changes.push({ sub: "team", by: who.sub, action: body.action, thread_ids: [...threads], message_ids: [...ids] });
        json(res, 200, { changed: targets.length });
      });
      return true;
    }
    if (req.method === "POST" && rest === "/trash/empty") {
      const trashed = box.filter((m) => m.state.trashed && !m.state.hidden);
      for (const m of trashed) m.state.hidden = true;
      log.changes.push({ sub: "team", by: who.sub, action: "empty-trash" });
      return json(res, 200, { hidden: trashed.length }), true;
    }
    const assign = /^\/messages\/(\d+)\/(assign|unassign)$/.exec(rest);
    if (req.method === "POST" && assign) {
      readJson(req).then((body) => {
        const message = box.find((m) => m.id === Number(assign[1]));
        if (!message) return json(res, 404, { code: "mail.not_found", status: 404 });
        const addresses = Array.isArray(body.addresses) ? body.addresses : [];
        if (addresses.length === 0) return json(res, 400, { code: "mail.bad_assignment", status: 400 });
        if (assign[2] === "assign") {
          const inactive = addresses.find((address) => !isActive(address));
          if (inactive) return json(res, 409, { code: "mail.assignee_not_active", status: 409, message: "backend", params: { address: inactive } });
          for (const address of addresses) if (!message.assigned.includes(address)) message.assigned.push(address);
        } else {
          message.assigned = message.assigned.filter((address) => !addresses.includes(address));
        }
        log.changes.push({ sub: "team", by: who.sub, action: assign[2], message_ids: [message.id], addresses });
        json(res, 200, { assigned_to: message.assigned.map((address) => ({ address })) });
      });
      return true;
    }
    // Writing: from info@ (the default) or the caller's own active address.
    return sendRoute(req, res, url, "team", TEAM_ADDRESS, { json, box, base: "/v1/team", allowed: [TEAM_ADDRESS, ...(who.own ? [who.own] : [])] });
  }

  if (rest === "/counts") return json(res, 200, Object.fromEntries(VIEWS.map((v) => [v, threadsOf(v, { unread: true }).length]))), true;
  if (rest === "/threads" || rest === "/search") {
    const view = q.view ?? (rest === "/search" ? "all" : "open");
    if (!VIEWS.includes(view) && view !== "all") return json(res, 400, { code: "mail.bad_query", status: 400 }), true;
    if (q.source && q.source !== "info" && q.source !== "unowned") return json(res, 400, { code: "mail.bad_query", status: 400 }), true;
    const all = view === "drafts" ? [] : threadsOf(view, { source: q.source, unread: q.unread === "true", q: rest === "/search" ? q.q : undefined });
    const page = Number(q.page ?? 1);
    const size = Number(q.page_size ?? 50);
    return json(res, 200, { items: all.slice((page - 1) * size, page * size), page, page_size: size, total: all.length }), true;
  }
  let m = /^\/threads\/(\d+)$/.exec(rest);
  if (m) {
    const messages = box.filter((x) => x.thread_id === Number(m[1])).map(plain);
    if (messages.length === 0) return json(res, 404, { code: "mail.not_found", status: 404 }), true;
    return json(res, 200, { id: Number(m[1]), messages, writable: yk }), true;
  }
  m = /^\/messages\/(\d+)$/.exec(rest);
  if (m) {
    const message = box.find((x) => x.id === Number(m[1]));
    if (!message) return json(res, 404, { code: "mail.not_found", status: 404 }), true;
    return json(res, 200, { ...plain(message), text: message.text, attachments: [], remote_images: [] }), true;
  }
  return false;
}
