// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde src/lib/runtime-config.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * Settings that differ between sandbox and production, read from the process
 * environment when a request arrives — never baked in at build time — so the
 * same image runs in both. Server code imports it through runtime-config.ts,
 * which is server-only; this module has no marker so the unit tests can load it.
 */

/** Variables the server cannot start a sign-in or call skymail-backend without. */
export const REQUIRED_ENV = ["AUTH_SECRET", "KEYCLOAK_ISSUER", "KEYCLOAK_CLIENT_SECRET", "API_URL"] as const;

function read(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function required(name: (typeof REQUIRED_ENV)[number]): string {
  const value = read(name);
  if (!value) throw new Error(`${name} is not set; see .env.example`);
  return value;
}

export function missingEnv(): string[] {
  const missing: string[] = REQUIRED_ENV.filter((name) => !read(name));
  // Behind Dokploy's proxy Auth.js refuses every request until it knows the
  // public address (AUTH_URL) or is told to trust the proxy's host headers.
  if (process.env.NODE_ENV === "production" && !read("AUTH_URL") && !read("AUTH_TRUST_HOST")) {
    missing.push("AUTH_URL");
  }
  return missing;
}

export function keycloakSettings(): { issuer: string; clientId: string; clientSecret: string } {
  return {
    issuer: required("KEYCLOAK_ISSUER").replace(/\/+$/, ""),
    clientId: read("KEYCLOAK_CLIENT_ID") ?? "skymail",
    clientSecret: required("KEYCLOAK_CLIENT_SECRET"),
  };
}

/**
 * skymail-backend's base, which only this server calls: on the Docker network
 * in sandbox and production (e.g. `http://skymail-backend:3000`).
 */
export function backendUrl(): string {
  return required("API_URL").replace(/\/+$/, "");
}

/**
 * The account center (ACCOUNT_URL), linked from the account menu as "Hesap
 * merkezi". No default: unset, or not an absolute http(s) address, leaves the
 * row out.
 */
export function accountUrl(): string | undefined {
  const value = read("ACCOUNT_URL");
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The session cookie's name. Over https (AUTH_URL, as in sandbox and
 * production) it carries the __Host- prefix: the browser takes it only with
 * Secure, Path=/ and no Domain, so no other host under yildizskylab.com can
 * set or overwrite it. Locally and in the browser tests (http) the plain name.
 */
export function sessionCookieName(authUrl: string | undefined = process.env.AUTH_URL): string {
  return authUrl?.trim().toLowerCase().startsWith("https://") ? "__Host-authjs.session-token" : "authjs.session-token";
}
