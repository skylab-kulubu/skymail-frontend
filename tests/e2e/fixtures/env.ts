// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde tests/e2e/fixtures/env.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * The browser tests' own servers: a production build of SkyMail on its own
 * port, and a fake skymail-backend (fake-backend.mjs) that only that server
 * calls, as in production (BFF). Sessions are minted (session.ts); of
 * Keycloak only the token endpoint is faked, for refreshes.
 */
// E2E_PORT lets two checkouts run their suites at once.
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3023);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_BACKEND_PORT = E2E_PORT + 1;
export const E2E_BACKEND_URL = `http://127.0.0.1:${E2E_BACKEND_PORT}`;

/** Where the fake backend's photos are (GET /v1/users/me/shell); the browser never reaches it unless a test serves it. */
export const E2E_PICTURE_ORIGIN = "https://cdn.example.test";

/** Encrypts the test sessions only; never used anywhere else. */
export const E2E_AUTH_SECRET = "skymail-e2e-only-throwaway-secret-0123456789";

export const E2E_SERVER_ENV: Record<string, string> = {
  AUTH_SECRET: E2E_AUTH_SECRET,
  AUTH_URL: E2E_BASE_URL,
  // The fake backend also answers this realm's token endpoint (refreshes only).
  KEYCLOAK_ISSUER: `${E2E_BACKEND_URL}/realms/e2e`,
  KEYCLOAK_CLIENT_ID: "skymail",
  KEYCLOAK_CLIENT_SECRET: "e2e-only",
  API_URL: E2E_BACKEND_URL,
  // The fake backend answers core's GET /v1/users/me/shell too: never the real core.
  CORE_API_URL: E2E_BACKEND_URL,
  PROFILE_PICTURE_ORIGIN: E2E_PICTURE_ORIGIN,
  NEXT_TELEMETRY_DISABLED: "1",
  // The account menu's "Hesap merkezi" row; never followed in the tests.
  ACCOUNT_URL: "https://hesap.example.test/",
  // Every browser test runs under the blocking policy.
  CSP_MODE: "enforce",
};
