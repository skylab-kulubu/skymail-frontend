/**
 * The document SafeHtmlFrame puts in its sandboxed frame. The server has
 * already filtered the body by its allow-list (SPEC §6.4); this adds a
 * second wall: a policy of the frame's own that runs no script, loads no
 * frame, object or font from outside, and loads remote images only once the
 * reader asks. Links open in a new tab without a way back to this page.
 */

/** The few entities an address can hide behind in an attribute or a style. */
function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&(quot|apos|colon|sol|amp);/gi, (_, name: string) => ({ quot: '"', apos: "'", colon: ':', sol: '/', amp: '&' })[name.toLowerCase()] ?? '');
}

/** An address off this site: http(s) or protocol-relative. */
function isRemote(url: string): boolean {
  return /^\s*(?:https?:)?\/\//i.test(decodeEntities(url));
}

/** Elements that load an image: img, picture's source, SVG image, a video's poster, an image button. */
const IMAGE_ELEMENT = /<(img|source|image|video|input)\b[^>]*>/gi;
const URL_ATTRIBUTE = /\s(src|srcset|poster|href|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

function loadsRemote(tag: string): boolean {
  for (const match of tag.matchAll(URL_ATTRIBUTE)) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    // Every candidate of a srcset counts, not only the first.
    const urls = name === 'srcset' ? decodeEntities(value).split(',').map((candidate) => candidate.trim().split(/\s+/)[0]) : [value];
    if (urls.some(isRemote)) return true;
  }
  return false;
}

const QUOTE = String.raw`(?:["']|&quot;|&#0*34;|&#0*39;|&apos;)?`;
const REMOTE_START = String.raw`\s*${QUOTE}\s*(?:https?:|https?&colon;)?(?:\/\/|&sol;&sol;|&#0*47;&#0*47;)`;
/** `background=`, CSS `url()` and a string in `image-set()` that point off this site. */
const REMOTE_BACKGROUND = [
  new RegExp(String.raw`\sbackground\s*=${REMOTE_START}`, 'gi'),
  new RegExp(String.raw`url\(${REMOTE_START}`, 'gi'),
  new RegExp(String.raw`image-set\(\s*(?:["']|&quot;|&#0*34;|&#0*39;|&apos;)\s*(?:https?:)?\/\/`, 'gi'),
];

/**
 * How many remote images the body asks for; the frame's bar says so while
 * they are held back. It is a count for the reader: the frame's policy is
 * what keeps them out.
 */
export function countRemoteImages(html: string): number {
  const elements = (html.match(IMAGE_ELEMENT) ?? []).filter(loadsRemote).length;
  return REMOTE_BACKGROUND.reduce((count, pattern) => count + (html.match(pattern)?.length ?? 0), elements);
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

export type FrameDocumentInput = Readonly<{ html?: string; text?: string; allowRemoteImages: boolean }>;

/** The whole `srcdoc`: the policy, the base styles and the body. */
export function frameDocument({ html, text, allowRemoteImages }: FrameDocumentInput): string {
  const body = html !== undefined ? hardenLinks(html) : textToHtml(text ?? '');
  return [
    '<!doctype html><html lang="tr"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${framePolicy(allowRemoteImages)}">`,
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
