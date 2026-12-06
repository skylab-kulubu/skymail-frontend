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

/**
 * The address's last Exchange command (EXCHANGE_ALIAS_MODE=auto; SPEC §5):
 * on its way, done, failed for good with the worker's reason, or expired
 * with no answer. Manual mode, and an address with no command, are null.
 */
export type ExchangeStatus = Readonly<{ state: 'sending' } | { state: 'done' } | { state: 'failed'; reason: string | null } | { state: 'expired' }>;

export type AddressRecord = Readonly<{
  address: string;
  ownerSub: string;
  /** "Ad Soyad" as core gives it now; null when it gives none (erasing, erased, no longer a Member, core not answering). */
  ownerName: string | null;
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
  exchange: ExchangeStatus | null;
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

function exchangeOf(row: Record<string, unknown>): ExchangeStatus | null {
  const command = row.exchange;
  if (!command || typeof command !== 'object') return null;
  const { state, reason } = command as Record<string, unknown>;
  if (state === 'pending' || state === 'published') return { state: 'sending' };
  if (state === 'succeeded') return { state: 'done' };
  if (state === 'failed') return { state: 'failed', reason: typeof reason === 'string' && reason ? reason : null };
  if (state === 'expired') return { state: 'expired' };
  return null;
}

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
      ownerName: text(row.owner_name)?.trim() || null,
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
      exchange: exchangeOf(row),
    });
  }
  return out.sort((a, b) => a.address.localeCompare(b.address, 'tr'));
}

/** How the aliases reach Exchange (EXCHANGE_ALIAS_MODE): by hand from the plan, or by the Exchange worker. */
export type ExchangeMode = 'manual' | 'auto';

/**
 * The mode as skymail-backend says it (GET /v1/addresses/exchange-plan,
 * exchange_mode). Anything else, or a plan that could not be read, is
 * manual: the backend's default.
 */
export function exchangeModeFrom(plan: unknown): ExchangeMode {
  return plan !== null && typeof plan === 'object' && (plan as { exchange_mode?: unknown }).exchange_mode === 'auto' ? 'auto' : 'manual';
}

/** What asking an alias off Exchange does, as the confirmation says it: a line of the plan YK works from, or a command to the Exchange worker. */
export function removalText(auto: boolean): string {
  return auto ? 'Kaldırma isteği Exchange işçisine gönderilir.' : 'Adres Exchange planına kaldırılacak olarak yazılır.';
}

/** The same once it went through. */
export function removalDoneText(address: string, auto: boolean): string {
  return auto ? `${address} Exchange işçisine gönderildi.` : `${address} Exchange planına kaldırılacak olarak yazıldı.`;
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

export type AddressFilter = 'all' | 'active' | 'pending' | 'released' | 'available' | 'removed' | 'notInYk' | 'question' | 'reassigned';

export const ADDRESS_FILTERS: readonly { value: AddressFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'question', label: 'Karar bekleyen' },
  { value: 'reassigned', label: 'Postası devredilen' },
  { value: 'active', label: 'Etkin' },
  { value: 'pending', label: 'Exchange bekliyor' },
  { value: 'notInYk', label: "YK'da değil" },
  { value: 'released', label: 'Bırakılmış' },
  { value: 'available', label: 'Karantina bitti' },
  { value: 'removed', label: 'Kaldırılmış' },
];

/** Text as the search compares it: lower-case, Turkish letters and marks folded ("Kıvanç" is "kivanc"). */
function searchFold(value: string): string {
  return value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
}

/** The rows a filter and the search (the address or the owner's name) keep; `reassigned` keeps the rows that show an open reassignment. */
export function filterAddresses(
  records: readonly AddressRecord[],
  filter: AddressFilter,
  query = '',
  reassigned: ReadonlyMap<string, readonly OpenReassignment[]> = new Map(),
): AddressRecord[] {
  const q = searchFold(query.trim());
  return records.filter((record) => {
    if (q && !record.address.includes(q) && !searchFold(record.ownerName ?? '').includes(q)) return false;
    switch (filter) {
      case 'all':
        return true;
      case 'notInYk':
        return record.inYk === false;
      case 'question':
        return record.releaseQuestion;
      case 'reassigned':
        return reassigned.has(record.address);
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
  | 'confirmRemoved'
  /** Auto mode: the failed or expired Exchange command sent again (POST …/exchange-retry). */
  | 'retryExchange'
  /** The row's newest open reassignment taken back (POST /v1/team/reassign/{id}/revoke). */
  | 'revokeReassignment'
  /** A free address given to someone new: "Adres ver" opened with it (POST /v1/addresses). */
  | 'giveTo';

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
  retryExchange: "Exchange'e yeniden gönder",
  revokeReassignment: 'Devri geri al',
  giveTo: 'Bu adresi ver',
};

/**
 * What may be done with a row, most important first. The owner of an address
 * that is no longer theirs gets it back, or their mail goes to a successor,
 * only while they hold no other pending or active address (the backend's
 * address.owner_has_address and mail.person_still_active), and never after
 * their account was erased. An address anyone may have (quarantine over,
 * or removed with no quarantine running) is offered to someone new.
 */
export function addressActions(record: AddressRecord, records: readonly AddressRecord[], reassignments: readonly OpenReassignment[] = [], now: Date = new Date()): AddressAction[] {
  const actions: AddressAction[] = [];
  // A command that failed for good or got no answer is sent again only while Exchange still has work for the row.
  const retry = (record.exchange?.state === 'failed' || record.exchange?.state === 'expired') && (record.state === 'pending' || (record.removalRequested && record.state !== 'removed'));
  if (retry) actions.push('retryExchange');
  switch (record.state) {
    case 'pending':
      actions.push('confirmExchange', 'cancel');
      break;
    case 'active':
      actions.push(...(record.releaseQuestion ? (['answerRelease', 'answerKeep'] as const) : (['release'] as const)));
      break;
    default: {
      const holdsAnother = records.some((other) => other.ownerSub === record.ownerSub && (other.state === 'pending' || other.state === 'active'));
      if (record.ownerSub !== ERASED_OWNER && !holdsAnother) actions.push('giveBack', 'reassign');
      if (isFree(record, now)) actions.push('giveTo');
      if (record.state !== 'removed') actions.push(record.removalRequested ? 'confirmRemoved' : 'requestRemoval');
    }
  }
  if (reassignments.length > 0) actions.push('revokeReassignment');
  return actions;
}

/** Whether anyone may be given the address (skymail-backend's assignment rule): its quarantine is over, or it was removed with none running. */
export function isFree(record: AddressRecord, now: Date = new Date()): boolean {
  if (record.state === 'available') return true;
  if (record.state !== 'removed') return false;
  const until = record.quarantineUntil ? Date.parse(record.quarantineUntil) : Number.NaN;
  return Number.isNaN(until) || until <= now.getTime();
}

/** An open reassignment (GET /v1/team/reassignments?state=open): the leaver's mail given to a successor's active address. */
export type OpenReassignment = Readonly<{ id: number; fromSub: string; toSub: string; toAddress: string; messages: number; assignedAt?: string }>;

/** The rows of GET /v1/team/reassignments the screen can show, newest first; the revoked ones are left out. */
export function reassignmentsFrom(data: unknown): OpenReassignment[] {
  if (!Array.isArray(data)) return [];
  const out: OpenReassignment[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id < 1 || !isSub(row.from_sub) || !isSub(row.to_sub) || row.revoked_at) continue;
    out.push({
      id: row.id,
      fromSub: row.from_sub,
      toSub: row.to_sub,
      toAddress: typeof row.to_address === 'string' ? row.to_address : '',
      messages: typeof row.messages === 'number' && row.messages >= 0 ? row.messages : 0,
      assignedAt: text(row.assigned_at),
    });
  }
  return out.sort((a, b) => b.id - a.id);
}

/**
 * The row that shows each leaver's open reassignments, by address: the
 * leaver's pending or active address when they hold one again (their mail
 * may go back to them), else their most recently released one. A
 * reassignment of someone with no row is not shown.
 */
export function reassignmentsByAddress(records: readonly AddressRecord[], reassignments: readonly OpenReassignment[]): Map<string, OpenReassignment[]> {
  const home = new Map<string, AddressRecord>();
  const rank = (r: AddressRecord) => (r.state === 'pending' || r.state === 'active' ? '9' : (r.releasedAt ?? ''));
  for (const record of records) {
    const current = home.get(record.ownerSub);
    if (!current || rank(record) > rank(current)) home.set(record.ownerSub, record);
  }
  const out = new Map<string, OpenReassignment[]>();
  for (const reassignment of reassignments) {
    const record = home.get(reassignment.fromSub);
    if (!record || reassignment.fromSub === ERASED_OWNER) continue;
    out.set(record.address, [...(out.get(record.address) ?? []), reassignment]);
  }
  return out;
}

/** The line under a leaver's row for each open reassignment: whose address got how many messages, and when. */
export function reassignmentText(reassignment: OpenReassignment, records: readonly AddressRecord[]): string {
  const successor = records.find((r) => r.ownerSub === reassignment.toSub && r.ownerName)?.ownerName;
  const to = successor ? `${successor} (${reassignment.toAddress})` : reassignment.toAddress || 'halef';
  const day = dayText(reassignment.assignedAt);
  return `Postası devredildi: ${to}, ${reassignment.messages} ileti${day ? `, ${day}` : ''}`;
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
  // skymail:addresses alone (ADMIN) reads no mail: never to oneself (skymail-backend #49).
  'mail.reassign_to_self': 'İletiler kendine devredilemez; başka birini seç.',
  'address.exchange_manual': "Exchange elle güncelleniyor: planı indir, Exchange'te yapınca onayla.",
  'address.exchange_in_progress': "Adresin Exchange komutu yolda; sonucunu bekle.",
  'address.no_exchange_work': "Adres için Exchange'te yapılacak iş yok.",
};

/** Why the Exchange worker could not apply the command (skymail-backend addresses.Exchange reason). */
const EXCHANGE_REASON: Readonly<Record<string, string>> = {
  address_in_use: "adres Exchange'te başka bir alıcıda",
  primary_address: 'adres bir kutunun birincil adresi',
  invalid_alias: 'Exchange adresi geçersiz saydı',
  rejected: 'Exchange reddetti',
};

/** The row's line for its Exchange command (auto mode); null when there is nothing to say. */
export function exchangeText(record: AddressRecord): string | null {
  const exchange = record.exchange;
  if (!exchange) return null;
  const adding = record.state === 'pending';
  if (!adding && !record.removalRequested) return null;
  switch (exchange.state) {
    case 'done':
      return null;
    case 'sending':
      return adding ? "Exchange'e ekleniyor" : "Exchange'ten kaldırılıyor";
    case 'failed': {
      const why = exchange.reason ? EXCHANGE_REASON[exchange.reason] : undefined;
      return `${adding ? "Exchange'e eklenemedi" : "Exchange'ten kaldırılamadı"}${why ? `: ${why}` : ''}`;
    }
    case 'expired':
      return "Exchange yanıt vermedi; yeniden gönder";
  }
}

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
