/**
 * The changes of state a person makes to their own mail (SPEC §6.4) and the
 * checks on what the page sends (pure, for the tests; src/lib/mail-actions.ts
 * sends them).
 */

export const STATE_ACTIONS = ['read', 'unread', 'star', 'unstar', 'archive', 'unarchive', 'trash', 'restore'] as const;

export type StateAction = (typeof STATE_ACTIONS)[number];

export type ActionOutcome = Readonly<{ ok: true }> | Readonly<{ ok: false; status: number }>;

/** At most this many ids in one change, as the backend takes. */
export const MAX_BATCH = 500;

export function isStateAction(value: unknown): value is StateAction {
  return typeof value === 'string' && (STATE_ACTIONS as readonly string[]).includes(value);
}

/** The ids as given when each is a positive number and there are not too many; null otherwise. */
export function validIds(ids: unknown): string[] | null {
  if (ids === undefined) return [];
  if (!Array.isArray(ids) || ids.length > MAX_BATCH) return null;
  return ids.every((id) => typeof id === 'string' && /^[1-9]\d{0,14}$/.test(id)) ? (ids as string[]) : null;
}

/** What the person is told when a change did not go through. */
export function actionFailureText(status: number): string {
  if (status === 401) return 'Oturumun sona erdi. Sayfayı yenile.';
  if (status === 403) return 'Bu işlem için yetkin yok.';
  if (status === 404) return 'İleti bulunamadı.';
  return 'İşlem tamamlanamadı. Yeniden dene.';
}
