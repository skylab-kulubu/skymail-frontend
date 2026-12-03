/**
 * Sending a new message (ticket 24; skymail-backend ticket 15, docs/swagger.yaml
 * there): POST /v1/me/messages with an Idempotency-Key, then the send's record
 * polled with GET /v1/me/sends/{id}, never the POST again. Pure, for the tests:
 * the writing window (ComposeScreen) and the site's route (src/app/api/mail)
 * use it.
 */
import { TEAM_ADDRESS } from '@/components/mail/addresses';
import type { ComposerDraft } from '@/components/mail/compose';
import type { MailAddress } from '@/components/mail/types';
import { can, type Access } from '@/lib/access';
import type { Features } from '@/lib/features';

/** The backend's call that sends a new message. */
export const SEND_PATH = '/v1/me/messages';

/** The most a send request carries: 25 MB of attachments and body, with room for the multipart framing (the backend's MaxSendRequest). */
export const MAX_SEND_REQUEST_BYTES = 32 * 1024 * 1024;

/** The most attachments one message carries (the backend's MaxAttachments). */
export const MAX_ATTACHMENTS = 25;

/** How the backend's send ended so far. */
export type SendState = 'sending' | 'sent' | 'unknown' | 'failed' | 'confirmed' | 'from_mismatch';

const STATES: readonly SendState[] = ['sending', 'sent', 'unknown', 'failed', 'confirmed', 'from_mismatch'];

/** send.Send as the browser gets it: no content. */
export type SendRecord = Readonly<{ id: string; state: SendState; from: string; retryable: boolean; messageId?: number }>;

/** apperrors.Problem as the browser gets it. */
export type SendProblem = Readonly<{ status: number; code: string; params: Readonly<Record<string, string | number | boolean>> }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** GET /v1/me/sends/{id}: one of the caller's sends. */
export const SEND_RECORD_PATH = /^\/v1\/me\/sends\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A send's record out of the backend's answer; null when it is not one. */
export function sendRecordFrom(value: unknown): SendRecord | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || !UUID.test(v.id) || !STATES.includes(v.state as SendState)) return null;
  const record: { id: string; state: SendState; from: string; retryable: boolean; messageId?: number } = {
    id: v.id,
    state: v.state as SendState,
    from: typeof v.from === 'string' ? v.from : '',
    retryable: v.retryable === true,
  };
  if (typeof v.message_id === 'number' && Number.isSafeInteger(v.message_id) && v.message_id > 0) record.messageId = v.message_id;
  return record;
}

/** The params a refusal may carry that the window reads. */
const PARAMS = ['send_id', 'attempts', 'retryable', 'limit', 'max', 'retry_after', 'index', 'limit_bytes'] as const;

/**
 * A refusal out of the backend's problem body: its code and the params the
 * window reads, never its message (the window says each code in its own
 * words). An empty code when the body is not one.
 */
export function sendProblemFrom(status: number, value: unknown): SendProblem {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const raw = v.params && typeof v.params === 'object' ? (v.params as Record<string, unknown>) : {};
  const params: Record<string, string | number | boolean> = {};
  for (const name of PARAMS) {
    const item = raw[name];
    if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') params[name] = item;
  }
  return {
    status,
    code: typeof v.code === 'string' && /^[a-z_.]{1,64}$/.test(v.code) ? v.code : '',
    params,
  };
}

/** Whether a header's value is an Idempotency-Key the backend takes: 1 to 255 visible ASCII characters. */
export function validIdempotencyKey(key: string): boolean {
  return /^[\x21-\x7e]{1,255}$/.test(key);
}

/** The seconds a Retry-After header asks to wait; null when it says nothing usable. */
export function retryAfterSeconds(header: string | null | undefined): number | null {
  if (!header || !/^\d{1,6}$/.test(header.trim())) return null;
  return Number(header.trim());
}

/** "45 sn", "3 dk", "5 sa": a wait as the window says it. */
export function waitText(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.ceil(seconds))} sn`;
  if (seconds < 3600) return `${Math.ceil(seconds / 60)} dk`;
  return `${Math.ceil(seconds / 3600)} sa`;
}

/**
 * Whom the person may send as (SPEC §7.1): their own active address; info@
 * as well for YK (teamWrite), once info@ sending is there (ticket 18). DK
 * with an address of their own (skymail:read) writes from that address
 * alone: reading the team box gives no right to write as it.
 */
export function fromOptions(access: Access, features: Pick<Features, 'teamSend'>): MailAddress[] {
  const options: MailAddress[] = [];
  if (can(access, 'ownMail') && access.address) options.push({ address: access.address.address });
  if (features.teamSend && can(access, 'teamWrite')) options.push({ name: 'SKY LAB', address: TEAM_ADDRESS });
  return options;
}

/** The message as POST /v1/me/messages takes it (handlers.SendRequest). */
export type SendMessage = Readonly<{
  from: string;
  to: { name?: string; address: string }[];
  cc: { name?: string; address: string }[];
  bcc: { name?: string; address: string }[];
  subject: string;
  body: { content_type: 'html'; content: string };
}>;

const recipient = ({ name, address }: { name?: string; address: string }) => (name ? { name, address } : { address });

/** The draft as the backend takes it; the body goes as HTML (the server keeps only its allow-list). */
export function sendMessageOf(draft: ComposerDraft): SendMessage {
  return {
    from: draft.from,
    to: draft.to.map(recipient),
    cc: draft.cc.map(recipient),
    bcc: draft.bcc.map(recipient),
    subject: draft.subject.trim(),
    body: { content_type: 'html', content: draft.bodyHtml },
  };
}

/** What a message and its files are, to tell whether a second try sends the same thing. */
export function sendSignature(message: SendMessage, files: readonly { name: string; size: number; lastModified?: number }[]): string {
  return JSON.stringify([message, files.map((file) => [file.name, file.size, file.lastModified ?? 0])]);
}

/**
 * How a try ended, as the window acts on it:
 * - `accepted`: the backend took it (sent or unknown); the record is polled.
 * - `inProgress`: the same message is still being sent; its record is polled.
 * - `retry`: it failed passingly; the same request may go again after `waitSeconds`, with the same key.
 * - `noAnswer`: no answer from the backend (none at all, or a timeout or server error without its
 *   problem body); it may have gone. Trying again with the same key is safe.
 * - `refused`: it did not go and the same request would not change that; a new try is a new message.
 */
export type SendOutcome =
  | Readonly<{ kind: 'accepted'; record: SendRecord }>
  | Readonly<{ kind: 'inProgress'; sendId: string }>
  | Readonly<{ kind: 'retry'; problem: SendProblem; waitSeconds: number }>
  | Readonly<{ kind: 'noAnswer' }>
  | Readonly<{ kind: 'refused'; problem: SendProblem; waitSeconds?: number }>;

/** The outcome of one answer of POST /api/mail/v1/me/messages. */
export function sendOutcome(status: number, body: unknown, retryAfter: string | null): SendOutcome {
  if (status === 0 || status === 504) return { kind: 'noAnswer' };
  if (status === 202 || status === 200) {
    const record = sendRecordFrom(body);
    return record ? { kind: 'accepted', record } : { kind: 'noAnswer' };
  }
  const problem = sendProblemFrom(status, body);
  const wait = retryAfterSeconds(retryAfter);
  const sendId = problem.params.send_id;
  if (problem.code === 'mail.send_in_progress' && typeof sendId === 'string' && UUID.test(sendId)) return { kind: 'inProgress', sendId };
  if (problem.params.retryable === true) return { kind: 'retry', problem, waitSeconds: wait ?? 30 };
  // No problem body on a timeout or a server error: a gateway (an edge proxy, a
  // 520–524) answered, not the backend. The send may have gone; the same key again is safe.
  if (!problem.code && (status >= 500 || status === 408)) return { kind: 'noAnswer' };
  return wait === null ? { kind: 'refused', problem } : { kind: 'refused', problem, waitSeconds: wait };
}

/** Whether the next try may carry the same Idempotency-Key: only the same message after a passing failure or no answer. */
export function keepsKey(last: SendOutcome['kind'] | null, sameMessage: boolean): boolean {
  return sameMessage && (last === 'retry' || last === 'noAnswer');
}

const CODE_TEXT: Readonly<Record<string, string>> = {
  'mail.send_as_denied': "Adresin Exchange'te henüz yok.",
  'mail.too_large': 'İleti eklerle birlikte en çok 25 MB olabilir.',
  'mail.body_too_large': 'İletinin metni en çok 1 MB olabilir.',
  'mail.too_many_attachments': `Bir iletide en çok ${MAX_ATTACHMENTS} ek olabilir.`,
  'mail.too_many_recipients': 'Bir iletide en çok 100 alıcı olabilir.',
  'mail.no_recipients': 'En az bir alıcı yaz.',
  'mail.bad_recipient': 'Geçersiz alıcı adresi.',
  'mail.bad_subject': 'Konu satır sonu ya da denetim karakteri içeremez.',
  'mail.bad_attachment': 'Ekin adı okunamadı ya da çok uzun.',
  'mail.from_not_allowed': 'Yalnız kendi kulüp adresinden gönderebilirsin.',
  'mail.no_active_address': 'Kulüp adresin etkin değil; ileti gitmedi.',
  'mail.graph_busy': 'Posta sunucusu şu an yoğun.',
  'mail.send_failed': 'İleti gönderilemedi.',
  'server.service_unavailable': 'Gönderim şu an çalışmıyor.',
};

/**
 * What the window says of a refusal, in Turkish. `files` names the
 * attachment a blocked one points at (params.index).
 */
export function sendProblemText(problem: SendProblem, files: readonly { name: string }[] = [], waitSeconds?: number): string {
  const wait = waitSeconds ?? (typeof problem.params.retry_after === 'number' ? problem.params.retry_after : undefined);
  const later = wait ? ` ${waitText(wait)} sonra yeniden dene.` : '';
  switch (problem.code) {
    case 'mail.rate_limited': {
      const max = typeof problem.params.max === 'number' ? problem.params.max : undefined;
      if (problem.params.limit === 'messages_per_minute') return `Dakikada en çok ${max ?? 10} ileti gönderebilirsin.${later}`;
      if (problem.params.limit === 'recipients_per_day') return `24 saatte en çok ${max ?? 300} alıcıya gönderebilirsin.${later}`;
      return `Gönderim sınırına ulaştın.${later}`;
    }
    case 'mail.attachment_blocked': {
      const index = problem.params.index;
      const name = typeof index === 'number' ? files[index]?.name : undefined;
      return name ? `“${name}” gönderilemez: programlar ve betikler ek olamaz.` : 'Programlar ve betikler ek olarak gönderilemez.';
    }
  }
  if (problem.status === 401) return 'Oturumun sona erdi. Sayfayı yenileyip yeniden gir.';
  const known = CODE_TEXT[problem.code];
  if (known) return `${known}${later}`;
  if (problem.status === 403) return 'Bu adresten gönderme yetkin yok.';
  return `İleti gönderilemedi.${later}`;
}

/** What the window says of a send's record while and after it goes. */
export function sendStateText(state: SendState): string {
  switch (state) {
    case 'sending':
      return 'Gönderiliyor…';
    case 'sent':
      return 'Gönderildi. Gönderen adres denetleniyor…';
    case 'confirmed':
      return 'Gönderildi.';
    case 'from_mismatch':
      return 'İleti beklenen adresten çıkmadı. Gönderilmiş’teki kopyasına bak.';
    case 'unknown':
      return 'Gönderim durumu belirsiz; Gönderilmiş’e bak.';
    case 'failed':
      return 'İleti gönderilemedi.';
  }
}

/** Whether a record still changes: the reader has not checked a sent or unknown send yet. */
export function stillSettling(state: SendState): boolean {
  return state === 'sending' || state === 'sent' || state === 'unknown';
}
