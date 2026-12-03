import { notFound } from 'next/navigation';
import { NoAccessHere } from '@/components/shell/PageStates';
import { MailboxScreen, type SearchParams } from '@/components/mail/MailboxScreen';
import { viewLabel } from '@/components/mail/views';
import { can, canWrite } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { decodePathPart, isPersonalView, viewHref } from '@/lib/mail-routes';

/** DK reads one address holder's views: /people/:sub/inbox and the rest. Nothing is written, nothing marked read. */
export default async function PersonView({ params, searchParams }: { params: Promise<{ sub: string; view: string }>; searchParams: Promise<SearchParams> }) {
  const { sub: raw, view } = await params;
  const sub = decodePathPart(raw);
  if (!isPersonalView(view) || sub === null) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'people')) return <NoAccessHere />;
  const scope = { kind: 'person', sub } as const;
  return (
    <MailboxScreen
      scope={scope}
      view={view}
      label={viewLabel('personal', view) ?? ''}
      path={viewHref(scope, view)}
      searchParams={await searchParams}
      writable={canWrite(access, scope)}
    />
  );
}
