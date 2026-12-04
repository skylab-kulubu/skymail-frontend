import { AddressesScreen } from '@/components/addresses/AddressesScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { loadAddresses, loadOpenReassignments } from '@/lib/mail-server';

/** "Adresler" (ticket 25): YK changes it (skymail:manage); DK reads the whole screen, read-only (Yusuf, 2026-12-04). */
export default async function Addresses() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'addresses')) return <NoAccessHere />;
  const [records, reassignments] = await Promise.all([loadAddresses(), loadOpenReassignments()]);
  return <AddressesScreen records={records} reassignments={reassignments} writable={can(access, 'addressWrite')} />;
}
