/**
 * The two boxes and their views (SPEC §6.4), in the order the menu lists them.
 */
import { Archive, FileText, Inbox, ShieldAlert, Send, Star, Trash2, UserCheck, type LucideIcon } from 'lucide-react';
import type { MailBox, MailView, TeamHint } from './types';

export type ViewDefinition = Readonly<{ view: MailView; label: string; icon: LucideIcon }>;

export const BOX_LABEL: Record<MailBox, string> = {
  personal: 'Benim postalarım',
  team: 'info@ / Sahipsiz',
};

const STARRED: ViewDefinition = { view: 'starred', label: 'Yıldızlı', icon: Star };
const SENT: ViewDefinition = { view: 'sent', label: 'Gönderilmiş', icon: Send };
const DRAFTS: ViewDefinition = { view: 'drafts', label: 'Taslaklar', icon: FileText };
const ARCHIVE: ViewDefinition = { view: 'archive', label: 'Arşiv', icon: Archive };
const JUNK: ViewDefinition = { view: 'junk', label: 'Gereksiz', icon: ShieldAlert };
const TRASH: ViewDefinition = { view: 'trash', label: 'Çöp', icon: Trash2 };

export const BOX_VIEWS: Record<MailBox, readonly ViewDefinition[]> = {
  personal: [{ view: 'inbox', label: 'Gelen', icon: Inbox }, STARRED, SENT, DRAFTS, ARCHIVE, JUNK, TRASH],
  team: [{ view: 'open', label: 'Açık', icon: Inbox }, { view: 'assigned', label: 'Atanan', icon: UserCheck }, STARRED, SENT, DRAFTS, ARCHIVE, JUNK, TRASH],
};

/** The view a box opens on. */
export const FIRST_VIEW: Record<MailBox, MailView> = { personal: 'inbox', team: 'open' };

/** The view's name in a box, or null when the box has no such view. */
export function viewLabel(box: MailBox, view: MailView): string | null {
  return BOX_VIEWS[box].find((definition) => definition.view === view)?.label ?? null;
}

/** The default address of a view's page; the shell (ticket 22) may pass its own. */
export function defaultViewHref(box: MailBox, view: MailView): string {
  return `/${box === 'personal' ? 'benim' : 'ekip'}/${view}`;
}

/** Why a message is in the team box, as SPEC §8 words it. */
export const TEAM_HINT_LABEL: Record<TeamHint, string> = {
  bcc: 'Bcc ile geldi',
  'released-address': 'Bırakılmış adres',
  'to-info': "info@'ya geldi",
};
