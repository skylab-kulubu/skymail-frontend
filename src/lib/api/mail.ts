/**
 * skymail-backend's mail answers (ticket 14; docs/swagger.yaml there) and
 * what the mail parts draw of them. Pure, for the tests: src/lib/mail-server.ts
 * asks the backend.
 *
 * The backend writes its own paths into its answers (`/v1/me/messages/42/…`):
 * an attachment's url, a cid: image's src and a held-back remote image's
 * data-skymail-remote-src. The browser never reaches the backend (BFF), so
 * each such path becomes this site's file route (src/app/api/mail), and only
 * a path of the shapes below does; any other is dropped.
 */
import type { AttachmentInfo, MailAddress, MailMessage, MessageSummary, TeamHint } from '@/components/mail/types';

export type BackendAddress = { name?: string; address: string };

/** A view's state of a message. */
export type BackendState = { read: boolean; starred: boolean; archived: boolean; trashed: boolean; hidden?: boolean };

/** mail.Message: one message as the view sees it, without its body. */
export type BackendMessage = {
  id: number;
  thread_id: number;
  received_at: string;
  subject: string;
  preview: string;
  from?: BackendAddress | null;
  to?: BackendAddress[] | null;
  cc?: BackendAddress[] | null;
  bcc?: BackendAddress[] | null;
  sent?: boolean;
  has_attachments: boolean;
  junk?: boolean;
  state: BackendState;
  /** The team's view (ticket 18): why the message is there. */
  hint?: 'bcc' | 'released_address' | 'info' | null;
  /** The team's view: whom it was given to ("Atanan: X"). */
  assigned_to?: { address: string; assigned_at?: string }[] | null;
};

/** handlers.AttachmentInfo. */
export type BackendAttachment = { id: string; name: string; content_type: string; size: number; inline?: boolean; url: string };

/** handlers.MessageDetail: the message with its body, made safe on the server. */
export type BackendMessageDetail = BackendMessage & {
  html?: string | null;
  text?: string | null;
  remote_images?: string[] | null;
  attachments?: BackendAttachment[] | null;
  body_unavailable?: boolean;
};

/** mail.ThreadSummary: one row of a list. */
export type BackendThreadSummary = {
  id: number;
  latest_message_id: number;
  subject: string;
  preview: string;
  from?: BackendAddress | null;
  to?: BackendAddress[] | null;
  last_message_at: string;
  message_count: number;
  unread_count: number;
  starred: boolean;
  has_attachments: boolean;
  /** The team's view: the addresses its messages were given to. */
  assigned_to?: string[] | null;
};

/** mail.ThreadPage. */
export type BackendThreadPage = { items: BackendThreadSummary[] | null; page: number; page_size: number; total: number };

/**
 * mail.Thread: the messages the view sees in a conversation, oldest first.
 * `writable` (whether the caller may change it) is not in the answer yet; the
 * page reads it when it comes (conversationAccess).
 */
export type BackendThread = { id: number; messages: BackendMessage[] | null; writable?: boolean };

/**
 * What a conversation's answer says the reader may do with it: write only
 * when it says `writable: true`; "Salt okur" when it says false. Without the
 * field the write controls stay off and nothing is claimed.
 */
export function conversationAccess(thread: unknown): Readonly<{ writable: boolean; readOnly: boolean }> {
  const writable = (thread as { writable?: unknown } | null)?.writable;
  return { writable: writable === true, readOnly: writable === false };
}

/** mail.Counts and mail.TeamCounts: unread conversations per view. */
export type BackendCounts = Partial<Record<'inbox' | 'open' | 'assigned' | 'starred' | 'sent' | 'drafts' | 'archive' | 'junk' | 'trash', number>>;

/** This site's route that serves the backend's files and message bodies to the browser. */
export const MAIL_FILE_PREFIX = '/api/mail';

const SUB = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const VIEW_BASE = `/v1/(?:me|team|people/${SUB})/messages/[1-9][0-9]{0,17}`;

/**
 * The backend paths the file route passes on, and nothing else: a message's
 * body (JSON), an attachment (an id of Graph's alphabet, percent-encoded) with
 * `?inline=1` at most, and a remote image through the backend's proxy.
 */
export const MESSAGE_PATH = new RegExp(`^${VIEW_BASE}$`);
export const ATTACHMENT_PATH = new RegExp(`^${VIEW_BASE}/attachments/(?!(?:\\.|%2[eE]){1,2}$)([A-Za-z0-9_=+.%-]{1,3072})$`);
export const REMOTE_IMAGE_PATH = new RegExp(`^${VIEW_BASE}/remote-images/[0-9]{1,3}$`);

/**
 * Whether an attachment id (as the path carries it) stays one segment: no
 * `%25` (an encoding of an encoding; Graph's ids never need it) and, once
 * decoded, no `.` or `..` between its slashes (fetch and the backend resolve
 * those).
 */
function safeAttachmentId(id: string): boolean {
  if (/%25/i.test(id)) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    return false;
  }
  return !decoded.split('/').some((part) => part === '.' || part === '..');
}

/** Which kind of backend path `path` is (no query); null for any other. */
export function backendPathKind(path: string): 'message' | 'attachment' | 'remoteImage' | null {
  if (MESSAGE_PATH.test(path)) return 'message';
  const attachment = ATTACHMENT_PATH.exec(path);
  if (attachment) return safeAttachmentId(attachment[1]) ? 'attachment' : null;
  if (REMOTE_IMAGE_PATH.test(path)) return 'remoteImage';
  return null;
}

/**
 * This site's address for a path the backend wrote into an answer; null for
 * anything but an attachment (`?inline=1` kept) or a remote image.
 */
export function siteFilePath(backendPath: string): string | null {
  const [path, query, ...rest] = backendPath.split('?');
  if (rest.length > 0) return null;
  const kind = backendPathKind(path);
  if (kind === 'attachment' && (query === undefined || query === 'inline=1')) return `${MAIL_FILE_PREFIX}${backendPath}`;
  if (kind === 'remoteImage' && query === undefined) return `${MAIL_FILE_PREFIX}${path}`;
  return null;
}

const CID_SOURCE = /(\s)src="(\/v1\/[^"]*)"/gi;
const REMOTE_SOURCE = /(\s)data-skymail-remote-src="([^"]*)"/gi;

/**
 * The body's backend paths as this site's: a cid: image's src (an attachment
 * path only) and a remote image's data-skymail-remote-src (a remote-image
 * path only). Any other value loses its attribute. The backend's serializer
 * always quotes with ".
 */
export function mapBodyPaths(html: string): string {
  const map = (kind: 'attachment' | 'remoteImage') => (_: string, space: string, value: string) => {
    const backend = value.replace(/&amp;/g, '&');
    const site = backendPathKind(backend.split('?')[0]) === kind ? siteFilePath(backend) : null;
    return site ? `${space}${kind === 'attachment' ? 'src' : 'data-skymail-remote-src'}="${site}"` : '';
  };
  return html.replace(CID_SOURCE, map('attachment')).replace(REMOTE_SOURCE, map('remoteImage'));
}

function address(value: BackendAddress | null | undefined): MailAddress {
  if (!value || typeof value.address !== 'string') return { name: '(Gönderen yok)', address: '' };
  return value.name ? { name: value.name, address: value.address } : { address: value.address };
}

function addresses(list: BackendAddress[] | null | undefined): MailAddress[] {
  return (list ?? []).filter((item) => item && typeof item.address === 'string').map((item) => (item.name ? { name: item.name, address: item.address } : { address: item.address }));
}

const HINTS: Readonly<Record<string, TeamHint>> = { bcc: 'bcc', released_address: 'released-address', info: 'to-info' };

/** The team box's hint as the parts name it; undefined for none or one it does not know. */
export function teamHintOf(hint: unknown): TeamHint | undefined {
  return typeof hint === 'string' && Object.hasOwn(HINTS, hint) ? HINTS[hint] : undefined;
}

/** The addresses a message or a row was given to, each once, in the order given. */
function assignees(list: readonly (string | { address?: unknown } | null | undefined)[] | null | undefined): string[] | undefined {
  const out: string[] = [];
  for (const item of list ?? []) {
    const address = typeof item === 'string' ? item : item && typeof item.address === 'string' ? item.address : null;
    if (address && !out.includes(address)) out.push(address);
  }
  return out.length > 0 ? out : undefined;
}

/** A list row: the conversation's latest message as the view sees it. */
export function summaryFrom(row: BackendThreadSummary, { draft = false }: { draft?: boolean } = {}): MessageSummary {
  const assignedTo = assignees(row.assigned_to);
  return {
    ...(assignedTo ? { assignedTo } : {}),
    id: String(row.id),
    from: address(row.from),
    to: addresses(row.to),
    subject: row.subject ?? '',
    preview: row.preview ?? '',
    date: row.last_message_at,
    unread: row.unread_count > 0,
    starred: row.starred,
    hasAttachments: row.has_attachments,
    threadCount: row.message_count > 1 ? row.message_count : undefined,
    draft: draft || undefined,
  };
}

/**
 * A file name as the screen writes it: without the bidirectional and other
 * format characters that can make "fatura\u202Efdp.exe" read as "fatura.pdf",
 * nor control characters (SPEC §6.6). The backend cleans it as well.
 */
export function cleanFileName(name: string): string {
  const clean = (name ?? '').replace(/[\p{Cf}\p{Cc}]/gu, '').trim();
  return clean || 'ek';
}

/** One attachment, downloading from this site; an image also previews in the page. */
export function attachmentFrom(attachment: BackendAttachment): AttachmentInfo | null {
  const href = siteFilePath(attachment.url);
  if (!href) return null;
  return {
    id: attachment.id,
    name: cleanFileName(attachment.name),
    size: attachment.size,
    contentType: attachment.content_type,
    href,
    previewHref: attachment.content_type.startsWith('image/') && !href.includes('?') ? `${href}?inline=1` : undefined,
  };
}

/** A message of a conversation, without its body until `detail` brings it. */
export function messageFrom(message: BackendMessage, detail?: BackendMessageDetail): MailMessage {
  const hint = teamHintOf(message.hint);
  const assignedTo = assignees(message.assigned_to);
  const base: MailMessage = {
    ...(hint ? { hint } : {}),
    ...(assignedTo ? { assignedTo } : {}),
    id: String(message.id),
    from: address(message.from),
    to: addresses(message.to),
    cc: addresses(message.cc),
    bcc: addresses(message.bcc),
    subject: message.subject ?? '',
    date: message.received_at,
    preview: message.preview ?? '',
    unread: !message.state?.read,
    hidden: message.state?.hidden === true || undefined,
    hasAttachments: message.has_attachments,
  };

  if (!detail) return base;
  const html = typeof detail.html === 'string' ? mapBodyPaths(detail.html) : undefined;
  return {
    ...base,
    html,
    text: html === undefined ? (detail.text ?? '') : undefined,
    remoteImages: html === undefined ? 0 : (detail.remote_images ?? []).length,
    bodyUnavailable: detail.body_unavailable === true || undefined,
    // An image the body shows through cid: is not listed again, as mail clients do.
    attachments: (detail.attachments ?? [])
      .filter((attachment) => !(attachment.inline && attachment.content_type.startsWith('image/')))
      .map(attachmentFrom)
      .filter((item): item is AttachmentInfo => item !== null),
  };
}

/** Whether the message's body has been read from the backend. */
export function hasBody(message: MailMessage): boolean {
  return message.html !== undefined || message.text !== undefined;
}

export type FileRequest = Readonly<{ path: string; kind: 'message' | 'attachment' | 'remoteImage' }>;

/**
 * What a request to this site's file route asks of the backend: the path
 * after the prefix, kept as the browser encoded it, and `?inline=1` on an
 * attachment at most. null for anything else (the route answers 404).
 */
export function fileRequest(pathname: string, search: string): FileRequest | null {
  if (!pathname.startsWith(`${MAIL_FILE_PREFIX}/`)) return null;
  const path = pathname.slice(MAIL_FILE_PREFIX.length);
  const kind = backendPathKind(path);
  if (!kind) return null;
  if (search === '' || search === '?') return { path, kind };
  return kind === 'attachment' && search === '?inline=1' ? { path: `${path}${search}`, kind } : null;
}
