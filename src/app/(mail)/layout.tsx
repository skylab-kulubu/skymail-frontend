import { MailShell } from '@/components/shell/MailShell';
import { ForbiddenPage, PilotClosedPage, RejectedSessionPage, UnavailablePage } from '@/components/shell/PageStates';
import { loadAccess, loadPeople } from '@/lib/access-server';
import { loadOwnCounts, loadTeamCounts } from '@/lib/mail-server';
import { accountUrl } from '@/lib/runtime-config';
import { loadShell } from '@/lib/shell-apps-server';

// Every render reads the session and asks skymail-backend who the caller is.
export const dynamic = 'force-dynamic';

/**
 * The mail shell around every page but the sign-in (ticket 22). Who may see
 * what comes from skymail-backend (GET /v1/me, GET /v1/me/address) through
 * src/lib/access.ts; someone with neither a role nor an address gets the 403
 * page instead of the shell. The app launcher at the top left and the photo
 * at the top right come from core (GET /v1/users/me/shell, src/lib/shell-apps.ts);
 * without them the shell shows the plain brand and initials.
 */
export default async function MailLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Asked beside the access, not after it: core's answer never fails, at worst it waits SHELL_TIMEOUT_MS.
  const shell = loadShell();
  const outcome = await loadAccess();
  switch (outcome.kind) {
    case 'forbidden':
      // No mail, but the other club apps they may open, one click each.
      return <ForbiddenPage apps={(await shell).apps} />;
    case 'pilotClosed':
      return <PilotClosedPage />;
    case 'unauthorized':
      return <RejectedSessionPage />;
    case 'unavailable':
      return <UnavailablePage status={outcome.status} />;
    case 'ok': {
      const [people, counts, teamCounts, { apps, pictureUrl }] = await Promise.all([loadPeople(), loadOwnCounts(), loadTeamCounts(), shell]);
      return (
        <MailShell
          access={outcome.access}
          user={outcome.user}
          people={people}
          counts={counts}
          teamCounts={teamCounts}
          accountUrl={accountUrl()}
          apps={apps}
          pictureUrl={pictureUrl}
        >
          {children}
        </MailShell>
      );
    }
  }
}
