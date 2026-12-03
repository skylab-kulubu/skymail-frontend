import { notFound } from 'next/navigation';
import { NoAccessHere, ViewPlaceholder } from '@/components/shell/PageStates';
import { viewLabel } from '@/components/mail/views';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { isPersonalView } from '@/lib/mail-routes';

/** DK reads one address holder's views: /people/:sub/inbox and the rest. */
export default async function PersonView({ params }: { params: Promise<{ sub: string; view: string }> }) {
  const { view } = await params;
  if (!isPersonalView(view)) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'people')) return <NoAccessHere />;
  return <ViewPlaceholder title={viewLabel('personal', view) ?? ''} />;
}
