'use server';

/**
 * Changes of state (SPEC §6.4): read, star, archive, trash and their undoing,
 * and emptying the trash, of the caller's own mail (/v1/me) or of the team
 * box (/v1/team, one state for all of YK), and the team box's assignments
 * (SPEC §8). Server actions, so each is a POST from this site only (Next.js
 * checks the origin), never a GET (SPEC §6.6). Someone else's view (DK's
 * /v1/people) is never written; DK's team box neither: skymail-backend
 * refuses both, and the pages never hand these to DK.
 */
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { callBackend } from '@/lib/api/backend';
import { sessionToken } from '@/lib/auth/server-token';
import { isStateAction, validIds, type ActionOutcome, type StateAction } from '@/lib/mail-state';
import { validCall, type AssignmentPlan, type AssignOutcome } from '@/lib/team-assign';
import { backendUrl } from '@/lib/runtime-config';

async function post<T>(path: string, body: unknown) {
  const token = await sessionToken();
  return callBackend<T>(backendUrl(), path, token?.accessToken, globalThis.fetch, body);
}

async function change(base: '/v1/me' | '/v1/team', action: StateAction, target: { messageIds?: string[]; threadIds?: string[] }): Promise<ActionOutcome> {
  const messageIds = validIds(target?.messageIds);
  const threadIds = validIds(target?.threadIds);
  if (!isStateAction(action) || messageIds === null || threadIds === null || messageIds.length + threadIds.length === 0) {
    return { ok: false, status: 400 };
  }
  const result = await post<{ changed: number }>(`${base}/messages/batch`, {
    action,
    message_ids: messageIds.map(Number),
    thread_ids: threadIds.map(Number),
  });
  return result.ok ? { ok: true } : { ok: false, status: result.status };
}

/** One change for the messages and conversations given (POST /v1/me/messages/batch). */
export async function changeOwnState(action: StateAction, target: { messageIds?: string[]; threadIds?: string[] }): Promise<ActionOutcome> {
  return change('/v1/me', action, target);
}

/** Hides every message of the caller's trash from their view for good (POST /v1/me/trash/empty). */
export async function emptyOwnTrash(): Promise<ActionOutcome> {
  const result = await post<{ hidden: number }>('/v1/me/trash/empty', {});
  return result.ok ? { ok: true } : { ok: false, status: result.status };
}

/** Whether the caller writes in the team box (YK); DK's write stops here, before the backend. */
async function teamWriter(): Promise<boolean> {
  const access = await pageAccess();
  return access !== null && can(access, 'teamWrite');
}

/** One change of the team's state, for all of YK (POST /v1/team/messages/batch). */
export async function changeTeamState(action: StateAction, target: { messageIds?: string[]; threadIds?: string[] }): Promise<ActionOutcome> {
  if (!(await teamWriter())) return { ok: false, status: 403 };
  return change('/v1/team', action, target);
}

/** Hides every message of the team's trash from the team's view for good (POST /v1/team/trash/empty). */
export async function emptyTeamTrash(): Promise<ActionOutcome> {
  if (!(await teamWriter())) return { ok: false, status: 403 };
  const result = await post<{ hidden: number }>('/v1/team/trash/empty', {});
  return result.ok ? { ok: true } : { ok: false, status: result.status };
}

/**
 * A conversation's assignees changed (src/lib/team-assign.ts assignmentPlan):
 * the new ones given the latest message (POST …/assign), the ones taken off
 * taken back from each message that carries them (POST …/unassign). Stops at
 * the first refusal; the page reads the conversation again either way.
 */
export async function setTeamAssignees(plan: AssignmentPlan): Promise<AssignOutcome> {
  const add = plan?.add === null ? null : validCall(plan?.add);
  const remove = Array.isArray(plan?.remove) && plan.remove.length <= 500 ? plan.remove.map(validCall) : null;
  if ((plan?.add !== null && add === null) || remove === null || remove.some((call) => call === null) || (add === null && remove.length === 0)) {
    return { ok: false, status: 400 };
  }
  if (!(await teamWriter())) return { ok: false, status: 403 };
  const calls = [...(add ? [{ way: 'assign', call: add }] : []), ...remove.map((call) => ({ way: 'unassign', call: call! }))];
  for (const { way, call } of calls) {
    const result = await post<unknown>(`/v1/team/messages/${call.messageId}/${way}`, { addresses: call.addresses });
    if (!result.ok) {
      const address = typeof result.params?.address === 'string' ? result.params.address : undefined;
      return { ok: false, status: result.status, ...(result.code ? { code: result.code } : {}), ...(address ? { address } : {}) };
    }
  }
  return { ok: true };
}
