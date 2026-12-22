'use client';

import { useEffect } from 'react';
import { recoverFromVersionSkew } from '@/lib/version-skew';

/**
 * A Server Action called from a button (not a form) rejects where no error boundary sees it, and
 * nothing would happen on the page. A page older than the server is loaded again then too; with a
 * dialog open, whose choices a reload drops, the browser asks first, as the writing window has it
 * ask. The question's listener is there from the start, as the writing window's is: Chrome did not
 * ask for one added just before the reload.
 */
export function VersionSkewReload() {
  useEffect(() => {
    let reloading = false;
    const onRejection = (event: PromiseRejectionEvent) => {
      // A missing file is the error boundaries' to answer: one fetched ahead of need breaks nothing.
      if ((event.reason as { name?: unknown } | null | undefined)?.name !== 'UnrecognizedActionError') return;
      recoverFromVersionSkew(event.reason, () => {
        reloading = true;
        window.location.reload();
      });
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (reloading && document.querySelector('[role="dialog"]')) event.preventDefault();
      reloading = false;
    };
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('beforeunload', onLeave);
    };
  }, []);
  return null;
}
