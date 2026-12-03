import { notFound } from 'next/navigation';
import { AddressNotice, NoAccessHere, ViewPlaceholder } from '@/components/shell/PageStates';
import { viewLabel } from '@/components/mail/views';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { isPersonalView } from '@/lib/mail-routes';

/** "Benim postalarım": /inbox, /starred, /sent, /drafts, /archive, /junk, /trash. */
export default async function PersonalView({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (!isPersonalView(view)) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'ownMail')) return can(access, 'ownMailWaiting') ? <AddressNotice address={access.address} /> : <NoAccessHere />;
  return <ViewPlaceholder title={viewLabel('personal', view) ?? ''} />;
}
