'use client';

import { Notice } from '@skylab-kulubu/skylcn-ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * The browser lost its connection: said once above the page, and the page
 * is read again when it comes back. Nothing is said while online (and on the
 * server, which cannot know).
 */
export function OfflineNotice() {
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const wasOffline = useRef(false);
  useEffect(() => {
    if (online && wasOffline.current) router.refresh();
    wasOffline.current = !online;
  }, [online, router]);
  if (online) return null;
  return (
    <Notice tone="warning" role="status" className="m-3 mb-0">
      Bağlantı yok. Bağlantı gelince sayfa yeniden okunur.
    </Notice>
  );
}
