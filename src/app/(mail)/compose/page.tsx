import { NoAccessHere, ViewPlaceholder } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';

export default async function Compose() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'compose')) return <NoAccessHere />;
  return <ViewPlaceholder title="Yeni posta" />;
}
