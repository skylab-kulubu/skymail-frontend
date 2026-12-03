// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/components/layout/ThemeSync.tsx dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

'use client';

import { useTheme } from '@skylab-kulubu/skylcn-ui';

/**
 * The inline script sets the theme before the first paint, but when React
 * renders the document itself (after a not-found or an error, for instance)
 * it resets the attributes on <html>. skylcn's useTheme writes the stored
 * choice back when it mounts.
 */
export function ThemeSync() {
  useTheme();
  return null;
}
