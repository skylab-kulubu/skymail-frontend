'use client';

import {
  Button,
  ConfirmDialog,
  IconButton,
  Input,
  SaveStatus,
  Select,
  type SaveState,
} from '@skylab-kulubu/skylcn-ui';
import { Bold, Italic, Link2, List, Paperclip, Send, Trash2, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { ParsedRecipient } from './addresses';
import { AttachmentChip, type AttachmentChipStatus } from './AttachmentChip';
import { draftProblems, draftProblemText, sanitizeEditorHtml, sanitizeSignature, signatureBlock, textAsHtml, type ComposerDraft } from './compose';
import { fullAddress } from './format';
import { RecipientInput } from './RecipientInput';
import type { MailAddress } from './types';

export type ComposerAttachment = Readonly<{
  id: string;
  name: string;
  size: number;
  contentType: string;
  status: AttachmentChipStatus;
  progress?: number;
  error?: string;
}>;

export type ComposerProps = Readonly<{
  /** "Yeni posta", "Yanıt", "İlet": the window's heading. */
  title: string;
  /** The addresses this person may send from (SPEC §7.1): their own, and info@ in the team box. */
  fromOptions: readonly MailAddress[];
  /**
   * Where the draft starts. `bodyHtml` is untrusted HTML (a quoted message, a
   * draft read back): the window keeps only text, lines, emphasis, links,
   * quotes and lists of it (sanitizeEditorHtml) before it reaches the page.
   * Without it the text starts empty with the sender's signature under it.
   */
  initial: Partial<Omit<ComposerDraft, 'bodyHtml'>> & { from: string; bodyHtml?: string };
  /** Signatures by sender address (SPEC §7.2); the body's signature follows Kimden. */
  signatures?: Readonly<Record<string, string>>;
  /** Addresses written to before, offered in the recipient boxes. */
  known?: readonly MailAddress[];
  /** Every change; the page saves the draft every few seconds (SPEC §7.3). */
  onChange?: (draft: ComposerDraft) => void;
  saveState?: SaveState;
  /** Why the last save failed, beside the title until the next one. */
  saveError?: ReactNode;
  attachments?: readonly ComposerAttachment[];
  onAddFiles?: (files: File[]) => void;
  onRemoveAttachment?: (id: string) => void;
  onRetryAttachment?: (id: string) => void;
  onSend: (draft: ComposerDraft) => void;
  /** A send is on its way: the window cannot be closed or its draft deleted, so a refusal is seen. */
  sending?: boolean;
  /** What the page has to say above the send button: how a send went, a limit passed. */
  notice?: ReactNode;
  /** A reply's text starts with the caret at its beginning (the recipients are given). */
  focusBody?: boolean;
  /** Under the text: what a reply or a forward answers, read only (it is quoted when the message is sent). */
  quoted?: ReactNode;
  /** Deletes the draft for good (SPEC §10: from Graph too), after a question. */
  onDiscard?: () => void | Promise<void>;
  onClose?: () => void;
}>;

type Format = { command: 'bold' | 'italic' | 'insertUnorderedList'; label: string; icon: LucideIcon };

const FORMATS: readonly Format[] = [
  { command: 'bold', label: 'Kalın', icon: Bold },
  { command: 'italic', label: 'İtalik', icon: Italic },
  { command: 'insertUnorderedList', label: 'Madde listesi', icon: List },
];

const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i;

/** What a typed link address becomes: an https link when the scheme is left out, null when it cannot be one. */
export function linkHref(text: string): string | null {
  const value = text.trim();
  if (!value) return null;
  if (SAFE_LINK.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;
  return `https://${value}`;
}

/**
 * The writing window (SPEC §7): Kimden, Kime with Bilgi and Gizli on demand,
 * the subject, a short formatting bar and the text with the sender's
 * signature, the attachments and where the draft's saving stands. Ctrl/⌘ +
 * Enter sends; what keeps the draft from going out is said above the button.
 */
export function Composer({
  title,
  fromOptions,
  initial,
  signatures = {},
  known = [],
  onChange,
  saveState = 'idle',
  saveError,
  attachments = [],
  onAddFiles,
  onRemoveAttachment,
  onRetryAttachment,
  onSend,
  sending = false,
  notice,
  onDiscard,
  onClose,
  focusBody = false,
  quoted,
}: ComposerProps) {
  const id = useId();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState<ParsedRecipient[]>([...(initial.to ?? [])]);
  const [cc, setCc] = useState<ParsedRecipient[]>([...(initial.cc ?? [])]);
  const [bcc, setBcc] = useState<ParsedRecipient[]>([...(initial.bcc ?? [])]);
  const [showCc, setShowCc] = useState((initial.cc ?? []).length > 0);
  const [showBcc, setShowBcc] = useState((initial.bcc ?? []).length > 0);
  const [subject, setSubject] = useState(initial.subject ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const [discarding, setDiscarding] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [activeFormat, setActiveFormat] = useState(0);
  const [dropping, setDropping] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const savedRange = useRef<Range | null>(null);
  const formatButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const firstFrom = useRef(initial.from);

  const draft = (patch: Partial<ComposerDraft> = {}): ComposerDraft => ({
    from,
    to,
    cc,
    bcc,
    subject,
    bodyHtml: editor.current?.innerHTML ?? '',
    ...patch,
  });
  const changed = (patch: Partial<ComposerDraft>) => {
    setProblems([]);
    onChange?.(draft(patch));
  };

  // The text is the editor's own once it is on screen: set once, then read back on every input.
  // A text the window starts with (a draft read back) has its signature in it already.
  useEffect(() => {
    if (!editor.current) return;
    editor.current.innerHTML = initial.bodyHtml !== undefined ? sanitizeEditorHtml(initial.bodyHtml) || '<div><br></div>' : `<div><br></div>${signatureBlock(signatures[firstFrom.current])}`;
    if (focusBody) {
      editor.current.focus();
      const range = document.createRange();
      range.setStart(editor.current, 0);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    // Only the first render's body and signature belong here; later changes are the editor's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeFrom = (address: string) => {
    setFrom(address);
    const block = editor.current?.querySelector<HTMLElement>('[data-signature]');
    if (block) {
      const signature = signatures[address];
      block.innerHTML = signature ? `--<br>${sanitizeSignature(signature)}` : '';
    }
    changed({ from: address, bodyHtml: editor.current?.innerHTML ?? '' });
  };

  // Files dragged onto the window are attached (SPEC §7.1); anything else dragged is left to the browser.
  const carriesFiles = (event: DragEvent) => Boolean(onAddFiles) && Array.from(event.dataTransfer.types).includes('Files');
  const dragOver = (event: DragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDropping(true);
  };
  const dragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    setDropping(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) addFiles(dropped);
  };

  // A file is a change too: the page hears what the window says first, so a draft made for the file carries it.
  const addFiles = (picked: File[]) => {
    changed({});
    onAddFiles?.(picked);
  };

  const attachmentBytes = attachments.reduce((sum, attachment) => sum + attachment.size, 0);

  const send = () => {
    // A second Ctrl/⌘ + Enter or click while the first send goes is no second send.
    if (sending) return;
    const current = draft();
    const found = draftProblems(current, attachmentBytes).map(draftProblemText);
    if (attachments.some((attachment) => attachment.status !== 'ready')) found.push('Bütün ekler yüklenmeden gönderilemez.');
    if (found.length > 0) {
      setProblems(found);
      return;
    }
    onSend(current);
  };

  const format = (command: Format['command']) => {
    editor.current?.focus();
    document.execCommand(command);
    changed({ bodyHtml: editor.current?.innerHTML ?? '' });
  };

  const rememberSelection = () => {
    const selection = window.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    savedRange.current = range && editor.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
  };

  const addLink = () => {
    const href = linkHref(linkText);
    setLinkOpen(false);
    setLinkText('');
    if (!href || !editor.current) return;
    editor.current.focus();
    const selection = window.getSelection();
    if (savedRange.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
    if (selection && !selection.isCollapsed) {
      document.execCommand('createLink', false, href);
    } else {
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.textContent = linkText.trim() || href;
      document.execCommand('insertHTML', false, anchor.outerHTML);
    }
    changed({ bodyHtml: editor.current.innerHTML });
  };

  // The formatting bar is one tab stop; the arrows move inside it (the ARIA toolbar pattern).
  const toolbarKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = FORMATS.length + 1;
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0 && event.key !== 'Home' && event.key !== 'End') return;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (activeFormat + step + count) % count;
    event.preventDefault();
    setActiveFormat(target);
    formatButtons.current[target]?.focus();
  };

  const formatButton = (index: number, label: string, Icon: LucideIcon, onClick: () => void): ReactNode => (
    <button
      key={label}
      ref={(element) => {
        formatButtons.current[index] = element;
      }}
      type="button"
      tabIndex={index === activeFormat ? 0 : -1}
      aria-label={label}
      title={label}
      // Keeps the editor's selection: the command acts on it.
      onMouseDown={(event) => event.preventDefault()}
      onFocus={() => setActiveFormat(index)}
      onClick={onClick}
      className="grid size-8 place-content-center rounded-md text-secondary-foreground outline-hidden hover:bg-accent-strong focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-10"
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );

  const ccToggle = (
    <span className="flex shrink-0 gap-1 pt-1">
      {!showCc ? (
        <Button size="xs" variant="ghost" onClick={() => setShowCc(true)}>
          Bilgi
        </Button>
      ) : null}
      {!showBcc ? (
        <Button size="xs" variant="ghost" onClick={() => setShowBcc(true)}>
          Gizli
        </Button>
      ) : null}
    </span>
  );

  return (
    <section
      aria-labelledby={`${id}-title`}
      onDragOver={dragOver}
      onDragLeave={dragLeave}
      onDrop={drop}
      className="relative flex min-h-0 flex-col rounded-lg border border-border bg-card"
    >
      {dropping ? (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-content-center rounded-lg border-2 border-dashed border-skylab-300 bg-card/90 text-sm text-foreground">
          Dosyaları ekle
        </div>
      ) : null}
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <h2 id={`${id}-title`} className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground-strong">
          {title}
        </h2>
        <SaveStatus state={saveState} error={saveError} />
        {onClose ? <IconButton icon={X} label="Kapat" variant="ghost" size="icon-sm" onClick={onClose} disabled={sending} /> : null}
      </header>

      <div className="flex flex-col gap-1 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span id={`${id}-from`} className="w-12 shrink-0 text-xs text-muted-foreground">
            Kimden
          </span>
          {fromOptions.length > 1 ? (
            <Select
              aria-label="Kimden"
              variant="inline"
              value={from}
              onValueChange={changeFrom}
              options={fromOptions.map((option) => ({ value: option.address, label: fullAddress(option) }))}
            />
          ) : (
            <span aria-labelledby={`${id}-from`} className="truncate text-sm text-foreground">
              {fromOptions[0] ? fullAddress(fromOptions[0]) : from}
            </span>
          )}
        </div>
        <RecipientInput label="Kime" value={to} onChange={(next) => (setTo(next), changed({ to: next }))} known={known} trailing={ccToggle} autoFocus={to.length === 0} />
        {showCc ? <RecipientInput label="Bilgi" value={cc} onChange={(next) => (setCc(next), changed({ cc: next }))} known={known} /> : null}
        {showBcc ? <RecipientInput label="Gizli" value={bcc} onChange={(next) => (setBcc(next), changed({ bcc: next }))} known={known} /> : null}
        <label className="flex min-w-0 items-center gap-2">
          <span className="w-12 shrink-0 text-xs text-muted-foreground">Konu</span>
          <input
            type="text"
            value={subject}
            onChange={(event) => {
              setSubject(event.target.value);
              changed({ subject: event.target.value });
            }}
            className="h-8 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-hidden"
          />
        </label>
      </div>

      <div role="toolbar" aria-label="Biçim" aria-controls={`${id}-body`} onKeyDown={toolbarKeys} className="flex items-center gap-0.5 border-b border-border-subtle px-2 py-1">
        {FORMATS.map((item, index) => formatButton(index, item.label, item.icon, () => format(item.command)))}
        {formatButton(FORMATS.length, 'Bağlantı', Link2, () => {
          rememberSelection();
          setLinkOpen(true);
        })}
      </div>
      {linkOpen ? (
        <form
          className="flex items-center gap-2 border-b border-border-subtle px-3 py-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            addLink();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setLinkOpen(false);
              editor.current?.focus();
            }
          }}
        >
          <Input aria-label="Bağlantı adresi" value={linkText} onChange={(event) => setLinkText(event.target.value)} inputSize="sm" placeholder="https://" autoFocus className="min-w-0 flex-1" />
          <Button type="submit" size="sm" variant="outline">
            Ekle
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setLinkOpen(false)}>
            Vazgeç
          </Button>
        </form>
      ) : null}

      <div
        ref={editor}
        id={`${id}-body`}
        role="textbox"
        aria-multiline="true"
        aria-label="İleti metni"
        contentEditable
        suppressContentEditableWarning
        onInput={() => changed({ bodyHtml: editor.current?.innerHTML ?? '' })}
        // Pasted HTML goes through the editor's allow-list: no style, image or script from another page.
        onPaste={(event) => {
          const html = event.clipboardData.getData('text/html');
          const text = event.clipboardData.getData('text/plain');
          if (!html && !text) return;
          event.preventDefault();
          document.execCommand('insertHTML', false, html ? sanitizeEditorHtml(html) : textAsHtml(text));
          changed({ bodyHtml: editor.current?.innerHTML ?? '' });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            send();
          }
        }}
        className="min-h-48 flex-1 overflow-y-auto px-3 py-3 text-sm leading-relaxed text-foreground outline-hidden [&_a]:text-skylab-300 [&_a]:underline [&_[data-signature]]:mt-4 [&_[data-signature]]:text-muted-foreground [&_ul]:list-disc [&_ul]:pl-5"
      />

      {quoted}

      {attachments.length > 0 ? (
        <ul aria-label="Ekler" className="flex flex-wrap gap-2 border-t border-border-subtle px-3 py-2">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="w-full sm:w-auto">
              <AttachmentChip
                attachment={attachment}
                status={attachment.status}
                progress={attachment.progress}
                error={attachment.error}
                onRemove={onRemoveAttachment ? () => onRemoveAttachment(attachment.id) : undefined}
                onRetry={onRetryAttachment ? () => onRetryAttachment(attachment.id) : undefined}
              />
            </li>
          ))}
        </ul>
      ) : null}

      <footer className="flex flex-col gap-2 border-t border-border px-3 py-2">
        {notice}
        {problems.length > 0 ? (
          <ul role="alert" className="flex flex-col gap-0.5 text-xs text-destructive">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}
        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={send} pending={sending}>
            <Send aria-hidden /> Gönder
          </Button>
          {onAddFiles ? (
            <>
              <IconButton icon={Paperclip} label="Dosya ekle" variant="ghost" size="icon-sm" onClick={() => files.current?.click()} />
              <input
                ref={files}
                type="file"
                multiple
                hidden
                tabIndex={-1}
                onChange={(event) => {
                  const picked = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  if (picked.length > 0) addFiles(picked);
                }}
              />
            </>
          ) : null}
          <span className="flex-1" />
          {onDiscard ? (
            <>
              <IconButton icon={Trash2} label="Taslağı sil" variant="ghost" size="icon-sm" onClick={() => setDiscarding(true)} disabled={sending} />
              <ConfirmDialog
                open={discarding}
                onOpenChange={setDiscarding}
                title="Taslak silinsin mi?"
                icon={Trash2}
                destructive
                actionLabel="Taslağı sil"
                onAction={onDiscard}
                failureMessage={(error) => (error instanceof Error ? error.message : 'Taslak silinemedi.')}
              />
            </>
          ) : null}
        </div>
      </footer>
    </section>
  );
}
