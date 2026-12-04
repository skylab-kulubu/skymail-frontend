'use client';

import { BulkBar, Button, Checkbox, StateCard } from '@skylab-kulubu/skylcn-ui';
import { Archive, ArchiveRestore, MailCheck, Star, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { MessageRow } from './MessageRow';
import type { MessageSummary } from './types';

/** What may be done to several messages at once (SPEC §12: archive, read, trash; ticket 23: star). */
export type BulkAction = 'archive' | 'unarchive' | 'markRead' | 'star' | 'trash' | 'restore';

const BULK_LABELS: Record<BulkAction, { label: string; icon: LucideIcon }> = {
  archive: { label: 'Arşivle', icon: Archive },
  unarchive: { label: 'Gelen kutusuna taşı', icon: ArchiveRestore },
  markRead: { label: 'Okundu yap', icon: MailCheck },
  star: { label: 'Yıldızla', icon: Star },
  trash: { label: 'Çöpe at', icon: Trash2 },
  restore: { label: 'Çöpten çıkar', icon: Undo2 },
};

/** The bulk bar's actions unless a view gives its own. */
export const DEFAULT_BULK_ACTIONS: readonly BulkAction[] = ['archive', 'markRead', 'trash'];

export type MessageListProps = Readonly<{
  /** The view's name, the list's accessible name. */
  label: string;
  messages: readonly MessageSummary[];
  /** The message open in the reading pane. */
  currentId?: string | null;
  /** Moves focus to the current row whenever it changes, as j/k ask. */
  followCurrent?: boolean;
  onOpen: (id: string) => void;
  selectedIds?: ReadonlySet<string>;
  onSelectedChange?: (ids: Set<string>) => void;
  onStarredChange?: (id: string, starred: boolean) => void;
  onBulkAction?: (action: BulkAction, ids: string[]) => void;
  /** The bulk bar's actions, in order; DEFAULT_BULK_ACTIONS when left out. */
  bulkActions?: readonly BulkAction[];
  showRecipients?: boolean;
  /** Above the rows, beside the select-all box: search, filters. */
  toolbar?: ReactNode;
  /** Under the toolbar, over the rows: the filters that are on. */
  belowToolbar?: ReactNode;
  emptyTitle?: string;
  emptyIcon?: LucideIcon;
  now?: Date;
}>;

/** The state of the select-all box for `selected` of `total`. */
export function selectAllState(selected: number, total: number): { checked: boolean; indeterminate: boolean } {
  return { checked: total > 0 && selected === total, indeterminate: selected > 0 && selected < total };
}

/**
 * A view's messages: the select-all box and a toolbar over the rows, the
 * bulk bar while anything is chosen, a quiet line when the view is empty.
 */
export function MessageList({
  label,
  messages,
  currentId = null,
  followCurrent = false,
  onOpen,
  selectedIds,
  onSelectedChange,
  onStarredChange,
  onBulkAction,
  bulkActions = DEFAULT_BULK_ACTIONS,
  showRecipients = false,
  toolbar,
  belowToolbar,
  emptyTitle = 'Burada ileti yok',
  emptyIcon,
  now,
}: MessageListProps) {
  const rows = useRef(new Map<string, HTMLElement>());
  const selected = selectedIds ?? new Set<string>();
  const { checked, indeterminate } = selectAllState(messages.filter((message) => selected.has(message.id)).length, messages.length);

  useEffect(() => {
    if (!followCurrent || !currentId) return;
    const row = rows.current.get(currentId);
    row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
  }, [currentId, followCurrent]);

  const choose = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    onSelectedChange?.(next);
  };

  return (
    <section aria-label={label} className="flex min-h-0 flex-col">
      <div className="flex min-h-12 items-center gap-2 border-b border-border px-2 py-1.5">
        {onSelectedChange ? (
          <span className="grid size-8 shrink-0 place-content-center pointer-coarse:size-10">
            <Checkbox
              checked={checked}
              indeterminate={indeterminate}
              disabled={messages.length === 0}
              onCheckedChange={(on) => onSelectedChange(on ? new Set(messages.map((message) => message.id)) : new Set())}
              aria-label="Tümünü seç"
            />
          </span>
        ) : null}
        <div className="flex min-w-0 flex-1 items-center gap-2">{toolbar}</div>
      </div>
      {belowToolbar}
      {messages.length === 0 ? (
        <StateCard title={emptyTitle} icon={emptyIcon} level={3} className="py-16" />
      ) : (
        <ul aria-label="İletiler" className="@container min-h-0 flex-1 overflow-y-auto">
          {messages.map((message) => (
            <MessageRow
              key={message.id}
              message={message}
              showRecipients={showRecipients}
              current={message.id === currentId}
              selected={selected.has(message.id)}
              onSelectedChange={onSelectedChange ? (on) => choose(message.id, on) : undefined}
              onStarredChange={onStarredChange ? (on) => onStarredChange(message.id, on) : undefined}
              onOpen={() => onOpen(message.id)}
              now={now}
              openRef={(element) => {
                if (element) rows.current.set(message.id, element);
                else rows.current.delete(message.id);
              }}
            />
          ))}
        </ul>
      )}
      {onBulkAction && onSelectedChange ? (
        <BulkBar count={selected.size} onClear={() => onSelectedChange(new Set())}>
          {bulkActions.map((action) => {
            const { label: actionLabel, icon: Icon } = BULK_LABELS[action];
            return (
              <Button key={action} size="sm" variant="outline" onClick={() => onBulkAction(action, [...selected])}>
                <Icon aria-hidden /> {actionLabel}
              </Button>
            );
          })}
        </BulkBar>
      ) : null}
    </section>
  );
}
