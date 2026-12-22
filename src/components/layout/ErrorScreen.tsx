'use client';

import { ServerErrorScenePage } from '@skylab-kulubu/skylcn-ui';
import { useEffect } from 'react';
import { isVersionSkew, recoverFromVersionSkew } from '@/lib/version-skew';

const reload = () => window.location.reload();

/**
 * The error boundaries' 500 scene; its button reads the page again (`retry`). A page older than
 * the server is loaded again whole instead, by itself once and by the button.
 */
export function ErrorScreen({ error, retry, as }: { error: unknown; retry: () => void; as?: 'div' }) {
  useEffect(() => {
    recoverFromVersionSkew(error, reload);
  }, [error]);
  return <ServerErrorScenePage locale="tr" onAction={isVersionSkew(error) ? reload : retry} as={as} />;
}
