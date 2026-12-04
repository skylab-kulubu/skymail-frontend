'use client';

import { Badge, Checkbox, cn } from '@skylab-kulubu/skylcn-ui';
import { Paperclip, Star } from 'lucide-react';
import Link from 'next/link';
import { displayName, formatFullDate, formatListDate } from './format';
import { TEAM_HINT_LABEL } from './views';
import type { MessageSummary } from './types';

export type MessageRowProps = Readonly<{
  message: MessageSummary;
  /** The sent and drafts views name the recipients instead of the sender. */
  showRecipients?: boolean;
  /** The message open in the reading pane. */
  current?: boolean;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  onStarredChange?: (starred: boolean) => void;
  /** A link to the message; `onOpen` runs instead when given. */
  href?: string;
  onOpen?: () => void;
  /** Moments are said from this one (tests); the browser's clock otherwise. */
  now?: Date;
  /** The row's link or button, for the list to move focus with j/k. */
  openRef?: (element: HTMLElement | null) => void;
}>;

/** Who the row names: the sender, or "Kime: …" in the sent and drafts views. */
export function rowPerson(message: MessageSummary, showRecipients: boolean): string {
  if (showRecipients) {
    const to = message.to ?? [];
    return to.length > 0 ? `Kime: ${to.map(displayName).join(', ')}` : 'Alıcı yok';
  }
  return displayName(message.from);
}

/**
 * One message in a list (SPEC §6.4): selection box, star, sender, subject,
 * preview, attachment mark and date; unread rows are bold with a dot. The
 * text is one link (or button), so the row reads as one item; the box and the
 * star stay separate controls beside it. The team box adds the hint and whom
 * it was assigned to. The row is one line where the list is wide and folds
 * into three where it is narrow, on a phone or beside the reading pane (a
 * container query on the list).
 */
export function MessageRow({
  message,
  showRecipients = false,
  current = false,
  selected = false,
  onSelectedChange,
  onStarredChange,
  href,
  onOpen,
  now,
  openRef,
}: MessageRowProps) {
  const person = rowPerson(message, showRecipients);
  const date = formatListDate(message.date, now ?? new Date());
  const subject = message.subject.trim() || '(Konu yok)';
  const openClass =
    'grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 rounded-md py-2.5 pr-2 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring @2xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto] @2xl:items-center';

  const content = (
    <>
      <span className={cn('col-start-1 row-start-1 flex min-w-0 items-center gap-1.5 text-sm', message.unread ? 'font-semibold text-foreground-strong' : 'text-secondary-foreground')}>
        {message.unread ? (
          <>
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-skylab-400" />
            <span className="sr-only">Okunmadı, </span>
          </>
        ) : null}
        {message.draft ? <span className="shrink-0 text-destructive">Taslak</span> : null}
        <span className="truncate">{person}</span>
        {message.threadCount && message.threadCount > 1 ? (
          <span className="shrink-0 text-xs font-normal text-muted-foreground">
            <span aria-hidden>{message.threadCount}</span>
            <span className="sr-only">, {message.threadCount} ileti</span>
          </span>
        ) : null}
      </span>
      <span className="col-span-2 row-start-2 flex min-w-0 flex-col gap-0.5 @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1 @2xl:flex-row @2xl:items-center @2xl:gap-2">
        <span className={cn('truncate text-sm @2xl:max-w-[60%] @2xl:shrink-0', message.unread ? 'font-semibold text-foreground-strong' : 'text-foreground')}>{subject}</span>
        <span className="truncate text-sm text-muted-foreground">
          <span className="sr-only">, </span>
          {message.preview}
        </span>
      </span>
      <span className="col-start-2 row-start-1 flex items-center gap-2 justify-self-end text-xs whitespace-nowrap text-muted-foreground @2xl:col-start-3">
        {message.hasAttachments ? (
          <>
            <Paperclip aria-hidden className="size-3.5" />
            <span className="sr-only">, ekli</span>
          </>
        ) : null}
        <span className="sr-only">, </span>
        <time dateTime={message.date} title={formatFullDate(message.date)} className={cn(message.unread && 'font-semibold text-foreground')}>
          {date}
        </time>
      </span>
    </>
  );

  return (
    <li
      data-slot="message-row"
      data-unread={message.unread ? '' : undefined}
      className={cn(
        'group/row relative flex items-start gap-1 border-b border-border-subtle pl-2 transition-colors @2xl:items-center',
        current ? 'bg-row-highlight' : selected ? 'bg-accent' : 'hover:bg-accent/60',
      )}
    >
      <span className="flex shrink-0 items-center gap-0.5 pt-2 @2xl:pt-0">
        {onSelectedChange ? (
          <span className="grid size-8 place-content-center pointer-coarse:size-10">
            <Checkbox checked={selected} onCheckedChange={(checked) => onSelectedChange(checked === true)} aria-label={`Seç: ${subject}`} />
          </span>
        ) : null}
        {onStarredChange ? (
          <button
            type="button"
            aria-pressed={message.starred}
            aria-label={`Yıldız: ${subject}`}
            onClick={() => onStarredChange(!message.starred)}
            className={cn(
              'grid size-8 place-content-center rounded-md outline-hidden focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-10',
              message.starred ? 'text-warning' : 'text-subtle-foreground hover:text-secondary-foreground',
            )}
          >
            <Star aria-hidden className="size-4" fill={message.starred ? 'currentColor' : 'none'} />
          </button>
        ) : message.starred ? (
          <span className="grid size-8 place-content-center text-warning">
            <Star aria-hidden className="size-4" fill="currentColor" />
            <span className="sr-only">Yıldızlı</span>
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        {onOpen || !href ? (
          <button type="button" ref={openRef} onClick={onOpen} aria-current={current ? 'true' : undefined} className={openClass}>
            {content}
          </button>
        ) : (
          <Link href={href} ref={openRef} aria-current={current ? 'true' : undefined} className={openClass}>
            {content}
          </Link>
        )}
        {message.hint || (message.assignedTo && message.assignedTo.length > 0) ? (
          <span className="-mt-1 flex flex-wrap gap-1 pb-2.5">
            {message.hint ? <Badge tone="info">{TEAM_HINT_LABEL[message.hint]}</Badge> : null}
            {message.assignedTo && message.assignedTo.length > 0 ? <Badge tone="brand">Atanan: {message.assignedTo.join(', ')}</Badge> : null}
          </span>
        ) : null}
      </span>
    </li>
  );
}
