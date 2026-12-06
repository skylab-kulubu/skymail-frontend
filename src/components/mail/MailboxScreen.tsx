import type { MailView } from '@/components/mail/types';
import { MailboxView } from '@/components/mail/MailboxView';
import { PersonMissing } from '@/components/shell/PageStates';
import type { MailScope } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { MAIL_FILE_PREFIX } from '@/lib/api/mail';
import { FEATURES } from '@/lib/features';
import { changeOwnState, changeTeamState, emptyOwnTrash, emptyTeamTrash, setTeamAssignees } from '@/lib/mail-actions';
import { parseMailQuery } from '@/lib/mail-query';
import { hasFromMismatch, isFailure, loadAssignable, loadConversation, loadDraft, loadDrafts, loadList, loadSignatures, scopeBase } from '@/lib/mail-server';
import { fromOptions } from '@/lib/send';

export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

/**
 * A view of a box: the person's own "Benim postalarım", DK's reading of an
 * address holder's (ticket 23), or "info@ / Sahipsiz" (ticket 25): the server
 * reads the list and the open conversation the address names, and hands them
 * to MailboxView. `writable` comes from src/lib/access.ts canWrite for the
 * scope. Where the person writes, the writing window beside the list gets
 * whom they send as and their signatures (ticket 24); the drafts view lists
 * the box's drafts (GET …/drafts) and opens the one the address names. In
 * the team box YK also assigns (Ata), and DK reads the team's drafts too.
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
  const team = scope.kind === 'team';
  const parsed = parseMailQuery(searchParams);
  // Where a message came from is the team box's filter alone.
  const query = team ? parsed : { ...parsed, source: undefined };
  const writes = writable && scope.kind !== 'person';
  // The drafts view lists drafts, which the threads list has not (ticket 17): one's own, or the team's (DK reads those too).
  const drafts = view === 'drafts' && (writes || team);
  const [access, list, conversation, draft, signatures, assignable, mismatch] = await Promise.all([
    pageAccess(),
    drafts ? loadDrafts(base, query) : loadList(base, view, query),
    query.thread && !drafts ? loadConversation(base, query.thread) : null,
    drafts && query.draft ? loadDraft(base, query.draft) : null,
    writes ? loadSignatures(team) : null,
    writes && team ? loadAssignable() : null,
    writes ? hasFromMismatch() : false,
  ]);
  if (isFailure(list) && list.status === 404 && scope.kind === 'person') return <PersonMissing />;
  const box = team ? 'team' : 'personal';
  const from = writes && access ? fromOptions(access, FEATURES, box) : [];
  return (
    <MailboxView
      box={box}
      label={label}
      view={view}
      path={path}
      query={query}
      list={isFailure(list) ? null : list}
      conversation={conversation && !isFailure(conversation) ? { id: conversation.id, messages: conversation.messages } : null}
      conversationFailure={conversation && isFailure(conversation) ? conversation.status : null}
      // The server actions reach the page only where it may write: /v1/me for one's own box, /v1/team for YK's.
      actions={writes ? (team ? { change: changeTeamState, emptyTrash: emptyTeamTrash } : { change: changeOwnState, emptyTrash: emptyOwnTrash }) : undefined}
      compose={writes && from.length > 0 ? { box, fromOptions: from, signatures: signatures ?? {}, fromMismatch: mismatch } : undefined}
      assign={writes && team ? { people: assignable ?? null, save: setTeamAssignees } : undefined}
      draft={draft && !isFailure(draft) ? draft : null}
      draftFailure={draft && isFailure(draft) ? draft.status : null}
      messagesPath={`${MAIL_FILE_PREFIX}${base}/messages`}
    />
  );
}
