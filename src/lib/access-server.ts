import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { can, type Access } from '@/lib/access';
import { accessOutcome, peopleFrom, type AccessOutcome, type Person } from '@/lib/access-outcome';
import { callBackend, type AddressRow, type Me } from '@/lib/api/backend';
import { sessionToken } from '@/lib/auth/server-token';
import { backendUrl } from '@/lib/runtime-config';

export type { AccessOutcome, Person, ShellUser } from '@/lib/access-outcome';

/**
 * The caller's access for this request, read once whether the layout or the
 * page asks first. Without a live session the person signs in again.
 */
export const loadAccess = cache(async (): Promise<AccessOutcome> => {
  const token = await sessionToken();
  if (!token || token.error) redirect('/login?error=SessionExpired');
  const base = backendUrl();
  const [me, address] = await Promise.all([
    callBackend<Me>(base, '/v1/me', token.accessToken),
    callBackend<AddressRow>(base, '/v1/me/address', token.accessToken),
  ]);
  return accessOutcome(me, address, token.user?.name, token.user?.email);
});

/** The page's access; null when the layout is already showing why there is none. */
export async function pageAccess(): Promise<Access | null> {
  const outcome = await loadAccess();
  return outcome.kind === 'ok' ? outcome.access : null;
}

/**
 * DK's "Kişiler": everyone with an active address, then everyone who had one
 * (GET /v1/people?include=former). null when
 * the caller is not DK or the list could not be read.
 */
export const loadPeople = cache(async (): Promise<Person[] | null> => {
  const access = await pageAccess();
  if (!access || !can(access, 'people')) return null;
  const token = await sessionToken();
  let rows = await callBackend<unknown>(backendUrl(), '/v1/people?include=former', token?.accessToken);
  // A backend before include=former ignores it (the active ones alone); one that refuses it (400) is asked without.
  if (!rows.ok && rows.status === 400) rows = await callBackend<unknown>(backendUrl(), '/v1/people', token?.accessToken);
  return rows.ok ? peopleFrom(rows.data) : null;
});
