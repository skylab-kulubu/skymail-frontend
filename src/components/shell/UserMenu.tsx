// Bu dosya skylab-kulubu/skynotify-frontend@03abff47522b src/components/layout/UserMenu.tsx dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

'use client';

// The account button at the top right, as in every SKY LAB console (the
// admin panel's UserMenu, by way of SkyNotify): the person, Hesap merkezi
// (when ACCOUNT_URL is set), Tema, Çıkış yap. The photo comes from core
// (src/lib/shell-apps.ts); without one, or when it does not load, initials.

import {
  Avatar,
  avatarTone,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  MenuItem,
  MenuLinkItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  useTheme,
  type ThemePreference,
} from '@skylab-kulubu/skylcn-ui';
import { ChevronDown, LogOut, Palette, UserRound } from 'lucide-react';
import { useRef } from 'react';
import { signOutOfKeycloak } from '@/lib/auth/actions';

const ACCOUNT_BUTTON =
  'group text-foreground hover:bg-accent data-popup-open:bg-accent focus-visible:ring-ring focus-visible:ring-offset-background flex size-9 shrink-0 items-center justify-center rounded-full border border-transparent outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-offset-1 md:w-auto md:justify-start md:gap-2 md:border-border md:bg-muted/40 md:pr-px md:pl-2.5 md:hover:border-border-strong md:data-popup-open:border-border-strong';

const AVATAR_TONES = [
  'border-chart-1/60 bg-chart-1/45',
  'border-chart-2/60 bg-chart-2/45',
  'border-chart-3/60 bg-chart-3/45',
  'border-chart-4/60 bg-chart-4/45',
  'border-chart-5/60 bg-chart-5/45',
  'border-chart-6/60 bg-chart-6/45',
  'border-chart-7/60 bg-chart-7/45',
  'border-chart-8/60 bg-chart-8/45',
];

/** The signed-in person at the top right of every page; `email` is the club address when they have one. */
export function UserMenu({
  name: rawName,
  email,
  accountUrl,
  pictureUrl,
}: {
  name?: string | null;
  email?: string | null;
  /** The account center; the row is left out without one. */
  accountUrl?: string;
  /** The person's photo; skylcn-ui's Avatar falls back to initials without it or when it fails to load. */
  pictureUrl?: string | null;
}) {
  const name = rawName?.trim() || 'Kullanıcı';
  const { theme, setTheme } = useTheme();
  // The sign-out is a Server Action; the menu item submits this form.
  const signOutForm = useRef<HTMLFormElement>(null);
  return (
    <>
      <form ref={signOutForm} action={signOutOfKeycloak} hidden />
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Hesap: ${name}`} title={name} className={ACCOUNT_BUTTON}>
          <span className="hidden max-w-[16ch] truncate text-sm font-medium md:inline">{name}</span>
          <ChevronDown
            aria-hidden
            className="text-muted-foreground hidden size-3.5 shrink-0 transition-transform group-data-popup-open:rotate-180 md:block"
          />
          <Avatar name={name} email={email} src={pictureUrl} size="sm" className={cn('text-2xs size-8', AVATAR_TONES[avatarTone(name, email)])} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-64">
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar name={name} email={email} src={pictureUrl} size="md" />
            <div className="min-w-0">
              <p className="text-foreground-strong truncate text-sm font-medium">{name}</p>
              {email ? <p className="text-subtle-foreground truncate text-[13px]/5">{email}</p> : null}
            </div>
          </div>
          <MenuSeparator />
          {accountUrl ? (
            <MenuLinkItem href={accountUrl} icon={UserRound}>
              Hesap merkezi
            </MenuLinkItem>
          ) : null}
          <MenuSub>
            <MenuSubTrigger icon={Palette}>Tema</MenuSubTrigger>
            <MenuSubContent>
              <MenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as ThemePreference)}>
                <MenuRadioItem value="dark">Koyu</MenuRadioItem>
                <MenuRadioItem value="light">Açık</MenuRadioItem>
                <MenuRadioItem value="system">Sistem</MenuRadioItem>
              </MenuRadioGroup>
            </MenuSubContent>
          </MenuSub>
          <MenuSeparator />
          <MenuItem icon={LogOut} destructive onClick={() => signOutForm.current?.requestSubmit()}>
            Çıkış yap
          </MenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
