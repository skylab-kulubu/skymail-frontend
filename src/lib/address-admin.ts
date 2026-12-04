/**
 * "Adresler" (ticket 25; SPEC §5, skymail-backend tickets 12, 32, 35): the
 * club addresses as GET /v1/addresses gives them, the strip of counts above
 * the list, its filters, what may be done with each row and what the person
 * is told. Pure, for the tests: src/lib/address-actions.ts calls the backend,
 * src/components/addresses draws it.
 */
import { CLUB_DOMAIN } from '@/components/mail/addresses';
import type { AddressState } from '@/lib/access';

/** core's placeholder for a person whose account was erased (Silinmiş kullanıcı): nobody gets an address back for it. */
export const ERASED_OWNER = '00000000-0000-4000-8000-000000000000';

/** How far an active address is written to its owner's account as their Club e-mail (ticket 32). */
export type AccountSync = 'pending' | 'failedTaken' | 'failed';

export type AddressRecord = Readonly<{
  address: string;
  ownerSub: string;
  state: AddressState;
  /** Pending or active: false when core last said the owner is not in YK; null when unknown. */
  inYk: boolean | null;
  ownerErasing: boolean;
  /** "X YK'dan çıktı, kulüp adresi bırakılsın mı?" is open. */
  releaseQuestion: boolean;
  /** Only what is worth a line: synced (and a sync that is off) is null. */
  sync: AccountSync | null;
  assignedAt?: string;
  activeSince?: string;
  releasedAt?: string;
  quarantineUntil?: string;
  removalRequested: boolean;
}>;

const STATES: readonly AddressState[] = ['pending', 'active', 'released', 'available', 'removed'];
const SUB = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A club address as the screens and the actions take it: lower-case, of the club's domain. */
export function isClubAddress(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && new RegExp(`^[a-z0-9._%+-]{1,64}@${CLUB_DOMAIN.replace(/\./g, '\\.')}$`).test(value);
}

export function isSub(value: unknown): value is string {
  return typeof value === 'string' && SUB.test(value);
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

function syncOf(row: Record<string, unknown>): AccountSync | null {
  const sync = row.account_sync;
  if (!sync || typeof sync !== 'object') return null;
  const { state, error_class: errorClass } = sync as Record<string, unknown>;
  if (state === 'pending') return 'pending';
  if (state === 'failed') return errorClass === 'address_taken' ? 'failedTaken' : 'failed';
  return null;
}

/** The rows of GET /v1/addresses the screen can show, by address; anything else is left out. */
export function addressRecordsFrom(data: unknown): AddressRecord[] {
  if (!Array.isArray(data)) return [];
  const out: AddressRecord[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (!isClubAddress(row.address) || !STATES.includes(row.state as AddressState) || typeof row.owner_sub !== 'string') continue;
    const state = row.state as AddressState;
    const live = state === 'pending' || state === 'active';
    const question = row.release_question;
    out.push({
      address: row.address,
      ownerSub: row.owner_sub,
      state,
      inYk: live && typeof row.in_yk === 'boolean' ? row.in_yk : null,
      ownerErasing: live && row.owner_erasing === true,
      releaseQuestion: state === 'active' && Boolean(question) && typeof question === 'object',
      sync: state === 'active' ? syncOf(row) : null,
      assignedAt: text(row.assigned_at),
      activeSince: text(row.exchange_confirmed_at) ?? text(row.assigned_at),
      releasedAt: text(row.released_at),
      quarantineUntil: text(row.quarantine_until),
      removalRequested: Boolean(text(row.removal_requested_at)) && !text(row.removed_at),
    });
  }
  return out.sort((a, b) => a.address.localeCompare(b.address, 'tr'));
}

/** The strip above the list (ticket 25): active, waiting for Exchange, released, quarantine over, out of YK, a decision waiting. */
export type AddressSummary = Readonly<{ active: number; pending: number; released: number; available: number; notInYk: number; questions: number }>;

export function addressSummary(records: readonly AddressRecord[]): AddressSummary {
  const count = (keep: (record: AddressRecord) => boolean) => records.filter(keep).length;
  return {
    active: count((r) => r.state === 'active'),
    pending: count((r) => r.state === 'pending'),
    released: count((r) => r.state === 'released'),
    available: count((r) => r.state === 'available'),
    notInYk: count((r) => r.inYk === false),
    questions: count((r) => r.releaseQuestion),
  };
}

export type AddressFilter = 'all' | 'active' | 'pending' | 'released' | 'available' | 'removed' | 'notInYk' | 'question';

export const ADDRESS_FILTERS: readonly { value: AddressFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'question', label: 'Karar bekleyen' },
  { value: 'active', label: 'Etkin' },
  { value: 'pending', label: 'Exchange bekliyor' },
  { value: 'notInYk', label: "YK'da değil" },
  { value: 'released', label: 'Bırakılmış' },
  { value: 'available', label: 'Karantina bitti' },
  { value: 'removed', label: 'Kaldırılmış' },
];

/** The rows a filter and the search keep. */
export function filterAddresses(records: readonly AddressRecord[], filter: AddressFilter, query = ''): AddressRecord[] {
  const q = query.trim().toLowerCase();
  return records.filter((record) => {
    if (q && !record.address.includes(q)) return false;
    switch (filter) {
      case 'all':
        return true;
      case 'notInYk':
        return record.inYk === false;
      case 'question':
        return record.releaseQuestion;
      default:
        return record.state === filter;
    }
  });
}

export type AddressAction =
  /** pending → active: the alias is in Exchange (POST …/confirm-exchange). */
  | 'confirmExchange'
  /** A pending assignment taken back (DELETE …). */
  | 'cancel'
  /** active → released (POST …/release). */
  | 'release'
  /** The release question answered (POST …/release-question). */
  | 'answerRelease'
  | 'answerKeep'
  /** The address given back to the person who had it (POST /v1/addresses). */
  | 'giveBack'
  /** The leaver's mail given to a successor (POST /v1/team/reassign). */
  | 'reassign'
  /** The alias asked off Exchange, and said to be off (POST …/request-removal, …/confirm-removed). */
  | 'requestRemoval'
  | 'confirmRemoved';

export const ACTION_LABEL: Readonly<Record<AddressAction, string>> = {
  confirmExchange: "Exchange'te eklendi",
  cancel: 'Atamayı geri al',
  release: 'Bırak',
  answerRelease: 'Bırak',
  answerKeep: 'Kalsın',
  giveBack: 'Geri ver',
  reassign: 'İletileri devret',
  requestRemoval: "Exchange'ten kaldırılsın",
  confirmRemoved: "Exchange'ten kaldırıldı",
};

/**
 * What may be done with a row, most important first. The owner of an address
 * that is no longer theirs gets it back, or their mail goes to a successor,
 * only while they hold no other pending or active address (the backend's
 * address.owner_has_address and mail.person_still_active), and never after
 * their account was erased.
 */
export function addressActions(record: AddressRecord, records: readonly AddressRecord[]): AddressAction[] {
  switch (record.state) {
    case 'pending':
      return ['confirmExchange', 'cancel'];
    case 'active':
      return record.releaseQuestion ? ['answerRelease', 'answerKeep'] : ['release'];
    default: {
      const actions: AddressAction[] = [];
      const holdsAnother = records.some((other) => other.ownerSub === record.ownerSub && (other.state === 'pending' || other.state === 'active'));
      if (record.ownerSub !== ERASED_OWNER && !holdsAnother) actions.push('giveBack', 'reassign');
      if (record.state !== 'removed') actions.push(record.removalRequested ? 'confirmRemoved' : 'requestRemoval');
      return actions;
    }
  }
}

export const STATE_LABEL: Readonly<Record<AddressState, string>> = {
  pending: 'Exchange bekliyor',
  active: 'Etkin',
  released: 'Bırakıldı',
  available: 'Karantina bitti',
  removed: 'Kaldırıldı',
};

/** A day as the list says it: "3 Ara 2026". */
export function dayText(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Istanbul' }).format(date);
}

/** The line under the address: since when, until when, what is asked of Exchange. */
export function addressDetail(record: AddressRecord): string {
  const parts: string[] = [];
  switch (record.state) {
    case 'pending': {
      const day = dayText(record.assignedAt);
      parts.push(day ? `Atandı: ${day}` : 'Atandı');
      break;
    }
    case 'active': {
      const day = dayText(record.activeSince);
      if (day) parts.push(`Etkin oldu: ${day}`);
      break;
    }
    case 'released': {
      const until = dayText(record.quarantineUntil);
      const day = dayText(record.releasedAt);
      if (day) parts.push(`Bırakıldı: ${day}`);
      if (until) parts.push(`Karantina bitişi: ${until}`);
      break;
    }
    case 'available':
      parts.push('Atanabilir');
      break;
    case 'removed':
      parts.push("Exchange'te yok; gelen posta geri döner");
      break;
  }
  if (record.removalRequested) parts.push('Kaldırma istendi');
  return parts.join(' · ');
}

/** Ticket 32: what the row says of the Club e-mail on the account; nothing when it is written or the sync is off. */
export const SYNC_TEXT: Readonly<Record<AccountSync, string>> = {
  pending: 'Hesaba yazılıyor',
  failedTaken: 'Hesaba yazılamadı: adres başka bir hesapta',
  failed: 'Hesaba yazılamadı, yeniden deneniyor',
};

/** The outcome of one of the screen's changes, as the browser gets it. */
export type AddressOutcome = Readonly<{ ok: true }> | Readonly<{ ok: false; status: number; code?: string; params?: Readonly<Record<string, string | number | boolean>> }>;

const REASON_TEXT: Readonly<Record<string, string>> = {
  account_gone: 'Kişinin hesabı yok.',
  erasing: 'Kişinin hesabı siliniyor.',
  not_a_member: 'Kişi artık üye değil.',
  disabled: 'Kişinin girişi kapalı.',
};

const CODE_TEXT: Readonly<Record<string, string>> = {
  'address.wrong_state': 'Adresin durumu değişmiş; sayfayı yenile.',
  'address.not_found': 'Adres bulunamadı.',
  'address.membership_unavailable': 'Üyelik şu an denetlenemiyor; biraz sonra yeniden dene.',
  'address.taken': 'Adres başka birinde.',
  'address.quarantined': 'Adres karantinada; başkasına verilemez.',
  'address.owner_has_address': 'Kişinin zaten bir adresi var.',
  'address.no_release_question': 'Soru artık açık değil.',
  'address.reserved': 'Bu adres ayrılmış; kimseye verilmez.',
  'address.invalid': 'Adres biçimi geçersiz.',
  'address.bad_request': 'Adres ya da kişi geçersiz.',
  'mail.person_still_active': 'Kişinin adresi hâlâ etkin; önce bırak.',
  'mail.person_not_found': 'Kişinin adresi yok.',
  'mail.assignee_not_active': 'Seçilen adres etkin değil.',
  'mail.reassignment_not_found': 'Devir zaten geri alınmış.',
};

/** What the person is told when a change did not go through. */
export function addressFailureText(outcome: Extract<AddressOutcome, { ok: false }>): string {
  if (outcome.code === 'address.not_a_member') {
    const reason = typeof outcome.params?.reason === 'string' ? REASON_TEXT[outcome.params.reason] : undefined;
    return reason ?? 'Kişi üye değil.';
  }
  if (outcome.code === 'address.quarantined') {
    const until = dayText(typeof outcome.params?.quarantine_until === 'string' ? outcome.params.quarantine_until : undefined);
    if (until) return `Adres karantinada (bitiş: ${until}); başkasına verilemez.`;
  }
  if (outcome.code === 'address.owner_has_address' && typeof outcome.params?.address === 'string') {
    return `Kişinin zaten bir adresi var: ${outcome.params.address}.`;
  }
  if (outcome.code && Object.hasOwn(CODE_TEXT, outcome.code)) return CODE_TEXT[outcome.code];
  if (outcome.status === 401) return 'Oturumun sona erdi. Sayfayı yenile.';
  if (outcome.status === 403) return 'Bu işlem için yetkin yok.';
  return 'İşlem tamamlanamadı. Yeniden dene.';
}

/** The plan's file name: "exchange-plani-2026-12-04.json" (Istanbul's day). */
export function planFileName(now: Date): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(now);
  return `exchange-plani-${day}.json`;
}
