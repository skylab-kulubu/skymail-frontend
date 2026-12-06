'use client';

import { clubConsoles, SELF_APP, type ShellApp } from '@/lib/shell-apps';

/**
 * The club apps the person may open but SkyMail (core's list, src/lib/shell-apps.ts),
 * one click each, as SkyNotify's 403 lists its "Diğer konsollar". Nothing
 * when there is none (or core did not answer).
 */
export function OtherApps({ apps }: { apps: readonly ShellApp[] }) {
  const others = apps.filter((app) => app.id !== SELF_APP.id);
  if (others.length === 0) return null;
  return (
    <nav aria-label="Diğer uygulamalar" className="border-border-subtle mt-2 basis-full border-t pt-4 text-left">
      <p className="text-3xs tracking-label text-subtle-foreground mb-2 uppercase">Diğer uygulamalar</p>
      <ul className="flex flex-col gap-1">
        {clubConsoles(others).map(({ id, label, href, icon: Icon }) => (
          <li key={id}>
            <a
              href={href}
              className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring flex min-h-9 items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors outline-hidden focus-visible:ring-2"
            >
              {Icon ? (
                <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              ) : (
                <span aria-hidden className="text-2xs grid size-4 shrink-0 place-items-center font-semibold">
                  {label.slice(0, 1)}
                </span>
              )}
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
