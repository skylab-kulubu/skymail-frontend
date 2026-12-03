/**
 * What skymail-backend's answers make of the caller (pure, for the tests);
 * src/lib/access-server.ts asks the backend.
 */
import { accessOf, hasAccess, type Access, type AddressState, type OwnAddress } from '@/lib/access';
import type { AddressRow, BackendResult, Me } from '@/lib/api/backend';

export type ShellUser = Readonly<{ name: string | null; email: string | null }>;

/** An address holder DK may open ("Kişiler"). */
export type Person = Readonly<{ sub: string; address: string }>;

export type AccessOutcome =
  | Readonly<{ kind: 'ok'; access: Access; user: ShellUser }>
  | Readonly<{ kind: 'forbidden' }>
  | Readonly<{ kind: 'unauthorized' }>
  | Readonly<{ kind: 'unavailable'; status: number }>;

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
  if (!me.ok && me.failure !== 'forbidden') return { kind: 'unavailable', status: me.status };
  // 404: no address; 403: no role that may ask (before ticket 35). Anything else is an outage.
  if (!address.ok && address.failure === 'unavailable') return { kind: 'unavailable', status: address.status };

  const roles = me.ok ? me.data.roles : [];
  const access = accessOf({ roles, address: ownAddress(address) });
  if (!hasAccess(access)) return { kind: 'forbidden' };
  const name = (me.ok ? me.data.name : undefined) ?? tokenName ?? null;
  return { kind: 'ok', access, user: { name, email: email ?? null } };
}

/** DK's "Kişiler" from GET /v1/addresses?state=active: each active address and its holder, by address. */
export function peopleFrom(rows: unknown): Person[] | null {
  if (!Array.isArray(rows)) return null;
  return (rows as AddressRow[])
    .filter((row): row is AddressRow & { owner_sub: string } => row?.state === 'active' && typeof row.owner_sub === 'string' && typeof row.address === 'string')
    .map((row) => ({ sub: row.owner_sub, address: row.address }))
    .sort((a, b) => a.address.localeCompare(b.address, 'tr'));
}
