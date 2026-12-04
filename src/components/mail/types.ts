/**
 * What the mail parts draw (SPEC §6, §7). The pages map skymail-backend's
 * answers onto these; the parts never call the backend themselves.
 */

/** One address with the name it was written with, if any. */
export type MailAddress = Readonly<{ name?: string; address: string }>;

/** "Benim postalarım" or "info@ / Sahipsiz" (SPEC §6.4). */
export type MailBox = 'personal' | 'team';

/** The views of both boxes; `open` and `assigned` are the team box's only. */
export type MailView = 'inbox' | 'open' | 'assigned' | 'starred' | 'sent' | 'drafts' | 'archive' | 'junk' | 'trash';

/** Why a message sits in the team box (SPEC §8: the hint). */
export type TeamHint = 'bcc' | 'released-address' | 'to-info';

export type AttachmentInfo = Readonly<{
  id: string;
  name: string;
  /** In bytes. */
  size: number;
  contentType: string;
  /** Where the file downloads from (this site, never Graph). */
  href?: string;
  /** Where an image or PDF opens in the preview; `href` when left out. */
  previewHref?: string;
}>;

/** One row of a message list: a conversation's latest message. */
export type MessageSummary = Readonly<{
  id: string;
  from: MailAddress;
  /** The sent and drafts views name the recipients instead of the sender. */
  to?: readonly MailAddress[];
  subject: string;
  preview: string;
  /** ISO 8601. */
  date: string;
  unread: boolean;
  starred: boolean;
  hasAttachments: boolean;
  /** Messages in the conversation, when more than one. */
  threadCount?: number;
  draft?: boolean;
  /** The team box: whom the message was assigned to (display names). */
  assignedTo?: readonly string[];
  hint?: TeamHint;
}>;

/** One message as the reading pane shows it. */
export type MailMessage = Readonly<{
  id: string;
  from: MailAddress;
  to: readonly MailAddress[];
  cc?: readonly MailAddress[];
  bcc?: readonly MailAddress[];
  subject: string;
  /** ISO 8601. */
  date: string;
  preview: string;
  unread?: boolean;
  /** The body, already filtered by the server's allow-list (SPEC §6.4). */
  html?: string;
  /** A plain-text body, when the message has no HTML. */
  text?: string;
  /** How many remote images the body holds back (data-skymail-remote-src). */
  remoteImages?: number;
  /** info@ no longer gives the body: `text` is what the index kept. */
  bodyUnavailable?: boolean;
  attachments?: readonly AttachmentInfo[];
  /** Whether the message has attachments, before its body (and their list) is read. */
  hasAttachments?: boolean;
  /** The person emptied the trash over it; only DK still sees it (SPEC §6.4). */
  hidden?: boolean;
  /** The team box: why the message is there (SPEC §8). */
  hint?: TeamHint;
  /** The team box: the addresses it was given to. */
  assignedTo?: readonly string[];
}>;
