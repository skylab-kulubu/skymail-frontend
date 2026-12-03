import 'server-only';
import { cache } from 'react';
import type { MailMessage, MailView, MessageSummary } from '@/components/mail/types';
import { initiallyExpanded } from '@/components/mail/thread-state';
import { can, type MailScope } from '@/lib/access';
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
import { backendListPath, type MailQuery } from '@/lib/mail-query';
import { backendUrl } from '@/lib/runtime-config';

/**
 * "Benim postalarım" and DK's reading of it, from skymail-backend (ticket 14):
 * the person's own view under /v1/me, an address holder's under
 * /v1/people/<sub>. The team box (ticket 25) has no routes there yet.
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
      return null;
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

export function isFailure<T extends object>(value: T | Failure): value is Failure {
  return 'failure' in value;
}

/**
 * Whether one of the caller's sends went out from another address than it
 * asked for (GET /v1/me/sends?state=from_mismatch): the writing window says
 * so for good (ticket 15's alarm). False when it cannot be read.
 */
export async function hasFromMismatch(): Promise<boolean> {
  const token = await sessionToken();
  const page = await callBackend<{ items?: unknown[] | null }>(backendUrl(), '/v1/me/sends?state=from_mismatch&page_size=1', token?.accessToken);
  return page.ok && Array.isArray(page.data.items) && page.data.items.length > 0;
}
