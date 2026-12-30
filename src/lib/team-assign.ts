/**
 * "Ata" in the team box (SPEC §8; skymail-backend ticket 18): which calls
 * turn a conversation's assignees into the ones chosen, the checks on what
 * the page sends, and what the person is told. Pure, for the tests;
 * src/lib/mail-actions.ts sends the calls.
 *
 * The backend gives a message, not a conversation: a new assignee gets the
 * conversation's latest message (its later replies follow), and an assignee
 * taken off is taken off every message that carries them (POST …/unassign
 * takes the replies that followed with it).
 */
import type { MailMessage } from '@/components/mail/types';

/** One call: the message and the addresses it gives or takes back. */
export type AssignmentCall = Readonly<{ messageId: string; addresses: readonly string[] }>;

export type AssignmentPlan = Readonly<{ add: AssignmentCall | null; remove: readonly AssignmentCall[] }>;

/** What a call does with its addresses (POST /v1/team/messages/{id}/…). */
export type AssignWay = 'assign' | 'unassign';

/** `saved`: what the calls before the refused one did; none went through without it. */
export type AssignOutcome = Readonly<{ ok: true }> | Readonly<{ ok: false; status: number; code?: string; address?: string; saved?: AssignWay }>;

/** The most addresses one call carries, skymail-backend's own limit (mail.MaxAssignees). */
export const MAX_ASSIGNEES = 20;

const ADDRESS = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}$/;

/** Someone a message may be given to: an active club address and its owner's name, when core gives one. */
export type Assignee = Readonly<{ address: string; name: string | null }>;

/** The active rows of GET /v1/addresses?state=active as Ata offers them, by name (then address); anything else is left out. */
export function assigneesFrom(data: unknown): Assignee[] {
  if (!Array.isArray(data)) return [];
  const out: Assignee[] = [];
  for (const row of data) {
    if (!row || typeof row !== 'object') continue;
    const { address, state, owner_name: ownerName } = row as Record<string, unknown>;
    if (typeof address !== 'string' || !ADDRESS.test(address) || state !== 'active') continue;
    out.push({ address, name: typeof ownerName === 'string' && ownerName.trim() ? ownerName.trim() : null });
  }
  return out.sort((a, b) => (a.name ?? a.address).localeCompare(b.name ?? b.address, 'tr') || a.address.localeCompare(b.address, 'tr'));
}

/**
 * The window's choices: "Ad Soyad (adres)", so a person is found by name or
 * address. An assignee whose address is no longer active stays listed by
 * address alone, so it can be taken off.
 */
export function assigneeItems(people: readonly Assignee[], current: readonly string[]): { value: string; label: string }[] {
  const items = people.map(({ address, name }) => ({ value: address, label: name ? `${name} (${address})` : address }));
  for (const address of current) if (!people.some((p) => p.address === address)) items.push({ value: address, label: address });
  return items;
}

/** The addresses a conversation's messages were given to, each once. */
export function assigneesOf(messages: readonly Pick<MailMessage, 'assignedTo'>[]): string[] {
  const out: string[] = [];
  for (const message of messages) for (const address of message.assignedTo ?? []) if (!out.includes(address)) out.push(address);
  return out;
}

/** The calls that make `chosen` the conversation's assignees. */
export function assignmentPlan(messages: readonly Pick<MailMessage, 'id' | 'assignedTo'>[], chosen: readonly string[]): AssignmentPlan {
  const current = assigneesOf(messages);
  const latest = messages.at(-1);
  const added = chosen.filter((address, at) => !current.includes(address) && chosen.indexOf(address) === at);
  const taken = current.filter((address) => !chosen.includes(address));
  const remove: AssignmentCall[] = [];
  for (const message of messages) {
    const addresses = (message.assignedTo ?? []).filter((address) => taken.includes(address));
    // Given in more than one round, a message may carry more than one call takes back.
    for (let at = 0; at < addresses.length; at += MAX_ASSIGNEES) remove.push({ messageId: message.id, addresses: addresses.slice(at, at + MAX_ASSIGNEES) });
  }
  return { add: latest && added.length > 0 ? { messageId: latest.id, addresses: added } : null, remove };
}

/** A call as the page sent it, when it is one: a message id and 1 to 20 club addresses. */
export function validCall(value: unknown): AssignmentCall | null {
  if (!value || typeof value !== 'object') return null;
  const { messageId, addresses } = value as Record<string, unknown>;
  if (typeof messageId !== 'string' || !/^[1-9]\d{0,14}$/.test(messageId)) return null;
  if (!Array.isArray(addresses) || addresses.length === 0 || addresses.length > MAX_ASSIGNEES) return null;
  if (!addresses.every((address) => typeof address === 'string' && ADDRESS.test(address))) return null;
  return { messageId, addresses: addresses as string[] };
}

/** Sends a plan's calls in order, the new assignees first, and stops at the first refusal. */
export async function runAssignment(
  add: AssignmentCall | null,
  remove: readonly AssignmentCall[],
  send: (way: AssignWay, call: AssignmentCall) => Promise<AssignOutcome>,
): Promise<AssignOutcome> {
  let saved: AssignWay | undefined;
  for (const [way, call] of [...(add ? [['assign', add] as const] : []), ...remove.map((taken) => ['unassign', taken] as const)]) {
    const outcome = await send(way, call);
    if (!outcome.ok) return saved ? { ...outcome, saved } : outcome;
    saved ??= way;
  }
  return { ok: true };
}

/** What the person is told when an assignment did not go through, or only a part of it did. */
export function assignFailureText(outcome: Extract<AssignOutcome, { ok: false }>): string {
  if (outcome.saved) {
    const { saved, ...refused } = outcome;
    // Trying again helps with none of these: why it stopped is said instead.
    const lasting = [401, 403, 404].includes(refused.status);
    return `Bir kısmı ${saved === 'assign' ? 'atandı' : 'çıkarıldı'}. ${lasting ? assignFailureText(refused) : 'Kalanlar için yeniden dene.'}`;
  }
  if (outcome.code === 'mail.assignee_not_active') return outcome.address ? `${outcome.address} etkin bir adres değil.` : 'Seçilen adreslerden biri etkin değil.';
  if (outcome.status === 401) return 'Oturumun sona erdi. Sayfayı yenile.';
  if (outcome.status === 403) return 'Bu işlem için yetkin yok.';
  if (outcome.status === 404) return 'İleti bulunamadı.';
  return 'Atama kaydedilemedi. Yeniden dene.';
}
