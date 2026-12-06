/**
 * A mail view's state in its address (ticket 23): what is searched for, the
 * filters, the page and the open conversation. `/inbox?q=bütçe&unread=1&thread=7`
 * can be shared, reloaded and gone back to. The names are skymail-backend's
 * (GET /v1/me/threads, /v1/me/search). Pure, for the tests.
 */
import type { MailView } from '@/components/mail/types';

export type MailQuery = Readonly<{
  /** Full-text search (SPEC §6.5); 1 to 500 bytes. */
  q?: string;
  unread: boolean;
  starred: boolean;
  hasAttachments: boolean;
  /** A sender's or recipient's name or address, or part of it; at most 200 bytes. */
  from?: string;
  to?: string;
  /**
   * Days in Turkey, both inclusive (Başlangıç, Bitiş): mail of the day
   * `until` is in. The backend's `before` is exclusive: the day after is
   * sent (backendListPath).
   */
  after?: string;
  until?: string;
  /** From 1. */
  page: number;
  /** The open conversation's id. */
  thread?: string;
  /** The drafts view: the draft open in the writing window. */
  draft?: string;
  /** "info@ / Sahipsiz" only: what came to info@, or to nobody (SPEC §6.4's filter). */
  source?: TeamSource;
}>;

/** The team box's filter of where a message came: to info@, or to nobody. */
export type TeamSource = 'info' | 'unowned';

export const EMPTY_QUERY: MailQuery = { unread: false, starred: false, hasAttachments: false, page: 1 };

type Params = URLSearchParams | Readonly<Record<string, string | readonly string[] | undefined>>;

function get(params: Params, name: string): string | undefined {
  const value = params instanceof URLSearchParams ? (params.get(name) ?? undefined) : params[name];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first : undefined;
}

const bytes = (text: string) => new TextEncoder().encode(text).length;

function text(params: Params, name: string, max: number): string | undefined {
  const value = get(params, name)?.trim();
  return value && bytes(value) <= max ? value : undefined;
}

function flag(params: Params, name: string): boolean {
  const value = get(params, name)?.trim().toLowerCase();
  return value === '1' || value === 'true';
}

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function day(params: Params, name: string): string | undefined {
  const value = get(params, name)?.trim();
  // A day the calendar has (no 2026-02-30).
  return value && DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value) ? value : undefined;
}

/** The day after `day` (YYYY-MM-DD). */
export function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** The view's state from its address; anything malformed is left out, never sent on. */
export function parseMailQuery(params: Params): MailQuery {
  const page = Number(get(params, 'page'));
  const thread = get(params, 'thread')?.trim();
  const draft = get(params, 'draft')?.trim();
  const source = get(params, 'source')?.trim();
  return {
    q: text(params, 'q', 500),
    unread: flag(params, 'unread'),
    starred: flag(params, 'starred'),
    hasAttachments: flag(params, 'has_attachments'),
    from: text(params, 'from', 200),
    to: text(params, 'to', 200),
    after: day(params, 'after'),
    until: day(params, 'until'),
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
    thread: thread && /^[1-9]\d{0,14}$/.test(thread) ? thread : undefined,
    draft: draft && /^[1-9]\d{0,14}$/.test(draft) ? draft : undefined,
    source: source === 'info' || source === 'unowned' ? source : undefined,
  };
}

/** The query's filters and search as URL parameters (no page, no thread). */
function filterParams(query: MailQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.unread) params.set('unread', '1');
  if (query.starred) params.set('starred', '1');
  if (query.hasAttachments) params.set('has_attachments', '1');
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.after) params.set('after', query.after);
  if (query.until) params.set('until', query.until);
  if (query.source) params.set('source', query.source);
  return params;
}

/** The page's own address for `query` on `path`. */
export function mailHref(path: string, query: MailQuery): string {
  const params = filterParams(query);
  if (query.page > 1) params.set('page', String(query.page));
  if (query.thread) params.set('thread', query.thread);
  if (query.draft) params.set('draft', query.draft);
  const search = params.toString().replace(/\+/g, '%20');
  return search ? `${path}?${search}` : path;
}

/** The backend's drafts list (GET …/drafts) for a page of the drafts view: it is searched and filtered by nothing. */
export function backendDraftsPath(base: string, query: MailQuery): string {
  return `${base}/drafts?page=${query.page}&page_size=${PAGE_SIZE}`;
}

/** Conversations per page of a list. */
export const PAGE_SIZE = 50;

/**
 * The backend's list for `view` under `base` (/v1/me, /v1/people/<sub>):
 * GET …/threads, or …/search when something is searched for, in the view on
 * screen.
 */
export function backendListPath(base: string, view: MailView, query: MailQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  params.set('view', view);
  if (query.unread) params.set('unread', 'true');
  if (query.starred) params.set('starred', 'true');
  if (query.hasAttachments) params.set('has_attachments', 'true');
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.after) params.set('after', query.after);
  // Bitiş is inclusive, the backend's before is not: up to the next day's start.
  if (query.until) params.set('before', nextDay(query.until));
  if (query.source) params.set('source', query.source);
  params.set('page', String(query.page));
  params.set('page_size', String(PAGE_SIZE));
  return `${base}/${query.q ? 'search' : 'threads'}?${params.toString()}`;
}

/** How many filters are on, search not counted (the filter button's count). */
export function filterCount(query: MailQuery): number {
  return [query.unread, query.starred, query.hasAttachments, query.from, query.to, query.after, query.until].filter(Boolean).length;
}

/** The pages of a list of `total` conversations. */
export function pageCount(total: number, pageSize = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
}
