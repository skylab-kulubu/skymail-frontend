/**
 * The writing window's calls that this site passes on to skymail-backend
 * (src/app/api/mail; SkyMail is a BFF): sending, replies and forwards,
 * drafts and a send's record, under /v1/me ("Benim postalarım") and /v1/team
 * ("info@ / Sahipsiz"; the backend checks the role). Only these shapes
 * pass, each with the query it may carry; anything else is refused. Pure,
 * for the tests.
 */

export type DataRouteKind =
  /** GET …/sends/{uuid}: a send's record, polled after a send. */
  | 'sendRecord'
  /** GET …/messages/{id}/compose?mode=: what a reply or a forward starts with. */
  | 'composeDefaults'
  /** GET …/drafts/{id}: a draft opened. */
  | 'draft'
  /** POST …/messages, …/messages/{id}/reply|reply-all|forward: a send (JSON or multipart, up to 32 MB). */
  | 'send'
  /** POST …/drafts/{id}/send?revision=: a draft sent. */
  | 'draftSend'
  /** POST …/drafts: a new draft (JSON). */
  | 'draftCreate'
  /** PATCH …/drafts/{id}: a save (JSON). */
  | 'draftSave'
  /** DELETE …/drafts/{id}?revision=: a draft deleted for good. */
  | 'draftDelete'
  /** POST …/drafts/{id}/attachments: files put on a draft (multipart, up to 32 MB). */
  | 'draftAttach'
  /** DELETE …/drafts/{id}/attachments/{aid}: a file taken off a draft. */
  | 'draftDetach';

export type DataRoute = Readonly<{ kind: DataRouteKind; path: string }>;

const BASE = '/v1/(?:me|team)';
const ID = '[1-9][0-9]{0,17}';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** An attachment id as the path carries it: Graph's alphabet, percent-encoded, one segment. */
const ATTACHMENT_ID = '[A-Za-z0-9_=+.%-]{1,3072}';

type Shape = Readonly<{ method: string; kind: DataRouteKind; path: RegExp; query?: RegExp }>;

const SHAPES: readonly Shape[] = [
  { method: 'GET', kind: 'sendRecord', path: new RegExp(`^${BASE}/sends/${UUID}$`) },
  { method: 'GET', kind: 'composeDefaults', path: new RegExp(`^${BASE}/messages/${ID}/compose$`), query: /^\?mode=(?:reply|reply-all|forward)$/ },
  { method: 'GET', kind: 'draft', path: new RegExp(`^${BASE}/drafts/${ID}$`) },
  { method: 'POST', kind: 'send', path: new RegExp(`^${BASE}/messages(?:/${ID}/(?:reply|reply-all|forward))?$`) },
  { method: 'POST', kind: 'draftSend', path: new RegExp(`^${BASE}/drafts/${ID}/send$`), query: /^\?revision=[1-9][0-9]{0,8}$/ },
  { method: 'POST', kind: 'draftCreate', path: new RegExp(`^${BASE}/drafts$`) },
  { method: 'PATCH', kind: 'draftSave', path: new RegExp(`^${BASE}/drafts/${ID}$`) },
  { method: 'DELETE', kind: 'draftDelete', path: new RegExp(`^${BASE}/drafts/${ID}$`), query: /^\?revision=[1-9][0-9]{0,8}$/ },
  { method: 'POST', kind: 'draftAttach', path: new RegExp(`^${BASE}/drafts/${ID}/attachments$`) },
  { method: 'DELETE', kind: 'draftDetach', path: new RegExp(`^${BASE}/drafts/${ID}/attachments/(${ATTACHMENT_ID})$`) },
];

/** Whether an attachment id stays one segment once decoded (no `%25`, no `.` or `..`). */
function oneSegment(id: string): boolean {
  if (/%25/i.test(id)) return false;
  try {
    const decoded = decodeURIComponent(id);
    return !decoded.includes('/') && decoded !== '.' && decoded !== '..';
  } catch {
    return false;
  }
}

/**
 * What a request to /api/mail<path> asks of the backend: the kind and the
 * backend path with its query. `path` is the part after the prefix, as the
 * browser encoded it. Null for any other method, path or query.
 */
export function dataRoute(method: string, path: string, search: string): DataRoute | null {
  const query = search === '?' ? '' : search;
  for (const shape of SHAPES) {
    if (shape.method !== method) continue;
    const match = shape.path.exec(path);
    if (!match) continue;
    if (shape.kind === 'draftDetach' && !oneSegment(match[1])) return null;
    if (shape.query ? !shape.query.test(query) : query !== '') return null;
    return { kind: shape.kind, path: `${path}${query}` };
  }
  return null;
}

/** The kinds whose body may carry files: they stream past the proxy (src/proxy.ts), up to 32 MB. */
export const LARGE_BODY_KINDS: ReadonlySet<DataRouteKind> = new Set(['send', 'draftAttach']);

/** The kinds with a JSON body: a draft's text and a reply's quote, up to 8 MB (the backend's MaxDraftRequest). */
export const JSON_BODY_KINDS: ReadonlySet<DataRouteKind> = new Set(['draftCreate', 'draftSave']);

/** The most a draft's JSON carries (skymail-backend handlers.MaxDraftRequest). */
export const MAX_DRAFT_REQUEST_BYTES = 8 * 1024 * 1024;
