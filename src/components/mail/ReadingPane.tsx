'use client';

import { Badge, IconButton, OverflowActions, StateCard, type OverflowAction } from '@skylab-kulubu/skylcn-ui';
import { Archive, ArchiveRestore, ArrowLeft, Forward, Mail, MailOpen, Reply, ReplyAll, Star, StarOff, Trash2, Undo2, UserPlus, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { ThreadView } from './ThreadView';
import { TEAM_HINT_LABEL } from './views';
import type { MailBox, MailMessage, TeamHint } from './types';

export type MessageAction = 'reply' | 'replyAll' | 'forward' | 'archive' | 'unarchive' | 'trash' | 'restore' | 'star' | 'unstar' | 'markUnread' | 'assign';

export type CommandState = Readonly<{
  box: MailBox;
  starred: boolean;
  /** DK reads the team box only (SPEC §4): no command changes anything. */
  readOnly?: boolean;
  /** The message is in the trash view already: it can come back out. */
  inTrash?: boolean;
  /** The message is in the archive view: it can go back to the inbox. */
  inArchive?: boolean;
  /** Yanıtla, Tümünü yanıtla and İlet; off until skymail-backend answers them (ticket 16; src/lib/features.ts). */
  replies?: boolean;
  /** Ata in the team box; off where the page has no way to assign. */
  assigns?: boolean;
}>;

type Command = { action: MessageAction; label: string; icon: LucideIcon; variant?: OverflowAction['variant'] };

/**
 * The command bar's actions in order of importance (SPEC §6.4, §8): Yanıtla
 * and, in the team box, Ata first, then the other writing ones, filing, the
 * star and unread.
 */
export function messageCommands({ box, starred, readOnly = false, inTrash = false, inArchive = false, replies = true, assigns = true }: CommandState): Command[] {
  if (readOnly) return [];
  const commands: Command[] = replies
    ? [
        { action: 'reply', label: 'Yanıtla', icon: Reply, variant: 'primary' },
        { action: 'replyAll', label: 'Tümünü yanıtla', icon: ReplyAll },
        { action: 'forward', label: 'İlet', icon: Forward },
      ]
    : [];
  // The team box's own command comes right after Yanıtla (ticket 25), before what folds first.
  if (box === 'team' && assigns) commands.splice(replies ? 1 : 0, 0, { action: 'assign', label: 'Ata', icon: UserPlus });
  if (inTrash) commands.push({ action: 'restore', label: 'Çöpten çıkar', icon: Undo2 });
  else if (inArchive) commands.push({ action: 'unarchive', label: 'Gelen kutusuna taşı', icon: ArchiveRestore });
  else commands.push({ action: 'archive', label: 'Arşivle', icon: Archive });
  if (!inTrash) commands.push({ action: 'trash', label: 'Çöpe at', icon: Trash2 });
  commands.push(starred ? { action: 'unstar', label: 'Yıldızı kaldır', icon: StarOff } : { action: 'star', label: 'Yıldızla', icon: Star });
  commands.push({ action: 'markUnread', label: 'Okunmadı yap', icon: Mail });
  return commands;
}

export type ReadingPaneProps = Readonly<{
  /** The conversation, oldest first; null while nothing is chosen. */
  messages: readonly MailMessage[] | null;
  subject?: string;
  state: CommandState;
  onAction: (action: MessageAction) => void;
  /** The team box: why the message is there and whom it was assigned to. */
  hint?: TeamHint;
  assignedTo?: readonly string[];
  /** Back to the list; the button shows below lg, where the pane takes the screen. */
  onBack?: () => void;
  renderBody?: (message: MailMessage) => ReactNode;
  /** Whether the header says "Salt okur"; `state.readOnly` when left out. */
  readOnlyBadge?: boolean;
  now?: Date;
}>;

/**
 * The open conversation: its subject, the command bar (Yanıtla, Tümünü
 * yanıtla, İlet, Arşivle, Çöp, Yıldız, Okunmadı yap, Ata) and the messages.
 * Commands that do not fit fold into a "⋯" menu, so the bar never wraps on a
 * phone. With nothing chosen it says so.
 */
export function ReadingPane({ messages, subject, state, onAction, hint, assignedTo, onBack, renderBody, readOnlyBadge = state.readOnly ?? false, now }: ReadingPaneProps) {
  const headingId = useId();
  if (!messages || messages.length === 0) {
    return (
      <section aria-label="Okuma bölmesi" className="flex h-full items-center justify-center">
        <StateCard icon={MailOpen} title="İleti seçilmedi" level={2} />
      </section>
    );
  }

  const title = subject?.trim() || messages.at(-1)?.subject.trim() || '(Konu yok)';
  const actions: OverflowAction[] = messageCommands(state).map(({ action, label, icon, variant }) => ({
    key: action,
    label,
    icon,
    variant: variant ?? 'outline',
    onSelect: () => onAction(action),
  }));

  return (
    <section aria-labelledby={headingId} className="flex min-h-0 flex-col">
      <header className="flex flex-col gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-start gap-2">
          {onBack ? <IconButton icon={ArrowLeft} label="Listeye dön" variant="ghost" size="icon-sm" onClick={onBack} className="-ml-1 lg:hidden" /> : null}
          <h2 id={headingId} tabIndex={-1} data-reading-pane-title="" className="min-w-0 flex-1 pt-0.5 text-lg leading-snug font-semibold tracking-tight text-foreground-strong break-words">
            {title}
          </h2>
        </div>
        {hint || (assignedTo && assignedTo.length > 0) || readOnlyBadge ? (
          <div className="flex flex-wrap gap-1">
            {hint ? <Badge tone="info">{TEAM_HINT_LABEL[hint]}</Badge> : null}
            {assignedTo && assignedTo.length > 0 ? <Badge tone="brand">Atanan: {assignedTo.join(', ')}</Badge> : null}
            {readOnlyBadge ? <Badge>Salt okur</Badge> : null}
          </div>
        ) : null}
        {actions.length > 0 ? <OverflowActions actions={actions} size="sm" aria-label="İleti işlemleri" className="justify-start" /> : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <ThreadView key={messages[0].id} messages={messages} renderBody={renderBody} now={now} />
      </div>
    </section>
  );
}
