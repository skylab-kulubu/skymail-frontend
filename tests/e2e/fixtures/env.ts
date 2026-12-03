/**
 * The browser tests' own servers: a production build of SkyMail on its own
 * port, and a fake skymail-backend (fake-backend.mjs) that only that server
 * calls, as in production (BFF). Keycloak is never called: sessions are
 * minted (session.ts).
 */
// E2E_PORT lets two checkouts run their suites at once.
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3023);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_BACKEND_PORT = E2E_PORT + 1;
export const E2E_BACKEND_URL = `http://127.0.0.1:${E2E_BACKEND_PORT}`;

/** Encrypts the test sessions only; never used anywhere else. */
export const E2E_AUTH_SECRET = "skymail-e2e-only-throwaway-secret-0123456789";

export const E2E_SERVER_ENV: Record<string, string> = {
  AUTH_SECRET: E2E_AUTH_SECRET,
  AUTH_URL: E2E_BASE_URL,
  KEYCLOAK_ISSUER: "https://keycloak.e2e.invalid/realms/e2e",
  KEYCLOAK_CLIENT_ID: "skymail",
  KEYCLOAK_CLIENT_SECRET: "e2e-only",
  API_URL: E2E_BACKEND_URL,
  NEXT_TELEMETRY_DISABLED: "1",
  // Every browser test runs under the blocking policy.
  CSP_MODE: "enforce",
};
