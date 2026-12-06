'use client';

import { SidebarBrand } from '@skylab-kulubu/skylcn-ui';
import { useMemo } from 'react';
import { clubConsoles, launcherApps, SELF_APP, type ShellApp } from '@/lib/shell-apps';

/**
 * "SKY LAB / Mail" at the top of the menu. With the apps core says the person
 * may open (src/lib/shell-apps.ts) it is the club's app launcher: ⌃⌄, a row
 * per app, Mail ticked. With Mail alone, or no answer from core, it stays a
 * plain link to the first box, as before.
 */
export function ShellBrand({ apps }: { apps: readonly ShellApp[] }) {
  const consoles = useMemo(() => clubConsoles(launcherApps(apps)), [apps]);
  return <SidebarBrand eyebrow="SKY LAB" name="Mail" href="/" consoles={consoles.length > 1 ? consoles : undefined} current={SELF_APP.id} />;
}
