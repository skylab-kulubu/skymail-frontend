import { NoAccessHere, ViewPlaceholder } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';

export default async function Addresses() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'addresses')) return <NoAccessHere />;
  return <ViewPlaceholder title="Adresler" />;
}
