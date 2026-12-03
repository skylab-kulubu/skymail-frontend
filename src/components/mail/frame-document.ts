/**
 * The document SafeHtmlFrame puts in its sandboxed frame. The server has
 * already filtered the body by its allow-list (SPEC §6.4, §6.6); this adds a
 * second wall: a policy of the frame's own that runs no script and loads
 * nothing from outside this site. Links open in a new tab without a way back
 * to this page.
 */

/**
 * The attribute the backend leaves on a remote image it holds back: the image
 * has no src, only this site's path to the backend's image proxy
 * (src/lib/api/mail.ts mapBodyPaths). The sender's server never sees the
 * reader; it sees SkyMail (ticket 23's 03.12 decision).
 */
export const REMOTE_IMAGE_ATTRIBUTE = 'data-skymail-remote-src';

/** Where a held-back image may load from: this site's file route, nothing else. */
export const REMOTE_IMAGE_PREFIX = '/api/mail/';

/** How many remote images the body holds back; the frame's bar says so until the reader asks. */
export function countRemoteImages(html: string): number {
  return html.match(/\sdata-skymail-remote-src="\/api\/mail\//gi)?.length ?? 0;
}

/** At most this many remote images load at once: each one is a fetch the backend makes. */
export const REMOTE_IMAGE_CONCURRENCY = 8;

/**
 * Starts `items` at most `limit` at a time: `start` is handed each item and
 * a `done` to call when it has loaded or failed, which starts the next.
 */
export function startInTurn<T>(items: readonly T[], limit: number, start: (item: T, done: () => void) => void): void {
  let next = 0;
  const launch = () => {
    if (next >= items.length) return;
    const item = items[next++];
    let finished = false;
    start(item, () => {
      if (finished) return;
      finished = true;
      launch();
    });
  };
  for (let i = 0; i < Math.min(Math.max(1, limit), items.length); i++) launch();
}

/**
 * The frame's own policy. Images come from this site alone (`'self'`): the
 * cid: path and, once the reader asks, the backend's image proxy through this
 * site, never a sender's host. It stays so whatever the page's policy says
 * (CSP_MODE=report-only only reports the page's): no remote image reaches the
 * reader's browser directly (SPEC §6.6).
 */
export function framePolicy(): string {
  return [
    "default-src 'none'",
    "img-src 'self' data: blob:",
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

/** Every link and image-map area opens in a new tab without `window.opener`; an earlier attribute wins in HTML, so ours goes first. */
function hardenLinks(html: string): string {
  return html.replace(/<(a|area)\b/gi, '<$1 rel="noopener noreferrer" target="_blank"');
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

export type FrameDocumentInput = Readonly<{ html?: string; text?: string }>;

/** The whole `srcdoc`: the policy, the base styles and the body. */
export function frameDocument({ html, text }: FrameDocumentInput): string {
  const body = html !== undefined ? hardenLinks(html) : textToHtml(text ?? '');
  return [
    '<!doctype html><html lang="tr"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${framePolicy()}">`,
    '<meta name="referrer" content="no-referrer">',
    '<meta http-equiv="x-dns-prefetch-control" content="off">',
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
