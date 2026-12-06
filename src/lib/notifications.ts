/**
 * New mail notices (SPEC §9; skymail-backend ticket 19): how the person is
 * told of new mail in "Benim postalarım", by SkyNotify to their account's
 * e-mail. GET/PUT /v1/me/notification-preference, with an active address.
 * Pure, for the tests.
 */

export type NotificationMode = 'daily' | 'instant' | 'off';

/** The choices in the order Ayarlar lists them; daily is the default. */
export const NOTIFICATION_MODES: readonly { mode: NotificationMode; label: string; description?: string }[] = [
  { mode: 'daily', label: 'Günde bir özet', description: "Her sabah 08.00'de, yeni okunmamış posta varsa." },
  { mode: 'instant', label: 'Anlık', description: 'Yeni posta gelince, en çok 10 dakikada bir.' },
  { mode: 'off', label: 'Kapalı' },
];

/** mailnotify.Preference's mode; null when the answer is not one. */
export function notificationModeFrom(value: unknown): NotificationMode | null {
  const mode = (value as { mode?: unknown } | null)?.mode;
  return mode === 'daily' || mode === 'instant' || mode === 'off' ? mode : null;
}

export function isNotificationMode(value: unknown): value is NotificationMode {
  return value === 'daily' || value === 'instant' || value === 'off';
}

/** How a save of the choice ended. */
export type NotificationOutcome = Readonly<{ ok: true; mode: NotificationMode } | { ok: false; status: number }>;

/** What Ayarlar says of a save that did not go through. */
export function notificationFailureText(status: number): string {
  if (status === 401) return 'Oturumun sona erdi. Sayfayı yenileyip yeniden gir.';
  if (status === 403) return 'Kulüp adresin etkin değil; bildirim seçilemez.';
  return 'Kaydedilemedi. Biraz sonra yeniden dene.';
}
