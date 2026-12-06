'use server';

/**
 * The changes "Adresler" makes (ticket 25; skymail-backend tickets 12, 18,
 * 35): server actions, so each is a POST from this site only. YK's and
 * ADMIN's (skymail:manage or skymail:addresses): DK reads the screen without
 * a single write control, and
 * a write DK still sends (an action is an endpoint) stops here, before the
 * backend, which refuses it besides. Every value is checked before it goes.
 */
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { callBackend, type BackendResult } from '@/lib/api/backend';
import { sessionToken } from '@/lib/auth/server-token';
import { isClubAddress, isSub, type AddressAction, type AddressOutcome } from '@/lib/address-admin';
import { memberQueryOk, membersFrom, suggestionsFrom, type MemberChoice, type Suggestion } from '@/lib/address-give';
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
const FORBIDDEN = { ok: false, status: 403 } as const;

/** Whether the caller may change Adresler (YK, ADMIN); DK reads it only. */
async function writes(): Promise<boolean> {
  const access = await pageAccess();
  return access !== null && can(access, 'addressWrite');
}

/** One change of a row (src/lib/address-admin.ts addressActions), but the reassignment and taking one back. */
export async function changeAddress(action: Exclude<AddressAction, 'reassign' | 'revokeReassignment'>, address: string, ownerSub?: string): Promise<AddressOutcome> {
  if (!isClubAddress(address)) return BAD;
  if (!(await writes())) return FORBIDDEN;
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
    case 'retryExchange':
      return outcomeOf(await call(`${path}/exchange-retry`, {}));
    default:
      return BAD;
  }
}

export type ReassignOutcome = Readonly<{ ok: true; id: number; assigned: number }> | Extract<AddressOutcome, { ok: false }>;

/** Gives every message of the leaver's "Benim postalarım" to the successor (POST /v1/team/reassign). */
export async function reassignMail(fromSub: string, toSub: string): Promise<ReassignOutcome> {
  if (!isSub(fromSub) || !isSub(toSub) || fromSub.toLowerCase() === toSub.toLowerCase()) return { ok: false, status: 400 };
  if (!(await writes())) return FORBIDDEN;
  const result = await call<{ id?: unknown; assigned?: unknown }>('/v1/team/reassign', { from_sub: fromSub, to_sub: toSub });
  if (!result.ok) return outcomeOf(result) as Extract<AddressOutcome, { ok: false }>;
  const { id, assigned } = result.data ?? {};
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return { ok: false, status: 502 };
  return { ok: true, id, assigned: typeof assigned === 'number' ? assigned : 0 };
}

/** Takes a reassignment back (POST /v1/team/reassign/{id}/revoke). */
export async function revokeReassignment(id: number): Promise<AddressOutcome> {
  if (!Number.isSafeInteger(id) || id < 1) return BAD;
  if (!(await writes())) return FORBIDDEN;
  return outcomeOf(await call(`/v1/team/reassign/${id}/revoke`, {}));
}

export type PlanOutcome = Readonly<{ ok: true; plan: string }> | Extract<AddressOutcome, { ok: false }>;

/** The Exchange plan for the alias wizard (GET /v1/addresses/exchange-plan), as the file YK (and DK, reading) downloads. */
export async function exchangePlan(): Promise<PlanOutcome> {
  const result = await call<unknown>('/v1/addresses/exchange-plan');
  if (!result.ok) return outcomeOf(result) as Extract<AddressOutcome, { ok: false }>;
  return { ok: true, plan: `${JSON.stringify(result.data, null, 2)}\n` };
}

type Failed = Extract<AddressOutcome, { ok: false }>;

export type MemberSearchOutcome = Readonly<{ ok: true; members: MemberChoice[] }> | Failed;

/** Members by name, for "Adres ver" (GET /v1/members?q=; YK's and ADMIN's). */
export async function searchMembers(q: string): Promise<MemberSearchOutcome> {
  const text = typeof q === 'string' ? q.trim() : '';
  if (!memberQueryOk(text)) return { ok: false, status: 400, code: 'members.bad_query' };
  if (!(await writes())) return FORBIDDEN;
  const result = await call<unknown>(`/v1/members?${new URLSearchParams({ q: text, limit: '10' })}`);
  if (!result.ok) return outcomeOf(result) as Failed;
  return { ok: true, members: membersFrom(result.data) };
}

/**
 * YK without an address, for "Adres ver" before anything is typed (GET
 * /v1/members/yk; YK's and ADMIN's): the ones who may be given one and hold none.
 */
export async function ykWithoutAddress(): Promise<MemberSearchOutcome> {
  if (!(await writes())) return FORBIDDEN;
  const result = await call<unknown>('/v1/members/yk');
  if (!result.ok) return outcomeOf(result) as Failed;
  return { ok: true, members: membersFrom(result.data).filter((m) => !m.address) };
}

export type SuggestOutcome = Readonly<{ ok: true; suggestions: Suggestion[] }> | Failed;

/** The addresses a name gives and whether each is free for the person (POST /v1/addresses/suggestions). */
export async function suggestAddresses(givenName: string, familyName: string, ownerSub: string): Promise<SuggestOutcome> {
  if (typeof givenName !== 'string' || typeof familyName !== 'string' || givenName.length > 200 || familyName.length > 200 || !isSub(ownerSub)) return BAD as Failed;
  if (!(await writes())) return FORBIDDEN;
  const result = await call<unknown>('/v1/addresses/suggestions', { given_name: givenName, family_name: familyName, owner_sub: ownerSub });
  if (!result.ok) return outcomeOf(result) as Failed;
  return { ok: true, suggestions: suggestionsFrom(result.data) };
}

export type GiveOutcome = Readonly<{ ok: true; address: string; state: string }> | Failed;

/** Gives a Member a club address (POST /v1/addresses): pending until the alias is in Exchange. */
export async function giveAddress(address: string, ownerSub: string): Promise<GiveOutcome> {
  if (!isClubAddress(address) || !isSub(ownerSub)) return BAD as Failed;
  if (!(await writes())) return FORBIDDEN;
  const result = await call<{ address?: unknown; state?: unknown }>('/v1/addresses', { address, owner_sub: ownerSub });
  if (!result.ok) return outcomeOf(result) as Failed;
  return { ok: true, address, state: typeof result.data?.state === 'string' ? result.data.state : 'pending' };
}
