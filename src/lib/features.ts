/**
 * What the writing window offers before skymail-backend has the calls for it
 * (ticket 24). Each switch turns on with the backend ticket named; until then
 * its controls are not drawn at all.
 */
export const FEATURES = {
  /** Yanıtla, Tümünü yanıtla, İlet: POST /v1/me/messages/{id}/reply|reply-all|forward (ticket 16). */
  replies: false,
  /** Taslak kaydı, Taslaklar'dan sürdürme, silme: /v1/me/drafts (ticket 17). */
  drafts: false,
  /** Kişi ve ekip imzası: /v1/me/signature, /v1/team/signature (ticket 17). */
  signatures: false,
  /** info@ adına gönderim (ticket 18). */
  teamSend: false,
} as const;

export type Features = { readonly [K in keyof typeof FEATURES]: boolean };
