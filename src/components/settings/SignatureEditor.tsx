'use client';

import { Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Input, SaveStatus, type SaveState } from '@skylab-kulubu/skylcn-ui';
import { Bold, Italic, Link2, Underline, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { sanitizeSignature, textAsHtml } from '@/components/mail/compose';
import { linkHref } from '@/components/mail/Composer';
import { MAX_SIGNATURE_CHARACTERS, signatureFailureText, type SignatureOutcome } from '@/lib/signatures';

type Format = { command: 'bold' | 'italic' | 'underline'; label: string; icon: LucideIcon };

const FORMATS: readonly Format[] = [
  { command: 'bold', label: 'Kalın', icon: Bold },
  { command: 'italic', label: 'İtalik', icon: Italic },
  { command: 'underline', label: 'Altı çizili', icon: Underline },
];

export type SignatureEditorProps = Readonly<{
  title: string;
  description?: string;
  /** The signature as kept (safe HTML from the server; filtered again here). */
  initialHtml: string;
  /** Keeps it (a server action); "" removes it. */
  save: (html: string) => Promise<SignatureOutcome>;
}>;

/** What the editor holds as the signature: nothing when it holds only empty lines. */
export function signatureOfEditor(html: string): string {
  const text = html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  return text ? html : '';
}

/**
 * One signature (SPEC §7.2): bold, italic, underline, links and lines, as
 * the server keeps them. The writing window puts it under the text when it
 * writes from its address.
 */
export function SignatureEditor({ title, description, initialHtml, save }: SignatureEditorProps) {
  const id = useId();
  const editor = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | undefined>();
  const [changed, setChanged] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  // The bar is one tab stop; the arrows move inside it (the ARIA toolbar pattern, as in the writing window).
  const toolbarKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = FORMATS.length + 1;
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0 && event.key !== 'Home' && event.key !== 'End') return;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (active + step + count) % count;
    event.preventDefault();
    setActive(target);
    buttons.current[target]?.focus();
  };
  const roving = (index: number) => ({
    ref: (element: HTMLButtonElement | null) => {
      buttons.current[index] = element;
    },
    tabIndex: index === active ? 0 : -1,
    onFocus: () => setActive(index),
  });

  useEffect(() => {
    if (editor.current) editor.current.innerHTML = sanitizeSignature(initialHtml);
    // Set once; the text is the editor's own afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const format = (command: Format['command']) => {
    editor.current?.focus();
    document.execCommand(command);
    setChanged(true);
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
    if (selection && !selection.isCollapsed) document.execCommand('createLink', false, href);
    else {
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.textContent = linkText.trim() || href;
      document.execCommand('insertHTML', false, anchor.outerHTML);
    }
    setChanged(true);
  };

  const submit = async () => {
    const html = signatureOfEditor(sanitizeSignature(editor.current?.innerHTML ?? ''));
    if (html.length > MAX_SIGNATURE_CHARACTERS) {
      setState('error');
      setError(signatureFailureText(400));
      return;
    }
    setState('saving');
    setError(undefined);
    let outcome: SignatureOutcome;
    try {
      outcome = await save(html);
    } catch {
      outcome = { ok: false, status: 0 };
    }
    if (outcome.ok) {
      setState('saved');
      setChanged(false);
      return;
    }
    setState('error');
    setError(signatureFailureText(outcome.status));
  };

  return (
    <Card>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle id={`${id}-title`}>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="rounded-md border border-border">
          <div role="toolbar" aria-label="Biçim" aria-controls={`${id}-body`} onKeyDown={toolbarKeys} className="flex items-center gap-0.5 border-b border-border-subtle px-2 py-1">
            {FORMATS.map(({ command, label, icon: Icon }, index) => (
              <button
                key={command}
                {...roving(index)}
                type="button"
                aria-label={label}
                title={label}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => format(command)}
                className="grid size-8 place-content-center rounded-md text-secondary-foreground outline-hidden hover:bg-accent-strong focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-10"
              >
                <Icon aria-hidden className="size-4" />
              </button>
            ))}
            <button
              {...roving(FORMATS.length)}
              type="button"
              aria-label="Bağlantı"
              title="Bağlantı"
              onMouseDown={(event) => {
                event.preventDefault();
                const selection = window.getSelection();
                const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
                savedRange.current = range && editor.current?.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
              }}
              onClick={() => setLinkOpen(true)}
              className="grid size-8 place-content-center rounded-md text-secondary-foreground outline-hidden hover:bg-accent-strong focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-10"
            >
              <Link2 aria-hidden className="size-4" />
            </button>
          </div>
          {linkOpen ? (
            <form
              className="flex items-center gap-2 border-b border-border-subtle px-3 py-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                addLink();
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
            aria-labelledby={`${id}-title`}
            contentEditable
            suppressContentEditableWarning
            onInput={() => setChanged(true)}
            // Pasted HTML keeps only what a signature may hold.
            onPaste={(event) => {
              const html = event.clipboardData.getData('text/html');
              const text = event.clipboardData.getData('text/plain');
              if (!html && !text) return;
              event.preventDefault();
              document.execCommand('insertHTML', false, html ? sanitizeSignature(html) : textAsHtml(text));
              setChanged(true);
            }}
            className="min-h-24 px-3 py-2 text-sm leading-relaxed text-foreground outline-hidden [&_a]:text-skylab-300 [&_a]:underline"
          />
        </div>
      </CardContent>
      <CardFooter className="flex items-center gap-3">
        <Button size="sm" variant="primary" onClick={() => void submit()} pending={state === 'saving'} disabled={!changed && state !== 'error'}>
          Kaydet
        </Button>
        <SaveStatus state={state} error={error} />
      </CardFooter>
    </Card>
  );
}
