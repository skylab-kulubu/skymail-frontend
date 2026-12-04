// Bu dosya skylab-kulubu/skynotify-frontend@793864b70cde tests/e2e/fixtures/index.ts dosyasından uyarlanmıştır.
// Copyright (c) 2026 Enes Genç. MIT Lisansı; tam metin: THIRD_PARTY_NOTICES.md.

/**
 * The browser tests' fixtures: a page that cannot reach any host but the
 * site, and a way to sign in as a profile (session.ts).
 */
import { test as base, expect } from "@playwright/test";
import { E2E_BASE_URL } from "./env";
import { sessionCookies, type Profile } from "./session";

export { expect };

type SignIn = (profile: Profile, options?: Parameters<typeof sessionCookies>[1]) => Promise<void>;

export const test = base.extend<{ signIn: SignIn }>({
  // Playwright hands each fixture its value through the second argument; it is
  // named `provide` here so the React hooks lint does not take it for `use`.
  page: async ({ page }, provide) => {
    await page.route((url) => !url.href.startsWith(E2E_BASE_URL) && /^https?:/.test(url.protocol), (route) => route.abort());
    await provide(page);
  },
  signIn: async ({ context }, provide) => {
    await provide(async (profile, options) => {
      await context.addCookies(await sessionCookies(profile, options));
    });
  },
});
