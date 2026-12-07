import { Avatar } from '@skylab-kulubu/skylcn-ui';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { NoAccessHere, PeopleState } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { loadPeople, pageAccess, type Person } from '@/lib/access-server';
import { dayText } from '@/lib/address-admin';
import { viewHref } from '@/lib/mail-routes';

/**
 * DK's "Kişiler" (GET /v1/people?include=former): every active club address,
 * then the people who had one and have none now; choosing one opens their
 * views, read-only, with the mail of the time the address was theirs.
 */
export default async function People() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'people')) return <NoAccessHere />;
  const people = await loadPeople();
  if (people === null || people.length === 0) return <PeopleState failed={people === null} />;
  const active = people.filter((person) => !person.former);
  const former = people.filter((person) => person.former);
  return (
    <div className="flex flex-col gap-6">
      {active.length > 0 ? <PeopleList label="Kişiler" people={active} /> : null}
      {former.length > 0 ? <PeopleList label="Önceki adres sahipleri" heading people={former} /> : null}
    </div>
  );
}

function PeopleList({ label, heading = false, people }: { label: string; heading?: boolean; people: readonly Person[] }) {
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      {heading ? <h2 className="px-1 text-sm font-medium text-muted-foreground">{label}</h2> : null}
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {people.map((person) => {
          const until = person.former ? dayText(person.until) : null;
          return (
            <li key={person.sub}>
              <Link
                href={viewHref({ kind: 'person', sub: person.sub }, 'inbox')}
                className="flex items-center gap-3 px-3 py-2.5 text-sm text-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Avatar name={person.name} email={person.address} size="sm" />
                <span className="flex min-w-0 flex-1 flex-col">
                  {person.name ? <span className="truncate">{person.name}</span> : null}
                  <span className={person.name ? 'truncate text-xs text-muted-foreground' : 'truncate'}>{person.address}</span>
                  {/* On a phone under the address, so the address keeps its width. */}
                  {until ? <span className="text-xs text-muted-foreground sm:hidden">{until} tarihine kadar</span> : null}
                </span>
                {until ? <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{until} tarihine kadar</span> : null}
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
