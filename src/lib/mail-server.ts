import 'server-only';
import { cache } from 'react';
import type { MailMessage, MailView, MessageSummary } from '@/components/mail/types';
import { initiallyExpanded } from '@/components/mail/thread-state';
import { can, type MailScope } from '@/lib/access';
import { addressRecordsFrom, exchangeModeFrom, reassignmentsFrom, type AddressRecord, type ExchangeMode, type OpenReassignment } from '@/lib/address-admin';
import { pageAccess } from '@/lib/access-server';
import { callBackend, type BackendFailure } from '@/lib/api/backend';
import {
  conversationAccess,
  messageFrom,
  summaryFrom,
  type BackendCounts,
  type BackendMessageDetail,
  type BackendThread,
  type BackendThreadPage,
} from '@/lib/api/mail';
import { sessionToken } from '@/lib/auth/server-token';
import { accessPageFrom, AUDIT_PAGE_SIZE, type AccessPage } from '@/lib/audit-log';
import { draftFrom, draftListFrom, draftSummary, type Draft } from '@/lib/drafts';
import { notificationModeFrom, type NotificationMode } from '@/lib/notifications';
import { backendDraftsPath, backendListPath, PAGE_SIZE, type MailQuery } from '@/lib/mail-query';
import { backendUrl } from '@/lib/runtime-config';
import { signatureHtml, signaturesByAddress } from '@/lib/signatures';
import { assigneesFrom, type Assignee } from '@/lib/team-assign';

/**
 * The mail views from skymail-backend: "Benim postalarım" (ticket 14) under
 * /v1/me, DK's reading of an address holder's under /v1/people/<sub>, and
 * "info@ / Sahipsiz" (tickets 18, 41) under /v1/team.
 */

const SUB = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The backend path a scope's routes start with; null for a scope it does not serve. */
export function scopeBase(scope: MailScope): string | null {
  switch (scope.kind) {
    case 'personal':
      return '/v1/me';
    case 'person':
      return SUB.test(scope.sub) ? `/v1/people/${scope.sub.toLowerCase()}` : null;
    case 'team':
      return '/v1/team';
  }
}

export type Failure = Readonly<{ failure: BackendFailure; status: number }>;

export type ListData = Readonly<{ items: MessageSummary[]; total: number; page: number; pageSize: number }>;

/** A conversation; `access` is what its answer says the reader may do (conversationAccess). */
export type Conversation = Readonly<{ id: string; messages: MailMessage[]; access: Readonly<{ writable: boolean; readOnly: boolean }> }>;

async function call<T>(path: string, body?: unknown) {
  const token = await sessionToken();
  return callBackend<T>(backendUrl(), path, token?.accessToken, globalThis.fetch, body);
}

/** A page of the view's conversations, or why there is none. */
export async function loadList(base: string, view: MailView, query: MailQuery): Promise<ListData | Failure> {
  const result = await call<BackendThreadPage>(backendListPath(base, view, query));
  if (!result.ok) return { failure: result.failure, status: result.status };
  const page = result.data;
  return {
    items: (page.items ?? []).map((row) => summaryFrom(row, { draft: view === 'drafts' })),
    total: page.total ?? 0,
    page: page.page ?? query.page,
    pageSize: page.page_size ?? 50,
  };
}

/**
 * A page of the drafts view (GET …/drafts): the threads list has no drafts
 * (they are kept apart, ticket 17). The backend says whether a page follows,
 * not how many there are: the pager offers one more page while it does.
 */
export async function loadDrafts(base: string, query: MailQuery): Promise<ListData | Failure> {
  const result = await call<unknown>(backendDraftsPath(base, query));
  if (!result.ok) return { failure: result.failure, status: result.status };
  const page = draftListFrom(result.data);
  if (!page) return { failure: 'unavailable', status: 502 };
  return {
    items: page.items.map(draftSummary),
    page: page.page,
    pageSize: PAGE_SIZE,
    total: (page.page - 1) * PAGE_SIZE + page.items.length + (page.hasMore ? 1 : 0),
  };
}

/** One draft opened (GET …/drafts/{id}): what it says, its body and its files. */
export async function loadDraft(base: string, id: string): Promise<Draft | Failure> {
  const result = await call<unknown>(`${base}/drafts/${id}`);
  if (!result.ok) return { failure: result.failure, status: result.status };
  return draftFrom(result.data) ?? { failure: 'unavailable', status: 502 };
}

/**
 * The signatures the writing window may put under the text (SPEC §7.2): the
 * person's own when they write from their address, info@'s when they may
 * write as it. A signature that cannot be read is left out: the window
 * writes without it.
 */
export async function loadSignatures(withTeam: boolean): Promise<Record<string, string>> {
  const access = await pageAccess();
  if (!access) return {};
  const own = can(access, 'ownMail') && access.address ? access.address.address : null;
  const [mine, team] = await Promise.all([
    own ? call<unknown>('/v1/me/signature') : null,
    withTeam && can(access, 'teamWrite') ? call<unknown>('/v1/team/signature') : null,
  ]);
  return signaturesByAddress(own && mine?.ok ? { address: own, html: signatureHtml(mine.data) } : null, team?.ok ? signatureHtml(team.data) : null);
}

/**
 * What Ayarlar shows: the person's own signature and new mail notices (with
 * an active address) and info@'s signature (YK). A value that cannot be read
 * is null, never empty: the screen says so and offers no save, so a failed
 * read never overwrites what is kept.
 */
export type SettingsData = Readonly<{
  own: Readonly<{ address: string; signature: string | null; notification: NotificationMode | null }> | null;
  team: Readonly<{ signature: string | null }> | null;
}>;

export async function loadSettings(): Promise<SettingsData> {
  const access = await pageAccess();
  if (!access) return { own: null, team: null };
  const address = can(access, 'ownMail') && access.address ? access.address.address : null;
  const [mine, notification, team] = await Promise.all([
    address ? call<unknown>('/v1/me/signature') : null,
    address ? call<unknown>('/v1/me/notification-preference') : null,
    can(access, 'teamWrite') ? call<unknown>('/v1/team/signature') : null,
  ]);
  return {
    own: address
      ? {
          address,
          signature: mine?.ok ? signatureHtml(mine.data) : null,
          notification: notification?.ok ? notificationModeFrom(notification.data) : null,
        }
      : null,
    team: team ? { signature: team.ok ? signatureHtml(team.data) : null } : null,
  };
}

/** How many bodies the server reads ahead for a conversation; the others when the reader opens them. */
const BODIES_AHEAD = 8;

/**
 * A conversation with the bodies of the messages that open expanded (the
 * last and the unread ones). Opening changes nothing: the backend marks
 * nothing read on a GET (SPEC §6.6).
 */
export async function loadConversation(base: string, id: string): Promise<Conversation | Failure> {
  const result = await call<BackendThread>(`${base}/threads/${id}`);
  if (!result.ok) return { failure: result.failure, status: result.status };
  const messages = (result.data.messages ?? []).map((message) => ({ raw: message, shown: messageFrom(message) }));
  const open = initiallyExpanded(messages.map(({ shown }) => shown));
  const ahead = messages.filter(({ shown }) => open.has(shown.id)).slice(-BODIES_AHEAD);
  const details = await Promise.all(ahead.map(({ raw }) => call<BackendMessageDetail>(`${base}/messages/${raw.id}`)));
  const bodies = new Map(ahead.map(({ raw }, i) => [raw.id, details[i]]));
  return {
    id: String(result.data.id),
    access: conversationAccess(result.data),
    messages: messages.map(({ raw, shown }) => {
      const detail = bodies.get(raw.id);
      return detail?.ok ? messageFrom(raw, detail.data) : shown;
    }),
  };
}

/** The unread conversations per view of the caller's own box (the menu's badges); null when unknown. */
export const loadOwnCounts = cache(async (): Promise<BackendCounts | null> => {
  const access = await pageAccess();
  if (!access || !can(access, 'ownMail')) return null;
  const result = await call<BackendCounts>('/v1/me/counts');
  return result.ok ? result.data : null;
});

/** The unread conversations per view of the team box (the menu's badges, YK and DK); null when unknown. */
export const loadTeamCounts = cache(async (): Promise<BackendCounts | null> => {
  const access = await pageAccess();
  if (!access || !can(access, 'teamRead')) return null;
  const result = await call<BackendCounts>('/v1/team/counts');
  return result.ok ? result.data : null;
});

/**
 * Whom a message of the team box may be given to (Ata): the active club
 * addresses with their owners' names (GET /v1/addresses?state=active). YK
 * only (empty for anyone else); null when they cannot be read, which Ata
 * says apart from a list that is empty.
 */
export async function loadAssignable(): Promise<Assignee[] | null> {
  const access = await pageAccess();
  if (!access || !can(access, 'teamWrite')) return [];
  const result = await call<unknown>('/v1/addresses?state=active');
  return result.ok ? assigneesFrom(result.data) : null;
}

/**
 * The open reassignments (GET /v1/team/reassignments?state=open) for
 * "Adresler": the leavers' mail given to successors, so each can be taken
 * back later too. YK, ADMIN and DK (DK reads); null when they cannot be read.
 */
export async function loadOpenReassignments(): Promise<OpenReassignment[] | null> {
  const access = await pageAccess();
  if (!access || !can(access, 'addresses')) return null;
  const result = await call<unknown>('/v1/team/reassignments?state=open&limit=100');
  return result.ok ? reassignmentsFrom(result.data) : null;
}

/** Every club address (GET /v1/addresses) for "Adresler"; null when they cannot be read or the caller may not open Adresler. */
export async function loadAddresses(): Promise<AddressRecord[] | null> {
  const access = await pageAccess();
  if (!access || !can(access, 'addresses')) return null;
  const result = await call<unknown>('/v1/addresses');
  return result.ok ? addressRecordsFrom(result.data) : null;
}

/** How the aliases reach Exchange (exchange_mode of GET /v1/addresses/exchange-plan) for "Adresler"; manual when it cannot be read. */
export async function loadExchangeMode(): Promise<ExchangeMode> {
  const access = await pageAccess();
  if (!access || !can(access, 'addresses')) return 'manual';
  const result = await call<unknown>('/v1/addresses/exchange-plan');
  return exchangeModeFrom(result.ok ? result.data : null);
}

/** A page of "Denetim kaydı" (GET /v1/audit/mail-access; YK and DK); null when it cannot be read. */
export async function loadMailAccess(page: number): Promise<AccessPage | null> {
  const access = await pageAccess();
  if (!access || !can(access, 'audit')) return null;
  const result = await call<unknown>(`/v1/audit/mail-access?page=${page}&page_size=${AUDIT_PAGE_SIZE}`);
  return result.ok ? accessPageFrom(result.data) : null;
}

export function isFailure<T extends object>(value: T | Failure): value is Failure {
  return 'failure' in value;
}

/**
 * Whether one of the caller's sends went out from another address than it
 * asked for (state=from_mismatch): every writing window says so for good
 * (ticket 15's alarm, SPEC §7.1), the page's and the panel's beside a list.
 * The caller's own sends, as info@ and from their address alike: GET
 * /v1/me/sends with an active address, GET /v1/team/sends for YK without
 * one (ticket 18). False when it cannot be read, or for someone who writes
 * nowhere.
 */
export const hasFromMismatch = cache(async (): Promise<boolean> => {
  const access = await pageAccess();
  if (!access) return false;
  const base = can(access, 'ownMail') ? '/v1/me' : can(access, 'teamWrite') ? '/v1/team' : null;
  if (!base) return false;
  const page = await call<{ items?: unknown[] | null }>(`${base}/sends?state=from_mismatch&page_size=1`);
  return page.ok && Array.isArray(page.data.items) && page.data.items.length > 0;
});
