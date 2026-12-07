/**
 * What skymail-backend's answers make of the caller (pure, for the tests);
 * src/lib/access-server.ts asks the backend.
 */
import { accessOf, hasAccess, type Access, type AddressState, type OwnAddress } from '@/lib/access';
import type { AddressRow, BackendResult, Me } from '@/lib/api/backend';

export type ShellUser = Readonly<{ name: string | null; email: string | null }>;

/**
 * An address holder DK may open ("Kişiler"), with their name when the backend
 * gives one. A former one (`former`) has no active address now: `address` is
 * the last they had, `until` when it stopped being theirs.
 */
export type Person = Readonly<{ sub: string; address: string; name?: string; former?: true; until?: string }>;

export type AccessOutcome =
  | Readonly<{ kind: 'ok'; access: Access; user: ShellUser }>
  | Readonly<{ kind: 'forbidden' }>
  /** SkyMail is open to its pilot users only (skymail-backend 403 pilot.closed, SKYMAIL_PILOT_SUBS). */
  | Readonly<{ kind: 'pilotClosed' }>
  | Readonly<{ kind: 'unauthorized' }>
  | Readonly<{ kind: 'unavailable'; status: number }>;

/** skymail-backend's pilot gate (ticket 26): SKYMAIL_PILOT_SUBS set and the caller not on it. */
export const PILOT_CLOSED = 'pilot.closed';

const ADDRESS_STATES: readonly AddressState[] = ['pending', 'active', 'released', 'available', 'removed'];

function ownAddress(result: BackendResult<AddressRow>): OwnAddress | null {
  if (!result.ok) return null;
  const state = ADDRESS_STATES.find((known) => known === result.data.state);
  return state && typeof result.data.address === 'string' ? { address: result.data.address, state } : null;
}

/**
 * Decides who the caller is from skymail-backend's two answers (pure, for the
 * tests): GET /v1/me for the roles and GET /v1/me/address for the address.
 * Someone without a SkyMail role but with an active address is let in on the
 * address alone (K2), whether /v1/me says 403 (before ticket 35) or 200.
 */
export function accessOutcome(me: BackendResult<Me>, address: BackendResult<AddressRow>, tokenName?: string | null, email?: string | null): AccessOutcome {
  if (!me.ok && me.failure === 'unauthorized') return { kind: 'unauthorized' };
  if (!address.ok && address.failure === 'unauthorized') return { kind: 'unauthorized' };
  // The pilot gate refuses every /v1 route to whoever is not on its list, role or not.
  if ((!me.ok && me.code === PILOT_CLOSED) || (!address.ok && address.code === PILOT_CLOSED)) return { kind: 'pilotClosed' };
  if (!me.ok && me.failure !== 'forbidden') return { kind: 'unavailable', status: me.status };
  // 404: no address; 403: no role that may ask (before ticket 35). Anything else is an outage.
  if (!address.ok && address.failure === 'unavailable') return { kind: 'unavailable', status: address.status };

  const roles = me.ok ? me.data.roles : [];
  const access = accessOf({ roles, address: ownAddress(address) });
  if (!hasAccess(access)) return { kind: 'forbidden' };
  const name = (me.ok ? me.data.name : undefined) ?? tokenName ?? null;
  return { kind: 'ok', access, user: { name, email: email ?? null } };
}

/** A row of GET /v1/people (mail.Person); `name` only if the backend sends one. */
type PersonRow = { sub?: unknown; address?: unknown; name?: unknown; former?: unknown; active_until?: unknown };

/**
 * DK's "Kişiler" from GET /v1/people?include=former (ticket 14): everyone with
 * an active club address, then everyone who had one (their mail of that time
 * stays readable, SPEC §4), each by name where there is one, else by address.
 */
export function peopleFrom(rows: unknown): Person[] | null {
  if (!Array.isArray(rows)) return null;
  return (rows as PersonRow[])
    .filter((row): row is PersonRow & { sub: string; address: string } => typeof row?.sub === 'string' && typeof row.address === 'string')
    .map((row): Person => {
      const name = typeof row.name === 'string' && row.name.trim() ? row.name.trim() : undefined;
      const person = name ? { sub: row.sub, address: row.address, name } : { sub: row.sub, address: row.address };
      if (row.former !== true) return person;
      return typeof row.active_until === 'string' ? { ...person, former: true, until: row.active_until } : { ...person, former: true };
    })
    .sort((a, b) => Number(Boolean(a.former)) - Number(Boolean(b.former)) || (a.name ?? a.address).localeCompare(b.name ?? b.address, 'tr'));
}
