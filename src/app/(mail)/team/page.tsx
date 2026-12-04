import { redirect } from 'next/navigation';
import { viewHref } from '@/lib/mail-routes';

export default function TeamHome() {
  redirect(viewHref({ kind: 'team' }, 'open'));
}
