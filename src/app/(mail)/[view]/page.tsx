import { notFound } from 'next/navigation';
import { AddressNotice, NoAccessHere } from '@/components/shell/PageStates';
import { MailboxScreen, type SearchParams } from '@/components/mail/MailboxScreen';
import { viewLabel } from '@/components/mail/views';
import { can, canWrite } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { isPersonalView, viewHref } from '@/lib/mail-routes';

/** "Benim postalarım": /inbox, /starred, /sent, /drafts, /archive, /junk, /trash. */
export default async function PersonalView({ params, searchParams }: { params: Promise<{ view: string }>; searchParams: Promise<SearchParams> }) {
  const { view } = await params;
  if (!isPersonalView(view)) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'ownMail')) return can(access, 'ownMailWaiting') ? <AddressNotice address={access.address} canGive={can(access, 'addressWrite')} /> : <NoAccessHere />;
  const scope = { kind: 'personal' } as const;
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
