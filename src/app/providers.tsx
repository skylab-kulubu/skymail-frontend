// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/app/providers.tsx dosyasından kopyalanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

'use client';

import { SkylcnProvider, TooltipProvider } from '@skylab-kulubu/skylcn-ui';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** skylcn-ui's labels in Turkish, next/link for its internal links, one tooltip delay for the page. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <SkylcnProvider locale="tr" linkComponent={Link}>
      <TooltipProvider>{children}</TooltipProvider>
    </SkylcnProvider>
  );
}
