/**
 * "Denetim kaydı" (SPEC §4): DK's reading of others' mail, as
 * skymail-backend's GET /v1/audit/mail-access gives it (who, when, which
 * message; never the mail's content). YK and DK read it. Pure, for the tests.
 */
import { BOX_LABEL, viewLabel } from '@/components/mail/views';
import type { MailView } from '@/components/mail/types';

export type AccessLine = Readonly<{
  id: number;
  at: string;
  actorName: string | null;
  action: string;
  box: 'person' | 'team' | null;
  personSub: string | null;
  personName: string | null;
  messageId: number | null;
  threadId: number | null;
  draftId: number | null;
  /** A list's or a search's folder, page and filters, and the text searched for. */
  folder: string | null;
  page: number | null;
  query: string | null;
  filters: readonly string[];
}>;

export type AccessPage = Readonly<{ items: readonly AccessLine[]; page: number; hasMore: boolean }>;

/** Lines per page of the screen. */
export const AUDIT_PAGE_SIZE = 50;

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const int = (value: unknown): number | null => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null);

/** The day in Turkey of a time the backend writes in UTC (a filter's 2026-12-03 is 2026-12-02T21:00:00Z). */
function istanbulDay(value: unknown): string | null {
  const text = str(value);
  if (!text) return null;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

const FILTER_LABEL: Readonly<Record<string, string>> = { unread: 'okunmamış', starred: 'yıldızlı', has_attachments: 'ekli' };
const SOURCE_LABEL: Readonly<Record<string, string>> = { info: 'yalnız info@', unowned: 'yalnız sahipsiz' };

function filtersOf(details: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [key, label] of Object.entries(FILTER_LABEL)) if (details[key] === true) out.push(label);
  const from = str(details.from);
  const to = str(details.to);
  if (from) out.push(`kimden: ${from}`);
  if (to) out.push(`kime: ${to}`);
  const source = str(details.source);
  if (source && SOURCE_LABEL[source]) out.push(SOURCE_LABEL[source]);
  const after = istanbulDay(details.after);
  const before = istanbulDay(details.before);
  if (after) out.push(`başlangıç: ${after}`);
  if (before) out.push(`öncesi: ${before}`);
  return out;
}

/** A page of the log from the backend's answer; null when it is not one. */
export function accessPageFrom(data: unknown): AccessPage | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as Record<string, unknown>;
  if (!Array.isArray(raw.items)) return null;
  const items: AccessLine[] = [];
  for (const item of raw.items) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = int(row.id);
    const at = str(row.at);
    const action = str(row.action);
    if (id === null || !at || Number.isNaN(new Date(at).getTime()) || !action) continue;
    const details = row.details && typeof row.details === 'object' ? (row.details as Record<string, unknown>) : {};
    items.push({
      id,
      at,
      actorName: str(row.actor_name),
      action,
      box: row.box === 'person' || row.box === 'team' ? row.box : null,
      personSub: str(row.person_sub),
      personName: str(row.person_name),
      messageId: int(row.message_id),
      threadId: int(row.thread_id),
      draftId: int(row.draft_id),
      folder: str(details.folder),
      page: int(details.page),
      query: str(details.q),
      filters: filtersOf(details),
    });
  }
  return { items, page: int(raw.page) ?? 1, hasMore: raw.has_more === true };
}

const ACTION_LABEL: Readonly<Record<string, string>> = {
  'mail.thread_opened': 'Konuşmayı açtı',
  'mail.message_opened': 'İletiyi açtı',
  'mail.attachment_opened': 'Eki açtı',
  'mail.remote_image_opened': 'Uzak görseli açtı',
  'mail.threads_listed': 'Listeyi açtı',
  'mail.searched': 'Aradı',
  'mail.drafts_listed': 'Taslakları listeledi',
  'mail.draft_opened': 'Taslağı açtı',
};

/** What DK did, in a few words. */
export function accessActionLabel(action: string): string {
  return ACTION_LABEL[action] ?? 'Açtı';
}

/** Whose mail it was: "Ayşe Yılmaz · Benim postalarım", or the team box. */
export function accessWhere(line: AccessLine): string {
  if (line.box === 'team') return BOX_LABEL.team;
  if (line.box === 'person') return `${line.personName ?? 'Adı okunamayan kişi'} · ${BOX_LABEL.personal}`;
  return '';
}

/** What was opened, or what a list or a search was: "İleti 42", "Gelen, sayfa 2", "“sponsor” · Gönderilmiş · ekli". */
export function accessDetail(line: AccessLine): string {
  if (line.messageId !== null) return `İleti ${line.messageId}`;
  if (line.threadId !== null) return `Konuşma ${line.threadId}`;
  if (line.draftId !== null) return `Taslak ${line.draftId}`;
  const parts: string[] = [];
  if (line.query) parts.push(`“${line.query}”`);
  if (line.folder) {
    const box = line.box === 'team' ? 'team' : 'personal';
    parts.push(line.folder === 'all' ? 'bütün görünümler' : (viewLabel(box, line.folder as MailView) ?? line.folder));
  }
  if (line.page !== null && line.page > 1) parts.push(`sayfa ${line.page}`);
  parts.push(...line.filters);
  return parts.join(' · ');
}
