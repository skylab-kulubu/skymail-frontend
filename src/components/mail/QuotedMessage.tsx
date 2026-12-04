'use client';

import { Button, cn, Notice, Skeleton } from '@skylab-kulubu/skylcn-ui';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { displayName, formatFullDate } from './format';
import { SafeHtmlFrame } from './SafeHtmlFrame';
import type { MailMessage } from './types';

export type QuotedMessageProps = Readonly<{
  /** This site's path to the message (/api/mail/v1/me/messages/{id}): read when the reader opens it. */
  path: string;
}>;

/**
 * What a reply or a forward answers, under the writing window: folded, read
 * only, in the reading pane's sandboxed frame. It is not in the text: the
 * backend quotes it when the message is sent (Gmail's way).
 */
export function QuotedMessage({ path }: QuotedMessageProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<MailMessage | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');

  const load = async () => {
    setState('loading');
    try {
      const response = await fetch(path, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      setMessage((await response.json()) as MailMessage);
      setState('idle');
    } catch {
      setState('failed');
    }
  };

  const toggle = () => {
    setOpen(!open);
    if (!open && !message && state !== 'loading') void load();
  };

  return (
    <div className="border-t border-border-subtle px-3 py-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-quoted`}
        onClick={toggle}
        className="flex items-center gap-1 rounded-md text-xs text-secondary-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown aria-hidden className={cn('size-4 transition-transform', open && 'rotate-180')} />
        Önceki ileti
      </button>
      <div id={`${id}-quoted`} hidden={!open} className="mt-2 flex max-h-96 flex-col gap-2 overflow-y-auto">
        {open ? (
          message ? (
            <>
              <p className="text-xs text-muted-foreground">
                {displayName(message.from)} · {formatFullDate(message.date)}
              </p>
              <SafeHtmlFrame html={message.html} text={message.text} title={`Önceki ileti: ${message.subject}`} />
            </>
          ) : state === 'failed' ? (
            <Notice
              tone="warning"
              action={
                <Button size="xs" variant="outline" onClick={() => void load()}>
                  Yeniden dene
                </Button>
              }
            >
              Önceki ileti okunamadı.
            </Notice>
          ) : (
            <div role="status">
              <span className="sr-only">Önceki ileti yükleniyor</span>
              <Skeleton className="h-24 w-full" />
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
