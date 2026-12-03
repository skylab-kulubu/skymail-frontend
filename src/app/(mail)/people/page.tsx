import { Avatar, StateCard } from '@skylab-kulubu/skylcn-ui';
import { ChevronRight, CircleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { loadPeople, pageAccess } from '@/lib/access-server';
import { viewHref } from '@/lib/mail-routes';

/** DK's "Kişiler": every active club address; choosing one opens its holder's views, read-only. */
export default async function People() {
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'people')) return <NoAccessHere />;
  const people = await loadPeople();
  if (people === null) return <StateCard icon={CircleAlert} tone="warning" level={2} title="Kişi listesi okunamadı." className="py-16" />;
  if (people.length === 0) return <StateCard icon={Users} level={2} title="Etkin adres yok." className="py-16" />;
  return (
    <section aria-label="Kişiler" className="flex flex-col">
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {people.map((person) => (
          <li key={person.sub}>
            <Link
              href={viewHref({ kind: 'person', sub: person.sub }, 'inbox')}
              className="flex items-center gap-3 px-3 py-2.5 text-sm text-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar email={person.address} size="sm" />
              <span className="min-w-0 flex-1 truncate">{person.address}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
