/**
 * What the screens offer before their part of skymail-backend or of this
 * site is there. Each switch turns on with the ticket named; until then its
 * controls are not drawn at all.
 */
export const FEATURES = {
  /** info@ adına gönderim (skymail-backend ticket 18): Kimden offers info@ to YK in /compose and in the team box (ticket 25). */
  teamSend: true,
  /** Ayarlar → bildirim tercihi: skymail-backend has no call for it yet (ticket 19). */
  notificationSettings: false,
} as const;

export type Features = { readonly [K in keyof typeof FEATURES]: boolean };
