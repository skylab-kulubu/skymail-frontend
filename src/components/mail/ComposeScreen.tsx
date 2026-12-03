'use client';

import { AppShellFill, Button, buttonVariants, cn, Notice, StateCard } from '@skylab-kulubu/skylcn-ui';
import { CircleCheck, CircleHelp, Send, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MAIL_FILE_PREFIX } from '@/lib/api/mail';
import {
  keepsKey,
  MAX_ATTACHMENTS,
  SEND_PATH,
  sendMessageOf,
  sendOutcome,
  sendProblemText,
  sendRecordFrom,
  sendSignature,
  sendStateText,
  stillSettling,
  type SendMessage,
  type SendOutcome,
  type SendRecord,
} from '@/lib/send';
import { MAX_MESSAGE_BYTES, type ComposerDraft } from './compose';
import { Composer, type ComposerAttachment } from './Composer';
import type { MailAddress } from './types';

type Picked = { id: string; file: File; status: ComposerAttachment['status']; progress?: number; error?: string };

type Answer = { status: number; body: unknown; retryAfter: string | null };

/** What the window says under the text after a try that did not go through. */
type Feedback = { text: string; retry?: { at: number } };

/** How often and how long the send's record is polled for the reader's check. */
const POLL_MS = 3000;
const POLL_TRIES = 20;

/**
 * POST /api/mail/v1/me/messages: JSON, or multipart with the files, so the
 * upload's progress can be shown. Never throws: no answer is status 0.
 */
function post(message: SendMessage, files: readonly File[], key: string, progress: (percent: number) => void): Promise<Answer> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${MAIL_FILE_PREFIX}${SEND_PATH}`);
    xhr.setRequestHeader('Idempotency-Key', key);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) progress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      resolve({ status: xhr.status, body, retryAfter: xhr.getResponseHeader('Retry-After') });
    };
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => resolve({ status: 0, body: null, retryAfter: null });
    if (files.length === 0) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify(message));
      return;
    }
    const form = new FormData();
    form.append('message', JSON.stringify(message));
    for (const file of files) form.append('attachments', file, file.name);
    xhr.send(form);
  });
}

function newKey(): string {
  return crypto.randomUUID();
}

export type ComposeScreenProps = Readonly<{
  /** Whom the person may send as (src/lib/send.ts fromOptions); never empty. */
  fromOptions: readonly MailAddress[];
  /** One of the person's sends went out from another address (the reader's from check): said until it is looked into. */
  fromMismatch?: boolean;
}>;

/**
 * "Yeni posta" on a page of its own (ticket 24): the writing window, its
 * attachments (picked or dropped, the upload's progress), the send with an
 * Idempotency-Key and then the send's record, polled for the reader's check
 * of the address it went from. A try that may have gone is never repeated
 * by itself; a new message always gets a new key.
 */
export function ComposeScreen({ fromOptions, fromMismatch = false }: ComposeScreenProps) {
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [files, setFiles] = useState<Picked[]>([]);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [record, setRecord] = useState<SendRecord | null>(null);
  const [settled, setSettled] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const dirty = useRef(false);
  const lastDraft = useRef<ComposerDraft | null>(null);
  const keyState = useRef<{ key: string; signature: string; last: SendOutcome['kind'] | null }>({ key: '', signature: '', last: null });
  const nextId = useRef(0);
  // Set from the first moment of a try to its answer: a second press in between sends nothing.
  const inFlight = useRef(false);

  // Leaving with an unsent text asks first (no drafts are kept yet: ticket 17).
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty.current && !record) event.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [record]);

  // A retry's wait counts down on screen.
  const retryAt = feedback?.retry?.at;
  useEffect(() => {
    if (!retryAt || retryAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= retryAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  // The send's record until the reader has checked it: GET, never the POST again.
  const recordId = record?.id;
  useEffect(() => {
    if (!recordId) return;
    let tries = 0;
    let stopped = false;
    const timer = window.setInterval(async () => {
      tries += 1;
      try {
        const response = await fetch(`${MAIL_FILE_PREFIX}/v1/me/sends/${recordId}`, { cache: 'no-store', headers: { Accept: 'application/json' } });
        const next = response.ok ? sendRecordFrom(await response.json()) : null;
        if (next && !stopped) {
          setRecord(next);
          if (!stillSettling(next.state)) {
            window.clearInterval(timer);
            setSettled(true);
            return;
          }
        }
      } catch {
        // The next try reads it again.
      }
      if (tries >= POLL_TRIES) {
        window.clearInterval(timer);
        setSettled(true);
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [recordId]);

  const addFiles = (picked: File[]) => {
    dirty.current = true;
    setFeedback(null);
    setFiles((current) => [...current, ...picked.map((file) => ({ id: `ek-${(nextId.current += 1)}`, file, status: 'ready' as const }))]);
  };

  const send = async (draft: ComposerDraft) => {
    if (inFlight.current) return;
    inFlight.current = true;
    lastDraft.current = draft;
    const message = sendMessageOf(draft);
    const signature = sendSignature(
      message,
      files.map(({ file }) => file),
    );
    const previous = keyState.current;
    const key = keepsKey(previous.last, previous.signature === signature) ? previous.key : newKey();
    keyState.current = { key, signature, last: null };
    setSending(true);
    setFeedback(null);
    setFiles((current) => current.map((item) => ({ ...item, status: 'uploading', progress: 0, error: undefined })));
    const answer = await post(
      message,
      files.map(({ file }) => file),
      key,
      (percent) => setFiles((current) => current.map((item) => ({ ...item, progress: percent }))),
    );
    const outcome = sendOutcome(answer.status, answer.body, answer.retryAfter);
    keyState.current = { key, signature, last: outcome.kind };
    inFlight.current = false;
    setSending(false);
    setFiles((current) => current.map((item) => ({ ...item, status: 'ready', progress: undefined })));

    switch (outcome.kind) {
      case 'accepted':
        setRecord(outcome.record);
        setSettled(!stillSettling(outcome.record.state));
        return;
      case 'inProgress':
        setRecord({ id: outcome.sendId, state: 'sending', from: draft.from, retryable: false });
        setSettled(false);
        return;
      case 'retry':
        setFeedback({ text: sendProblemText(outcome.problem, files.map(({ file }) => file), outcome.waitSeconds), retry: { at: Date.now() + outcome.waitSeconds * 1000 } });
        setNow(Date.now());
        return;
      case 'noAnswer':
        setFeedback({ text: 'Yanıt gelmedi; ileti gitmiş olabilir. Yeniden denersen iki kez gitmez.', retry: { at: 0 } });
        return;
      case 'refused': {
        const blocked = outcome.problem.code === 'mail.attachment_blocked' ? outcome.problem.params.index : undefined;
        if (typeof blocked === 'number') {
          setFiles((current) => current.map((item, index) => (index === blocked ? { ...item, status: 'error', error: 'Bu tür dosya gönderilemez.' } : item)));
        }
        setFeedback({ text: sendProblemText(outcome.problem, files.map(({ file }) => file), outcome.waitSeconds) });
        return;
      }
    }
  };

  const startOver = () => {
    dirty.current = false;
    lastDraft.current = null;
    keyState.current = { key: '', signature: '', last: null };
    setFiles([]);
    setFeedback(null);
    setRecord(null);
    setSettled(false);
    setRound((value) => value + 1);
  };

  const mismatchNotice = fromMismatch ? (
    <Notice tone="warning" title="Bir gönderin beklenen adresten çıkmadı.">
      Gönderilmiş’teki kopyasına bak.
    </Notice>
  ) : null;

  if (record) {
    const state = settled && record.state === 'sent' ? 'confirmed' : record.state;
    const warn = state === 'from_mismatch' || state === 'unknown' || state === 'failed';
    return (
      <AppShellFill className="mx-auto w-full max-w-3xl gap-3">
        <StateCard
          level={2}
          icon={state === 'unknown' ? CircleHelp : warn ? TriangleAlert : state === 'confirmed' ? CircleCheck : Send}
          tone={warn ? 'warning' : 'brand'}
          title={<span role="status">{sendStateText(state)}</span>}
          className="py-16"
        >
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/sent" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
              Gönderilmiş
            </Link>
            <Button size="sm" variant="primary" onClick={startOver}>
              Yeni posta
            </Button>
          </div>
        </StateCard>
      </AppShellFill>
    );
  }

  const attachmentBytes = files.reduce((sum, { file }) => sum + file.size, 0);
  const limits: string[] = [];
  if (attachmentBytes > MAX_MESSAGE_BYTES) limits.push('Ekler 25 MB sınırını aşıyor.');
  if (files.length > MAX_ATTACHMENTS) limits.push(`Bir iletide en çok ${MAX_ATTACHMENTS} ek olabilir.`);
  const retry = feedback?.retry;
  const wait = retry ? Math.max(0, Math.ceil((retry.at - now) / 1000)) : 0;

  const notice =
    feedback || limits.length > 0 ? (
      <div className="flex flex-col gap-1">
        {limits.map((text) => (
          <p key={text} className="text-xs text-warning">
            {text}
          </p>
        ))}
        {feedback ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
            <span>{feedback.text}</span>
            {retry ? (
              <Button size="xs" variant="outline" disabled={wait > 0 || sending} onClick={() => lastDraft.current && void send(lastDraft.current)}>
                {wait > 0 ? `Yeniden dene (${wait} sn)` : 'Yeniden dene'}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null;

  return (
    <AppShellFill className="mx-auto w-full max-w-3xl gap-3">
      {mismatchNotice}
      <Composer
        key={round}
        title="Yeni posta"
        fromOptions={fromOptions}
        initial={{ from: fromOptions[0].address }}
        attachments={files.map(({ id, file, status, progress, error }) => ({ id, name: file.name, size: file.size, contentType: file.type || 'application/octet-stream', status, progress, error }))}
        onAddFiles={addFiles}
        onRemoveAttachment={(id) => setFiles((current) => current.filter((item) => item.id !== id))}
        onChange={() => {
          dirty.current = true;
        }}
        onSend={(draft) => void send(draft)}
        sending={sending}
        notice={notice}
        onClose={() => router.push('/inbox')}
      />
    </AppShellFill>
  );
}
