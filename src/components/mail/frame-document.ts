/**
 * The document SafeHtmlFrame puts in its sandboxed frame. The server has
 * already filtered the body by its allow-list (SPEC §6.4); this adds a
 * second wall: a policy of the frame's own that runs no script, loads no
 * frame, object or font from outside, and loads remote images only once the
 * reader asks. Links open in a new tab without a way back to this page.
 */

const REMOTE = String.raw`\s*["']?\s*(?:https?:)?\/\/`;
const REMOTE_IMG_ATTRIBUTE = new RegExp(String.raw`\s(?:src|srcset)\s*=${REMOTE}`, 'i');
/** `background=` and CSS `url()` that point off this site. */
const REMOTE_BACKGROUND = [new RegExp(String.raw`\sbackground\s*=${REMOTE}`, 'gi'), new RegExp(String.raw`url\(${REMOTE}`, 'gi')];

/** How many remote images the body asks for; the frame's bar says so while they are held back. */
export function countRemoteImages(html: string): number {
  const images = (html.match(/<img\b[^>]*>/gi) ?? []).filter((tag) => REMOTE_IMG_ATTRIBUTE.test(tag)).length;
  return REMOTE_BACKGROUND.reduce((count, pattern) => count + (html.match(pattern)?.length ?? 0), images);
}

/**
 * The frame's own policy. `'self'` lets `cid:` images come through this
 * site (SPEC §6.4); remote images only with `allowRemoteImages`. The page's
 * policy still applies inside the frame as well (it inherits it).
 */
export function framePolicy(allowRemoteImages: boolean): string {
  return [
    "default-src 'none'",
    `img-src 'self' data: blob:${allowRemoteImages ? ' https: http:' : ''}`,
    "style-src 'unsafe-inline'",
    "font-src 'self' data:",
    "script-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
}

const FRAME_STYLE = [
  'html{color-scheme:light}',
  'body{margin:0;padding:16px;background:#fff;color:#1c1b1a;font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}',
  'img,video{max-width:100%;height:auto}',
  'table{max-width:100%}',
  'pre{white-space:pre-wrap}',
  'blockquote{margin:0 0 0 .5em;padding-left:.75em;border-left:2px solid #d6d3cf;color:#57534e}',
  'a{color:#5b3f8c}',
].join('');

/** Every link opens in a new tab without `window.opener`; an earlier `rel` attribute wins in HTML, so ours goes first. */
function hardenLinks(html: string): string {
  return html.replace(/<a\b/gi, '<a rel="noopener noreferrer" target="_blank"');
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** A plain-text body as HTML: escaped, line breaks kept, web addresses as links. */
export function textToHtml(text: string): string {
  const escaped = escapeHtml(text);
  const linked = escaped.replace(/\bhttps?:\/\/[^\s<>"]+/g, (url) => `<a href="${url}">${url}</a>`);
  return `<div style="white-space:pre-wrap">${linked}</div>`;
}

export type FrameDocumentInput = Readonly<{ html?: string; text?: string; allowRemoteImages: boolean }>;

/** The whole `srcdoc`: the policy, the base styles and the body. */
export function frameDocument({ html, text, allowRemoteImages }: FrameDocumentInput): string {
  const body = html !== undefined ? hardenLinks(html) : textToHtml(text ?? '');
  return [
    '<!doctype html><html lang="tr"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${framePolicy(allowRemoteImages)}">`,
    '<meta name="referrer" content="no-referrer">',
    '<base target="_blank">',
    `<style>${FRAME_STYLE}</style>`,
    `</head><body>${body}</body></html>`,
  ].join('');
}

/**
 * The frame's sandbox: no scripts, forms or top navigation. Same-origin lets
 * this page read the body's height to size the frame; without scripts the
 * body cannot use it. Popups escape the sandbox so a link opens a normal tab.
 */
export const FRAME_SANDBOX = 'allow-same-origin allow-popups allow-popups-to-escape-sandbox';
