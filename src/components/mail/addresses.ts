/**
 * Reading what someone types into a recipient box (RecipientInput): a list of
 * addresses split by commas, semicolons or new lines, each bare or as
 * `Ad Soyad <adres>`, and the suggestions from addresses written to before
 * (SPEC §13: no address book).
 */
import type { MailAddress } from './types';

export const CLUB_DOMAIN = 'yildizskylab.com';
export const TEAM_ADDRESS = `info@${CLUB_DOMAIN}`;

/** Most recipients one message takes (SPEC §7.1). */
export const MAX_RECIPIENTS = 100;

const ADDRESS = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\.]{2,}$/;

/** Whether `text` is one address a mail server would take. */
export function isValidAddress(text: string): boolean {
  return text.length <= 254 && ADDRESS.test(text) && !text.includes('..');
}

/** `respelled`: a named address was not taken as typed (smallLetters), so its chip writes it out. */
export type ParsedRecipient = MailAddress & { valid: boolean; respelled?: true };

/**
 * An address in small letters. A capital İ is an i: toLowerCase alone leaves
 * an i with a dot of its own over it, which looks right and reaches nobody.
 */
function smallLetters(address: string): string {
  return address.normalize('NFC').toLowerCase().replace(/i\u0307/g, 'i');
}

/** One piece the person typed: `adres` or `Ad <adres>`. */
export function parseRecipient(piece: string): ParsedRecipient | null {
  const text = piece.trim();
  if (!text) return null;
  const angled = /^(.*?)<([^<>]+)>$/.exec(text);
  if (angled) {
    const typed = angled[2].trim();
    const address = smallLetters(typed);
    const name = angled[1].trim().replace(/^"(.*)"$/, (_, quoted: string) => quoted.replace(/\\(.)/g, '$1')).trim();
    return { ...(name ? { name } : {}), address, valid: isValidAddress(address), ...(name && address !== typed.toLowerCase() ? { respelled: true } : {}) };
  }
  const address = smallLetters(text.replace(/^mailto:/i, ''));
  return { address, valid: isValidAddress(address) };
}

/**
 * A name in quotes, on one line (`\"` and `\\` inside it are the characters
 * themselves): only where a recipient starts, closed, and with its `<` next.
 * Any other quote is a character like the rest and holds nothing together.
 */
const QUOTED = /(^|[,;\n])[^\S\n]*"(?:[^"\\\n]|\\.)*"(?=\s*<)/g;

/** The same text, same length, with every quoted name blanked. */
const withoutNames = (text: string) => text.replace(QUOTED, (all: string, before: string) => before + 'x'.repeat(all.length - before.length));

/** The pieces between commas, semicolons and new lines; one inside a quoted name ("Doğan, Ahmet") splits nothing. */
function pieces(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const { index } of withoutNames(text).matchAll(/[,;\n]/g)) {
    out.push(text.slice(from, index));
    from = index + 1;
  }
  return [...out, text.slice(from)];
}

/** Whether the text ends inside a quoted name: a comma typed now belongs to the name. */
function insideQuotes(text: string): boolean {
  return /(?:^|[,;\n])[^\S\n]*"(?:[^"\\\n]|\\.)*\\?$/.test(withoutNames(text));
}

/** Everything typed or pasted at once, split on commas, semicolons and new lines outside quotes. */
export function parseRecipients(text: string): ParsedRecipient[] {
  return pieces(text)
    .map(parseRecipient)
    .filter((recipient): recipient is ParsedRecipient => recipient !== null);
}

/** A club address (`ad.soyad@` or `info@`). */
export function isClubAddress(address: string): boolean {
  return address.toLowerCase().endsWith(`@${CLUB_DOMAIN}`);
}

function fold(text: string): string {
  return text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
}

/**
 * The known addresses whose name or address has a word starting with
 * `query`, leaving out those already chosen; accents and the dotless i
 * do not matter.
 */
export function suggestRecipients(
  query: string,
  known: readonly MailAddress[],
  chosen: readonly MailAddress[] = [],
  limit = 6,
): MailAddress[] {
  const needle = fold(query.trim());
  if (!needle) return [];
  const taken = new Set(chosen.map((recipient) => recipient.address.toLowerCase()));
  return known
    .filter((candidate) => !taken.has(candidate.address.toLowerCase()))
    .filter((candidate) => {
      const words = fold(`${candidate.name ?? ''} ${candidate.address}`).split(/[\s.@_-]+/);
      return words.some((word) => word.startsWith(needle)) || fold(candidate.address).startsWith(needle);
    })
    .slice(0, limit);
}

/** Adds `additions` to `current` once each, by address. */
export function addRecipients<T extends MailAddress>(current: readonly T[], additions: readonly T[]): T[] {
  const seen = new Set(current.map((recipient) => recipient.address.toLowerCase()));
  const next = [...current];
  for (const recipient of additions) {
    const key = recipient.address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(recipient);
  }
  return next;
}

export type RecipientKey = Readonly<{
  key: string;
  /** What is typed but not yet a chip. */
  value: string;
  /** Whether the suggestion list is open with one highlighted. */
  highlighted: boolean;
  chips: number;
}>;

export type RecipientKeyAction = 'commit' | 'choose' | 'remove-last' | 'next' | 'previous' | 'close' | null;

/**
 * What a key does in the recipient box: Enter, a comma, a semicolon or Tab
 * turns the text into a chip (Enter takes the highlighted suggestion first;
 * a comma or a semicolon inside a quoted name is part of the name),
 * Backspace in an empty box removes the last chip, arrows move through the
 * suggestions and Esc closes them.
 */
export function recipientKeyAction({ key, value, highlighted, chips }: RecipientKey): RecipientKeyAction {
  switch (key) {
    case 'Enter':
      if (highlighted) return 'choose';
      return value.trim() ? 'commit' : null;
    case ',':
    case ';':
      return value.trim() && !insideQuotes(value) ? 'commit' : null;
    case 'Tab':
      if (highlighted) return 'choose';
      return value.trim() ? 'commit' : null;
    case 'Backspace':
      return value === '' && chips > 0 ? 'remove-last' : null;
    case 'ArrowDown':
      return 'next';
    case 'ArrowUp':
      return 'previous';
    case 'Escape':
      return 'close';
    default:
      return null;
  }
}
