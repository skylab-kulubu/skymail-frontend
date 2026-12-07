'use client';

/**
 * What the shell and its pages show when there is nothing to list yet, when
 * the person may not open a page, and when SkyMail cannot let them in at all.
 * A client module: the server pages pass it plain props, never an icon
 * (a component cannot cross from a Server Component into StateCard).
 */
import { AppShellFill, Button, buttonVariants, cn, ErrorScenePage, Notice, StateCard } from '@skylab-kulubu/skylcn-ui';
import { CircleAlert, Lock, LogOut, Mail, MailX, Plus, UserX, Users } from 'lucide-react';
import Link from 'next/link';
import { AuthScreen } from '@/components/auth/AuthScreen';
import type { OwnAddress } from '@/lib/access';
import { signOutOfKeycloak } from '@/lib/auth/actions';
import type { ShellApp } from '@/lib/shell-apps';
import { OtherApps } from './OtherApps';

function Centered({ children }: { children: React.ReactNode }) {
  return <AppShellFill className="items-center justify-center">{children}</AppShellFill>;
}

/**
 * "Benim postalarım" for someone whose address is missing or not active yet
 * (SPEC §4). Whoever gives addresses (YK) is led to Adresler, where they may
 * give one to themselves too.
 */
export function AddressNotice({ address, canGive = false }: { address: OwnAddress | null; canGive?: boolean }) {
  const pending = address?.state === 'pending';
  return (
    <Centered>
      <StateCard
        icon={MailX}
        level={2}
        title={pending ? 'Adresin henüz etkin değil.' : 'Adresin henüz atanmadı.'}
        description={pending ? address.address : undefined}
      >
        {!pending && canGive ? (
          <div className="flex justify-center">
            <Link href="/addresses" className={cn(buttonVariants({ variant: 'primary', size: 'sm' }))}>
              <Plus aria-hidden /> Adres ver
            </Link>
          </div>
        ) : null}
      </StateCard>
    </Centered>
  );
}

/** DK's Kişiler when skymail-backend's list could not be read, or has nobody. */
export function PeopleState({ failed }: { failed: boolean }) {
  return failed ? (
    <StateCard icon={CircleAlert} tone="warning" level={2} title="Kişi listesi okunamadı." className="py-16" />
  ) : (
    <StateCard icon={Users} level={2} title="Etkin adres yok." className="py-16" />
  );
}

/** DK opened someone SkyMail never gave an address to. */
export function PersonMissing() {
  return (
    <Centered>
      <StateCard icon={UserX} tone="warning" level={2} title="Kişi bulunamadı." />
    </Centered>
  );
}

/** DK opened an address holder's drafts by their address: personal drafts are theirs alone (SPEC §7.3). */
export function PersonDraftsHidden() {
  return (
    <Centered>
      <StateCard icon={Lock} level={2} title="Kişisel taslaklar yalnız sahibine görünür." />
    </Centered>
  );
}

/** A page the person may not open, reached by its address. */
export function NoAccessHere() {
  return (
    <Centered>
      <StateCard icon={Lock} tone="warning" level={2} title="Bu sayfayı açma yetkin yok." />
    </Centered>
  );
}

function SignOutButton() {
  return (
    <form action={signOutOfKeycloak}>
      <Button type="submit" variant="outline">
        <LogOut aria-hidden size={16} /> Çıkış yap
      </Button>
    </form>
  );
}

/**
 * Neither a SkyMail role nor a club address: the 403 page, with the other club
 * apps the person may open (core's GET /v1/users/me/shell). Without any, or
 * without an answer from core, the page alone.
 */
export function ForbiddenPage({ apps = [] }: { apps?: readonly ShellApp[] }) {
  return (
    <ErrorScenePage kind="forbidden" variant="B" title="SkyMail'e erişimin yok" description="Kulüp adresi ya da SkyMail yetkisi olmayan hesap giremez.">
      <SignOutButton />
      <OtherApps apps={apps} />
    </ErrorScenePage>
  );
}

/** SkyMail is open to its pilot users only (403 pilot.closed): not a missing role or address. */
export function PilotClosedPage() {
  return (
    <ErrorScenePage kind="forbidden" variant="C" title="SkyMail şu an deneme kullanımında" description="Açılınca giriş yapabileceksin.">
      <SignOutButton />
    </ErrorScenePage>
  );
}

/** skymail-backend does not answer. */
export function UnavailablePage({ status }: { status: number }) {
  return <ErrorScenePage kind="unavailable" status={status} variant={status === 504 ? 'B' : 'A'} href="/" />;
}

/** skymail-backend refused the session's token. */
export function RejectedSessionPage() {
  return (
    <AuthScreen Icon={Mail} tone="warning" title="SkyMail" actions={<SignOutButton />}>
      <Notice tone="warning" role="alert">
        Oturumun SkyMail tarafından kabul edilmedi. Çıkış yapıp yeniden gir.
      </Notice>
    </AuthScreen>
  );
}
