import { MailShell } from '@/components/shell/MailShell';
import { ForbiddenPage, PilotClosedPage, RejectedSessionPage, UnavailablePage } from '@/components/shell/PageStates';
import { loadAccess, loadPeople } from '@/lib/access-server';
import { loadOwnCounts, loadTeamCounts } from '@/lib/mail-server';
import { accountUrl } from '@/lib/runtime-config';

// Every render reads the session and asks skymail-backend who the caller is.
export const dynamic = 'force-dynamic';

/**
 * The mail shell around every page but the sign-in (ticket 22). Who may see
 * what comes from skymail-backend (GET /v1/me, GET /v1/me/address) through
 * src/lib/access.ts; someone with neither a role nor an address gets the 403
 * page instead of the shell.
 */
export default async function MailLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const outcome = await loadAccess();
  switch (outcome.kind) {
    case 'forbidden':
      return <ForbiddenPage />;
    case 'pilotClosed':
      return <PilotClosedPage />;
    case 'unauthorized':
      return <RejectedSessionPage />;
    case 'unavailable':
      return <UnavailablePage status={outcome.status} />;
    case 'ok': {
      const [people, counts, teamCounts] = await Promise.all([loadPeople(), loadOwnCounts(), loadTeamCounts()]);
      return (
        <MailShell access={outcome.access} user={outcome.user} people={people} counts={counts} teamCounts={teamCounts} accountUrl={accountUrl()}>
          {children}
        </MailShell>
      );
    }
  }
}
