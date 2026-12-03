import { redirect } from 'next/navigation';
import { viewHref } from '@/lib/mail-routes';

export default async function PersonHome({ params }: { params: Promise<{ sub: string }> }) {
  const { sub } = await params;
  redirect(viewHref({ kind: 'person', sub: decodeURIComponent(sub) }, 'inbox'));
}
