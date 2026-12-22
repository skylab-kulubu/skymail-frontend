'use client';

import { ErrorScreen } from '@/components/layout/ErrorScreen';

/** A page that failed on the server, inside the shell: the 500 scene; its button reads the page again (retry, not reset: reset alone draws the same failed server answer). */
export default function MailError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorScreen error={error} retry={retry} as="div" />;
}
