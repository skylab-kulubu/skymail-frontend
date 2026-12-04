import { AddressesScreen } from '@/components/addresses/AddressesScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { loadAddresses } from '@/lib/mail-server';

/** "Adresler" (ticket 25): YK's (skymail:manage); DK reads the people in Kişiler instead. */
export default async function Addresses() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'addresses')) return <NoAccessHere />;
  return <AddressesScreen records={await loadAddresses()} />;
}
