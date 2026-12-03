import type { MailView } from '@/components/mail/types';
import { MailboxView } from '@/components/mail/MailboxView';
import { PersonMissing } from '@/components/shell/PageStates';
import type { MailScope } from '@/lib/access';
import { MAIL_FILE_PREFIX } from '@/lib/api/mail';
import { changeOwnState, emptyOwnTrash } from '@/lib/mail-actions';
import { parseMailQuery } from '@/lib/mail-query';
import { isFailure, loadConversation, loadList, scopeBase } from '@/lib/mail-server';

export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

/**
 * A view of "Benim postalarım", the person's own or, for DK, an address
 * holder's (ticket 23): the server reads the list and the open conversation
 * the address names, and hands them to MailboxView. `writable` comes from
 * src/lib/access.ts canWrite for the scope.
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
  const [list, conversation] = await Promise.all([loadList(base, view, query), query.thread ? loadConversation(base, query.thread) : null]);
  if (isFailure(list) && list.status === 404 && scope.kind === 'person') return <PersonMissing />;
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
      actions={writable && scope.kind === 'personal' ? { change: changeOwnState, emptyTrash: emptyOwnTrash } : undefined}
      messagesPath={`${MAIL_FILE_PREFIX}${base}/messages`}
    />
  );
}
