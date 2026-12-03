import { ViewPlaceholder } from '@/components/shell/PageStates';
import { pageAccess } from '@/lib/access-server';

/** One conversation; the reading pane comes with tickets 23 and 25. */
export default async function Thread() {
  const access = await pageAccess();
  if (!access) return null;
  return <ViewPlaceholder title="İleti" />;
}
