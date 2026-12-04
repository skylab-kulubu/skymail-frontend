'use client';

import { Button, cn } from '@skylab-kulubu/skylcn-ui';
import { ImageOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAIL_FILE_PREFIX, REMOTE_IMAGE_PATH } from '@/lib/api/mail';
import {
  countRemoteImages,
  FRAME_SANDBOX,
  frameDocument,
  REMOTE_IMAGE_ATTRIBUTE,
  REMOTE_IMAGE_CONCURRENCY,
  REMOTE_IMAGE_PREFIX,
  startInTurn,
} from './frame-document';

export type SafeHtmlFrameProps = Readonly<{
  /** The body, filtered by the server's allow-list (SPEC §6.4), its paths this site's. */
  html?: string;
  /** A plain-text body, when the message has no HTML. */
  text?: string;
  /** Names the frame for screen readers, such as the message's subject. */
  title: string;
  /** Remote images show from the start, as for a sender the reader trusts. */
  defaultAllowRemoteImages?: boolean;
  /** Told when the reader asks for the remote images. */
  onAllowRemoteImages?: () => void;
  className?: string;
}>;

/** Whether `source` is exactly a remote-image path of this site's file route. */
function isRemoteImageSource(source: string | null): source is string {
  return Boolean(source?.startsWith(REMOTE_IMAGE_PREFIX)) && REMOTE_IMAGE_PATH.test(source!.slice(MAIL_FILE_PREFIX.length));
}

/**
 * Gives each held-back image of `document` its source, at most
 * REMOTE_IMAGE_CONCURRENCY at a time; only a path of this site's file route.
 */
function loadRemoteImages(document: Document) {
  const images = [...document.querySelectorAll<HTMLImageElement>(`img[${REMOTE_IMAGE_ATTRIBUTE}]`)].filter((image) =>
    isRemoteImageSource(image.getAttribute(REMOTE_IMAGE_ATTRIBUTE)),
  );
  startInTurn(images, REMOTE_IMAGE_CONCURRENCY, (image, done) => {
    image.addEventListener('load', done, { once: true });
    image.addEventListener('error', done, { once: true });
    const source = image.getAttribute(REMOTE_IMAGE_ATTRIBUTE)!;
    image.removeAttribute(REMOTE_IMAGE_ATTRIBUTE);
    image.src = source;
  });
}

/**
 * A message body in a sandboxed frame (SPEC §6.4, §6.6): no script runs,
 * links open in a new tab, and remote images stay off until the reader asks;
 * a bar says how many are held back. They then load through the backend's
 * proxy, a few at a time. The frame grows to the body's height, so the
 * reading pane scrolls as one page. The body is drawn on white whatever the
 * theme, as senders design it.
 */
export function SafeHtmlFrame({ html, text, title, defaultAllowRemoteImages = false, onAllowRemoteImages, className }: SafeHtmlFrameProps) {
  const [allowRemote, setAllowRemote] = useState(defaultAllowRemoteImages);
  const [height, setHeight] = useState(120);
  const frame = useRef<HTMLIFrameElement>(null);
  const remoteImages = useMemo(() => (html ? countRemoteImages(html) : 0), [html]);
  const srcDoc = useMemo(() => frameDocument({ html, text }), [html, text]);

  const measure = useCallback(() => {
    const document = frame.current?.contentDocument;
    if (!document?.documentElement) return;
    setHeight(Math.max(48, document.documentElement.scrollHeight));
  }, []);

  const observer = useRef<ResizeObserver | null>(null);
  const onLoad = useCallback(() => {
    measure();
    observer.current?.disconnect();
    const body = frame.current?.contentDocument?.body;
    if (body && typeof ResizeObserver !== 'undefined') {
      observer.current = new ResizeObserver(measure);
      observer.current.observe(body);
    }
  }, [measure]);

  // A frame that loaded before React was listening (a server-rendered page) is measured once mounted.
  useEffect(() => {
    if (frame.current?.contentDocument?.readyState === 'complete') onLoad();
    return () => observer.current?.disconnect();
  }, [onLoad]);

  // Once allowed, the held-back images load, and again whenever the frame loads its document anew.
  useEffect(() => {
    if (!allowRemote || remoteImages === 0) return;
    const element = frame.current;
    const run = () => {
      const document = element?.contentDocument;
      if (document?.readyState === 'complete') loadRemoteImages(document);
    };
    run();
    element?.addEventListener('load', run);
    return () => element?.removeEventListener('load', run);
  }, [allowRemote, remoteImages, srcDoc]);

  return (
    <div data-slot="safe-html-frame" className={cn('flex flex-col gap-2', className)}>
      {remoteImages > 0 && !allowRemote ? (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-border bg-muted px-3 py-2 text-xs text-secondary-foreground">
          <ImageOff aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">Uzak görseller gösterilmiyor ({remoteImages}).</span>
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setAllowRemote(true);
              onAllowRemoteImages?.();
            }}
          >
            Görselleri göster
          </Button>
        </div>
      ) : null}
      <iframe
        ref={frame}
        title={title}
        sandbox={FRAME_SANDBOX}
        srcDoc={srcDoc}
        referrerPolicy="no-referrer"
        onLoad={onLoad}
        style={{ height }}
        className="w-full rounded-md border border-border bg-white"
      />
    </div>
  );
}
