import { notFound } from 'next/navigation';
import { NoAccessHere, ViewPlaceholder } from '@/components/shell/PageStates';
import { viewLabel } from '@/components/mail/views';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { isTeamView } from '@/lib/mail-routes';

/** "info@ / Sahipsiz": /team/open, /team/assigned and the box's other views. YK writes, DK reads. */
export default async function TeamView({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (!isTeamView(view)) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'teamRead')) return <NoAccessHere />;
  return <ViewPlaceholder title={viewLabel('team', view) ?? ''} />;
}
