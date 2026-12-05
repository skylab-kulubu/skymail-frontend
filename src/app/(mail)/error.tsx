'use client';

import { ServerErrorScenePage } from '@skylab-kulubu/skylcn-ui';

/** A page that failed on the server, inside the shell: the 500 scene; its button reads the page again (retry, not reset: reset alone draws the same failed server answer). */
export default function MailError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ServerErrorScenePage onAction={retry} as="div" />;
}
