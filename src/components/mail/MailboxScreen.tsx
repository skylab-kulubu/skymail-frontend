import type { MailView } from '@/components/mail/types';
import { MailboxView } from '@/components/mail/MailboxView';
import { PersonMissing } from '@/components/shell/PageStates';
import type { MailScope } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { MAIL_FILE_PREFIX } from '@/lib/api/mail';
import { FEATURES } from '@/lib/features';
import { changeOwnState, emptyOwnTrash } from '@/lib/mail-actions';
import { parseMailQuery } from '@/lib/mail-query';
import { isFailure, loadConversation, loadDraft, loadDrafts, loadList, loadSignatures, scopeBase } from '@/lib/mail-server';
import { fromOptions } from '@/lib/send';

export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

/**
 * A view of "Benim postalarım", the person's own or, for DK, an address
 * holder's (ticket 23): the server reads the list and the open conversation
 * the address names, and hands them to MailboxView. `writable` comes from
 * src/lib/access.ts canWrite for the scope. Where the person writes, the
 * writing window beside the list gets whom they send as and their signature
 * (ticket 24); the drafts view lists their drafts (GET /v1/me/drafts) and
 * opens the one the address names.
 */
export async function MailboxScreen({
  scope,
  view,
  label,
  path,
  searchParams,
  writable,
}: Readonly<{ scope: MailScope; view: MailView; label: string; path: string; searchParams: SearchParams; writable: boolean }>) {
  const base = scopeBase(scope);
  if (!base) return <PersonMissing />;
  const query = parseMailQuery(searchParams);
  const own = writable && scope.kind === 'personal';
  const drafts = own && view === 'drafts';
  const [access, list, conversation, draft, signatures] = await Promise.all([
    pageAccess(),
    drafts ? loadDrafts(base, query) : loadList(base, view, query),
    query.thread && !drafts ? loadConversation(base, query.thread) : null,
    drafts && query.draft ? loadDraft(base, query.draft) : null,
    own ? loadSignatures(false) : null,
  ]);
  if (isFailure(list) && list.status === 404 && scope.kind === 'person') return <PersonMissing />;
  const from = own && access ? fromOptions(access, FEATURES, 'personal') : [];
  return (
    <MailboxView
      label={label}
      view={view}
      path={path}
      query={query}
      list={isFailure(list) ? null : list}
      conversation={conversation && !isFailure(conversation) ? { id: conversation.id, messages: conversation.messages } : null}
      conversationFailure={conversation && isFailure(conversation) ? conversation.status : null}
      // The server actions reach the page only where it may write; they post to /v1/me alone.
      actions={own ? { change: changeOwnState, emptyTrash: emptyOwnTrash } : undefined}
      compose={own && from.length > 0 ? { box: 'personal', fromOptions: from, signatures: signatures ?? {} } : undefined}
      draft={draft && !isFailure(draft) ? draft : null}
      draftFailure={draft && isFailure(draft) ? draft.status : null}
      messagesPath={`${MAIL_FILE_PREFIX}${base}/messages`}
    />
  );
}
