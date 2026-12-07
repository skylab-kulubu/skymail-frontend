/**
 * SkyMail's addresses (ticket 22) and what each one shows:
 *
 * - `/inbox`, `/starred`, `/sent`, `/drafts`, `/archive`, `/junk`, `/trash`: "Benim postalarım".
 * - `/team/open`, `/team/assigned` and the same views under `/team/`: "info@ / Sahipsiz".
 * - `/people`, `/people/:sub/:view`: DK's "Kişiler", one address holder's views.
 * - `/threads/:id`, `/compose`, `/addresses`, `/settings`, `/audit` (Denetim kaydı).
 *
 * Pure: the shell reads the current place from the path, the pages validate
 * their parameters with it.
 */
import { can, type Access, type MailScope } from '@/lib/access';
import type { MailView } from '@/components/mail/types';
import { BOX_VIEWS } from '@/components/mail/views';

export const PERSONAL_VIEWS: readonly MailView[] = BOX_VIEWS.personal.map(({ view }) => view);
export const TEAM_VIEWS: readonly MailView[] = BOX_VIEWS.team.map(({ view }) => view);

export function isPersonalView(view: string): view is MailView {
  return (PERSONAL_VIEWS as readonly string[]).includes(view);
}

export function isTeamView(view: string): view is MailView {
  return (TEAM_VIEWS as readonly string[]).includes(view);
}

/** The address of `view` in `scope`. */
export function viewHref(scope: MailScope, view: MailView): string {
  switch (scope.kind) {
    case 'personal':
      return `/${view}`;
    case 'team':
      return `/team/${view}`;
    case 'person':
      return `/people/${encodeURIComponent(scope.sub)}/${view}`;
  }
}

export type MailLocation =
  | Readonly<{ page: 'view'; scope: MailScope; view: MailView }>
  | Readonly<{ page: 'people' }>
  | Readonly<{ page: 'thread'; id: string }>
  | Readonly<{ page: 'compose' | 'addresses' | 'settings' | 'audit' | 'home' }>;

/** A path segment decoded; null when it is not valid percent-encoding (`/people/%E0`). */
export function decodePathPart(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}

/**
 * Whether a path is not valid percent-encoding (`/people/%E0`). Next.js's
 * production server answers such a path with a bare 500 before any page
 * runs, so the proxy refuses it first with 400.
 */
export function isMalformedPath(pathname: string): boolean {
  return pathname.split('/').some((part) => decodePathPart(part) === null);
}

/** Where `pathname` is; null for an address SkyMail does not have. */
export function locate(pathname: string): MailLocation | null {
  const parts = pathname.split('/').filter(Boolean);
  const [first, second, third] = parts;
  if (parts.length === 0) return { page: 'home' };
  if (parts.length === 1) {
    if (first === 'people') return { page: 'people' };
    if (first === 'compose' || first === 'addresses' || first === 'settings' || first === 'audit') return { page: first };
    if (isPersonalView(first)) return { page: 'view', scope: { kind: 'personal' }, view: first };
    return null;
  }
  if (first === 'team' && parts.length === 2 && isTeamView(second)) return { page: 'view', scope: { kind: 'team' }, view: second };
  if (first === 'threads' && parts.length === 2) {
    const id = decodePathPart(second);
    return id ? { page: 'thread', id } : null;
  }
  if (first === 'people' && parts.length === 3 && isPersonalView(third)) {
    const sub = decodePathPart(second);
    return sub ? { page: 'view', scope: { kind: 'person', sub }, view: third } : null;
  }
  return null;
}

/** The page someone lands on at `/`: their own inbox, else the team box, else Kişiler. */
export function homePath(access: Access): string {
  if (can(access, 'ownMail')) return viewHref({ kind: 'personal' }, 'inbox');
  if (can(access, 'teamRead')) return viewHref({ kind: 'team' }, 'open');
  if (can(access, 'people')) return '/people';
  // ADMIN with skymail:addresses alone: Adresler is all there is.
  if (can(access, 'addresses')) return '/addresses';
  return viewHref({ kind: 'personal' }, 'inbox');
}

/**
 * Where the top bar's search goes: the view on screen, with `?q=`; from the
 * drafts, which are not searched, the box's first view; from any other page,
 * the person's first view.
 */
export function searchPath(location: MailLocation | null, access: Access): string {
  if (location?.page !== 'view') return homePath(access);
  if (location.view === 'drafts') return viewHref(location.scope, BOX_VIEWS[location.scope.kind === 'team' ? 'team' : 'personal'][0].view);
  return viewHref(location.scope, location.view);
}
