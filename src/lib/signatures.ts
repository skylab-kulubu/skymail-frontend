/**
 * Signatures (SPEC §7.2; skymail-backend ticket 17): one per person (GET/PUT
 * /v1/me/signature, with an active address) and info@'s (GET/PUT
 * /v1/team/signature: every YK member edits it, DK reads it). The server
 * keeps limited HTML made safe (bold, italic, underline, links, lines), at
 * most 10 000 characters. Pure, for the tests.
 */
import { TEAM_ADDRESS } from '@/components/mail/addresses';

/** The most a signature holds, in characters (signature.too_long past it). */
export const MAX_SIGNATURE_CHARACTERS = 10_000;

/** signature.Signature's html; "" when there is none or the answer is not one. */
export function signatureHtml(value: unknown): string {
  const html = (value as { html?: unknown } | null)?.html;
  return typeof html === 'string' ? html : '';
}

/** The signatures the writing window puts under the text, by the address it writes from. */
export function signaturesByAddress(own: { address: string; html: string } | null, team: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (own?.html) out[own.address] = own.html;
  if (team) out[TEAM_ADDRESS] = team;
  return out;
}

/** How a save of a signature ended. */
export type SignatureOutcome = Readonly<{ ok: true; html: string } | { ok: false; status: number }>;

/** What the settings say of a save that did not go through. */
export function signatureFailureText(status: number): string {
  if (status === 400) return `İmza en çok ${MAX_SIGNATURE_CHARACTERS.toLocaleString('tr-TR')} karakter olabilir.`;
  if (status === 401) return 'Oturumun sona erdi. Sayfayı yenileyip yeniden gir.';
  if (status === 403) return 'Bu imzayı değiştirme yetkin yok.';
  return 'İmza kaydedilemedi. Biraz sonra yeniden dene.';
}
