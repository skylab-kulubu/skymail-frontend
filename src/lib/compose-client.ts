/**
 * The writing window's requests to this site's data route (src/app/api/mail;
 * the browser never reaches skymail-backend). XMLHttpRequest, so an upload's
 * progress can be shown. Never throws: no answer at all is status 0.
 */
import { MAIL_FILE_PREFIX } from '@/lib/api/mail';

export type Answer = Readonly<{ status: number; body: unknown; retryAfter: string | null }>;

export type RequestOptions = Readonly<{
  /** A JSON body. */
  json?: unknown;
  /** A multipart body: the message as the part `message` (when given) and the files as parts `attachments`. */
  files?: readonly File[];
  message?: unknown;
  /** A send's Idempotency-Key. */
  key?: string;
  /** The most this waits for an answer, in milliseconds: ANSWER_WAIT_MS, with files SEND_WAIT_MS, unless given. */
  timeout?: number;
  /** The upload's progress, 0 to 100. */
  progress?: (percent: number) => void;
}>;

/**
 * How long an answer is waited for; past it there is none (status 0), and the
 * window says so and tries again instead of saving for ever. A little more
 * than the site's own limits (src/app/api/mail: a minute for a draft, 5 for
 * a send or files), so these end only a dead connection's.
 */
export const ANSWER_WAIT_MS = 75_000;
export const SEND_WAIT_MS = 6 * 60_000;

/** One request to /api/mail<path> (the backend's path, with its query). */
export function request(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, options: RequestOptions = {}): Promise<Answer> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${MAIL_FILE_PREFIX}${path}`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.timeout = options.timeout ?? (options.files ? SEND_WAIT_MS : ANSWER_WAIT_MS);
    if (options.key) xhr.setRequestHeader('Idempotency-Key', options.key);
    const progress = options.progress;
    if (progress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) progress(Math.round((event.loaded / event.total) * 100));
      };
    }
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = null;
      }
      resolve({ status: xhr.status, body, retryAfter: xhr.getResponseHeader('Retry-After') });
    };
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => resolve({ status: 0, body: null, retryAfter: null });
    if (options.files) {
      const form = new FormData();
      if (options.message !== undefined) form.append('message', JSON.stringify(options.message));
      for (const file of options.files) form.append('attachments', file, file.name);
      xhr.send(form);
      return;
    }
    if (options.json !== undefined) {
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify(options.json));
      return;
    }
    xhr.send();
  });
}

/** A new Idempotency-Key: one per message, kept only for a retry of the same one. */
export function newKey(): string {
  return crypto.randomUUID();
}

/**
 * A request that outlives the page (fetch keepalive), for the last save when
 * the page goes away. Its answer is never read; a body past the browser's
 * keepalive limit (64 KB) is not sent, and the draft keeps its last save.
 */
export function keepalive(method: 'POST' | 'PATCH', path: string, json: unknown): void {
  try {
    void fetch(`${MAIL_FILE_PREFIX}${path}`, {
      method,
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(json),
    }).catch(() => undefined);
  } catch {
    // Over the limit: nothing more can go.
  }
}
