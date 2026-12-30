'use client';

import { AppShellFill, Button, buttonVariants, cn, Notice, StateCard, type SaveState } from '@skylab-kulubu/skylcn-ui';
import { CircleCheck, CircleHelp, FileX, Send, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAIL_FILE_PREFIX } from '@/lib/api/mail';
import { keepalive, newKey, request, SEND_WAIT_MS, type Answer } from '@/lib/compose-client';
import {
  ANSWER_TITLE,
  composeDefaultsFrom,
  draftFieldsOf,
  draftFrom,
  draftPaths,
  draftProblemText,
  draftSaveRequest,
  hasContent,
  isLostSave,
  MAILBOX_BASE,
  newDraftRequest,
  ownFiles,
  textWritten,
  savedFieldsOf,
  saysTheSame,
  type AnswerMode,
  type Draft,
  type DraftAttachment,
  type DraftFields,
  type DraftRequest,
} from '@/lib/drafts';
import {
  keepsKey,
  type OriginalKind,
  MAX_ATTACHMENTS,
  sendMessageOf,
  sendOutcome,
  sendProblemFrom,
  sendProblemText,
  sendRecordFrom,
  sendSignature,
  sendStateText,
  stillSettling,
  type SendOutcome,
  type SendProblem,
  type SendRecord,
} from '@/lib/send';
import { TEAM_ADDRESS } from './addresses';
import { asRecipient, MAX_MESSAGE_BYTES, type ComposerDraft } from './compose';
import { Composer, type ComposerAttachment, type ComposerProps } from './Composer';
import { QuotedMessage } from './QuotedMessage';
import type { MailAddress, MailBox } from './types';

/** How the window starts: a new message, a reply or a forward of a message, or a draft the page opened. */
export type ComposeStart =
  | Readonly<{ kind: 'new' }>
  | Readonly<{ kind: 'answer'; messageId: string; mode: AnswerMode; from?: string }>
  | Readonly<{ kind: 'draft'; draft: Draft }>;

export type ComposeWindowProps = Readonly<{
  /** Whose calls: "Benim postalarım" (/v1/me) or "info@ / Sahipsiz" (/v1/team, ticket 25). */
  box: MailBox;
  /**
   * A new message on /compose: the box follows Kimden until the draft is made
   * (info@ writes in the team's drafts, one's own address in one's own); the
   * draft then keeps its box, as it keeps its Kimden.
   */
  boxByFrom?: boolean;
  start: ComposeStart;
  /** Whom the person may send as (src/lib/send.ts fromOptions); never empty. */
  fromOptions: readonly MailAddress[];
  /** Signatures by sender address (SPEC §7.2). */
  signatures?: Readonly<Record<string, string>>;
  /** One of the person's sends went out from another address (the reader's from check): said until it is looked into. */
  fromMismatch?: boolean;
  /** A page of its own (/compose) or the reading pane's place beside the list. */
  layout?: 'page' | 'panel';
  onClose: () => void;
  /** A send went or a draft was deleted: the list behind may have changed. */
  onChanged?: () => void;
}>;

/** An attachment on screen: a file still on this computer, or one the draft holds (`serverId`). */
type Item = Readonly<{
  id: string;
  name: string;
  size: number;
  contentType: string;
  status: ComposerAttachment['status'];
  progress?: number;
  error?: string;
  file?: File;
  serverId?: string;
  /** A forward's file of the original, carried until the draft is made (original_attachments). */
  carriedId?: string;
}>;

/** What the window says under the text after a send that did not go through. */
/** `withoutQuote`: the send was refused for its quote (the original gone, or past 25 MB with it); it may go without. */
type Feedback = { text: string; retry?: { at: number }; withoutQuote?: boolean };

/** How often a changed draft is saved (SPEC §7.3). */
export const SAVE_EVERY_MS = 5000;
/** How often and how long the send's record is polled for the reader's check. */
const POLL_MS = 3000;
const POLL_TRIES = 20;

const serverItem = (attachment: DraftAttachment): Item => ({
  id: `sunucu-${attachment.id}`,
  name: attachment.name,
  size: attachment.size,
  contentType: attachment.contentType,
  status: 'ready',
  serverId: attachment.id,
});

const carriedItem = (attachment: DraftAttachment): Item => ({
  id: `ilet-${attachment.id}`,
  name: attachment.name,
  size: attachment.size,
  contentType: attachment.contentType,
  status: 'ready',
  carriedId: attachment.id,
});

const recipients = (list: readonly MailAddress[]) => list.map(asRecipient);

/** The Composer's starting point for a draft read back. */
function initialOf(draft: Draft): ComposerProps['initial'] {
  return { from: draft.from, to: recipients(draft.to), cc: recipients(draft.cc), bcc: recipients(draft.bcc), subject: draft.subject, bodyHtml: draft.bodyHtml ?? '' };
}

const waitOf = (answer: Answer) => Math.max(1, Number(answer.retryAfter) || 2);

/**
 * The writing window with what lies behind it (ticket 24): a new message, a
 * reply, a reply to all or a forward, or a draft resumed. The text is kept as
 * a draft (SPEC §7.3): made at the first change, saved every five seconds
 * with the revision it changes, its files put on it as they are picked. A
 * reply starts from the backend's defaults; what it answers is shown folded
 * under the text and quoted by the backend when it is sent. Sending
 * sends the draft, with an Idempotency-Key, then polls the send's record for
 * the reader's check of the address it went from. A try that may have gone
 * is never repeated by itself; a changed message always gets a new key.
 *
 * When a draft cannot be kept (200 drafts already, or a reply's draft cannot
 * be made) the window still sends: a new message, or a reply with the quote
 * the backend adds, straight away with its files.
 */
export function ComposeWindow({ box, boxByFrom = false, start, fromOptions, signatures = {}, fromMismatch = false, layout = 'page', onClose, onChanged }: ComposeWindowProps) {
  const boxOf = (from: string | undefined): MailBox => (boxByFrom && start.kind === 'new' && from ? (from === TEAM_ADDRESS ? 'team' : 'personal') : box);
  // The box the calls go to, read when each call is made (a save queued before Kimden changed included).
  const boxRef = useRef<MailBox>(boxOf(start.kind === 'new' ? fromOptions[0]?.address : undefined));
  const pathsNow = () => draftPaths(boxRef.current);
  const [phase, setPhase] = useState<'opening' | 'open' | 'gone'>(start.kind === 'answer' ? 'opening' : 'open');
  const [openFailure, setOpenFailure] = useState<string | null>(null);
  const [initial, setInitial] = useState<ComposerProps['initial']>(() =>
    start.kind === 'draft' ? initialOf(start.draft) : { from: start.kind === 'answer' && start.from ? start.from : fromOptions[0].address },
  );
  const [round, setRound] = useState(0);
  const [files, setFiles] = useState<Item[]>(() => (start.kind === 'draft' ? (start.draft.attachments ?? []).map(serverItem) : []));
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | undefined>();
  const [conflict, setConflict] = useState<{ revision: number } | null>(null);
  const [noDrafts, setNoDrafts] = useState<string | null>(null);
  const [hasDraft, setHasDraft] = useState(start.kind === 'draft');
  const [lastSendFailed, setLastSendFailed] = useState(false);
  // Whether the send quotes the original below the text; off once the person sends without it.
  const [quoteOn, setQuoteOn] = useState(start.kind === 'answer' || (start.kind === 'draft' && start.draft.quote !== 'none'));
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [record, setRecord] = useState<SendRecord | null>(null);
  const [settled, setSettled] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // What the window and the backend hold, kept in refs: the queued calls read them when they run.
  const draft = useRef<{ id: string; revision: number } | null>(start.kind === 'draft' ? { id: start.draft.id, revision: start.draft.revision } : null);
  const saved = useRef<DraftFields | null>(start.kind === 'draft' ? savedFieldsOf(start.draft) : null);
  const latest = useRef<ComposerDraft | null>(null);
  const filesRef = useRef<Item[]>(files);
  const draftsOff = useRef(false);
  const answering = start.kind === 'answer' ? { messageId: start.messageId, mode: start.mode } : null;
  // What a reply or a forward answers, for "Yanıtlanan/İletilen ileti artık yok".
  const original: OriginalKind | undefined =
    start.kind === 'answer' ? (start.mode === 'forward' ? 'forward' : 'reply') : start.kind === 'draft' && start.draft.kind !== 'new' ? (start.draft.kind === 'forward' ? 'forward' : 'reply') : undefined;
  /** The save that went with the page as it was left (pagehide): the revision it changed and what it said. */
  const leftWith = useRef<{ revision: number; fields: DraftFields } | null>(null);
  /** A save with no answer: it may be on the draft, so the draft is read before the next one. */
  const lostSave = useRef<{ revision: number; fields: DraftFields } | null>(null);
  const conflictRef = useRef(false);
  const touched = useRef(false);
  const blocked = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<number | null>(null);
  const keyState = useRef<{ key: string; signature: string; last: SendOutcome['kind'] | null }>({ key: '', signature: '', last: null });
  const nextId = useRef(0);
  const inFlight = useRef(false);
  const closed = useRef(false);
  const lastSaveError = useRef<string | null>(null);
  const closeAnyway = useRef(false);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  /** Runs `op` after every call queued before it: the draft changes one call at a time, in order. */
  const enqueue = <T,>(op: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(op, op);
    queue.current = next.catch(() => undefined);
    return next;
  };

  // A reply or a forward starts from the backend's defaults (Kimden, recipients, subject, a forward's
  // files); its draft is made at the first word written, and its signature follows that Kimden.
  useEffect(() => {
    if (start.kind !== 'answer') return;
    let cancelled = false;
    void (async () => {
      const defaults = await request('GET', pathsNow().composeDefaults(start.messageId, start.mode));
      const shown = defaults.status === 200 ? composeDefaultsFrom(defaults.body) : null;
      if (cancelled) return;
      if (!shown) {
        setOpenFailure(draftProblemText(sendProblemFrom(defaults.status, defaults.body).code, defaults.status, original));
        return;
      }
      setInitial({ from: start.from ?? shown.from, to: recipients(shown.to), cc: recipients(shown.cc), subject: shown.subject });
      setFiles(shown.attachments.map(carriedItem));
      setPhase('open');
    })();
    return () => {
      cancelled = true;
    };
    // Read once, when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A draft whose last send failed says so (its send's record; last_send_id is a failed one's).
  useEffect(() => {
    const sendId = start.kind === 'draft' ? start.draft.lastSendId : undefined;
    if (!sendId) return;
    let cancelled = false;
    void request('GET', pathsNow().sendRecord(sendId)).then((answer) => {
      const last = answer.status === 200 ? sendRecordFrom(answer.body) : null;
      if (!cancelled && last?.state === 'failed') setLastSendFailed(true);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the page (closing the tab, going elsewhere): what is not saved yet goes in a request that
  // outlives the page. Only to a draft that is there: a new one made so could not be found again on return.
  useEffect(() => {
    const hide = () => {
      if (record || !touched.current || draftsOff.current || blocked.current || !latest.current || !draft.current) return;
      const fields = draftFieldsOf(latest.current);
      const change = saved.current ? draftSaveRequest(saved.current, fields, draft.current.revision) : null;
      if (!change) return;
      leftWith.current = { revision: draft.current.revision, fields };
      keepalive('PATCH', pathsNow().draft(draft.current.id), change);
    };
    // Back from the browser's page cache: the draft is read again, so the window does not save from an old revision.
    const show = (event: PageTransitionEvent) => {
      if (!event.persisted || !draft.current) return;
      const left = leftWith.current;
      leftWith.current = null;
      void enqueue(async () => {
        if (!draft.current) return;
        const answer = await request('GET', pathsNow().draft(draft.current.id));
        const fresh = answer.status === 200 ? draftFrom(answer.body) : null;
        if (!fresh) {
          refusedDraft(answer);
          return;
        }
        if (fresh.revision === draft.current.revision) return;
        if (left && fresh.revision === left.revision + 1) {
          // The save made as the page was left went through: it is this window's own.
          draft.current = { id: fresh.id, revision: fresh.revision };
          saved.current = left.fields;
          afterSave(left.fields);
          return;
        }
        // Saved elsewhere meanwhile: the person chooses, as with any other window's change.
        blocked.current = true;
        conflictRef.current = true;
        stopTimer();
        setConflict({ revision: fresh.revision });
      });
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
    // The handlers read refs; the queue keeps their order with the saves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record]);

  // Leaving with a text that is not a draft yet (nothing saved, nothing to send it to on the way out) asks first.
  // A draft's last change goes with the page (pagehide above).
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (record || draft.current || !latest.current) return;
      if (worthKeeping(latest.current) || filesRef.current.some((item) => item.file)) event.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
    // The handler reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record]);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      // Leaving the page with a save still waiting: it goes now.
      if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = null;
        void enqueue(save);
      }
    };
    // The queue and the save read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A retry's wait counts down on screen.
  const retryAt = feedback?.retry?.at;
  useEffect(() => {
    if (!retryAt || retryAt <= Date.now()) return;
    const tick = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= retryAt) window.clearInterval(tick);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [retryAt]);

  // The send's record until the reader has checked it: GET, never the POST again.
  const recordId = record?.id;
  useEffect(() => {
    if (!recordId) return;
    let tries = 0;
    let stopped = false;
    const poll = window.setInterval(async () => {
      tries += 1;
      const answer = await request('GET', pathsNow().sendRecord(recordId));
      const next = answer.status === 200 ? sendRecordFrom(answer.body) : null;
      if (stopped) return;
      if (next) {
        setRecord(next);
        if (!stillSettling(next.state)) {
          window.clearInterval(poll);
          setSettled(true);
          return;
        }
      }
      if (tries >= POLL_TRIES) {
        window.clearInterval(poll);
        setSettled(true);
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(poll);
    };
    // The record's path follows the box, read when each poll is made; a sent message's box no longer changes.
  }, [recordId]);

  /** A new draft: what the window says; a reply's or a forward's names what it answers and the files it carries. */
  const newRequest = (fields: DraftFields): DraftRequest => {
    if (!answering) return newDraftRequest(fields);
    const carried = filesRef.current.filter((item) => item.carriedId).map((item) => item.carriedId!);
    return {
      ...newDraftRequest(fields),
      answers: { message_id: Number(answering.messageId), mode: answering.mode, ...(answering.mode === 'forward' ? { original_attachments: carried } : {}) },
    };
  };

  /** Whether the window's text is worth a draft: something written (for a reply or a forward, in the text itself). */
  const worthKeeping = (composed: ComposerDraft) => hasContent(draftFieldsOf(composed)) && (!answering || textWritten(composed));

  /** Saves the text in a few seconds, unless a save is already waiting. */
  const scheduleSave = (delay = SAVE_EVERY_MS) => {
    if (draftsOff.current || blocked.current || timer.current || closed.current) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void enqueue(save);
    }, delay);
  };

  const stopTimer = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  /** A refusal that stops saving until the person decides (another window's change), or for good (the draft is gone). */
  const refusedDraft = (answer: Answer): boolean => {
    const problem = sendProblemFrom(answer.status, answer.body);
    if (problem.code === 'mail.draft_changed') {
      blocked.current = true;
      conflictRef.current = true;
      stopTimer();
      setConflict({ revision: typeof problem.params.revision === 'number' ? problem.params.revision : (draft.current?.revision ?? 1) });
      setSaveState('idle');
      return true;
    }
    if (problem.code === 'mail.draft_not_found') {
      blocked.current = true;
      stopTimer();
      setPhase('gone');
      return true;
    }
    return false;
  };

  /**
   * After a save with no answer: the draft is read, and when that save is on
   * it its revision is this window's own, not another window's change. Only
   * the words of the body tell them apart, so one written otherwise there is
   * saved once more. The answer of a read that failed; null when there is
   * nothing (more) to find.
   */
  async function findLostSave(): Promise<Answer | null> {
    if (!lostSave.current || !draft.current) return null;
    const { revision, fields } = lostSave.current;
    const answer = await request('GET', pathsNow().draft(draft.current.id));
    const fresh = answer.status === 200 ? draftFrom(answer.body) : null;
    if (!fresh) return answer;
    lostSave.current = null;
    if (isLostSave(fresh, revision, fields)) {
      draft.current = { id: fresh.id, revision: fresh.revision };
      saved.current = savedFieldsOf(fresh);
      if (fresh.attachments) showHeld(fresh.attachments);
      markSaved(undefined);
      afterSave(saved.current);
    }
    return null;
  }

  /**
   * One save, in the queue: a new draft from what the window says, or only
   * what changed since the last save, with the revision it changes. False
   * when the text is not kept (yet).
   */
  async function save({ full = false, make = false }: { full?: boolean; make?: boolean } = {}): Promise<boolean> {
    if (draftsOff.current || blocked.current || !latest.current) return Boolean(draft.current) && !blocked.current;
    const fields = draftFieldsOf(latest.current);
    let answer: Answer;
    if (!draft.current) {
      // A reply's recipients and subject are given: its draft waits for a word of the person's own.
      if (!make && !worthKeeping(latest.current)) return false;
      setSaveState('saving');
      answer = await request('POST', pathsNow().drafts, { json: newRequest(fields) });
      const made = answer.status === 201 ? draftFrom(answer.body) : null;
      if (made) {
        draft.current = { id: made.id, revision: made.revision };
        saved.current = fields;
        setHasDraft(true);
        // A forward's carried files are the draft's now.
        if (made.attachments) setFiles((current) => [...made.attachments!.map(serverItem), ...current.filter((item) => !item.serverId && !item.carriedId)]);
        markSaved(undefined);
        afterSave(fields);
        return true;
      }
      if (sendProblemFrom(answer.status, answer.body).code === 'mail.too_many_drafts') {
        // The window still sends, straight away; nothing more is saved.
        draftsOff.current = true;
        setNoDrafts(draftProblemText('mail.too_many_drafts', answer.status));
        setSaveState('idle');
        return false;
      }
    } else {
      const unread = await findLostSave();
      if (unread) {
        if (refusedDraft(unread)) return false;
        markSaved(draftProblemText(sendProblemFrom(unread.status, unread.body).code, unread.status, original));
        scheduleSave(SAVE_EVERY_MS * 2);
        return false;
      }
      const change = full
        ? { ...newDraftRequest(fields), from: undefined, revision: draft.current.revision }
        : saved.current
          ? draftSaveRequest(saved.current, fields, draft.current.revision)
          : { ...newDraftRequest(fields), from: undefined, revision: draft.current.revision };
      if (!change) return true;
      setSaveState('saving');
      answer = await request('PATCH', pathsNow().draft(draft.current.id), { json: change });
      const kept = answer.status === 200 ? draftFrom(answer.body) : null;
      if (kept) {
        draft.current = { id: kept.id, revision: kept.revision };
        saved.current = fields;
        markSaved(undefined);
        afterSave(fields);
        return true;
      }
      if (refusedDraft(answer)) return false;
      if (answer.status === 0 || answer.status >= 500) lostSave.current = { revision: draft.current.revision, fields };
    }
    const problem = sendProblemFrom(answer.status, answer.body);
    markSaved(draftProblemText(problem.code, answer.status, original));
    if (problem.code === 'mail.draft_busy' || answer.status === 429 || answer.status === 0 || answer.status >= 500) {
      // Passing: the next try comes by itself.
      scheduleSave(problem.code === 'mail.draft_busy' || answer.status === 429 ? waitOf(answer) * 1000 : SAVE_EVERY_MS * 2);
    }
    return false;
  }

  /** Where the last save stands: saved, or why not (said beside the window's title until the next save). */
  function markSaved(error: string | undefined) {
    lastSaveError.current = error ?? null;
    setSaveState(error ? 'error' : 'saved');
    setSaveError(error);
  }

  /** What changed while a save was on its way is saved next. */
  const afterSave = (fields: DraftFields) => {
    if (latest.current && draftSaveRequest(fields, draftFieldsOf(latest.current), 1)) scheduleSave();
  };

  /** Before the draft is made, the box follows the Kimden chosen. */
  const follow = (from: string) => {
    if (!draft.current) boxRef.current = boxOf(from);
  };

  const onChange = (next: ComposerDraft) => {
    latest.current = next;
    follow(next.from);
    touched.current = true;
    setFeedback(null);
    scheduleSave();
  };

  /** Files picked or dropped: put on the draft (made first when there is none), or kept here to go with the send. */
  const addFiles = (picked: File[]) => {
    touched.current = true;
    setFeedback(null);
    const items: Item[] = picked.map((file) => ({
      id: `ek-${(nextId.current += 1)}`,
      name: file.name,
      size: file.size,
      contentType: file.type || 'application/octet-stream',
      file,
      status: draftsOff.current ? 'ready' : 'uploading',
      progress: draftsOff.current ? undefined : 0,
    }));
    setFiles((current) => [...current, ...items]);
    if (!draftsOff.current) void enqueue(() => upload(items));
  };

  /** The list as the draft holds it: its files, then the window's own that are not on it. */
  const showHeld = (held: readonly DraftAttachment[]) => setFiles((current) => [...held.map(serverItem), ...ownFiles(current, held)]);

  /**
   * After an upload that failed, or whose answer did not come: what the draft
   * really holds is read and shown, never guessed. Its revision may have moved
   * for its files alone; a text changed too is another window's.
   */
  async function readHeld(): Promise<void> {
    if (!draft.current) return;
    const answer = await request('GET', pathsNow().draft(draft.current.id));
    const fresh = answer.status === 200 ? draftFrom(answer.body) : null;
    // Not read: if files were left on it the backend moved its revision, and the send is refused (mail.draft_changed).
    if (!fresh?.attachments) return;
    showHeld(fresh.attachments);
    if (fresh.revision === draft.current.revision) return;
    if (saved.current && saysTheSame(saved.current, savedFieldsOf(fresh))) {
      draft.current = { id: fresh.id, revision: fresh.revision };
      setQuoteOn(fresh.quote !== 'none');
      return;
    }
    blocked.current = true;
    conflictRef.current = true;
    stopTimer();
    setConflict({ revision: fresh.revision });
  }

  /** Puts `items` on the draft, in the queue; the draft's answer lists every file it holds. */
  async function upload(items: readonly Item[]): Promise<void> {
    const ids = new Set(items.map((item) => item.id));
    const mark = (patch: Partial<Item>) => setFiles((current) => current.map((item) => (ids.has(item.id) ? { ...item, ...patch } : item)));
    if (!draft.current) await save({ make: true });
    if (!draft.current) {
      if (draftsOff.current) mark({ status: 'ready', progress: undefined });
      else mark({ status: 'error', progress: undefined, error: 'Taslak kaydedilemedi.' });
      return;
    }
    mark({ status: 'uploading', progress: 0, error: undefined });
    // Files move the revision too: a save whose answer never came is looked for first, or it could not be told apart after.
    const unread = await findLostSave();
    if (unread) {
      mark({ status: 'error', progress: undefined, error: draftProblemText(sendProblemFrom(unread.status, unread.body).code, unread.status) });
      refusedDraft(unread);
      return;
    }
    const answer = await request('POST', pathsNow().attachments(draft.current.id), {
      files: items.map((item) => item.file).filter((file): file is File => Boolean(file)),
      progress: (percent) => mark({ progress: percent }),
    });
    const kept = answer.status === 200 ? draftFrom(answer.body) : null;
    if (kept) {
      draft.current = { id: kept.id, revision: kept.revision };
      setSaveState('saved');
      setFiles((current) => [...(kept.attachments ?? []).map(serverItem), ...current.filter((item) => !item.serverId && !item.carriedId && !ids.has(item.id))]);
      return;
    }
    const problem = sendProblemFrom(answer.status, answer.body);
    const blockedIndex = problem.code === 'mail.attachment_blocked' && typeof problem.params.index === 'number' ? problem.params.index : -1;
    setFiles((current) =>
      current.map((item) => {
        if (!ids.has(item.id)) return item;
        const index = items.findIndex((one) => one.id === item.id);
        const error = index === blockedIndex ? 'Bu tür dosya gönderilemez.' : blockedIndex >= 0 ? 'Yüklenmedi.' : draftProblemText(problem.code, answer.status);
        return { ...item, status: 'error', progress: undefined, error };
      }),
    );
    if (refusedDraft(answer)) return;
    // Refused before anything was put on the draft, or the backend tried and failed.
    if (answer.status === 0 || answer.status >= 500) await readHeld();
  }

  const retryAttachment = (id: string) => {
    const item = filesRef.current.find((one) => one.id === id);
    if (item?.file) void enqueue(() => upload([item]));
  };

  const removeAttachment = (id: string) => {
    const item = filesRef.current.find((one) => one.id === id);
    if (!item) return;
    touched.current = true;
    if (!item.serverId) {
      // A file still here, or a forward's file not carried after all.
      setFiles((current) => current.filter((one) => one.id !== id));
      return;
    }
    const serverId = item.serverId;
    setFiles((current) => current.map((one) => (one.id === id ? { ...one, status: 'uploading', progress: undefined } : one)));
    void enqueue(async () => {
      if (!draft.current) return;
      const answer = await request('DELETE', pathsNow().attachment(draft.current.id, serverId));
      const kept = answer.status === 200 ? draftFrom(answer.body) : null;
      if (kept) {
        draft.current = { id: kept.id, revision: kept.revision };
        setFiles((current) => [...(kept.attachments ?? []).map(serverItem), ...current.filter((one) => !one.serverId)]);
        return;
      }
      if (refusedDraft(answer)) return;
      setFiles((current) => current.map((one) => (one.id === id ? { ...one, status: 'error', error: 'Kaldırılamadı.' } : one)));
    });
  };

  /** One try of the send, in the queue: the draft's, or the message straight away when no draft is kept. */
  async function sendNow(composed: ComposerDraft): Promise<void> {
    latest.current = composed;
    follow(composed.from);
    stopTimer();
    let path: string;
    let options: Parameters<typeof request>[2];
    let signature: string;
    // Whatever is not saved yet is saved first (the draft made, when there is none): the backend sends what info@ holds.
    const kept = !draftsOff.current && (await save({ make: true }));
    if (blocked.current) {
      if (conflictRef.current) setFeedback({ text: 'Taslak başka bir pencerede değişti; önce son hâlini aç ya da kendi metnini kaydet.' });
      return;
    }
    if (!kept && draft.current && !draftsOff.current) {
      setFeedback({ text: lastSaveError.current ?? 'Taslak kaydedilemedi; ileti gitmedi.' });
      return;
    }
    if (kept && draft.current) {
      const current = draft.current;
      path = pathsNow().send(current.id, current.revision);
      options = {};
      signature = `taslak ${current.id} ${current.revision}`;
    } else {
      const carried = filesRef.current.filter((item) => item.carriedId).map((item) => item.carriedId!);
      const message = answering?.mode === 'forward' ? { ...sendMessageOf(composed), original_attachments: carried } : sendMessageOf(composed);
      const local = filesRef.current.filter((item) => item.file).map((item) => item.file!);
      path = answering ? pathsNow().answer(answering.messageId, answering.mode) : pathsNow().messages;
      options = local.length > 0 ? { message, files: local } : { json: message };
      signature = sendSignature(message, local);
    }
    const previous = keyState.current;
    const key = keepsKey(previous.last, previous.signature === signature) ? previous.key : newKey();
    keyState.current = { key, signature, last: null };
    const withFiles = 'files' in options;
    if (withFiles) setFiles((current) => current.map((item) => ({ ...item, status: 'uploading', progress: 0, error: undefined })));
    const answer = await request('POST', path, {
      ...options,
      key,
      timeout: SEND_WAIT_MS,
      progress: withFiles ? (percent) => setFiles((current) => current.map((item) => ({ ...item, progress: percent }))) : undefined,
    });
    if (withFiles) setFiles((current) => current.map((item) => ({ ...item, status: 'ready', progress: undefined })));
    const outcome = sendOutcome(answer.status, answer.body, answer.retryAfter);
    keyState.current = { key, signature, last: outcome.kind };
    const names = filesRef.current.map((item) => ({ name: item.name }));

    switch (outcome.kind) {
      case 'accepted':
        stopTimer();
        blocked.current = true;
        draft.current = null;
        setRecord(outcome.record);
        setSettled(!stillSettling(outcome.record.state));
        onChanged?.();
        return;
      case 'inProgress':
        blocked.current = true;
        setRecord({ id: outcome.sendId, state: 'sending', from: composed.from, retryable: false });
        setSettled(false);
        return;
      case 'retry':
        setFeedback({ text: sendProblemText(outcome.problem, names, outcome.waitSeconds, original), retry: { at: Date.now() + outcome.waitSeconds * 1000 } });
        setNow(Date.now());
        return;
      case 'noAnswer':
        setFeedback({ text: 'Yanıt gelmedi; ileti gitmiş olabilir. Yeniden denersen iki kez gitmez.', retry: { at: 0 } });
        return;
      case 'refused':
        refusedSend(outcome.problem, answer, names, outcome.waitSeconds);
        return;
    }
  }

  const refusedSend = (problem: SendProblem, answer: Answer, names: { name: string }[], waitSeconds?: number) => {
    if (refusedDraft(answer)) return;
    // The quote is the draft send's: without it the message may still go.
    const quoteInTheWay = quoteOn && draft.current !== null && (problem.code === 'mail.original_gone' || problem.code === 'mail.too_large');
    if (quoteInTheWay) {
      const text =
        problem.code === 'mail.original_gone'
          ? 'Asıl ileti artık yok.'
          : problem.params.part === 'body'
            ? 'Alıntıyla birlikte ileti metni çok büyük.'
            : 'Alıntıyla birlikte ileti 25 MB’ı aşıyor.';
      setFeedback({ text, withoutQuote: true });
      return;
    }
    const blockedIndex = problem.code === 'mail.attachment_blocked' ? problem.params.index : undefined;
    if (typeof blockedIndex === 'number') {
      setFiles((current) => current.map((item, index) => (index === blockedIndex ? { ...item, status: 'error', error: 'Bu tür dosya gönderilemez.' } : item)));
    }
    setFeedback({ text: sendProblemText(problem, names, waitSeconds, original) });
  };

  const send = (composed: ComposerDraft) => {
    if (inFlight.current) return;
    inFlight.current = true;
    latest.current = composed;
    follow(composed.from);
    setSending(true);
    setFeedback(null);
    void enqueue(() => sendNow(composed)).finally(() => {
      inFlight.current = false;
      setSending(false);
    });
  };

  /** The quote dropped from the draft (PATCH quote: "none", with its revision), then the same send again. */
  const sendWithoutQuote = () => {
    const composed = latest.current;
    if (!composed || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFeedback(null);
    void enqueue(async () => {
      const current = draft.current;
      if (!current) return;
      const answer = await request('PATCH', pathsNow().draft(current.id), { json: { quote: 'none', revision: current.revision } satisfies DraftRequest });
      const kept = answer.status === 200 ? draftFrom(answer.body) : null;
      if (!kept) {
        if (!refusedDraft(answer)) setFeedback({ text: draftProblemText(sendProblemFrom(answer.status, answer.body).code, answer.status, original) });
        return;
      }
      draft.current = { id: kept.id, revision: kept.revision };
      setQuoteOn(false);
      await sendNow(composed);
    }).finally(() => {
      inFlight.current = false;
      setSending(false);
    });
  };

  /** Deletes the draft for good (Taslağı sil, after the window's question). */
  const discard = () =>
    enqueue(async () => {
      stopTimer();
      await findLostSave();
      blocked.current = true;
      const current = draft.current;
      if (current) {
        const answer = await request('DELETE', pathsNow().remove(current.id, current.revision));
        if (answer.status !== 204 && answer.status !== 404) {
          blocked.current = false;
          if (refusedDraft(answer)) throw new Error(draftProblemText('mail.draft_changed', 409));
          throw new Error('Taslak silinemedi.');
        }
        draft.current = null;
        onChanged?.();
      }
      onClose();
    });

  /**
   * Closing keeps the draft: what is not saved yet is saved first. A window
   * with nothing written closes at once and keeps nothing.
   */
  const close = () => {
    stopTimer();
    void enqueue(async () => {
      // Nothing written: nothing to keep (a reply opened and left makes no draft).
      if (!draft.current && (!touched.current || !latest.current || !worthKeeping(latest.current))) {
        onClose();
        return;
      }
      if (touched.current && !draftsOff.current && !blocked.current && latest.current) {
        const unsaved = !saved.current || draftSaveRequest(saved.current, draftFieldsOf(latest.current), 1) !== null;
        // A save that fails keeps the window open once, with why beside the title; closing again leaves anyway.
        if (unsaved && !(await save()) && !draftsOff.current && !closeAnyway.current) {
          closeAnyway.current = true;
          return;
        }
      }
      if (draft.current) onChanged?.();
      onClose();
    });
  };

  /** Another window changed the draft: its text is opened here, what this window had is dropped. */
  const reopen = () =>
    void enqueue(async () => {
      if (!draft.current) return;
      const answer = await request('GET', pathsNow().draft(draft.current.id));
      const fresh = answer.status === 200 ? draftFrom(answer.body) : null;
      if (!fresh) {
        if (!refusedDraft(answer)) setSaveError(draftProblemText(sendProblemFrom(answer.status, answer.body).code, answer.status));
        return;
      }
      draft.current = { id: fresh.id, revision: fresh.revision };
      saved.current = savedFieldsOf(fresh);
      latest.current = null;
      touched.current = false;
      blocked.current = false;
      conflictRef.current = false;
      setConflict(null);
      setInitial(initialOf(fresh));
      // What the send quotes is the draft's as saved (another window may have sent it without).
      setQuoteOn(fresh.quote !== 'none');
      setFiles((fresh.attachments ?? []).map(serverItem));
      setSaveState('idle');
      setRound((value) => value + 1);
    });

  /** Another window changed the draft: this window's text is saved over it. Its files stay the draft's, and are shown. */
  const keepMine = () => {
    if (!conflict) return;
    const { revision } = conflict;
    void enqueue(async () => {
      if (!draft.current || !conflictRef.current) return;
      const answer = await request('GET', pathsNow().draft(draft.current.id));
      const fresh = answer.status === 200 ? draftFrom(answer.body) : null;
      if (!fresh?.attachments) {
        if (!refusedDraft(answer)) setSaveError(draftProblemText(sendProblemFrom(answer.status, answer.body).code, answer.status));
        return;
      }
      showHeld(fresh.attachments);
      draft.current = { ...draft.current, revision };
      blocked.current = false;
      conflictRef.current = false;
      setConflict(null);
      setFeedback(null);
      await save({ full: true });
    });
  };

  const startOver = () => {
    draft.current = null;
    saved.current = null;
    lostSave.current = null;
    latest.current = null;
    touched.current = false;
    blocked.current = false;
    keyState.current = { key: '', signature: '', last: null };
    setHasDraft(false);
    setFiles([]);
    setFeedback(null);
    setRecord(null);
    setSettled(false);
    setSaveState('idle');
    setInitial({ from: fromOptions[0].address });
    boxRef.current = boxOf(fromOptions[0].address);
    setRound((value) => value + 1);
  };

  const title =
    start.kind === 'answer'
      ? ANSWER_TITLE[start.mode]
      : start.kind === 'draft' && start.draft.kind !== 'new'
        ? ANSWER_TITLE[start.draft.kind === 'reply_all' ? 'reply-all' : start.draft.kind]
        : 'Yeni posta';
  // A plain function, not a component: a component made here would be a new one on every render and remount the editor.
  const frame = (children: ReactNode) =>
    layout === 'page' ? <AppShellFill className="mx-auto w-full max-w-3xl gap-3">{children}</AppShellFill> : <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-0 lg:p-3">{children}</div>;

  if (openFailure) {
    return frame(
      <>
        <StateCard level={2} icon={TriangleAlert} tone="warning" title={openFailure} className="py-16">
          <Button size="sm" variant="outline" onClick={onClose}>
            Kapat
          </Button>
        </StateCard>
      </>,
    );
  }

  if (phase === 'opening') {
    return frame(
      <>
        <StateCard level={2} loading title={<span role="status">Hazırlanıyor…</span>} className="py-16" />
      </>,
    );
  }

  if (phase === 'gone') {
    return frame(
      <>
        <StateCard level={2} icon={FileX} tone="warning" title={draftProblemText('mail.draft_not_found', 404)} className="py-16">
          <Button size="sm" variant="outline" onClick={() => (onChanged?.(), onClose())}>
            Kapat
          </Button>
        </StateCard>
      </>,
    );
  }

  if (record) {
    const state = settled && record.state === 'sent' ? 'confirmed' : record.state;
    const warn = state === 'from_mismatch' || state === 'unknown' || state === 'failed';
    return frame(
      <>
        <StateCard
          level={2}
          icon={state === 'unknown' ? CircleHelp : warn ? TriangleAlert : state === 'confirmed' ? CircleCheck : Send}
          tone={warn ? 'warning' : 'brand'}
          title={<span role="status">{sendStateText(state)}</span>}
          className="py-16"
        >
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={boxRef.current === 'team' ? '/team/sent' : '/sent'} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
              Gönderilmiş
            </Link>
            {layout === 'page' ? (
              <Button size="sm" variant="primary" onClick={startOver}>
                Yeni posta
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={onClose}>
                Kapat
              </Button>
            )}
          </div>
        </StateCard>
      </>,
    );
  }

  const attachmentBytes = files.reduce((sum, item) => sum + item.size, 0);
  const limits: string[] = [];
  if (attachmentBytes > MAX_MESSAGE_BYTES) limits.push('Ekler 25 MB sınırını aşıyor.');
  if (files.length > MAX_ATTACHMENTS) limits.push(`Bir iletide en çok ${MAX_ATTACHMENTS} ek olabilir.`);
  const retry = feedback?.retry;
  const wait = retry ? Math.max(0, Math.ceil((retry.at - now) / 1000)) : 0;

  const notice =
    feedback || limits.length > 0 || conflict || noDrafts || lastSendFailed ? (
      <div className="flex flex-col gap-1">
        {noDrafts ? <p className="text-xs text-muted-foreground">{noDrafts}</p> : null}
        {lastSendFailed && !feedback ? <p className="text-xs text-warning">Bu taslağın son gönderimi başarısız oldu; yeniden gönderebilirsin.</p> : null}
        {conflict ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-warning">
            <span>{draftProblemText('mail.draft_changed', 409)}</span>
            <Button size="xs" variant="outline" onClick={reopen}>
              Son hâlini aç
            </Button>
            <Button size="xs" variant="ghost" onClick={keepMine}>
              Benimkini kaydet
            </Button>
          </div>
        ) : null}
        {limits.map((text) => (
          <p key={text} className="text-xs text-warning">
            {text}
          </p>
        ))}
        {feedback ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
            <span>{feedback.text}</span>
            {feedback.withoutQuote ? (
              <Button size="xs" variant="outline" disabled={sending} onClick={sendWithoutQuote}>
                Alıntısız gönder
              </Button>
            ) : null}
            {retry ? (
              <Button size="xs" variant="outline" disabled={wait > 0 || sending} onClick={() => latest.current && send(latest.current)}>
                {wait > 0 ? `Yeniden dene (${wait} sn)` : 'Yeniden dene'}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null;

  // What the send quotes below the text, shown folded under the window.
  const quotedId = start.kind === 'answer' ? start.messageId : start.kind === 'draft' && start.draft.quote !== 'none' ? start.draft.originalId : undefined;

  // Kimden is chosen before the draft is made (a reply's too: in the team box info@ or one's own address,
  // SPEC §7.1); a draft keeps the address it was made from.
  const choosable = !hasDraft && start.kind !== 'draft' && fromOptions.some((option) => option.address === initial.from);
  const shownFrom = choosable ? fromOptions : fromOptions.filter((option) => option.address === initial.from).slice(0, 1);

  return frame(
    <>
      {fromMismatch ? (
        <Notice tone="warning" title="Bir gönderin beklenen adresten çıkmadı.">
          Gönderilmiş’teki kopyasına bak.
        </Notice>
      ) : null}
      <Composer
        key={round}
        title={title}
        fromOptions={shownFrom.length > 0 ? shownFrom : [{ address: initial.from }]}
        initial={initial}
        signatures={signatures}
        saveState={saveState}
        saveError={saveError}
        attachments={files.map(({ id, name, size, contentType, status, progress, error }) => ({ id, name, size, contentType, status, progress, error }))}
        onAddFiles={addFiles}
        onRemoveAttachment={removeAttachment}
        onRetryAttachment={retryAttachment}
        onChange={onChange}
        onSend={send}
        sending={sending}
        notice={notice}
        onDiscard={hasDraft ? discard : undefined}
        onClose={close}
        focusBody={start.kind === 'answer' && start.mode !== 'forward'}
        quoted={quotedId && quoteOn ? <QuotedMessage path={`${MAIL_FILE_PREFIX}${MAILBOX_BASE[boxRef.current]}/messages/${quotedId}`} /> : undefined}
      />
    </>,
  );
}
