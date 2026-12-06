'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/** How long the bar stays at most when the address never changes. */
const PENDING_MAX_MS = 8_000;

/** A click that leaves for another page of this site, as Next's Link follows it. */
function leavesForPage(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const anchor = (event.target as Element | null)?.closest?.('a[href]');
  if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download')) return false;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return false;
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

/**
 * While a page of the shell is read after a menu or link click: a thin bar
 * at the top, gone when the new page is there. A loading.tsx would do the
 * same but stream the page, and a missing address would then answer 200
 * instead of 404.
 */
export function NavigationPending() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (leavesForPage(event)) setPending(true);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  // The new page is on screen.
  useEffect(() => setPending(false), [pathname, search]);
  // A link the server sends back to the same address (/ redirects to the box on screen) changes nothing: the bar goes anyway.
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(false), PENDING_MAX_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  if (!pending) return null;
  return (
    <div role="progressbar" aria-label="Sayfa yükleniyor" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-primary/20">
      <div className="h-full w-1/3 animate-pulse bg-primary" />
    </div>
  );
}
