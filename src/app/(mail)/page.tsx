import { redirect } from 'next/navigation';
import { pageAccess } from '@/lib/access-server';
import { homePath } from '@/lib/mail-routes';

/** `/` opens the person's first box (src/lib/mail-routes.ts homePath). */
export default async function Home() {
  const access = await pageAccess();
  if (access) redirect(homePath(access));
  return null;
}
