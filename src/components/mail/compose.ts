/**
 * The writing window's rules (SPEC §7): who a draft goes to, its size and
 * the signature it carries.
 */
import { MAX_RECIPIENTS, type ParsedRecipient } from './addresses';
import type { MailAddress } from './types';

export type ComposerRecipient = ParsedRecipient;

export type ComposerDraft = Readonly<{
  from: string;
  to: readonly ComposerRecipient[];
  cc: readonly ComposerRecipient[];
  bcc: readonly ComposerRecipient[];
  subject: string;
  /** The body as the editor holds it, signature included. */
  bodyHtml: string;
}>;

export type DraftProblem =
  | { kind: 'no-recipient' }
  | { kind: 'invalid-recipient'; addresses: string[] }
  | { kind: 'too-many-recipients'; count: number }
  | { kind: 'too-large'; bytes: number };

/** Attachments over this go up in an upload session (SPEC §7.1). */
export const DIRECT_ATTACHMENT_BYTES = 3 * 1024 * 1024;
/** The most one message carries, attachments included (SPEC §7.1). */
export const MAX_MESSAGE_BYTES = 25 * 1024 * 1024;

/** What keeps a draft from going out; empty when it can be sent. */
export function draftProblems(draft: ComposerDraft, attachmentBytes = 0): DraftProblem[] {
  const all = [...draft.to, ...draft.cc, ...draft.bcc];
  const problems: DraftProblem[] = [];
  if (all.length === 0) problems.push({ kind: 'no-recipient' });
  const invalid = all.filter((recipient) => !recipient.valid).map((recipient) => recipient.address);
  if (invalid.length > 0) problems.push({ kind: 'invalid-recipient', addresses: invalid });
  if (all.length > MAX_RECIPIENTS) problems.push({ kind: 'too-many-recipients', count: all.length });
  if (attachmentBytes > MAX_MESSAGE_BYTES) problems.push({ kind: 'too-large', bytes: attachmentBytes });
  return problems;
}

/** One line per problem, as the window says it under the send button. */
export function draftProblemText(problem: DraftProblem): string {
  switch (problem.kind) {
    case 'no-recipient':
      return 'En az bir alıcı yaz.';
    case 'invalid-recipient':
      return `Geçersiz adres: ${problem.addresses.join(', ')}`;
    case 'too-many-recipients':
      return `Bir iletide en çok ${MAX_RECIPIENTS} alıcı olur (${problem.count}).`;
    case 'too-large':
      return 'Ekler 25 MB sınırını aşıyor.';
  }
}

/** A recipient as the draft keeps it. */
export function asRecipient(address: MailAddress): ComposerRecipient {
  return { ...address, valid: true };
}

const SIGNATURE_TAGS: ReadonlySet<string> = new Set(['b', 'strong', 'i', 'em', 'u', 'a', 'br', 'p', 'div', 'span']);
/** What the editor takes in its starting text: the signature's tags, quotes and lists. */
const BODY_TAGS: ReadonlySet<string> = new Set([...SIGNATURE_TAGS, 'blockquote', 'ul', 'ol', 'li']);
const SAFE_HREF = /^(?:https?:|mailto:)/i;
/** Elements whose content is not text a reader should see. */
const DROPPED_WITH_CONTENT = /<(script|style|template|noscript|iframe|object|svg|math|title|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

function escapeText(text: string): string {
  return text.replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Untrusted HTML cut down to `tags` with no attributes at all, except an
 * http(s) or mailto `href` on links: no style, image, event handler or
 * other address can reach the page. Any other tag is dropped and its text
 * kept, escaped; script-like elements go with their content. Comments and
 * declarations become text.
 */
export function sanitizeLimitedHtml(html: string, tags: ReadonlySet<string>): string {
  const source = html.replace(DROPPED_WITH_CONTENT, '');
  const out: string[] = [];
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^<>]*)>/g;
  let last = 0;
  for (let match = tag.exec(source); match; match = tag.exec(source)) {
    out.push(escapeText(source.slice(last, match.index)));
    last = tag.lastIndex;
    const [, closing, rawName, attributes] = match;
    const name = rawName.toLowerCase();
    if (!tags.has(name)) continue;
    if (closing) {
      if (name !== 'br') out.push(`</${name}>`);
      continue;
    }
    if (name === 'a') {
      const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attributes);
      const value = (href?.[1] ?? href?.[2] ?? href?.[3] ?? '').trim();
      out.push(SAFE_HREF.test(value) ? `<a href="${escapeAttribute(value)}">` : '<a>');
      continue;
    }
    out.push(`<${name}>`);
  }
  out.push(escapeText(source.slice(last)));
  return out.join('');
}

/**
 * A signature's limited HTML (SPEC §7.2: bold, italic, link, line). The
 * server stores signatures filtered already; this keeps the editor safe on
 * its own.
 */
export function sanitizeSignature(html: string): string {
  return sanitizeLimitedHtml(html, SIGNATURE_TAGS);
}

/**
 * The writing window's starting text (a reply's quote, a draft read back):
 * untrusted, so only text, lines, emphasis, links, quotes and lists stay.
 */
export function sanitizeEditorHtml(html: string): string {
  return sanitizeLimitedHtml(html, BODY_TAGS);
}

/** A text body as the editor holds it: one line per line. */
export function textAsHtml(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `<div>${line ? line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : '<br>'}</div>`)
    .join('');
}

/** The signature block the editor holds under the text; the window swaps it when Kimden changes. */
export function signatureBlock(signatureHtml: string | undefined): string {
  const clean = signatureHtml ? sanitizeSignature(signatureHtml) : '';
  return clean ? `<div data-signature="">--<br>${clean}</div>` : '<div data-signature=""></div>';
}
