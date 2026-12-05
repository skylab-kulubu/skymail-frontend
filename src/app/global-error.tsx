'use client';

import { ServerErrorScenePage } from '@skylab-kulubu/skylcn-ui';
import './globals.css';

/** The last error boundary: it replaces the root layout, so it brings its own <html> and <body>. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="tr">
      <body className="antialiased">
        <ServerErrorScenePage locale="tr" onAction={reset} />
      </body>
    </html>
  );
}
