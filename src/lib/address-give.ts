/**
 * "Adres ver" (ticket 25): YK gives a club address to any Member. The
 * Members come from GET /v1/members?q= (skymail-backend asks core with its
 * service account), the first address from POST /v1/addresses/suggestions,
 * and POST /v1/addresses gives it. Pure, for the tests: the window is
 * src/components/addresses/GiveAddressDialog.tsx, the calls are
 * src/lib/address-actions.ts.
 */
import { CLUB_DOMAIN } from '@/components/mail/addresses';
import { dayText, isSub, type AddressOutcome } from '@/lib/address-admin';

/** A Member a search found. */
export type MemberChoice = Readonly<{
  sub: string;
  givenName: string;
  familyName: string;
  name: string;
  inYk: boolean;
  /** Masked by core (k***@std.yildiz.edu.tr): tells two people of the same name apart. */
  schoolEmail: string | null;
  /** Their pending or active club address: a second is refused. */
  address: string | null;
  addressState: 'pending' | 'active' | null;
}>;

const str = (value: unknown) => (typeof value === 'string' ? value : '');

/** The rows of GET /v1/members the window can show; anything else is left out. */
export function membersFrom(data: unknown): MemberChoice[] {
  if (!Array.isArray(data)) return [];
  const out: MemberChoice[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (!isSub(row.sub)) continue;
    const givenName = str(row.given_name).trim();
    const familyName = str(row.family_name).trim();
    const name = str(row.name).trim() || `${givenName} ${familyName}`.trim();
    if (!name) continue;
    const state = row.address_state === 'pending' || row.address_state === 'active' ? row.address_state : null;
    const address = typeof row.address === 'string' && row.address ? row.address : null;
    out.push({
      sub: row.sub,
      givenName,
      familyName,
      name,
      inYk: row.in_yk === true,
      schoolEmail: typeof row.school_email === 'string' && row.school_email ? row.school_email : null,
      address,
      addressState: address ? state : null,
    });
  }
  return out;
}

/** The backend's bounds on a search (members.bad_query): at most 64 characters, a word of at least 2 letters or digits. */
export const MIN_MEMBER_QUERY = 2;
export const MAX_MEMBER_QUERY = 64;

export function memberQueryOk(q: string): boolean {
  const text = q.trim();
  if ([...text].length > MAX_MEMBER_QUERY) return false;
  return text.split(/[^\p{L}\p{N}]+/u).some((word) => [...word].length >= MIN_MEMBER_QUERY);
}

/** The quiet line beside a found Member: masked school e-mail, YK, the address they already have. */
export function memberHint(member: MemberChoice): string {
  return [member.schoolEmail, member.inYk ? 'YK' : null, member.address ? 'adresi var' : null].filter(Boolean).join(' · ');
}

const TURKISH: Readonly<Record<string, string>> = { ç: 'c', Ç: 'c', ğ: 'g', Ğ: 'g', ı: 'i', I: 'i', İ: 'i', ö: 'o', Ö: 'o', ş: 's', Ş: 's', ü: 'u', Ü: 'u' };

/** A name as the words of an address, as skymail-backend folds it: Turkish letters to ASCII, marks dropped, spaces and hyphens part words. */
export function nameWords(name: string): string[] {
  const folded = name
    .replace(/[çÇğĞıIİöÖşŞüÜ]/g, (c) => TURKISH[c])
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');
  const words: string[] = [];
  let word = '';
  for (const c of folded) {
    if (/[A-Za-z0-9]/.test(c)) word += c.toLowerCase();
    else if (/[\s-]/.test(c)) {
      if (word) words.push(word);
      word = '';
    }
  }
  if (word) words.push(word);
  return words;
}

/** The first address the backend suggests for a name: every given name and the family name, dotted ("kagan.kivanc"). Empty when the name gives none. */
export function suggestedLocalPart(givenName: string, familyName: string): string {
  const given = nameWords(givenName);
  const family = nameWords(familyName);
  if (given.length === 0 || family.length === 0) return '';
  return [...given, ...family].join('.');
}

/** The club's function names (skymail-backend addresses.Reserved): never a person's address. */
export const RESERVED_LOCAL_PARTS: readonly string[] = [
  'info', 'admin', 'administrator', 'postmaster', 'abuse', 'hostmaster', 'webmaster',
  'noreply', 'no-reply', 'security', 'hesap', 'bilgi', 'skylab', 'duyuru', 'yk', 'dk',
  'iletisim', 'destek', 'privacy', 'mail', 'bildirim', 'kvkk',
];

const MAX_LOCAL_PART = 64;
const LOCAL_PART = /^[a-z0-9]+([.-][a-z0-9]+)*$/;
const SUFFIX = `@${CLUB_DOMAIN}`;

/** What was typed as the part before the @: trimmed, lower-cased, the club's domain dropped if pasted with it. */
export function localPartOf(typed: string): string {
  const text = typed.trim().toLocaleLowerCase('en-US');
  return text.endsWith(SUFFIX) ? text.slice(0, -SUFFIX.length) : text;
}

/** Why the part before the @ is not an address SkyMail gives (skymail-backend addresses.Validate); null when it is, or nothing is typed yet. */
export function localPartProblem(local: string): string | null {
  if (!local) return null;
  if (local.includes('@')) return `Yalnız @${CLUB_DOMAIN} adresi verilir.`;
  if (local.length > MAX_LOCAL_PART) return `@ öncesi en çok ${MAX_LOCAL_PART} karakter.`;
  if (/[^a-z0-9.-]/.test(local)) return 'Yalnız a–z, rakam, nokta ve tire.';
  if (!LOCAL_PART.test(local)) return 'Nokta ya da tire başta, sonda ya da yan yana olamaz.';
  if (RESERVED_LOCAL_PARTS.includes(local)) return 'Bu adres ayrılmış; kimseye verilmez.';
  return null;
}

/** One candidate of POST /v1/addresses/suggestions. */
export type Suggestion = Readonly<{ address: string; available: boolean; reason?: string; quarantineUntil?: string }>;

export function suggestionsFrom(data: unknown): Suggestion[] {
  const list = data && typeof data === 'object' ? (data as Record<string, unknown>).suggestions : null;
  if (!Array.isArray(list)) return [];
  const out: Suggestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (typeof row.address !== 'string' || !row.address.endsWith(SUFFIX)) continue;
    out.push({
      address: row.address,
      available: row.available === true,
      ...(typeof row.reason === 'string' && row.reason ? { reason: row.reason } : {}),
      ...(typeof row.quarantine_until === 'string' && row.quarantine_until ? { quarantineUntil: row.quarantine_until } : {}),
    });
  }
  return out;
}

/** The address the window fills in: the first free suggestion, else the first one (its reason is then said under the field). */
export function firstSuggestion(suggestions: readonly Suggestion[]): Suggestion | null {
  return suggestions.find((s) => s.available) ?? suggestions[0] ?? null;
}

/** Why a suggestion is not free, in the field's words. */
export function suggestionProblem(suggestion: Suggestion): string | null {
  if (suggestion.available) return null;
  if (suggestion.reason === 'address.quarantined') {
    const until = dayText(suggestion.quarantineUntil);
    return until ? `Adres karantinada (bitiş: ${until}); başkasına verilemez.` : 'Adres karantinada; başkasına verilemez.';
  }
  if (suggestion.reason === 'address.taken') return 'Adres başka birinde.';
  if (suggestion.reason === 'address.reserved') return 'Bu adres ayrılmış; kimseye verilmez.';
  return 'Bu adres verilemez.';
}

/** The line after a given address: a new one waits for Exchange, one given again is active at once. */
export function givenText(address: string, state: unknown): string {
  return state === 'active' ? `${address} verildi; adres etkin.` : `${address} verildi. Exchange'te eklenince etkin olur.`;
}

const SEARCH_TEXT: Readonly<Record<string, string>> = {
  'members.rate_limited': 'Çok fazla arama; biraz sonra yeniden dene.',
  'members.unavailable': 'Üyeler şu an aranamıyor; biraz sonra yeniden dene.',
  'members.bad_query': `En az ${MIN_MEMBER_QUERY} harf yaz.`,
};

/** What the window says when a search did not go through. */
export function searchFailureText(outcome: Extract<AddressOutcome, { ok: false }>): string {
  if (outcome.code && Object.hasOwn(SEARCH_TEXT, outcome.code)) return SEARCH_TEXT[outcome.code];
  if (outcome.status === 401) return 'Oturumun sona erdi. Sayfayı yenile.';
  if (outcome.status === 403) return 'Bu işlem için yetkin yok.';
  return 'Üyeler aranamadı. Yeniden dene.';
}
