// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde playwright.config.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

import { defineConfig, devices } from "@playwright/test";
import { E2E_BACKEND_PORT, E2E_BACKEND_URL, E2E_BASE_URL, E2E_PORT, E2E_SERVER_ENV } from "./tests/e2e/fixtures/env";

/**
 * Browser tests: SkyMail runs as a production build, its backend is a fake
 * (tests/e2e/fixtures/fake-backend.mjs) that only the SkyMail server calls,
 * and sessions are minted rather than signed in. Run with `yarn test:e2e`;
 * the first run builds the site.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // One of the runner's four cores is left to the servers
  workers: process.env.CI ? 3 : undefined,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: E2E_BASE_URL,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    // The page at each step, its requests and its console. Not the film strip: every frame of every test
    // was drawn for it, and thrown away when the test passed
    trace: { mode: "retain-on-failure", screenshots: false },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node tests/e2e/fixtures/fake-backend.mjs ${E2E_BACKEND_PORT}`,
      url: `${E2E_BACKEND_URL}/healthz`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `node .yarn/releases/yarn-4.14.1.cjs build && node .yarn/releases/yarn-4.14.1.cjs start --port ${E2E_PORT}`,
      url: `${E2E_BASE_URL}/api/health`,
      env: E2E_SERVER_ENV,
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
  ],
});
