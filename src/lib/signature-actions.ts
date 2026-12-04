'use server';

/**
 * Saving a signature (SPEC §7.2): the person's own (PUT /v1/me/signature)
 * and info@'s (PUT /v1/team/signature, YK). Server actions, so each is a POST
 * from this site only; skymail-backend checks who may save which, and keeps
 * the HTML only after making it safe.
 */
import { callBackend } from '@/lib/api/backend';
import { sessionToken } from '@/lib/auth/server-token';
import { backendUrl } from '@/lib/runtime-config';
import { MAX_SIGNATURE_CHARACTERS, signatureHtml, type SignatureOutcome } from '@/lib/signatures';

async function put(path: string, html: unknown): Promise<SignatureOutcome> {
  if (typeof html !== 'string' || html.length > MAX_SIGNATURE_CHARACTERS) return { ok: false, status: 400 };
  const token = await sessionToken();
  const result = await callBackend<unknown>(backendUrl(), path, token?.accessToken, globalThis.fetch, { html }, 'PUT');
  return result.ok ? { ok: true, html: signatureHtml(result.data) } : { ok: false, status: result.status };
}

export async function saveOwnSignature(html: string): Promise<SignatureOutcome> {
  return put('/v1/me/signature', html);
}

export async function saveTeamSignature(html: string): Promise<SignatureOutcome> {
  return put('/v1/team/signature', html);
}
