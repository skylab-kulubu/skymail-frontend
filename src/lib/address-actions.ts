'use server';

/**
 * The changes "Adresler" makes (ticket 25; skymail-backend tickets 12, 18,
 * 35): server actions, so each is a POST from this site only. YK's alone
 * (skymail:manage): the page is not drawn for anyone else, and the backend
 * refuses anyone else besides. Every value is checked before it goes.
 */
import { callBackend, type BackendResult } from '@/lib/api/backend';
import { sessionToken } from '@/lib/auth/server-token';
import { isClubAddress, isSub, type AddressAction, type AddressOutcome } from '@/lib/address-admin';
import { backendUrl } from '@/lib/runtime-config';

async function call<T>(path: string, body?: unknown, method?: 'POST' | 'DELETE') {
  const token = await sessionToken();
  return callBackend<T>(backendUrl(), path, token?.accessToken, globalThis.fetch, body, method);
}

function outcomeOf(result: BackendResult<unknown>): AddressOutcome {
  if (result.ok) return { ok: true };
  return { ok: false, status: result.status, ...(result.code ? { code: result.code } : {}), ...(result.params ? { params: result.params } : {}) };
}

const BAD: AddressOutcome = { ok: false, status: 400 };

/** One change of a row (src/lib/address-admin.ts addressActions), but the reassignment. */
export async function changeAddress(action: Exclude<AddressAction, 'reassign'>, address: string, ownerSub?: string): Promise<AddressOutcome> {
  if (!isClubAddress(address)) return BAD;
  const path = `/v1/addresses/${encodeURIComponent(address)}`;
  switch (action) {
    case 'confirmExchange':
      return outcomeOf(await call(`${path}/confirm-exchange`, {}));
    case 'cancel':
      return outcomeOf(await call(path, undefined, 'DELETE'));
    case 'release':
      return outcomeOf(await call(`${path}/release`, {}));
    case 'answerRelease':
    case 'answerKeep':
      return outcomeOf(await call(`${path}/release-question`, { answer: action === 'answerRelease' ? 'release' : 'keep' }));
    case 'giveBack':
      return isSub(ownerSub) ? outcomeOf(await call('/v1/addresses', { address, owner_sub: ownerSub })) : BAD;
    case 'requestRemoval':
      return outcomeOf(await call(`${path}/request-removal`, {}));
    case 'confirmRemoved':
      return outcomeOf(await call(`${path}/confirm-removed`, {}));
    default:
      return BAD;
  }
}

export type ReassignOutcome = Readonly<{ ok: true; id: number; assigned: number }> | Extract<AddressOutcome, { ok: false }>;

/** Gives every message of the leaver's "Benim postalarım" to the successor (POST /v1/team/reassign). */
export async function reassignMail(fromSub: string, toSub: string): Promise<ReassignOutcome> {
  if (!isSub(fromSub) || !isSub(toSub) || fromSub.toLowerCase() === toSub.toLowerCase()) return { ok: false, status: 400 };
  const result = await call<{ id?: unknown; assigned?: unknown }>('/v1/team/reassign', { from_sub: fromSub, to_sub: toSub });
  if (!result.ok) return outcomeOf(result) as Extract<AddressOutcome, { ok: false }>;
  const { id, assigned } = result.data ?? {};
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return { ok: false, status: 502 };
  return { ok: true, id, assigned: typeof assigned === 'number' ? assigned : 0 };
}

/** Takes a reassignment back (POST /v1/team/reassign/{id}/revoke). */
export async function revokeReassignment(id: number): Promise<AddressOutcome> {
  if (!Number.isSafeInteger(id) || id < 1) return BAD;
  return outcomeOf(await call(`/v1/team/reassign/${id}/revoke`, {}));
}

export type PlanOutcome = Readonly<{ ok: true; plan: string }> | Extract<AddressOutcome, { ok: false }>;

/** The Exchange plan for the alias wizard (GET /v1/addresses/exchange-plan), as the file YK downloads. */
export async function exchangePlan(): Promise<PlanOutcome> {
  const result = await call<unknown>('/v1/addresses/exchange-plan');
  if (!result.ok) return outcomeOf(result) as Extract<AddressOutcome, { ok: false }>;
  return { ok: true, plan: `${JSON.stringify(result.data, null, 2)}\n` };
}
