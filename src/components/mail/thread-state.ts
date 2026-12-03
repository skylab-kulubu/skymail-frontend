/**
 * Which messages of a conversation open expanded (pure; ThreadView and the
 * server that reads the bodies ahead both use it).
 */
import type { MailMessage } from './types';

/** Which messages open expanded: the last one and every unread one. */
export function initiallyExpanded(messages: readonly Pick<MailMessage, 'id' | 'unread'>[]): Set<string> {
  const open = new Set(messages.filter((message) => message.unread).map((message) => message.id));
  const last = messages.at(-1);
  if (last) open.add(last.id);
  return open;
}
