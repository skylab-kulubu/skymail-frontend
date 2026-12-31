/**
 * Drafts, replies and forwards as the writing window keeps them (ticket 24;
 * skymail-backend tickets 16, 17, 41, docs/swagger.yaml there). The same calls
 * serve "Benim postalarım" (/v1/me) and "info@ / Sahipsiz" (/v1/team, ticket
 * 25 draws it); only the base differs, and a team's draft always names the
 * revision it changes. Pure, for the tests: the window (ComposeWindow), the
 * pages and the site's route (src/app/api/mail) use it.
 */
import { sanitizeEditorHtml, textAsHtml, type ComposerDraft, type ComposerRecipient } from '@/components/mail/compose';
import type { MailAddress, MailBox, MailMessage, MessageSummary } from '@/components/mail/types';
import { originalGoneText, type OriginalKind } from '@/lib/send';

/** Where a box's calls start. */
export const MAILBOX_BASE: Readonly<Record<MailBox, '/v1/me' | '/v1/team'>> = { personal: '/v1/me', team: '/v1/team' };

/** Yanıtla, Tümünü yanıtla, İlet as the backend names them. */
export type AnswerMode = 'reply' | 'reply-all' | 'forward';

export const ANSWER_MODES: readonly AnswerMode[] = ['reply', 'reply-all', 'forward'];

export function isAnswerMode(value: unknown): value is AnswerMode {
  return typeof value === 'string' && (ANSWER_MODES as readonly string[]).includes(value);
}

/** The window's heading for each way of writing. */
export const ANSWER_TITLE: Readonly<Record<AnswerMode, string>> = { reply: 'Yanıtla', 'reply-all': 'Tümünü yanıtla', forward: 'İlet' };

/** What a draft's send quotes below its text (none for a new message and for drafts made before quotes went to the send). */
export type DraftQuote = 'none' | 'reply' | 'forward';

export type DraftAttachment = Readonly<{ id: string; name: string; contentType: string; size: number }>;

/** send.Draft (a list's row, a save's answer) and send.DraftDetail (a draft opened), as the window reads them. */
export type Draft = Readonly<{
  id: string;
  revision: number;
  from: string;
  to: readonly MailAddress[];
  cc: readonly MailAddress[];
  bcc: readonly MailAddress[];
  subject: string;
  kind: 'new' | 'reply' | 'reply_all' | 'forward';
  attachmentCount: number;
  updatedAt: string;
  /** Its latest send, one that failed (the draft stays). */
  lastSendId?: string;
  /**
   * What the send puts below the text (skymail-backend writes it then, never
   * into the draft): the original of a reply or of a forward, or nothing.
   */
  quote: DraftQuote;
  /** The message a reply or a forward answers; shown below the window, read only. */
  originalId?: string;
  /** DraftDetail only: the body as saved (untrusted HTML; the window filters it again). */
  bodyHtml?: string;
  /** DraftDetail only. */
  attachments?: readonly DraftAttachment[];
}>;

const ID = /^[1-9][0-9]{0,17}$/;
const KINDS = ['new', 'reply', 'reply_all', 'forward'] as const;

function addresses(value: unknown): MailAddress[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { address: string; name?: unknown } => Boolean(item) && typeof (item as { address?: unknown }).address === 'string')
    .map((item) => (typeof item.name === 'string' && item.name ? { name: item.name, address: item.address } : { address: item.address }));
}

function attachmentsFrom(value: unknown): DraftAttachment[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 3072 && typeof item.name === 'string')
    .map((item) => ({
      id: item.id as string,
      name: (item.name as string).replace(/[\p{Cf}\p{Cc}]/gu, '').trim() || 'ek',
      contentType: typeof item.content_type === 'string' ? item.content_type : 'application/octet-stream',
      size: typeof item.size === 'number' && item.size >= 0 ? item.size : 0,
    }));
}

/** A draft out of the backend's answer (Draft or DraftDetail); null when it is not one. */
export function draftFrom(value: unknown): Draft | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const id = typeof v.id === 'number' ? String(v.id) : '';
  if (!ID.test(id) || typeof v.revision !== 'number' || !Number.isSafeInteger(v.revision) || v.revision < 1) return null;
  const draft: {
    -readonly [K in keyof Draft]: Draft[K];
  } = {
    id,
    revision: v.revision,
    from: typeof v.from === 'string' ? v.from : '',
    to: addresses(v.to),
    cc: addresses(v.cc),
    bcc: addresses(v.bcc),
    subject: typeof v.subject === 'string' ? v.subject : '',
    kind: KINDS.includes(v.kind as Draft['kind']) ? (v.kind as Draft['kind']) : 'new',
    attachmentCount: typeof v.attachment_count === 'number' ? v.attachment_count : 0,
    updatedAt: typeof v.updated_at === 'string' ? v.updated_at : '',
    quote: v.quote === 'reply' || v.quote === 'forward' ? v.quote : 'none',
  };
  if (typeof v.original_id === 'number' && Number.isSafeInteger(v.original_id) && v.original_id > 0) draft.originalId = String(v.original_id);
  if (typeof v.last_send_id === 'string' && /^[0-9a-f-]{36}$/.test(v.last_send_id)) draft.lastSendId = v.last_send_id;
  const body = v.body as { content?: unknown; content_type?: unknown } | undefined;
  if (body && typeof body.content === 'string') {
    draft.bodyHtml = body.content_type === 'text' ? textAsHtml(body.content) : body.content;
  }
  if ('attachments' in v) draft.attachments = attachmentsFrom(v.attachments);
  return draft;
}

/** The fields of a draft the browser is given: never who saved it last, nor anything the backend adds later. */
const WIRE_FIELDS = ['id', 'revision', 'from', 'to', 'cc', 'bcc', 'subject', 'kind', 'attachment_count', 'updated_at', 'last_send_id', 'body', 'attachments', 'original_id', 'quote'] as const;

/**
 * A draft answer of the backend as the site's route passes it to the window:
 * only the fields above, and only when it is a draft (draftFrom reads it
 * again there). Null otherwise.
 */
export function draftWire(value: unknown): Record<string, unknown> | null {
  if (!draftFrom(value)) return null;
  const v = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const name of WIRE_FIELDS) if (name in v) out[name] = v[name];
  return out;
}

/** The drafts view's rows (GET …/drafts): a page and whether there is one after it. */
export type DraftList = Readonly<{ items: Draft[]; page: number; hasMore: boolean }>;

export function draftListFrom(value: unknown): DraftList | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const items = Array.isArray(v.items) ? v.items.map(draftFrom).filter((item): item is Draft => item !== null) : [];
  return { items, page: typeof v.page === 'number' && v.page >= 1 ? v.page : 1, hasMore: v.has_more === true };
}

/** A draft as a row of the drafts view: whom it goes to, its subject, when it was saved. */
export function draftSummary(draft: Draft): MessageSummary {
  return {
    id: draft.id,
    from: { address: draft.from },
    to: [...draft.to, ...draft.cc],
    subject: draft.subject,
    preview: draft.lastSendId ? 'Gönderilemedi' : draft.kind === 'reply' || draft.kind === 'reply_all' ? 'Yanıt' : draft.kind === 'forward' ? 'İletme' : '',
    date: draft.updatedAt,
    unread: false,
    starred: false,
    hasAttachments: draft.attachmentCount > 0,
    draft: true,
  };
}

/**
 * A draft as a message to read, for DK, who reads the team's drafts and
 * writes none (SPEC §4): the body through the writing window's allow-list,
 * then the sandboxed frame like any message.
 */
export function draftAsMessage(draft: Draft): MailMessage {
  return {
    id: draft.id,
    from: { address: draft.from },
    to: draft.to,
    cc: draft.cc,
    bcc: draft.bcc,
    subject: draft.subject,
    date: draft.updatedAt,
    preview: '',
    html: sanitizeEditorHtml(draft.bodyHtml ?? ''),
    hasAttachments: draft.attachmentCount > 0,
    attachments: (draft.attachments ?? []).map(({ id, name, size, contentType }) => ({ id, name, size, contentType })),
  };
}

/** GET …/messages/{id}/compose: what a reply or a forward starts with. */
export type ComposeDefaults = Readonly<{ from: string; to: MailAddress[]; cc: MailAddress[]; subject: string; attachments: DraftAttachment[] }>;

export function composeDefaultsFrom(value: unknown): ComposeDefaults | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.from !== 'string') return null;
  return { from: v.from, to: addresses(v.to), cc: addresses(v.cc), subject: typeof v.subject === 'string' ? v.subject : '', attachments: attachmentsFrom(v.attachments) };
}

/** What a draft says, as the window compares a save with the last one. */
export type DraftFields = Readonly<{
  from: string;
  to: readonly MailAddress[];
  cc: readonly MailAddress[];
  bcc: readonly MailAddress[];
  subject: string;
  bodyHtml: string;
}>;

const recipient = ({ name, address }: MailAddress) => (name ? { name, address } : { address });

/** Only the addresses a draft can keep: one written wrong waits on screen, it is not saved (the backend would refuse the save). */
function kept(list: readonly ComposerRecipient[]): MailAddress[] {
  return list.filter((item) => item.valid).map(recipient);
}

/** What the window's draft says, as it is saved. */
export function draftFieldsOf(draft: ComposerDraft): DraftFields {
  return { from: draft.from, to: kept(draft.to), cc: kept(draft.cc), bcc: kept(draft.bcc), subject: draft.subject, bodyHtml: draft.bodyHtml };
}

/** What a draft read back says. */
export function savedFieldsOf(draft: Draft): DraftFields {
  return { from: draft.from, to: draft.to.map(recipient), cc: draft.cc.map(recipient), bcc: draft.bcc.map(recipient), subject: draft.subject, bodyHtml: draft.bodyHtml ?? '' };
}

const sameList = (a: readonly MailAddress[], b: readonly MailAddress[]) =>
  a.length === b.length && a.every((item, i) => item.address === b[i].address && (item.name ?? '') === (b[i].name ?? ''));

/** send.DraftRequest: what a new draft says, or what a save changes. */
export type DraftRequest = {
  from?: string;
  to?: { name?: string; address: string }[];
  cc?: { name?: string; address: string }[];
  bcc?: { name?: string; address: string }[];
  subject?: string;
  body?: { content_type: 'html'; content: string };
  revision?: number;
  answers?: { message_id: number; mode: AnswerMode; original_attachments?: string[] };
  /** A save only: the send quotes nothing (a draft is only ever turned to none). */
  quote?: 'none';
};

/** A new draft: everything it says. */
export function newDraftRequest(fields: DraftFields): DraftRequest {
  return {
    from: fields.from,
    to: fields.to.map(recipient),
    cc: fields.cc.map(recipient),
    bcc: fields.bcc.map(recipient),
    subject: fields.subject,
    body: { content_type: 'html', content: fields.bodyHtml },
  };
}

/**
 * A save: only what changed since `saved` (a body the same as the last one
 * written is not sent again), with the revision it changes. Null when
 * nothing changed. Kimden never changes once the draft is there (a team's
 * draft keeps the address it was made from).
 */
export function draftSaveRequest(saved: DraftFields, current: DraftFields, revision: number): DraftRequest | null {
  const out: DraftRequest = {};
  if (!sameList(saved.to, current.to)) out.to = current.to.map(recipient);
  if (!sameList(saved.cc, current.cc)) out.cc = current.cc.map(recipient);
  if (!sameList(saved.bcc, current.bcc)) out.bcc = current.bcc.map(recipient);
  if (saved.subject !== current.subject) out.subject = current.subject;
  if (saved.bodyHtml !== current.bodyHtml) out.body = { content_type: 'html', content: current.bodyHtml };
  if (Object.keys(out).length === 0) return null;
  out.revision = revision;
  return out;
}

/** A body's words alone: the backend's HTML filter and Exchange write the same text with other markup. */
const wordsOf = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, '');

/** Whether two states of a draft say the same: recipients, subject, and the body's words. */
export function saysTheSame(a: DraftFields, b: DraftFields): boolean {
  return draftSaveRequest(a, { ...b, bodyHtml: a.bodyHtml }, 1) === null && wordsOf(a.bodyHtml) === wordsOf(b.bodyHtml);
}

/**
 * Whether a draft read back is the save whose answer never came: the
 * revision right after the one it changed (`revision`), and what it said.
 * Any other change is another window's.
 */
export function isLostSave(fresh: Draft, revision: number, sent: DraftFields): boolean {
  return fresh.revision === revision + 1 && saysTheSame(sent, savedFieldsOf(fresh));
}

/** An attachment as the window's list has it: the draft's (`serverId`), or a file of the window's own. */
type ListedFile = Readonly<{ name: string; status: string; serverId?: string; carriedId?: string }>;

/**
 * The window's own files that stay in its list once the list is made again
 * from what the draft holds (`held`): not the draft's, which `held` says, nor
 * one whose upload failed though the draft got it after all (told by its
 * name, among those the window did not know of). So a file the draft holds is
 * always shown as the draft's, and can be taken off it.
 */
export function ownFiles<T extends ListedFile>(current: readonly T[], held: readonly DraftAttachment[]): T[] {
  const known = new Set(current.map((item) => item.serverId));
  const arrived = held.filter((attachment) => !known.has(attachment.id)).map((attachment) => attachment.name.normalize());
  return current.filter((item) => {
    if (item.serverId || item.carriedId) return false;
    const at = item.status === 'error' ? arrived.indexOf(item.name.normalize()) : -1;
    if (at < 0) return true;
    arrived.splice(at, 1);
    return false;
  });
}

/** The text a body holds, its signature left out. */
function bodyText(html: string): string {
  return html
    .replace(/<div data-signature="">[\s\S]*$/, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

/** Whether a window's text says anything yet: an empty one is not kept as a draft. */
export function hasContent(fields: DraftFields): boolean {
  if (fields.to.length + fields.cc.length + fields.bcc.length > 0 || fields.subject.trim()) return true;
  return bodyText(fields.bodyHtml).length > 0;
}

/** Whether a word was written in the text (a reply's recipients and subject are given, not written). */
export function textWritten(draft: Pick<ComposerDraft, 'bodyHtml'>): boolean {
  return bodyText(draft.bodyHtml).length > 0;
}

/** The backend's paths, under a box's base. */
export const draftPaths = (box: MailBox) => {
  const base = MAILBOX_BASE[box];
  return {
    messages: `${base}/messages`,
    answer: (messageId: string, mode: AnswerMode) => `${base}/messages/${messageId}/${mode}`,
    composeDefaults: (messageId: string, mode: AnswerMode) => `${base}/messages/${messageId}/compose?mode=${mode}`,
    drafts: `${base}/drafts`,
    draft: (id: string) => `${base}/drafts/${id}`,
    attachments: (id: string) => `${base}/drafts/${id}/attachments`,
    attachment: (id: string, attachmentId: string) => `${base}/drafts/${id}/attachments/${encodeURIComponent(attachmentId)}`,
    send: (id: string, revision: number) => `${base}/drafts/${id}/send?revision=${revision}`,
    remove: (id: string, revision: number) => `${base}/drafts/${id}?revision=${revision}`,
    sendRecord: (sendId: string) => `${base}/sends/${sendId}`,
  };
};

/** What the window says when a draft cannot be opened, saved or changed, in Turkish. */
export function draftProblemText(code: string, status: number, original?: OriginalKind): string {
  switch (code) {
    case 'mail.too_many_drafts':
      return 'En çok 200 taslak olabilir; Taslaklar’dan eskileri sil.';
    case 'mail.draft_changed':
      return 'Taslak başka bir pencerede değişti.';
    case 'mail.draft_not_found':
      return 'Taslak artık yok; gönderilmiş ya da silinmiş olabilir.';
    case 'mail.draft_busy':
      return 'Taslak şu an kaydediliyor.';
    case 'mail.original_gone':
    case 'mail.not_found':
      return originalGoneText(code, original);
    case 'mail.body_too_large':
      return 'İletinin metni en çok 1 MB olabilir.';
    case 'mail.too_large':
      return 'İleti eklerle birlikte en çok 25 MB olabilir.';
    case 'mail.too_many_attachments':
      return 'Bir iletide en çok 25 ek olabilir.';
    case 'mail.attachment_blocked':
      return 'Programlar ve betikler ek olarak gönderilemez.';
    case 'mail.bad_attachment':
      return 'Ekin adı okunamadı ya da çok uzun.';
    case 'mail.bad_subject':
      return 'Konu satır sonu ya da denetim karakteri içeremez.';
    case 'mail.rate_limited':
    case 'mail.mailbox_rate_limited':
      return 'Yükleme sınırına ulaşıldı; biraz sonra yeniden dene.';
    case 'mail.no_active_address':
      return 'Kulüp adresin etkin değil.';
  }
  if (status === 401) return 'Oturumun sona erdi. Sayfayı yenileyip yeniden gir.';
  if (status === 0 || status >= 500) return 'Taslak kaydedilemedi; bağlantı geri gelince yeniden denenecek.';
  return 'Taslak kaydedilemedi.';
}
