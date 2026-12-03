'use client';

import { AppShell, AppShellFill, SearchInput, SidebarBrand, SidebarContent, cn, type SaveState } from '@skylab-kulubu/skylcn-ui';
import { Inbox } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { asRecipient } from '@/components/mail/compose';
import { Composer, type ComposerAttachment } from '@/components/mail/Composer';
import { MailFolderNav } from '@/components/mail/MailFolderNav';
import { ShortcutHelp, useMailShortcuts } from '@/components/mail/MailShortcuts';
import { MessageList } from '@/components/mail/MessageList';
import { ReadingPane, type MessageAction } from '@/components/mail/ReadingPane';
import type { MailBox, MessageSummary } from '@/components/mail/types';
import { BOX_LABEL, viewLabel } from '@/components/mail/views';
import { KNOWN, ME, PERSONAL_LIST, PREVIEW_NOW, SIGNATURES, TEAM, TEAM_LIST, threadFor } from './mock-data';

export type PreviewScreen = 'liste' | 'okuma' | 'ekip' | 'yazma' | 'kisayollar';

type ComposeMode = { title: string; to: MessageSummary['from'][]; subject: string };

const UPLOADS: ComposerAttachment[] = [
  { id: 'u1', name: 'butce-2026.xlsx', size: 184_000, contentType: 'application/vnd.ms-excel', status: 'ready' },
  { id: 'u2', name: 'etkinlik-fotograflari.zip', size: 9_400_000, contentType: 'application/zip', status: 'uploading', progress: 42 },
  { id: 'u3', name: 'sozlesme-taslagi.pdf', size: 1_100_000, contentType: 'application/pdf', status: 'error', error: 'Bağlantı koptu.' },
];

/**
 * The mail parts on made-up data, wired together as the shell (ticket 22)
 * will wire them: the menu, a list, the reading pane, the writing window and
 * the keys. Development only (page.dev.tsx).
 */
export function MailPartsPreview({ screen }: { screen: PreviewScreen }) {
  const box: MailBox = screen === 'ekip' ? 'team' : 'personal';
  const [lists, setLists] = useState<Record<MailBox, MessageSummary[]>>({ personal: PERSONAL_LIST, team: TEAM_LIST });
  const [currentId, setCurrentId] = useState<string | null>(screen === 'liste' ? null : box === 'team' ? 't1' : 'p1');
  const [followCurrent, setFollowCurrent] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [help, setHelp] = useState(screen === 'kisayollar');
  const [compose, setCompose] = useState<ComposeMode | null>(
    screen === 'yazma' ? { title: 'Yeni posta', to: [KNOWN[0], { address: 'yanlis-adres@' }], subject: 'Bütçe tablosu' } : null,
  );
  const [saveState, setSaveState] = useState<SaveState>(screen === 'yazma' ? 'saved' : 'idle');
  const search = useRef<HTMLInputElement>(null);

  const messages = lists[box];
  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('tr-TR');
    return needle ? messages.filter((message) => `${message.subject} ${message.preview} ${message.from.name ?? ''}`.toLocaleLowerCase('tr-TR').includes(needle)) : messages;
  }, [messages, query]);
  const current = messages.find((message) => message.id === currentId) ?? null;
  const view = box === 'team' ? 'open' : 'inbox';

  const unreadCount = (list: MessageSummary[]) => list.filter((message) => message.unread).length;
  const update = (id: string, patch: Partial<MessageSummary>) =>
    setLists((all) => ({ ...all, [box]: all[box].map((message) => (message.id === id ? { ...message, ...patch } : message)) }));
  const remove = (ids: string[]) => {
    setLists((all) => ({ ...all, [box]: all[box].filter((message) => !ids.includes(message.id)) }));
    if (currentId && ids.includes(currentId)) setCurrentId(null);
    setSelected(new Set());
  };

  const open = (id: string, follow = false) => {
    setFollowCurrent(follow);
    setCurrentId(id);
    setCompose(null);
    update(id, { unread: false });
  };
  const step = (by: number) => {
    if (shown.length === 0) return;
    const at = shown.findIndex((message) => message.id === currentId);
    const next = shown[Math.min(shown.length - 1, Math.max(0, at === -1 ? 0 : at + by))];
    open(next.id, true);
  };

  const act = (action: MessageAction) => {
    if (!current) return;
    switch (action) {
      case 'reply':
      case 'replyAll':
      case 'forward': {
        const prefix = action === 'forward' ? 'İlt: ' : 'Ynt: ';
        setCompose({
          title: action === 'forward' ? 'İlet' : action === 'reply' ? 'Yanıtla' : 'Tümünü yanıtla',
          to: action === 'forward' ? [] : [current.from],
          subject: `${prefix}${current.subject}`,
        });
        return;
      }
      case 'archive':
      case 'trash':
        remove([current.id]);
        return;
      case 'star':
      case 'unstar':
        update(current.id, { starred: action === 'star' });
        return;
      case 'markUnread':
        update(current.id, { unread: true });
        setCurrentId(null);
        return;
      case 'assign':
        update(current.id, { assignedTo: ['Ali Veli'] });
        return;
    }
  };

  useMailShortcuts(
    {
      next: () => step(1),
      previous: () => step(-1),
      archive: () => act('archive'),
      trash: () => act('trash'),
      star: () => current && act(current.starred ? 'unstar' : 'star'),
      reply: () => act('reply'),
      replyAll: () => act('replyAll'),
      forward: () => act('forward'),
      search: () => search.current?.focus(),
      help: () => setHelp(true),
    },
    !help && compose === null,
  );

  const counts = { personal: { inbox: unreadCount(lists.personal), drafts: 1 }, team: { open: unreadCount(lists.team) } };
  const paneOpen = currentId !== null || compose !== null;

  return (
    <AppShell
      storageKey={null}
      sidebar={
        <>
          <SidebarBrand eyebrow="SKY LAB" name="Mail" />
          <SidebarContent>
            <MailFolderNav boxes={counts} active={{ box, view }} hrefFor={(target) => `/onizleme/posta?ekran=${target === 'team' ? 'ekip' : 'liste'}`} />
          </SidebarContent>
        </>
      }
      header={
        <span className="text-sm text-secondary-foreground">
          {BOX_LABEL[box]} · {viewLabel(box, view)}
        </span>
      }
    >
      <AppShellFill>
        <div className="flex min-h-0 flex-1 overflow-hidden md:rounded-lg md:border md:border-border">
          <div className={cn('min-h-0 w-full flex-col md:flex md:w-[26rem] md:shrink-0 md:border-r md:border-border xl:w-[30rem]', paneOpen ? 'hidden' : 'flex')}>
            <MessageList
              label={viewLabel(box, view) ?? ''}
              messages={shown}
              currentId={currentId}
              followCurrent={followCurrent}
              onOpen={(id) => open(id)}
              selectedIds={selected}
              onSelectedChange={setSelected}
              onStarredChange={(id, starred) => update(id, { starred })}
              onBulkAction={(action, ids) => {
                if (action === 'markRead') {
                  ids.forEach((id) => update(id, { unread: false }));
                  setSelected(new Set());
                } else remove(ids);
              }}
              emptyIcon={Inbox}
              now={PREVIEW_NOW}
              toolbar={<SearchInput ref={search} value={query} onValueChange={setQuery} placeholder="Ara" size="sm" className="w-full" aria-label="İletilerde ara" />}
            />
          </div>
          <div className={cn('min-h-0 min-w-0 flex-1 flex-col', paneOpen ? 'flex' : 'hidden md:flex')}>
            {compose ? (
              <div className="flex min-h-0 flex-1 flex-col p-0 md:p-3">
                <Composer
                  key={compose.title + compose.subject}
                  title={compose.title}
                  fromOptions={box === 'team' ? [TEAM, ME] : [ME, TEAM]}
                  initial={{ from: box === 'team' ? TEAM.address : ME.address, to: compose.to.map(asRecipient).map((recipient) => ({ ...recipient, valid: !recipient.address.endsWith('@') })), subject: compose.subject }}
                  signatures={SIGNATURES}
                  known={KNOWN}
                  saveState={saveState}
                  onChange={() => setSaveState('saving')}
                  attachments={screen === 'yazma' ? UPLOADS : []}
                  onAddFiles={() => undefined}
                  onRemoveAttachment={() => undefined}
                  onRetryAttachment={() => undefined}
                  onSend={() => setCompose(null)}
                  onDiscard={() => setCompose(null)}
                  onClose={() => setCompose(null)}
                />
              </div>
            ) : (
              <ReadingPane
                messages={current ? threadFor(current) : null}
                subject={current?.subject}
                state={{ box, starred: current?.starred ?? false }}
                hint={current?.hint}
                assignedTo={current?.assignedTo}
                onAction={act}
                onBack={() => setCurrentId(null)}
                now={PREVIEW_NOW}
              />
            )}
          </div>
        </div>
      </AppShellFill>
      <ShortcutHelp open={help} onOpenChange={setHelp} />
    </AppShell>
  );
}
