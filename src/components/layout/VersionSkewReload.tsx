'use client';

import { useEffect } from 'react';
import { recoverFromUnhandledAction } from '@/lib/version-skew';

const reload = () => window.location.reload();

/** Loads a page older than the server again when the server no longer knows an action its button called. */
export function VersionSkewReload() {
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => recoverFromUnhandledAction(event.reason, reload);
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);
  return null;
}
