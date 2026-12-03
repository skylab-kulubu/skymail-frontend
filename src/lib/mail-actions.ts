'use server';

/**
 * Changes of the caller's own state of their mail (SPEC §6.4): read, star,
 * archive, trash and their undoing, and emptying the trash. Server actions,
 * so each is a POST from this site only (Next.js checks the origin), never a
 * GET (SPEC §6.6). They reach /v1/me alone: someone else's view (DK's
 * /v1/people) is never written, and skymail-backend refuses it besides.
 */
import { callBackend } from '@/lib/api/backend';
import { sessionToken } from '@/lib/auth/server-token';
import { isStateAction, validIds, type ActionOutcome, type StateAction } from '@/lib/mail-state';
import { backendUrl } from '@/lib/runtime-config';

async function post<T>(path: string, body: unknown) {
  const token = await sessionToken();
  return callBackend<T>(backendUrl(), path, token?.accessToken, globalThis.fetch, body);
}

/** One change for the messages and conversations given (POST /v1/me/messages/batch). */
export async function changeOwnState(action: StateAction, target: { messageIds?: string[]; threadIds?: string[] }): Promise<ActionOutcome> {
  const messageIds = validIds(target?.messageIds);
  const threadIds = validIds(target?.threadIds);
  if (!isStateAction(action) || messageIds === null || threadIds === null || messageIds.length + threadIds.length === 0) {
    return { ok: false, status: 400 };
  }
  const result = await post<{ changed: number }>('/v1/me/messages/batch', {
    action,
    message_ids: messageIds.map(Number),
    thread_ids: threadIds.map(Number),
  });
  return result.ok ? { ok: true } : { ok: false, status: result.status };
}

/** Hides every message of the caller's trash from their view for good (POST /v1/me/trash/empty). */
export async function emptyOwnTrash(): Promise<ActionOutcome> {
  const result = await post<{ hidden: number }>('/v1/me/trash/empty', {});
  return result.ok ? { ok: true } : { ok: false, status: result.status };
}
