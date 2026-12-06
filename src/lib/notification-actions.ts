'use server';

/**
 * Saving the choice of new mail notices (PUT /v1/me/notification-preference,
 * SPEC §9): a server action, so it is a POST from this site only.
 * skymail-backend checks the active address and the value besides.
 */
import { callBackend } from '@/lib/api/backend';
import { sessionToken } from '@/lib/auth/server-token';
import { isNotificationMode, notificationModeFrom, type NotificationOutcome } from '@/lib/notifications';
import { backendUrl } from '@/lib/runtime-config';

export async function saveNotificationMode(mode: string): Promise<NotificationOutcome> {
  if (!isNotificationMode(mode)) return { ok: false, status: 400 };
  const token = await sessionToken();
  const result = await callBackend<unknown>(backendUrl(), '/v1/me/notification-preference', token?.accessToken, globalThis.fetch, { mode }, 'PUT');
  if (!result.ok) return { ok: false, status: result.status };
  const kept = notificationModeFrom(result.data);
  return kept ? { ok: true, mode: kept } : { ok: false, status: 502 };
}
