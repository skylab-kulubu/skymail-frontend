// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/instrumentation.ts dosyasından kopyalanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * Runs once when the server starts. The check lives in its own module so the
 * Edge build never sees Node's process API.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}
