'use client';

import { Button, Notice, Skeleton } from '@skylab-kulubu/skylcn-ui';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { hasBody } from '@/lib/api/mail';
import { SafeHtmlFrame } from './SafeHtmlFrame';
import type { MailMessage } from './types';

type BodyState = 'loading' | 'failed';

function MessageBody({ message, state, onLoad }: { message: MailMessage; state?: BodyState; onLoad: (id: string) => void }) {
  const loaded = hasBody(message);
  useEffect(() => {
    if (!loaded && state === undefined) onLoad(message.id);
  }, [loaded, state, message.id, onLoad]);
  if (loaded) {
    return (
      <div className="flex flex-col gap-2">
        {message.bodyUnavailable ? <Notice tone="info">İletinin aslı artık okunamıyor; kayıtlı düz metni gösteriliyor.</Notice> : null}
        <SafeHtmlFrame html={message.html} text={message.text} title={`İleti: ${message.subject}`} />
      </div>
    );
  }
  if (state === 'failed') {
    return (
      <Notice
        tone="warning"
        action={
          <Button size="xs" variant="outline" onClick={() => onLoad(message.id)}>
            Yeniden dene
          </Button>
        }
      >
        İleti okunamadı.
      </Notice>
    );
  }
  return (
    <div role="status">
      <span className="sr-only">İleti yükleniyor</span>
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

/**
 * A conversation's bodies: the server reads the expanded messages' ahead;
 * any other is read when the reader opens it, from this site's file route
 * (`messagesPath`, such as /api/mail/v1/me/messages). A GET: opening marks
 * nothing read.
 */
export function useMessageBodies(serverMessages: readonly MailMessage[] | null, messagesPath: string) {
  const [bodies, setBodies] = useState<Map<string, MailMessage>>(new Map());
  const [states, setStates] = useState<Map<string, BodyState>>(new Map());

  const load = useCallback(
    async (id: string) => {
      setStates((current) => new Map(current).set(id, 'loading'));
      try {
        const response = await fetch(`${messagesPath}/${id}`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        const message = (await response.json()) as MailMessage;
        setBodies((current) => new Map(current).set(id, message));
        setStates((current) => {
          const next = new Map(current);
          next.delete(id);
          return next;
        });
      } catch {
        setStates((current) => new Map(current).set(id, 'failed'));
      }
    },
    [messagesPath],
  );

  // The server's messages, with the bodies read here since; the server's state of each wins.
  const messages = useMemo(
    () =>
      serverMessages?.map((message) => {
        if (hasBody(message)) return message;
        const body = bodies.get(message.id);
        return body ? { ...body, unread: message.unread, hidden: message.hidden } : message;
      }) ?? null,
    [serverMessages, bodies],
  );

  const renderBody = useCallback((message: MailMessage): ReactNode => <MessageBody message={message} state={states.get(message.id)} onLoad={load} />, [states, load]);

  return { messages, renderBody };
}
