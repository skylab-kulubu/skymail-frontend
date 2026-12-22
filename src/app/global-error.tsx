'use client';

import { ErrorScreen } from '@/components/layout/ErrorScreen';
import './globals.css';

/** The last error boundary: it replaces the root layout, so it brings its own <html> and <body>. */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="tr">
      <body className="antialiased">
        <ErrorScreen error={error} retry={retry} />
      </body>
    </html>
  );
}
