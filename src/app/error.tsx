'use client';

import { ErrorScreen } from '@/components/layout/ErrorScreen';

/** The shell itself failed (its layout): the 500 scene with a retry, without the shell. */
export default function RootError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorScreen error={error} retry={retry} />;
}
