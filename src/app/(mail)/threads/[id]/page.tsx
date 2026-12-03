import { notFound } from 'next/navigation';
import { StateCard } from '@skylab-kulubu/skylcn-ui';
import { ThreadScreen } from '@/components/mail/ThreadScreen';
import { NoAccessHere } from '@/components/shell/PageStates';
import { can } from '@/lib/access';
import { pageAccess } from '@/lib/access-server';
import { MAIL_FILE_PREFIX } from '@/lib/api/mail';
import { mailHref, EMPTY_QUERY } from '@/lib/mail-query';
import { isFailure, loadConversation } from '@/lib/mail-server';

/**
 * One conversation of the person's own, by its id. The address names no box
 * (ticket 22's review): what may be done with it comes from the backend's
 * answer, and without word from it no write control is drawn.
 */
export default async function Thread({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,14}$/.test(id)) notFound();
  const access = await pageAccess();
  if (!access) return null;
  if (!can(access, 'ownMail')) return <NoAccessHere />;
  const conversation = await loadConversation('/v1/me', id);
  if (isFailure(conversation)) {
    return <StateCard level={2} tone="warning" title={conversation.status === 404 ? 'İleti bulunamadı.' : 'İleti okunamadı.'} className="py-16" />;
  }
  return (
    <ThreadScreen
      messages={conversation.messages}
      readOnly={conversation.access.readOnly}
      messagesPath={`${MAIL_FILE_PREFIX}/v1/me/messages`}
      boxHref={mailHref('/inbox', { ...EMPTY_QUERY, thread: conversation.id })}
    />
  );
}
