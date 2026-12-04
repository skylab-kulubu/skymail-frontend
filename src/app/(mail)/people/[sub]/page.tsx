import { notFound, redirect } from 'next/navigation';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { decodePathPart, viewHref } from '@/lib/mail-routes';

/** /people/:sub opens that address holder's inbox, for DK only. */
export default async function PersonHome({ params }: { params: Promise<{ sub: string }> }) {
  const sub = decodePathPart((await params).sub);
  if (sub === null) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'people')) return <NoAccessHere />;
  redirect(viewHref({ kind: 'person', sub }, 'inbox'));
}
