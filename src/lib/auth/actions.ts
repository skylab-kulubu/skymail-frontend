// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/lib/auth/actions.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

"use server";

import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/auth";
import { safeCallbackPath } from "@/lib/auth/redirect";
import { sessionToken } from "@/lib/auth/server-token";
import { endKeycloakSession, keycloakLogoutUrl } from "@/lib/auth/session-token";
import { keycloakSettings } from "@/lib/runtime-config";

/** Sends the browser to Keycloak's login, coming back to `callbackUrl`. */
export async function signInWithKeycloak(formData: FormData): Promise<void> {
  await signIn("keycloak", { redirectTo: safeCallbackPath(formData.get("callbackUrl")) });
}

async function appOrigin(): Promise<string> {
  const configured = process.env.AUTH_URL?.trim();
  if (configured) return new URL(configured).origin;
  const incoming = await headers();
  const host = incoming.get("x-forwarded-host") ?? incoming.get("host") ?? "localhost:3000";
  const protocol = incoming.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}

/**
 * Ends both sessions: Keycloak's from this server (the back channel, with
 * the refresh token), Auth.js's cookie here, then the browser goes through
 * Keycloak's end_session for its single sign-on cookie, which would
 * otherwise sign the next "Giriş yap" straight back in as the same person.
 */
export async function signOutOfKeycloak(): Promise<void> {
  // null when Keycloak already ended the session (back-channel logout): no
  // refresh token to spend, no id_token_hint (keycloakLogoutUrl).
  const token = await sessionToken({ refresh: false });
  const { issuer, clientId, clientSecret } = keycloakSettings();
  // Keycloak's session ends on the server first: its refresh token is dead whatever the browser does next.
  if (token?.refreshToken) await endKeycloakSession(token.refreshToken, { issuer, clientId, clientSecret });
  await signOut({ redirect: false });
  redirect(keycloakLogoutUrl({ issuer, clientId, returnTo: await appOrigin(), idToken: token?.idToken }));
}
