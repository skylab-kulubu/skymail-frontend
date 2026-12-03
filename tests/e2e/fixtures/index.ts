/**
 * The browser tests' fixtures: a page that cannot reach any host but the
 * site, and a way to sign in as a profile (session.ts).
 */
import { test as base, expect } from "@playwright/test";
import { E2E_BASE_URL } from "./env";
import { sessionCookie, type Profile } from "./session";

export { expect };

export const test = base.extend<{ signIn: (profile: Profile) => Promise<void> }>({
  // Playwright hands each fixture its value through the second argument; it is
  // named `provide` here so the React hooks lint does not take it for `use`.
  page: async ({ page }, provide) => {
    await page.route((url) => !url.href.startsWith(E2E_BASE_URL) && /^https?:/.test(url.protocol), (route) => route.abort());
    await provide(page);
  },
  signIn: async ({ context }, provide) => {
    await provide(async (profile) => {
      await context.addCookies([await sessionCookie(profile)]);
    });
  },
});
