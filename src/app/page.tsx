import { redirect } from 'next/navigation';
import { LogOut, Mail } from 'lucide-react';
import { Badge, Button, Notice } from '@skylab-kulubu/skylcn-ui';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { callBackend, type Me } from '@/lib/api/backend';
import { signOutOfKeycloak } from '@/lib/auth/actions';
import { sessionToken } from '@/lib/auth/server-token';
import { roleLabels } from '@/lib/roles';
import { backendUrl } from '@/lib/runtime-config';

export const dynamic = 'force-dynamic';

/**
 * The skeleton's home: who skymail-backend says the signed-in person is. The
 * call goes from this server with the session's token (BFF); the mail shell
 * replaces this page (ticket 22).
 */
export default async function Home() {
  const token = await sessionToken();
  if (!token || token.error) redirect('/login?error=SessionExpired');
  const me = await callBackend<Me>(backendUrl(), '/v1/me', token.accessToken);
  const signOut = (
    <form action={signOutOfKeycloak} className="w-full">
      <Button type="submit" variant="outline" size="lg" className="w-full">
        <LogOut aria-hidden size={16} /> Çıkış yap
      </Button>
    </form>
  );

  if (!me.ok) {
    const text =
      me.failure === 'forbidden'
        ? 'SkyMail\'e erişimin yok.'
        : me.failure === 'unauthorized'
          ? 'Oturumun SkyMail tarafından kabul edilmedi. Çıkış yapıp yeniden gir.'
          : 'SkyMail şu anda yanıt vermiyor.';
    return (
      <AuthScreen Icon={Mail} tone="warning" title="SkyMail" actions={signOut}>
        <Notice tone="warning" role="alert">
          {text}
        </Notice>
      </AuthScreen>
    );
  }

  const labels = roleLabels(me.data.roles);
  return (
    <AuthScreen Icon={Mail} title="SkyMail" description={me.data.name ?? token.user?.name ?? undefined} actions={signOut}>
      <ul aria-label="Erişim" className="flex flex-wrap justify-center gap-2">
        {labels.map((label) => (
          <li key={label}>
            <Badge>{label}</Badge>
          </li>
        ))}
      </ul>
    </AuthScreen>
  );
}
