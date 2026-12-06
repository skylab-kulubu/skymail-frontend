/**
 * Who may do what in SkyMail, decided here alone (SPEC §4; kulüp e-postası
 * kararı K2, 2026-12-03). The shell, the menu and every page ask this module;
 * no component reads a role itself. skymail-backend checks the same rules on
 * every call: this only keeps the screens from offering what it would refuse.
 *
 * - "Benim postalarım" opens for whoever has an active club address, with or
 *   without a role (the address is YK's grant). skymail:use without one, or an
 *   address that is not active yet, shows "Adresin henüz atanmadı."
 * - "info@ / Sahipsiz": YK (skymail:manage) reads and writes, DK
 *   (skymail:read) reads only. "Adresler" too: YK changes it, DK reads the
 *   whole screen and changes nothing (Yusuf, 2026-12-04).
 * - "Adresler" alone for skymail:addresses (YK and ADMIN; Yusuf,
 *   2026-12-06): the addresses are changed, no mail is read (as Exchange's
 *   recipient administration and mailbox access are separate roles).
 * - DK reads every address holder's mail ("Kişiler") and writes nothing.
 * - Anyone with neither a role nor an address gets the 403 page.
 */

import { FEATURES } from '@/lib/features';

export const ROLE = {
  use: 'skymail:use',
  manage: 'skymail:manage',
  read: 'skymail:read',
  addresses: 'skymail:addresses',
} as const;

export type Role = (typeof ROLE)[keyof typeof ROLE];

/** The states of a club address (SPEC §5). */
export type AddressState = 'pending' | 'active' | 'released' | 'available' | 'removed';

/** The caller's own address as GET /v1/me/address gives it; null when there is none. */
export type OwnAddress = Readonly<{ address: string; state: AddressState }>;

/** What SkyMail knows of the caller: the roles on the `skymail` client and their address. */
export type Who = Readonly<{ roles: readonly string[]; address: OwnAddress | null }>;

/** The address holder: an active club address, with or without a role. */
function holdsAddress(who: Who): boolean {
  return who.address?.state === 'active';
}

/**
 * The capability list. Each entry names one thing a screen may offer and the
 * one rule that opens it.
 */
export const CAPABILITIES = {
  /** "Benim postalarım", reading and writing: the address holder. */
  ownMail: holdsAddress,
  /** "Benim postalarım" says the address is not there yet: skymail:use, or an address still pending. */
  ownMailWaiting: (who: Who) => who.address?.state !== 'active' && (has(who, ROLE.use) || who.address?.state === 'pending'),
  /** "info@ / Sahipsiz", read: YK and DK. */
  teamRead: (who: Who) => has(who, ROLE.manage) || has(who, ROLE.read),
  /** "info@ / Sahipsiz", write (reply, assign, send as info@, state): YK. */
  teamWrite: (who: Who) => has(who, ROLE.manage),
  /** "Kişiler": every address holder's mail, read-only: DK. */
  people: (who: Who) => has(who, ROLE.read),
  /** "Adresler", read: YK, ADMIN (skymail:addresses) and DK (DK read-only, Yusuf 2026-12-04). */
  addresses: (who: Who) => has(who, ROLE.manage) || has(who, ROLE.addresses) || has(who, ROLE.read),
  /** "Adresler", write (assign, confirm, release, the release question, removal, reassign): YK and ADMIN. */
  addressWrite: (who: Who) => has(who, ROLE.manage) || has(who, ROLE.addresses),
  /** "Denetim kaydı": DK's reading of others' mail, shown to YK and DK (SPEC §4). */
  audit: (who: Who) => has(who, ROLE.manage) || has(who, ROLE.read),
  /**
   * "Yeni posta": from one's own address, or as info@ for YK (ticket 18,
   * FEATURES.teamSend). With the switch off YK without an address gets no
   * "Yeni posta" at all: it would lead nowhere.
   */
  compose: (who: Who) => holdsAddress(who) || (FEATURES.teamSend && has(who, ROLE.manage)),
  /** "Ayarlar" (signature, notifications): whoever writes anywhere. */
  settings: (who: Who) => holdsAddress(who) || has(who, ROLE.manage),
} as const satisfies Record<string, (who: Who) => boolean>;

export type Capability = keyof typeof CAPABILITIES;

function has(who: Who, role: Role): boolean {
  return who.roles.includes(role);
}

/** What the screens are given: the caller and the capabilities they hold, in the list's order. */
export type Access = Readonly<{
  roles: readonly string[];
  address: OwnAddress | null;
  capabilities: readonly Capability[];
}>;

export function accessOf(who: Who): Access {
  const capabilities = (Object.keys(CAPABILITIES) as Capability[]).filter((name) => CAPABILITIES[name](who));
  return { roles: [...who.roles], address: who.address, capabilities };
}

export function can(access: Access, capability: Capability): boolean {
  return access.capabilities.includes(capability);
}

/** Whether SkyMail has anything for this person; false is the 403 page. */
export function hasAccess(access: Access): boolean {
  return access.capabilities.length > 0;
}

/** Where a mail view belongs: the person's own box, the team box, or one address holder's box (DK). */
export type MailScope = Readonly<{ kind: 'personal' }> | Readonly<{ kind: 'team' }> | Readonly<{ kind: 'person'; sub: string }>;

/**
 * Whether the person may change anything in `scope`. False means every write
 * control (Yeni posta, Yanıtla, Tümünü yanıtla, İlet, Ata, Arşivle, Çöp,
 * Yıldız, Okundu/Okunmadı, bulk selection, drafts, signature) is not drawn at
 * all, not merely disabled.
 */
export function canWrite(access: Access, scope: MailScope): boolean {
  switch (scope.kind) {
    case 'personal':
      return can(access, 'ownMail');
    case 'team':
      return can(access, 'teamWrite');
    case 'person':
      return false;
  }
}

/** Whether `scope` may be opened at all. */
export function canRead(access: Access, scope: MailScope): boolean {
  switch (scope.kind) {
    case 'personal':
      return can(access, 'ownMail');
    case 'team':
      return can(access, 'teamRead');
    case 'person':
      return can(access, 'people');
  }
}
