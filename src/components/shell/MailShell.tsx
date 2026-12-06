'use client';

/**
 * SkyMail's frame (ticket 22): skylcn-ui's AppShell with the mail menu on the
 * left, the place and "Salt okur" in the header, and search, "Yeni posta" and
 * the account at the top right. Every choice of what to draw comes from
 * src/lib/access.ts; the app launcher in the brand and the account's photo
 * from core (src/lib/shell-apps.ts).
 */
import {
  AppShell,
  AppShellActions,
  Badge,
  buttonVariants,
  SearchInput,
  SidebarContent,
  SidebarItem,
  SidebarSection,
  cn,
} from '@skylab-kulubu/skylcn-ui';
import { AtSign, Inbox, PenSquare, ScrollText, Settings, UserRound, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { MailFolderNav, type ViewCounts } from '@/components/mail/MailFolderNav';
import { BOX_LABEL, BOX_VIEWS } from '@/components/mail/views';
import type { MailBox, MailView } from '@/components/mail/types';
import { can, type Access } from '@/lib/access';
import type { Person, ShellUser } from '@/lib/access-outcome';
import { locate, searchPath, viewHref, type MailLocation } from '@/lib/mail-routes';
import { NO_SHELL, type ShellApp } from '@/lib/shell-apps';
import { isReadOnlyPlace, locationTitle, personLabel } from './shell-labels';
import { NavigationPending } from './NavigationPending';
import { OfflineNotice } from './OfflineNotice';
import { ShellBrand } from './ShellBrand';
import { UserMenu } from './UserMenu';

type ShellProps = Readonly<{
  access: Access;
  user: ShellUser;
  /** DK's "Kişiler"; null for anyone else. */
  people: readonly Person[] | null;
  /** ACCOUNT_URL, for the account menu's "Hesap merkezi". */
  accountUrl?: string;
  /** Unread conversations per view of the person's own box (GET /v1/me/counts); null when unknown. */
  counts?: ViewCounts | null;
  /** Unread conversations per view of the team box (GET /v1/team/counts); null when unknown. */
  teamCounts?: ViewCounts | null;
  /** The apps core says the person may open (GET /v1/users/me/shell); empty for the plain brand. */
  apps?: readonly ShellApp[];
  /** The person's photo on the media CDN; null for initials. */
  pictureUrl?: string | null;
  children: ReactNode;
}>;

const boxHref = (box: MailBox, view: MailView) => viewHref({ kind: box }, view);

/** DK's views of an address holder: theirs but the drafts, which are their own alone (SPEC §7.3). */
const PERSON_VIEWS = BOX_VIEWS.personal.filter(({ view }) => view !== 'drafts');

function ShellSidebar({
  access,
  people,
  location,
  counts,
  teamCounts,
  apps,
}: {
  access: Access;
  people: readonly Person[] | null;
  location: MailLocation | null;
  counts: ViewCounts | null;
  teamCounts: ViewCounts | null;
  apps: readonly ShellApp[];
}) {
  const scope = location?.page === 'view' ? location.scope : null;
  const active = location?.page === 'view' && scope && scope.kind !== 'person' ? { box: scope.kind, view: location.view } : undefined;
  const person = scope?.kind === 'person' ? scope.sub : null;
  return (
    <>
      <ShellBrand apps={apps} />
      <SidebarContent>
        {can(access, 'ownMail') ? (
          <MailFolderNav boxes={{ personal: counts ?? {} }} active={active} hrefFor={boxHref} />
        ) : can(access, 'ownMailWaiting') ? (
          <SidebarSection label={BOX_LABEL.personal}>
            <SidebarItem href={viewHref({ kind: 'personal' }, 'inbox')} label="Gelen" icon={Inbox} active={active?.box === 'personal'} />
          </SidebarSection>
        ) : null}
        {can(access, 'people') ? (
          <SidebarSection label="Kişiler">
            <SidebarItem href="/people" label="Kişi listesi" icon={Users} active={location?.page === 'people'} />
            {person && location?.page === 'view' ? (
              <SidebarItem href={viewHref({ kind: 'person', sub: person }, 'inbox')} label={personLabel(person, people)} icon={UserRound}>
                {PERSON_VIEWS.map(({ view, label, icon }) => (
                  <SidebarItem
                    key={view}
                    href={viewHref({ kind: 'person', sub: person }, view)}
                    label={label}
                    icon={icon}
                    active={location.view === view}
                  />
                ))}
              </SidebarItem>
            ) : null}
          </SidebarSection>
        ) : null}
        {can(access, 'teamRead') ? <MailFolderNav boxes={{ team: teamCounts ?? {} }} active={active} hrefFor={boxHref} /> : null}
        {can(access, 'addresses') || can(access, 'audit') || can(access, 'settings') ? (
          <SidebarSection>
            {can(access, 'addresses') ? <SidebarItem href="/addresses" label="Adresler" icon={AtSign} active={location?.page === 'addresses'} /> : null}
            {can(access, 'audit') ? <SidebarItem href="/audit" label="Denetim kaydı" icon={ScrollText} active={location?.page === 'audit'} /> : null}
            {can(access, 'settings') ? <SidebarItem href="/settings" label="Ayarlar" icon={Settings} active={location?.page === 'settings'} /> : null}
          </SidebarSection>
        ) : null}
      </SidebarContent>
    </>
  );
}

/** The top bar's search: the view on screen with `?q=` (the list reads it, ticket 23). */
function TopSearch({ target }: { target: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [query, setQuery] = useState(pathname === target ? (params.get('q') ?? '') : '');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const q = query.trim();
    router.push(q ? `${target}?q=${encodeURIComponent(q)}` : target);
  };
  return (
    <form role="search" aria-label="Postalarda ara" onSubmit={submit} className="flex min-w-0">
      <SearchInput value={query} onValueChange={setQuery} compact size="sm" placeholder="Ara" aria-label="Postalarda ara" name="q" />
    </form>
  );
}

function ComposeLink({ iconOnly = false }: { iconOnly?: boolean }) {
  return (
    <Link
      href="/compose"
      aria-label={iconOnly ? 'Yeni posta' : undefined}
      className={cn(buttonVariants({ variant: 'primary', size: iconOnly ? 'icon-sm' : 'sm' }), 'shrink-0')}
    >
      <PenSquare aria-hidden />
      {iconOnly ? null : 'Yeni posta'}
    </Link>
  );
}

export function MailShell({
  access,
  user,
  people,
  accountUrl,
  counts = null,
  teamCounts = null,
  apps = NO_SHELL.apps,
  pictureUrl = null,
  children,
}: ShellProps) {
  const pathname = usePathname() || '/';
  const location = locate(pathname);
  const readOnly = isReadOnlyPlace(location, access);
  const composes = can(access, 'compose');
  // Search is mail's: someone with Adresler alone (ADMIN) has none to search.
  const searches = can(access, 'ownMail') || can(access, 'ownMailWaiting') || can(access, 'teamRead') || can(access, 'people');
  const account = (
    <UserMenu
      name={user.name}
      email={access.address?.state === 'active' ? access.address.address : user.email}
      accountUrl={accountUrl}
      pictureUrl={pictureUrl}
    />
  );

  return (
    <AppShell
      storageKey="skymail.sidebar-collapsed"
      sidebar={<ShellSidebar access={access} people={people} location={location} counts={counts} teamCounts={teamCounts} apps={apps} />}
      header={
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm text-secondary-foreground">{locationTitle(location, people)}</span>
          {readOnly ? <Badge>Salt okur</Badge> : null}
        </span>
      }
    >
      <AppShellActions
        phone={
          <>
            {composes ? <ComposeLink iconOnly /> : null}
            {account}
          </>
        }
      >
        {searches ? <TopSearch key={pathname} target={searchPath(location, access)} /> : null}
        {composes ? <ComposeLink /> : null}
        {account}
      </AppShellActions>
      <NavigationPending />
      <OfflineNotice />
      {children}
    </AppShell>
  );
}
