import { notFound } from 'next/navigation';
import { NoAccessHere } from '@/components/shell/PageStates';
import { MailboxScreen, type SearchParams } from '@/components/mail/MailboxScreen';
import { viewLabel } from '@/components/mail/views';
import { can, canWrite } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { isTeamView, viewHref } from '@/lib/mail-routes';

/** "info@ / Sahipsiz" (ticket 25): /team/open, /team/assigned and the box's other views. YK writes, DK reads. */
export default async function TeamView({ params, searchParams }: { params: Promise<{ view: string }>; searchParams: Promise<SearchParams> }) {
  const { view } = await params;
  if (!isTeamView(view)) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'teamRead')) return <NoAccessHere />;
  const scope = { kind: 'team' } as const;
  return (
    <MailboxScreen
      scope={scope}
      view={view}
      label={viewLabel('team', view) ?? ''}
      path={viewHref(scope, view)}
      searchParams={await searchParams}
      writable={canWrite(access, scope)}
    />
  );
}
