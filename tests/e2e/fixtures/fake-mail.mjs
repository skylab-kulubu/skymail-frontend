// The fake skymail-backend's mail (fake-backend.mjs): "Benim postalarım" under
// /v1/me and DK's reading under /v1/people/{sub}, as skymail-backend's
// docs/swagger.yaml describes them (ticket 14). Every address holder gets the
// same made-up mail, with a state of their own. Every name and address here
// is invented.
import { deflateSync } from "node:zlib";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// --- a PNG of one colour, for attachments and remote images -------------------
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
export function png(width, height, [r, g, b]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const IMAGE = png(160, 48, [91, 63, 140]);
const LOGO = png(120, 40, [230, 160, 40]);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

// --- the made-up mail ----------------------------------------------------------
const ece = { name: "Ece Ak", address: "ece.ak@ornek-sirket.com" };
const mert = { name: "Mert Demir", address: "mert@ornek-universite.edu.tr" };
const zeynep = { name: "Zeynep Arslan", address: "zeynep.arslan@yildizskylab.com" };
const burak = { address: "burak.k@ornek.net" };
const promo = { name: "Kampanya", address: "kampanya@ornek-reklam.com" };

/** The remote images of the sponsorship mail: more than the page loads at once. */
export const REMOTE_IMAGE_COUNT = 12;

function sponsorHtml() {
  const remote = Array.from({ length: REMOTE_IMAGE_COUNT }, (_, n) => `<img alt="görsel ${n + 1}" width="40" height="12" data-remote="${n}">`).join("");
  return `<p>Merhaba,</p><p>Gelecek hafta salı ya da çarşamba öğleden sonra uygun musunuz? Sunum dosyasını ekte gönderiyorum.</p><p><img alt="Örnek Şirket" data-cid="logo"></p><p>${remote}</p><p>Ayrıntılar: <a href="https://ornek-sirket.com/sponsorluk">ornek-sirket.com/sponsorluk</a></p><p>Ece</p>`;
}

function seed(me) {
  const msg = (id, thread, date, from, subject, preview, body, state = {}, extra = {}) => ({
    id,
    thread_id: thread,
    received_at: date,
    subject,
    preview,
    from,
    to: [me],
    cc: [],
    sent: false,
    has_attachments: false,
    importance: "normal",
    junk: false,
    body,
    attachments: [],
    state: { read: false, starred: false, archived: false, trashed: false, hidden: false, ...state },
    ...extra,
  });
  return [
    msg(1001, 101, "2026-12-02T09:15:00Z", ece, "Sponsorluk görüşmesi için takvim", "Merhaba Ayşe, sponsorluk dosyası hakkında görüşelim mi?", { text: "Merhaba, sponsorluk dosyası hakkında görüşelim mi?\n\nEce" }, { read: true }),
    msg(1002, 101, "2026-12-03T10:42:00Z", ece, "Sponsorluk görüşmesi için takvim", "Gelecek hafta salı ya da çarşamba öğleden sonra uygun musunuz? Sunum dosyasını ekte gönderiyorum.", { html: sponsorHtml() }, {}, {
      has_attachments: true,
      attachments: [
        { id: "AAMkAD-sunum", name: "sponsorluk-sunumu.pdf", content_type: "application/pdf", size: PDF.length, inline: false },
        { id: "AAMkAD-afis", name: "afis‮gnp.exe", content_type: "image/png", size: IMAGE.length, inline: false },
        { id: "AAMkAD-logo", name: "logo.png", content_type: "image/png", size: LOGO.length, inline: true },
      ],
    }),
    msg(1003, 102, "2026-12-03T07:05:00Z", mert, "Atölye salonu", "Salon rezervasyonu onaylandı, anahtar teslimi etkinlikten bir saat önce güvenlikten.", { text: "Salon rezervasyonu onaylandı, anahtar teslimi etkinlikten bir saat önce güvenlikten.\n\nMert" }, { starred: true }),
    msg(1004, 103, "2026-12-02T15:20:00Z", zeynep, "Re: Bütçe tablosu <b>son</b>", "Son satırdaki toplamı düzelttim, bir bakar mısın?", { text: "Son satırdaki toplamı düzelttim, bir bakar mısın?" }, { read: true }, {
      has_attachments: true,
      attachments: [{ id: "AAMkAD-butce", name: "butce.xlsx", content_type: "application/octet-stream", size: 2048, inline: false }],
    }),
    msg(1005, 104, "2026-11-28T06:12:00Z", burak, "Etkinlik kayıt formu çalışmıyor", "Formu gönderince sayfa boş kalıyor. Telefonla denedim.", { text: "Formu gönderince sayfa boş kalıyor. Telefonla denedim." }, { read: true }),
    msg(1006, 105, "2026-12-01T12:00:00Z", me, "Toplantı notları", "Dünkü toplantının notları ektedir.", { text: "Dünkü toplantının notları ektedir." }, { read: true }, { sent: true, to: [zeynep] }),
    msg(1007, 106, "2026-10-15T08:00:00Z", mert, "Geçen dönem raporu", "Rapor onaylandı.", { text: "Rapor onaylandı." }, { read: true, archived: true }),
    msg(1008, 107, "2026-12-02T20:00:00Z", promo, "Tebrikler, kazandınız", "Hemen tıklayın.", { text: "Hemen tıklayın." }, {}, { junk: true }),
    msg(1009, 108, "2026-11-20T10:00:00Z", zeynep, "Eski duyuru taslağı", "Bunu kullanmayalım.", { text: "Bunu kullanmayalım." }, { read: true, trashed: true }),
    msg(1010, 109, "2026-11-10T10:00:00Z", burak, "Gizlenen ileti", "Çöp boşaltılmıştı.", { text: "Çöp boşaltılmıştı." }, { read: true, trashed: true, hidden: true }),
  ];
}

// --- each address holder's mail, made on first use ------------------------------
const boxes = new Map();
export function mailboxOf(sub, address) {
  if (!boxes.has(sub)) boxes.set(sub, seed({ name: undefined, address }));
  return boxes.get(sub);
}

/** What the page asked: every change, and how many remote images were fetched at once at most. */
export const log = { changes: [], remoteNow: 0, remoteMost: 0, remoteFetched: 0, denied: [], searches: [] };

const inView = (m, view, own) => {
  const s = m.state;
  if (s.hidden && own) return false;
  switch (view) {
    case "inbox":
      return !m.sent && !m.junk && !s.archived && !s.trashed;
    case "starred":
      return s.starred && !s.trashed;
    case "sent":
      return m.sent && !s.trashed;
    case "drafts":
      return false;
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
const who = (a) => `${a?.name ?? ""} ${a?.address ?? ""}`;

function matches(m, f) {
  if (f.unread && m.state.read) return false;
  if (f.starred && !m.state.starred) return false;
  if (f.has_attachments && !m.has_attachments) return false;
  if (f.from && !fold(who(m.from)).includes(fold(f.from))) return false;
  if (f.to && ![...m.to, ...m.cc].some((a) => fold(who(a)).includes(fold(f.to)))) return false;
  if (f.after && new Date(m.received_at) < new Date(`${f.after}T00:00:00+03:00`)) return false;
  if (f.before && new Date(m.received_at) >= new Date(`${f.before}T00:00:00+03:00`)) return false;
  if (f.q) {
    const text = fold(`${m.subject} ${who(m.from)} ${m.to.map(who).join(" ")} ${m.body.text ?? m.body.html ?? ""}`);
    if (!fold(f.q).split(/\s+/).every((word) => text.includes(word))) return false;
  }
  return true;
}

const plain = (m, own) => {
  const { body, attachments, ...rest } = m;
  const out = { ...rest, state: { ...m.state } };
  if (!out.state.hidden) delete out.state.hidden;
  if (!own) delete out.bcc;
  return out;
};

function threadsOf(box, view, f, own) {
  const seen = box.filter((m) => inView(m, view, own) && matches(m, f));
  const ids = [...new Set(seen.map((m) => m.thread_id))];
  return ids
    .map((id) => {
      const all = box.filter((m) => m.thread_id === id && (view === "trash" ? m.state.trashed : !(own && m.state.hidden)));
      const latest = [...seen.filter((m) => m.thread_id === id)].sort((a, b) => b.received_at.localeCompare(a.received_at))[0];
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
        has_attachments: all.some((m) => m.has_attachments),
      };
    })
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
}

function detail(m, base, own) {
  const out = { ...plain(m, own), remote_images: [], attachments: [] };
  const path = `${base}/messages/${m.id}`;
  out.attachments = m.attachments.map((a) => ({ ...a, name: a.name.replace(/[‎‏‪-‮⁦-⁩]/g, ""), url: `${path}/attachments/${a.id}` }));
  if (m.body.html) {
    out.html = m.body.html
      .replace(/data-cid="logo"/, `src="${path}/attachments/AAMkAD-logo?inline=1"`)
      .replace(/data-remote="(\d+)"/g, (_, n) => {
        out.remote_images.push(`${path}/remote-images/${n}`);
        return `data-skymail-remote-src="${path}/remote-images/${n}"`;
      });
  } else {
    out.text = m.body.text;
  }
  return out;
}

const VIEWS = ["inbox", "starred", "sent", "drafts", "archive", "junk", "trash"];

/**
 * Answers a mail route, or returns false when the path is not one. `view` is
 * { box, base, own, sub } for /v1/me (own) or /v1/people/{sub} (DK).
 */
export function mailRoute(req, res, url, place, { json, send }) {
  const { box, base, own, sub } = place;
  const rest = url.pathname.slice(base.length);
  const q = Object.fromEntries(url.searchParams);
  const bool = (name) => q[name] === "true" || q[name] === "1";
  const filter = { unread: bool("unread"), starred: bool("starred"), has_attachments: bool("has_attachments"), from: q.from, to: q.to, after: q.after, before: q.before };

  if (req.method !== "GET") {
    if (!own) return json(res, 403, { code: "server.forbidden", status: 403 }), true;
    if (rest === "/messages/batch") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw || "{}");
        const ids = new Set(body.message_ids ?? []);
        const threads = new Set(body.thread_ids ?? []);
        const targets = box.filter((m) => !(m.state.hidden) && (ids.has(m.id) || threads.has(m.thread_id)));
        if (targets.length === 0) return json(res, 404, { code: "mail.not_found", status: 404 });
        for (const m of targets) {
          const s = m.state;
          ({ read: () => (s.read = true), unread: () => (s.read = false), star: () => (s.starred = true), unstar: () => (s.starred = false), archive: () => (s.archived = true), unarchive: () => (s.archived = false), trash: () => (s.trashed = true), restore: () => (s.trashed = false) })[body.action]?.();
        }
        log.changes.push({ sub, action: body.action, thread_ids: [...threads], message_ids: [...ids] });
        json(res, 200, { changed: targets.length });
      });
      return true;
    }
    if (rest === "/trash/empty") {
      const trashed = box.filter((m) => m.state.trashed && !m.state.hidden);
      for (const m of trashed) m.state.hidden = true;
      log.changes.push({ sub, action: "empty-trash" });
      return json(res, 200, { hidden: trashed.length }), true;
    }
    return false;
  }

  if (rest === "/counts" && own) {
    return json(res, 200, Object.fromEntries(VIEWS.map((v) => [v, threadsOf(box, v, { unread: true }, own).length]))), true;
  }
  if (rest === "/threads" || rest === "/search") {
    const view = q.view ?? (rest === "/search" ? "all" : "inbox");
    if (!VIEWS.includes(view) && view !== "all") return json(res, 400, { code: "mail.bad_query", status: 400 }), true;
    if (rest === "/search") filter.q = q.q;
    const all = threadsOf(box, view, filter, own);
    const page = Number(q.page ?? 1);
    const size = Number(q.page_size ?? 50);
    return json(res, 200, { items: all.slice((page - 1) * size, page * size), page, page_size: size, total: all.length }), true;
  }
  let m = /^\/threads\/(\d+)$/.exec(rest);
  if (m) {
    const messages = box.filter((x) => x.thread_id === Number(m[1]) && !(own && x.state.hidden)).map((x) => plain(x, own));
    if (messages.length === 0) return json(res, 404, { code: "mail.not_found", status: 404 }), true;
    return json(res, 200, { id: Number(m[1]), messages }), true;
  }
  m = /^\/messages\/(\d+)(?:\/(attachments|remote-images)\/([^/]+))?$/.exec(rest);
  if (m) {
    const message = box.find((x) => x.id === Number(m[1]) && !(own && x.state.hidden));
    if (!message) return json(res, 404, { code: "mail.not_found", status: 404 }), true;
    if (!m[2]) return json(res, 200, detail(message, base, own)), true;
    if (m[2] === "attachments") {
      const attachment = message.attachments.find((a) => a.id === decodeURIComponent(m[3]));
      if (!attachment) return json(res, 404, { code: "mail.attachment_not_found", status: 404 }), true;
      const bytes = attachment.content_type === "application/pdf" ? PDF : attachment.id === "AAMkAD-logo" ? LOGO : attachment.content_type === "image/png" ? IMAGE : Buffer.from("xlsx");
      const inline = q.inline === "1" && attachment.content_type.startsWith("image/");
      const headers = {
        "Content-Type": attachment.content_type,
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${attachment.name.replace(/[‎‏‪-‮⁦-⁩]/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        // As skymail-backend since #48: every file, a PDF too.
        "Content-Security-Policy": "sandbox",
      };
      return send(res, 200, headers, bytes), true;
    }
    // A remote image through the "proxy": slow, so the page's limit shows.
    log.remoteNow += 1;
    log.remoteMost = Math.max(log.remoteMost, log.remoteNow);
    setTimeout(() => {
      log.remoteNow -= 1;
      log.remoteFetched += 1;
      send(res, 200, { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "no-store" }, IMAGE);
    }, 250);
    return true;
  }
  return false;
}

export { UUID };
