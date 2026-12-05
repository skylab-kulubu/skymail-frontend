'use client';

import { ServerErrorScenePage } from '@skylab-kulubu/skylcn-ui';

/** A page that failed on the server, inside the shell: the 500 scene with a retry. */
export default function MailError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ServerErrorScenePage onAction={reset} as="div" />;
}
