import { Avatar } from '@skylab-kulubu/skylcn-ui';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { NoAccessHere, PeopleState } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { loadPeople, pageAccess } from '@/lib/access-server';
import { viewHref } from '@/lib/mail-routes';

/** DK's "Kişiler" (GET /v1/people): every active club address; choosing one opens its holder's views, read-only. */
export default async function People() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'people')) return <NoAccessHere />;
  const people = await loadPeople();
  if (people === null || people.length === 0) return <PeopleState failed={people === null} />;
  return (
    <section aria-label="Kişiler" className="flex flex-col">
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {people.map((person) => (
          <li key={person.sub}>
            <Link
              href={viewHref({ kind: 'person', sub: person.sub }, 'inbox')}
              className="flex items-center gap-3 px-3 py-2.5 text-sm text-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar name={person.name} email={person.address} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col">
                {person.name ? <span className="truncate">{person.name}</span> : null}
                <span className={person.name ? 'truncate text-xs text-muted-foreground' : 'truncate'}>{person.address}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
