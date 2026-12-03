/**
 * Dates, sizes and names as the mail parts write them. The club is in
 * Turkey: times are Istanbul's unless a test says otherwise.
 */
import type { MailAddress } from './types';

export const MAIL_TIME_ZONE = 'Europe/Istanbul';

function dayKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * A list row's date, short as mail clients write it: the time today, "Dün",
 * the day and month this year, the full date before.
 */
export function formatListDate(iso: string, now: Date, timeZone = MAIL_TIME_ZONE): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = dayKey(now, timeZone);
  if (dayKey(date, timeZone) === today) {
    return new Intl.DateTimeFormat('tr-TR', { timeZone, hour: '2-digit', minute: '2-digit' }).format(date);
  }
  if (dayKey(date, timeZone) === dayKey(new Date(now.getTime() - 24 * 3600_000), timeZone)) return 'Dün';
  const sameYear = dayKey(date, timeZone).slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat('tr-TR', sameYear ? { timeZone, day: 'numeric', month: 'short' } : { timeZone, dateStyle: 'short' }).format(date);
}

/** The full date and time, for a message's header and the list's hover. */
export function formatFullDate(iso: string, timeZone = MAIL_TIME_ZONE): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', { timeZone, dateStyle: 'long', timeStyle: 'short' }).format(date);
}

/** A file size: "820 B", "14 KB", "2,4 MB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value < 10 ? 1 : 0;
  return `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: digits }).format(value)} ${units[unit]}`;
}

/** The name to show for an address: the name it came with, else the address. */
export function displayName(address: MailAddress): string {
  return address.name?.trim() || address.address;
}

/** "Ayşe Yılmaz <ayse.yilmaz@yildizskylab.com>", or the bare address. */
export function fullAddress(address: MailAddress): string {
  const name = address.name?.trim();
  return name ? `${name} <${address.address}>` : address.address;
}
