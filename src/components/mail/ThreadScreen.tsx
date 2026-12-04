'use client';

import { AppShellFill, buttonVariants, cn } from '@skylab-kulubu/skylcn-ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMessageBodies } from './MessageBodies';
import { ReadingPane } from './ReadingPane';
import type { MailMessage } from './types';

export type ThreadScreenProps = Readonly<{
  messages: readonly MailMessage[];
  /** Whether the conversation's answer says it is read-only ("Salt okur"). */
  readOnly: boolean;
  messagesPath: string;
  /** The same conversation in the person's own views, where it can be filed; left out when there is none. */
  boxHref?: string;
}>;

/**
 * One conversation on a page of its own (/threads/:id). The address names no
 * box, so what may be done comes from the backend's answer alone: until it
 * says the reader may write, no write control is drawn (ticket 22's review).
 */
export function ThreadScreen({ messages: serverMessages, readOnly, messagesPath, boxHref }: ThreadScreenProps) {
  const router = useRouter();
  const { messages, renderBody } = useMessageBodies(serverMessages, messagesPath);
  return (
    <AppShellFill className="gap-0 overflow-hidden rounded-lg border border-border bg-card">
      {boxHref ? (
        <div className="flex justify-end border-b border-border px-3 py-2">
          <Link href={boxHref} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
            Postalarımda aç
          </Link>
        </div>
      ) : null}
      <ReadingPane
        messages={messages}
        state={{ box: 'personal', starred: false, readOnly: true }}
        readOnlyBadge={readOnly}
        onAction={() => undefined}
        onBack={() => router.back()}
        renderBody={renderBody}
      />
    </AppShellFill>
  );
}
