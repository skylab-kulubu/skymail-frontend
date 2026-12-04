import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import type { Profile } from "./fixtures/session";

/**
 * One axe check per main screen, against WCAG 2.2 AA (the tags
 * account-center uses). Each screen is opened by someone whose opening it
 * changes nothing: the reader pane is DK's, which marks nothing read.
 *
 * Left out, one place: the message body's frame (SafeHtmlFrame). It holds the
 * sender's HTML, not SkyMail's, and its sandbox runs no script, so axe cannot
 * enter it (the run stalls). The frame element itself carries its title.
 */

const KAGAN = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

const SCREENS: { name: string; profile: Profile | null; path: string; ready: (page: Page) => Locator; open?: (page: Page) => Promise<Locator> }[] = [
  { name: "Giriş", profile: null, path: "/login", ready: (page) => page.getByRole("button", { name: "SKY LAB ile giriş yap" }) },
  {
    name: "Gelen",
    profile: "yk",
    path: "/inbox",
    ready: (page) => page.getByRole("list", { name: "İletiler" }).filter({ visible: true }).getByRole("listitem").first(),
  },
  { name: "Yeni posta", profile: "yk", path: "/compose", ready: (page) => page.getByRole("heading", { name: "Yeni posta", level: 2 }) },
  {
    name: "Ekip kutusu: Açık",
    profile: "yk",
    path: "/team/open",
    ready: (page) => page.getByRole("list", { name: "İletiler" }).filter({ visible: true }).getByRole("listitem").first(),
  },
  { name: "Adresler", profile: "yk", path: "/addresses", ready: (page) => page.getByRole("heading", { name: "Adresler", level: 1 }) },
  // DK's read-only Adresler: the owners' names, the open reassignment and the failed Exchange command as text.
  { name: "Adresler (DK)", profile: "dk", path: "/addresses", ready: (page) => page.getByRole("list", { name: "Adresler" }).getByRole("listitem").first() },
  {
    // The window over the list: a Member found and chosen, the address filled in and found wrong.
    name: "Adresler: Adres ver",
    profile: "yk",
    path: "/addresses",
    ready: (page) => page.getByRole("heading", { name: "Adresler", level: 1 }),
    open: async (page) => {
      await page.getByRole("button", { name: "Adres ver", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Adres ver" });
      await dialog.getByRole("combobox", { name: "Üye" }).fill("gul");
      await page.getByRole("option", { name: /^Gülay Şahin/ }).click();
      await dialog.getByRole("textbox", { name: "Adres" }).fill("gulay..sahin");
      return dialog.getByText("Nokta ya da tire başta, sonda ya da yan yana olamaz.");
    },
  },
  {
    // The same window opened from a free row: its address already in the field.
    name: "Adresler: Bu adresi ver",
    profile: "yk",
    path: "/addresses",
    ready: (page) => page.getByRole("heading", { name: "Adresler", level: 1 }),
    open: async (page) => {
      await page.getByRole("list", { name: "Adresler" }).getByRole("listitem").filter({ hasText: "bos.adres@yildizskylab.com" }).getByRole("button", { name: "Bu adresi ver" }).click();
      return page.getByRole("dialog", { name: "Adres ver" }).getByRole("textbox", { name: "Adres" });
    },
  },
  { name: "Ayarlar", profile: "yk", path: "/settings", ready: (page) => page.getByRole("heading", { name: "Ayarlar" }) },
  { name: "Kişi listesi", profile: "dk", path: "/people", ready: (page) => page.getByRole("region", { name: "Kişiler" }).getByRole("link").first() },
  {
    name: "Okuma",
    profile: "dk",
    path: `/people/${KAGAN}/inbox?thread=101`,
    ready: (page) => page.frameLocator('iframe[title="İleti: Sponsorluk görüşmesi için takvim"]').getByText("Gelecek hafta salı"),
  },
];

for (const screen of SCREENS) {
  test(`${screen.name} (${screen.path}) passes axe's WCAG 2.2 AA checks`, async ({ page, signIn }) => {
    if (screen.profile) await signIn(screen.profile);
    await page.goto(screen.path);
    await expect(screen.ready(page)).toBeVisible();
    if (screen.open) await expect(await screen.open(page)).toBeVisible();
    // Colours are judged once skylcn's entrance animations have settled.
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    const accessibility = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .exclude('iframe[title^="İleti: "]')
      .analyze();
    expect(accessibility.violations, JSON.stringify(accessibility.violations, null, 2)).toEqual([]);
  });
}
