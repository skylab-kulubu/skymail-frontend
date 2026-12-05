'use client';

import { ServerErrorScenePage } from '@skylab-kulubu/skylcn-ui';

/** The shell itself failed (its layout): the 500 scene with a retry, without the shell. */
export default function RootError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ServerErrorScenePage onAction={reset} />;
}
