'use client';

import { Avatar, Badge, cn } from '@skylab-kulubu/skylcn-ui';
import { ChevronDown, Paperclip } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { AddressChip } from './AddressChip';
import { AttachmentChip, AttachmentPreview } from './AttachmentChip';
import { displayName, formatFullDate, formatListDate } from './format';
import { SafeHtmlFrame } from './SafeHtmlFrame';
import { initiallyExpanded } from './thread-state';
import type { AttachmentInfo, MailAddress, MailMessage } from './types';

/** Messages a long conversation keeps in view at its start and end; the rest fold into one line. */
const KEEP_FIRST = 1;
const KEEP_LAST = 2;

export { initiallyExpanded } from './thread-state';

/**
 * The messages a long conversation shows before the reader asks for all:
 * the first, the last two and any expanded one; `hidden` counts the rest.
 */
export function visibleThread(messages: readonly MailMessage[], expanded: ReadonlySet<string>, showAll: boolean) {
  if (showAll || messages.length <= KEEP_FIRST + KEEP_LAST + 1) return { head: messages, hidden: 0, tail: [] as MailMessage[] };
  const middle = messages.slice(KEEP_FIRST, messages.length - KEEP_LAST);
  const shownMiddle = middle.filter((message) => expanded.has(message.id));
  if (shownMiddle.length > 0) return { head: messages, hidden: 0, tail: [] as MailMessage[] };
  return { head: messages.slice(0, KEEP_FIRST), hidden: middle.length, tail: messages.slice(messages.length - KEEP_LAST) };
}

function AddressLine({ label, addresses }: { label: string; addresses?: readonly MailAddress[] }) {
  if (!addresses || addresses.length === 0) return null;
  return (
    <div className="flex min-w-0 items-start gap-2">
      <dt className="w-10 shrink-0 pt-0.5 text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap gap-1">
        {addresses.map((address) => (
          <AddressChip key={address.address} address={address} />
        ))}
      </dd>
    </div>
  );
}

export type ThreadViewProps = Readonly<{
  messages: readonly MailMessage[];
  /** The body of an expanded message; a SafeHtmlFrame by default. */
  renderBody?: (message: MailMessage) => ReactNode;
  now?: Date;
}>;

/**
 * A conversation (SPEC §6.3), oldest first. The last message and the unread
 * ones open expanded, the others are one line with the sender and the start
 * of the text; a long conversation folds its middle into "n ileti daha". Each
 * header is a button that opens or closes its message.
 */
export function ThreadView({ messages, renderBody, now }: ThreadViewProps) {
  const [expanded, setExpanded] = useState(() => initiallyExpanded(messages));
  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState<AttachmentInfo | null>(null);
  const baseId = useId();
  const { head, hidden, tail } = visibleThread(messages, expanded, showAll);

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const item = (message: MailMessage) => {
    const open = expanded.has(message.id);
    const panelId = `${baseId}-${message.id}`;
    return (
      <li key={message.id}>
        <article aria-label={`${displayName(message.from)}, ${formatFullDate(message.date)}`} className="rounded-lg border border-border bg-card">
          <h3 className="m-0">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => toggle(message.id)}
              className="flex w-full min-w-0 items-start gap-3 rounded-lg px-3 py-2.5 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar name={message.from.name} email={message.from.address} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className={cn('truncate text-sm', message.unread ? 'font-semibold text-foreground-strong' : 'font-medium text-foreground')}>
                    {displayName(message.from)}
                  </span>
                  {open && message.from.name ? <span className="hidden truncate text-xs font-normal text-muted-foreground sm:inline">{message.from.address}</span> : null}
                  {message.hidden ? (
                    <Badge size="sm" title="Kişi çöpü boşaltırken gizledi">
                      Gizlendi
                    </Badge>
                  ) : null}
                </span>
                {!open ? <span className="truncate text-xs font-normal text-muted-foreground">{message.preview}</span> : null}
              </span>
              <span className="flex shrink-0 items-center gap-1.5 pt-0.5 text-xs font-normal text-muted-foreground">
                {message.hasAttachments || (message.attachments && message.attachments.length > 0) ? (
                  <>
                    <Paperclip aria-hidden className="size-3.5" />
                    <span className="sr-only">ekli,</span>
                  </>
                ) : null}
                <time dateTime={message.date} title={formatFullDate(message.date)}>
                  {open ? formatFullDate(message.date) : formatListDate(message.date, now ?? new Date())}
                </time>
                <ChevronDown aria-hidden className={cn('size-4 transition-transform', open && 'rotate-180')} />
              </span>
            </button>
          </h3>
          <div id={panelId} hidden={!open} className="flex flex-col gap-3 px-3 pb-3">
            {open ? (
              <>
                <dl className="flex flex-col gap-1 border-t border-border-subtle pt-2.5">
                  <AddressLine label="Kime" addresses={message.to} />
                  <AddressLine label="Bilgi" addresses={message.cc} />
                  <AddressLine label="Gizli" addresses={message.bcc} />
                </dl>
                {renderBody ? renderBody(message) : <SafeHtmlFrame html={message.html} text={message.text} title={`İleti: ${message.subject}`} />}
                {message.attachments && message.attachments.length > 0 ? (
                  <ul aria-label="Ekler" className="flex flex-wrap gap-2">
                    {message.attachments.map((attachment) => (
                      <li key={attachment.id} className="w-full sm:w-auto">
                        <AttachmentChip attachment={attachment} onPreview={() => setPreview(attachment)} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : null}
          </div>
        </article>
      </li>
    );
  };

  return (
    <>
      <ol aria-label="Konuşma" className="flex flex-col gap-2">
        {head.map(item)}
        {hidden > 0 ? (
          <li>
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="w-full rounded-lg border border-dashed border-border px-3 py-2 text-xs text-secondary-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            >
              {hidden} ileti daha
            </button>
          </li>
        ) : null}
        {tail.map(item)}
      </ol>
      <AttachmentPreview attachment={preview} onOpenChange={(open) => !open && setPreview(null)} />
    </>
  );
}
