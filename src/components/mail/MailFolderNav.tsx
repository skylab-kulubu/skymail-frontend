'use client';

import { SidebarItem, SidebarSection } from '@skylab-kulubu/skylcn-ui';
import { BOX_LABEL, BOX_VIEWS, defaultViewHref } from './views';
import type { MailBox, MailView } from './types';

/** Unread messages per view; a view left out or at 0 shows no count. */
export type ViewCounts = Partial<Record<MailView, number>>;

export type MailFolderNavProps = Readonly<{
  /** The boxes this person may open, with their unread counts: YK both, DK the team box only. */
  boxes: Partial<Record<MailBox, ViewCounts>>;
  /** The view on screen. */
  active?: Readonly<{ box: MailBox; view: MailView }>;
  /** Each view's address; the shell (ticket 22) owns the routes. */
  hrefFor?: (box: MailBox, view: MailView) => string;
}>;

/** "99+" past 99, as the menu has room for. */
export function countText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/**
 * The count after a view's name; screen readers hear "(n okunmamış)" with the
 * link's name. On the icon rail skylcn shows a dot and keeps the name.
 */
function UnreadBadge({ count }: { count: number }) {
  return (
    <>
      <span aria-hidden>{countText(count)}</span>
      <span className="sr-only"> ({count} okunmamış)</span>
    </>
  );
}

/**
 * The views of "Benim postalarım" and "info@ / Sahipsiz" as two sidebar
 * sections of skylcn-ui's AppShell (SPEC §6.4), each with its unread count.
 */
export function MailFolderNav({ boxes, active, hrefFor = defaultViewHref }: MailFolderNavProps) {
  const order: MailBox[] = ['personal', 'team'];
  return (
    <>
      {order.map((box) => {
        const counts = boxes[box];
        if (!counts) return null;
        return (
          <SidebarSection key={box} label={BOX_LABEL[box]}>
            {BOX_VIEWS[box].map(({ view, label, icon }) => {
              const unread = counts[view] ?? 0;
              return (
                <SidebarItem
                  key={view}
                  href={hrefFor(box, view)}
                  label={label}
                  icon={icon}
                  active={active?.box === box && active.view === view}
                  badge={unread > 0 ? <UnreadBadge count={unread} /> : undefined}
                />
              );
            })}
          </SidebarSection>
        );
      })}
    </>
  );
}
