'use client';

/**
 * A mail view's page (ticket 23): the list of conversations with its toolbar
 * (search on phones, filters, "Çöpü boşalt"), and the open conversation
 * beside it, or on its own on a narrow screen. Everything the reader chooses
 * is in the address (src/lib/mail-query.ts), so the server draws the same.
 *
 * Writing is decided once, by the page (src/lib/access.ts canWrite): without
 * it no write control is drawn at all, no state is changed, and opening a
 * message marks nothing read (DK, SPEC §4).
 *
 * "info@ / Sahipsiz" (ticket 25) adds the filter of where a message came
 * (Açık: info@ or nobody), why each one is there and whom it was given to,
 * and for YK "Ata"; its state is the team's, one for all of YK.
 */
import { AppShellFill, Button, ConfirmDialog, Notice, Pagination, SearchInput, SegmentedControl, StateCard, cn } from '@skylab-kulubu/skylcn-ui';
import { CircleAlert, MailX, SearchX, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from 'react';
import { draftAsMessage, type AnswerMode, type Draft } from '@/lib/drafts';
import { EMPTY_QUERY, filterCount, mailHref, pageCount, type MailQuery, type TeamSource } from '@/lib/mail-query';
import { assigneesOf, type Assignee, type AssignmentPlan, type AssignOutcome } from '@/lib/team-assign';
import { AssignDialog } from './AssignDialog';
import { actionFailureText, type ActionOutcome, type StateAction } from '@/lib/mail-state';
import { ComposeWindow } from './ComposeWindow';
import { MailActiveFilters, MailFilterButton } from './MailFilters';
import { ShortcutHelp, useMailShortcuts } from './MailShortcuts';
import { MessageList, type BulkAction } from './MessageList';
import { ReadingPane, type MessageAction } from './ReadingPane';
import { useMessageBodies } from './MessageBodies';
import type { MailAddress, MailBox, MailMessage, MailView, MessageSummary } from './types';

export type MailboxList = Readonly<{ items: readonly MessageSummary[]; total: number; page: number; pageSize: number }>;

export type MailboxConversation = Readonly<{ id: string; messages: readonly MailMessage[] }>;

/** The person's own changes (src/lib/mail-actions.ts), passed down by the server page. */
export type MailActions = Readonly<{
  change: (action: StateAction, target: { messageIds?: string[]; threadIds?: string[] }) => Promise<ActionOutcome>;
  emptyTrash: () => Promise<ActionOutcome>;
}>;

/**
 * What the writing window beside the list needs: the reader's box, whom they
 * send as, their signatures, and whether one of their sends went out from
 * another address (the lasting warning, SPEC §7.1).
 */
export type MailboxCompose = Readonly<{
  box: MailBox;
  fromOptions: readonly MailAddress[];
  signatures: Readonly<Record<string, string>>;
  fromMismatch?: boolean;
}>;

/** "Ata" in the team box (YK): the active addresses to choose from (null: they could not be read) and the server action that saves the choice. */
export type MailboxAssign = Readonly<{ people: readonly Assignee[] | null; save: (plan: AssignmentPlan) => Promise<AssignOutcome> }>;

/** The team box's filter of where a message came, as the toolbar offers it. */
const SOURCE_OPTIONS = [
  { value: 'all', label: 'Tümü' },
  { value: 'info', label: 'info@' },
  { value: 'unowned', label: 'Sahipsiz' },
] as const;

export type MailboxViewProps = Readonly<{
  /** Whose view: "Benim postalarım" (one's own or, for DK, an address holder's) or "info@ / Sahipsiz". */
  box?: MailBox;
  /** The view's name: the list's name and the empty state's. */
  label: string;
  view: MailView;
  /** The view's own address, such as /inbox or /people/<sub>/sent. */
  path: string;
  query: MailQuery;
  /** null when the list could not be read. */
  list: MailboxList | null;
  conversation: MailboxConversation | null;
  /** Why the conversation in the address could not be opened (an HTTP status); null when it opened. */
  conversationFailure?: number | null;
  /**
   * The changes the reader may make to this view: the server actions, handed
   * over only where src/lib/access.ts canWrite allows. Without them no write
   * control is drawn and opening marks nothing read.
   */
  actions?: MailActions;
  /**
   * Writing beside the list (ticket 24): Yanıtla, Tümünü yanıtla, İlet on the
   * open conversation, and in the drafts view the draft opened. Handed over
   * only with `actions`.
   */
  compose?: MailboxCompose;
  /** "Ata" on the open conversation (the team box, YK); handed over only with `actions`. */
  assign?: MailboxAssign;
  /** The drafts view: the draft the address names (`?draft=`), read by the server; null when there is none. */
  draft?: Draft | null;
  /** Why that draft could not be opened (an HTTP status); null when it opened. */
  draftFailure?: number | null;
  /** This site's path to the view's messages (/api/mail/v1/me), for the bodies read on demand. */
  messagesPath: string;
}>;

/** What each bulk action asks the backend. */
const BULK_STATE: Record<BulkAction, StateAction> = {
  archive: 'archive',
  unarchive: 'unarchive',
  markRead: 'read',
  star: 'star',
  trash: 'trash',
  restore: 'restore',
};

/** The bulk bar of a view: out of the trash in the trash, back to the inbox from the archive. */
export function bulkActionsFor(view: MailView): BulkAction[] {
  if (view === 'trash') return ['restore', 'markRead'];
  if (view === 'archive') return ['unarchive', 'markRead', 'star', 'trash'];
  return ['archive', 'markRead', 'star', 'trash'];
}

/** Actions that take the conversation out of the view; the pane closes after them. */
const LEAVES_VIEW: ReadonlySet<StateAction> = new Set(['archive', 'unarchive', 'trash', 'restore', 'unread']);

export function MailboxView({
  box = 'personal',
  label,
  view,
  path,
  query,
  list,
  conversation,
  conversationFailure = null,
  actions,
  compose,
  assign,
  draft = null,
  draftFailure = null,
  messagesPath,
}: MailboxViewProps) {
  const writable = actions !== undefined;
  const [assigning, setAssigning] = useState(false);
  const drafts = view === 'drafts';
  // A reply or a forward being written beside the list; the list is read again when its window closes.
  const [answering, setAnswering] = useState<{ messageId: string; mode: AnswerMode } | null>(null);
  const stale = useRef(false);
  const listColumn = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [starOverrides, setStarOverrides] = useState<Map<string, boolean>>(new Map());
  const [failure, setFailure] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const [phoneQuery, setPhoneQuery] = useState(query.q ?? '');
  const [followCurrent, setFollowCurrent] = useState(false);

  const openId = (drafts ? query.draft : query.thread) ?? null;
  const items = useMemo(
    () => (list?.items ?? []).map((item) => (starOverrides.has(item.id) ? { ...item, starred: starOverrides.get(item.id)! } : item)),
    [list, starOverrides],
  );

  // A new list from the server replaces what the page guessed and what was chosen on the old one.
  useEffect(() => {
    setStarOverrides(new Map());
    setSelected((current) => new Set([...current].filter((id) => list?.items.some((item) => item.id === id))));
  }, [list]);

  const go = useCallback((next: Partial<MailQuery>) => router.push(mailHref(path, { ...query, ...next }), { scroll: false }), [path, query, router]);

  // The page in the address is past the last one (its conversations were all filed): the last one opens,
  // once nothing is open beside the list.
  const totalPages = list ? pageCount(list.total, list.pageSize) : 1;
  const past = list !== null && openId === null && list.items.length === 0 && list.page > totalPages;
  useEffect(() => {
    if (past) router.replace(mailHref(path, { ...query, page: totalPages }), { scroll: false });
  }, [past, totalPages, path, query, router]);

  // The phone's search box follows the address (a chip taken off, the top bar's search).
  useEffect(() => setPhoneQuery(query.q ?? ''), [query.q]);

  const refine = useCallback((next: Partial<MailQuery>) => go({ ...next, page: 1, thread: undefined }), [go]);

  const run = useCallback(
    async (action: StateAction, target: { messageIds?: string[]; threadIds?: string[] }) => {
      setFailure(null);
      if (!actions) return false;
      const outcome = await actions.change(action, target);
      if (!outcome.ok) {
        setFailure(actionFailureText(outcome.status));
        return false;
      }
      startTransition(() => router.refresh());
      return true;
    },
    [router, actions],
  );

  // Opening a conversation of one's own marks it read (a POST), as mail clients do; DK's opening changes nothing.
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (!conversation) {
      marked.current = null;
      return;
    }
    if (!writable || marked.current === conversation.id) return;
    marked.current = conversation.id;
    if (conversation.messages.some((message) => message.unread)) void run('read', { threadIds: [conversation.id] });
  }, [writable, conversation, run]);

  const { messages, renderBody } = useMessageBodies(conversation?.messages ?? null, messagesPath);

  // Another conversation, or none: the reply that was being written beside it is kept as a draft and closed.
  useEffect(() => {
    setAnswering(null);
    setAssigning(false);
  }, [openId]);

  const open = (id: string) => {
    setFollowCurrent(false);
    go(drafts ? { draft: id } : { thread: id });
  };
  const close = () => go(drafts ? { draft: undefined } : { thread: undefined });

  const changed = () => {
    stale.current = true;
  };
  const closeWindow = () => {
    setAnswering(null);
    if (drafts) {
      // Going back to the list reads it again.
      stale.current = false;
      close();
      return;
    }
    if (stale.current) {
      stale.current = false;
      startTransition(() => router.refresh());
    }
    // Back where the reply was asked for: the conversation's title.
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-reading-pane-title]')?.focus());
  };
  const answer = (mode: AnswerMode) => {
    const last = conversation?.messages.at(-1);
    if (compose && last) setAnswering({ messageId: last.id, mode });
  };

  const starredOpen = openId ? (items.find((item) => item.id === openId)?.starred ?? false) : false;

  const onAction = async (action: MessageAction) => {
    if (!openId) return;
    if (action === 'assign') {
      if (!assign || !conversation) return;
      setAssigning(true);
      // The assignees are read again: another YK member may have assigned it meanwhile.
      startTransition(() => router.refresh());
      return;
    }
    if (action === 'reply' || action === 'replyAll' || action === 'forward') {
      answer(action === 'reply' ? 'reply' : action === 'replyAll' ? 'reply-all' : 'forward');
      return;
    }
    const state: StateAction | null =
      action === 'archive' || action === 'unarchive' || action === 'trash' || action === 'restore' || action === 'star' || action === 'unstar'
        ? action
        : action === 'markUnread'
          ? 'unread'
          : null;
    if (!state) return;
    if (state === 'star' || state === 'unstar') setStarOverrides((current) => new Map(current).set(openId, state === 'star'));
    const done = await run(state, { threadIds: [openId] });
    if (done && LEAVES_VIEW.has(state)) close();
  };

  const onBulk = async (action: BulkAction, ids: string[]) => {
    if (ids.length === 0) return;
    const state = BULK_STATE[action];
    const done = await run(state, { threadIds: ids });
    if (!done) return;
    setSelected(new Set());
    if (openId && ids.includes(openId) && LEAVES_VIEW.has(state) && state !== 'unread') close();
  };

  const onStar = (id: string, starred: boolean) => {
    setStarOverrides((current) => new Map(current).set(id, starred));
    void run(starred ? 'star' : 'unstar', { threadIds: [id] });
  };

  const step = (by: number) => {
    if (items.length === 0) return;
    const at = openId ? items.findIndex((item) => item.id === openId) : -1;
    const next = items[Math.min(items.length - 1, Math.max(0, at === -1 ? 0 : at + by))];
    if (next && next.id !== openId) {
      setFollowCurrent(true);
      go(drafts ? { draft: next.id } : { thread: next.id });
    }
  };

  const focusSearch = () => {
    const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-mail-search] input, form[role="search"] input')];
    boxes.find((box) => box.offsetParent !== null)?.focus();
  };

  // A draft is open beside the list: j and k walk the list only while focus is in it, so a stray key
  // never leaves the text being written, and no other key does anything.
  const draftOpen = drafts && openId !== null;
  const inList = () => listColumn.current?.contains(document.activeElement) ?? false;
  useMailShortcuts(
    {
      next: () => (!draftOpen || inList()) && step(1),
      previous: () => (!draftOpen || inList()) && step(-1),
      ...(draftOpen ? {} : { search: focusSearch, help: () => setHelp(true) }),
      ...(writable && openId && !drafts
        ? {
            archive: view === 'trash' ? undefined : () => void onAction(view === 'archive' ? 'unarchive' : 'archive'),
            trash: view === 'trash' ? undefined : () => void onAction('trash'),
            star: () => void onAction(starredOpen ? 'unstar' : 'star'),
            ...(compose && conversation ? { reply: () => answer('reply'), replyAll: () => answer('reply-all'), forward: () => answer('forward') } : {}),
          }
        : {}),
    },
    // A stray key never files the message behind the text being written.
    answering === null,
  );

  const submitPhoneSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    refine({ q: phoneQuery.trim() || undefined });
  };

  // The drafts list is searched and filtered by nothing (backendDraftsPath): no chip says otherwise.
  const searching = !drafts && (Boolean(query.q) || filterCount(query) > 0);
  // Why the open conversation is in the team box and whom it was given to: its latest message's hint, every assignee.
  const hint = box === 'team' ? messages?.at(-1)?.hint : undefined;
  const assignedTo = box === 'team' && messages ? assigneesOf(messages) : undefined;
  const subject = messages?.at(-1)?.subject;

  const toolbar = (
    <>
      {drafts ? (
        <span className="min-w-0 flex-1 md:hidden" />
      ) : (
        <form role="search" data-mail-search aria-label="Bu görünümde ara" onSubmit={submitPhoneSearch} className="flex min-w-0 flex-1 md:hidden">
          <SearchInput value={phoneQuery} onValueChange={setPhoneQuery} size="sm" placeholder="Ara" aria-label="Bu görünümde ara" className="w-full" />
        </form>
      )}
      <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground md:block">
        {list ? (list.total === 0 ? '' : drafts ? `${list.items.length} taslak` : `${list.total} konuşma`) : ''}
      </span>
      {writable && view === 'trash' && list && list.total > 0 ? (
        <Button size="sm" variant="ghost" onClick={() => setEmptying(true)}>
          <Trash2 aria-hidden /> Çöpü boşalt
        </Button>
      ) : null}
      {drafts ? null : <MailFilterButton key={mailHref(path, { ...query, thread: undefined })} query={query} onApply={refine} />}
    </>
  );

  // Açık in the team box: what came to info@, to nobody, or both (SPEC §6.4).
  const sourceFilter =
    box === 'team' && view === 'open' ? (
      <div className="border-b border-border px-2 py-2">
        <SegmentedControl
          options={SOURCE_OPTIONS}
          value={query.source ?? 'all'}
          onValueChange={(value) => refine({ source: value === 'all' ? undefined : (value as TeamSource) })}
          aria-label="Nereye geldi"
          className="w-full"
        />
      </div>
    ) : null;

  return (
    <AppShellFill className="gap-0 overflow-hidden rounded-lg border border-border bg-card md:flex-row">
      <div ref={listColumn} className={cn('flex min-h-0 flex-col lg:w-[26rem] lg:shrink-0 lg:border-r lg:border-border xl:w-[30rem]', openId ? 'hidden lg:flex' : 'flex flex-1 lg:flex-none')}>
        {failure ? (
          <Notice tone="warning" role="alert" className="m-2">
            {failure}
          </Notice>
        ) : null}
        {list ? (
          <>
            <MessageList
              label={label}
              messages={items}
              currentId={openId}
              followCurrent={followCurrent}
              onOpen={open}
              selectedIds={selected}
              onSelectedChange={writable && !drafts ? setSelected : undefined}
              onStarredChange={writable && !drafts ? onStar : undefined}
              onBulkAction={writable && !drafts ? onBulk : undefined}
              bulkActions={bulkActionsFor(view)}
              showRecipients={view === 'sent' || drafts}
              toolbar={toolbar}
              belowToolbar={
                sourceFilter || searching ? (
                  <>
                    {sourceFilter}
                    {searching ? <MailActiveFilters query={query} onChange={refine} onClear={() => refine({ ...EMPTY_QUERY, q: undefined, source: query.source })} /> : null}
                  </>
                ) : null
              }
              emptyTitle={past ? 'Önceki sayfa açılıyor…' : searching ? 'Eşleşen ileti yok' : 'Burada ileti yok'}
              emptyIcon={searching ? SearchX : undefined}
            />
            {totalPages > 1 ? (
              <Pagination current={list.page} totalPages={totalPages} onPageChange={(page) => go({ page, thread: undefined, draft: undefined })} aria-label="Sayfalar" className="border-t border-border p-2" />
            ) : null}
          </>
        ) : (
          <StateCard icon={CircleAlert} tone="warning" level={2} title="Postalar okunamadı." description="Biraz sonra yeniden dene." className="py-16" />
        )}
      </div>
      <div className={cn('min-h-0 min-w-0 flex-1 flex-col', openId ? 'flex' : 'hidden lg:flex')}>
        {drafts && openId && compose && draft ? (
          <ComposeWindow
            key={draft.id}
            box={compose.box}
            start={{ kind: 'draft', draft }}
            fromOptions={compose.fromOptions}
            signatures={compose.signatures}
            fromMismatch={compose.fromMismatch}
            layout="panel"
            onClose={closeWindow}
            onChanged={changed}
          />
        ) : drafts && openId && !writable && draft ? (
          // DK reads the team's drafts and writes none of them.
          <ReadingPane messages={[draftAsMessage(draft)]} subject={draft.subject} state={{ box, starred: false, readOnly: true }} onAction={() => undefined} onBack={close} />
        ) : drafts && openId ? (
          <div className="flex flex-col items-center gap-3 py-16">
            <StateCard icon={MailX} tone="warning" level={2} title={draftFailure === 404 || draftFailure === null ? 'Taslak bulunamadı.' : 'Taslak okunamadı.'} />
            <Button size="sm" variant="outline" onClick={close}>
              Listeye dön
            </Button>
          </div>
        ) : answering && compose ? (
          <ComposeWindow
            key={`${answering.messageId}-${answering.mode}`}
            box={compose.box}
            start={{ kind: 'answer', ...answering }}
            fromOptions={compose.fromOptions}
            signatures={compose.signatures}
            fromMismatch={compose.fromMismatch}
            layout="panel"
            onClose={closeWindow}
            onChanged={changed}
          />
        ) : openId && conversationFailure !== null ? (
          <div className="flex flex-col items-center gap-3 py-16">
            <StateCard icon={MailX} tone="warning" level={2} title={conversationFailure === 404 ? 'İleti bulunamadı.' : 'İleti okunamadı.'} />
            <Button size="sm" variant="outline" onClick={close}>
              Listeye dön
            </Button>
          </div>
        ) : (
          <ReadingPane
            messages={messages}
            subject={subject}
            state={{
              box,
              starred: starredOpen,
              readOnly: !writable,
              inTrash: view === 'trash',
              inArchive: view === 'archive',
              replies: compose !== undefined,
              assigns: assign !== undefined,
            }}
            hint={hint}
            assignedTo={assignedTo}
            onAction={(action) => void onAction(action)}
            onBack={close}
            renderBody={renderBody}
          />
        )}
      </div>
      <ShortcutHelp open={help} onOpenChange={setHelp} />
      {assign && conversation && assigning ? (
        <AssignDialog
          key={conversation.id}
          open
          onOpenChange={setAssigning}
          messages={conversation.messages}
          people={assign.people}
          onSave={async (plan) => {
            const outcome = await assign.save(plan);
            startTransition(() => router.refresh());
            return outcome;
          }}
        />
      ) : null}
      {actions && view === 'trash' ? (
        <ConfirmDialog
          open={emptying}
          onOpenChange={setEmptying}
          icon={Trash2}
          destructive
          title="Çöp boşaltılsın mı?"
          description="Çöpteki iletiler bu görünümden kalıcı olarak kalkar; geri alınamaz."
          actionLabel="Çöpü boşalt"
          onAction={async () => {
            const outcome = await actions.emptyTrash();
            if (!outcome.ok) throw new Error(actionFailureText(outcome.status));
            close();
            startTransition(() => router.refresh());
          }}
          failureMessage={(error) => (error instanceof Error ? error.message : 'İşlem tamamlanamadı.')}
        />
      ) : null}
    </AppShellFill>
  );
}
