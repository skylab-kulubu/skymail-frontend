import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_PORT, E2E_BACKEND_URL, E2E_PICTURE_ORIGIN } from "./fixtures/env";
import { PROFILES } from "./fixtures/session";

/** Every write control the shell or a mail page could draw (bilet 22: DK never gets one). */
const WRITE_CONTROL =
  /^(Yeni posta|Yanıtla|Tümünü yanıtla|İlet|Ata|Arşivle|Çöpe at|Yıldızla|Yıldızı kaldır|Okundu yap|Okunmadı yap|Tümünü seç|Taslak|İmza|Ayarlar|Gönder|Bırak|Kalsın|Geri ver|Geri al|Exchange'te eklendi|Atamayı geri al|İletileri devret|Exchange'ten kaldırılsın|Exchange'ten kaldırıldı)$|^(Seç|Yıldız): /;

async function expectNoWriteControl(page: Page) {
  await expect(page.getByRole("button", { name: WRITE_CONTROL })).toHaveCount(0);
  await expect(page.getByRole("link", { name: WRITE_CONTROL })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
}

/** The sidebar (skylcn AppShell's <aside>; on desktop the drawer is closed). */
const menu = (page: Page) => page.locator("aside");

async function expectNoAccess(page: Page, paths: readonly string[]) {
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." }), path).toBeVisible();
  }
}

const KAGAN = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

/** "Gelen", with "(n okunmamış)" after it when the box has unread mail. */
const INBOX = /^Gelen( \(\d+ okunmamış\))?$/;

test("a YK member with an address lands in their inbox and has every part of the menu", async ({ page, signIn }) => {
  await signIn("yk");
  const browserCalls: string[] = [];
  page.on("request", (request) => browserCalls.push(request.url()));
  await page.goto("/");
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByText("Benim postalarım · Gelen").filter({ visible: true })).toBeVisible();
  // Gelen carries its unread count (ticket 23).
  await expect(menu(page).getByRole("link", { name: INBOX })).toBeVisible();
  // The team box's views carry their unread counts too (ticket 25).
  for (const name of [/^Açık( \(\d+ okunmamış\))?$/, /^Atanan( \(\d+ okunmamış\))?$/, "Adresler", "Denetim kaydı", "Ayarlar"]) {
    await expect(menu(page).getByRole("link", typeof name === "string" ? { name, exact: true } : { name })).toBeVisible();
  }
  await expect(menu(page).getByRole("link", { name: "Kişi listesi" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Yeni posta" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hesap: Ayşe Yılmaz" })).toBeVisible();
  await expect(page.getByText("Salt okur")).toHaveCount(0);
  await page.getByRole("button", { name: "Hesap: Ayşe Yılmaz" }).click();
  await expect(page.getByRole("menuitem", { name: "Hesap merkezi" })).toHaveAttribute("href", "https://hesap.example.test/");
  await page.keyboard.press("Escape");
  // YK is not DK: Kişiler stays shut.
  await expectNoAccess(page, ["/people", `/people/${KAGAN}`, `/people/${KAGAN}/inbox`]);
  // BFF: the browser never calls the backend itself.
  expect(browserCalls.filter((url) => url.includes(`:${E2E_BACKEND_PORT}`) || url.includes("/v1/"))).toEqual([]);
});

test("a YK member without an address lands in the team box and is told the address is missing", async ({ page, signIn }) => {
  await signIn("ykNoAddress");
  await page.goto("/");
  await expect(page).toHaveURL(/\/team\/open$/);
  await expect(menu(page).getByRole("link", { name: "Gelen", exact: true })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Yıldızlı", exact: true })).toHaveCount(1);
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Adresin henüz atanmadı." })).toBeVisible();
  await expect(page.getByText("Salt okur")).toHaveCount(0);
  // They write as info@ (ticket 25).
  await expect(page.getByRole("link", { name: "Yeni posta" })).toBeVisible();
  // And may give themselves one: the card leads to Adresler.
  await page.getByRole("main").getByRole("link", { name: "Adres ver" }).click();
  await expect(page).toHaveURL(/\/addresses$/);
  await expect(page.getByRole("heading", { name: "Adresler" })).toBeVisible();
});

test("someone with an address and no role gets Benim postalarım alone", async ({ page, signIn }) => {
  await signIn("member");
  await page.goto("/");
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(menu(page).getByRole("link", { name: INBOX })).toBeVisible();
  for (const name of ["Açık", "Atanan", "Adresler", "Kişi listesi"]) await expect(menu(page).getByRole("link", { name: new RegExp(`^${name}`) })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Yeni posta" })).toBeVisible();
  await page.goto("/team/open");
  await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." })).toBeVisible();
  await expectNoAccess(page, ["/addresses", "/people", `/people/${KAGAN}`, `/people/${KAGAN}/inbox`]);
});

test("someone without a role whose address is still pending is told it is not active yet", async ({ page, signIn }) => {
  await signIn("waiting");
  await page.goto("/");
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByRole("heading", { name: "Adresin henüz etkin değil." })).toBeVisible();
  await expect(page.getByText("deniz.ak@yildizskylab.com").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Adres ver" })).toHaveCount(0);
  for (const name of ["Açık", "Adresler", "Denetim kaydı", "Ayarlar", "Kişi listesi"]) await expect(menu(page).getByRole("link", { name: new RegExp(`^${name}`) })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Yeni posta" })).toHaveCount(0);
});

test("DK reads the team box and every address holder, and no write control is ever drawn", async ({ page, signIn }) => {
  await signIn("dk");
  await page.goto("/");
  await expect(page).toHaveURL(/\/team\/open$/);
  await expect(page.getByText("Salt okur", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Gelen", exact: true })).toHaveCount(0);
  await expectNoWriteControl(page);

  await menu(page).getByRole("link", { name: "Kişi listesi" }).click();
  await expect(page).toHaveURL(/\/people$/);
  const people = page.getByRole("region", { name: "Kişiler" });
  await expect(people.getByRole("link")).toHaveCount(3);
  for (const [at, address] of ["ali.veli@yildizskylab.com", "ayse.yilmaz@yildizskylab.com", "kagan.kivanc@yildizskylab.com"].entries()) {
    await expect(people.getByRole("link").nth(at)).toContainText(address);
  }
  // Whose address was released: still there, below, to read the mail of its time.
  const former = page.getByRole("region", { name: "Önceki adres sahipleri" });
  await expect(former.getByRole("link")).toHaveCount(1);
  await expect(former.getByRole("link")).toContainText("eski.uye@yildizskylab.com");
  await expect(former.getByRole("link")).toContainText("2 Kas 2026 tarihine kadar");
  await expectNoWriteControl(page);
  await former.getByRole("link").click();
  await expect(page).toHaveURL(/\/people\/5f4e3d2c-1b0a-4f9e-8d7c-6b5a4f3e2d1c\/inbox$/);
  await expect(page.getByText("eski.uye@yildizskylab.com · Gelen").filter({ visible: true })).toBeVisible();
  await expectNoWriteControl(page);
  await menu(page).getByRole("link", { name: "Kişi listesi" }).click();
  await expect(page).toHaveURL(/\/people$/);

  await people.getByRole("link", { name: /kagan\.kivanc@yildizskylab\.com/ }).click();
  await expect(page).toHaveURL(new RegExp(`/people/${KAGAN}/inbox$`));
  await expect(page.getByText("kagan.kivanc@yildizskylab.com · Gelen").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Salt okur", { exact: true }).filter({ visible: true })).toBeVisible();
  await menu(page).getByRole("link", { name: "Gönderilmiş", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/people/${KAGAN}/sent$`));
  // A subject not on the list is never written into the header.
  await page.goto("/people/Hesab%C4%B1n%20kapat%C4%B1ld%C4%B1/inbox");
  await expect(page.getByText("Kişi · Gelen").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Hesabın kapatıldı")).toHaveCount(0);
  await expectNoWriteControl(page);

  // Adresler opens read-only (Yusuf, 2026-12-04): addresses.spec.ts.
  for (const path of ["/compose", "/settings", "/inbox"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." }), path).toBeVisible();
    await expectNoWriteControl(page);
  }
});

test("someone with neither a role nor an address gets the 403 page", async ({ page, signIn }) => {
  await signIn("outsider");
  for (const path of ["/", "/inbox", "/team/open"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "SkyMail'e erişimin yok" }), path).toBeVisible();
    await expect(page.getByRole("link", { name: "Gelen", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Çıkış yap" })).toBeVisible();
  }
});

test("someone the pilot gate refuses is told SkyMail is in its pilot, not that they lack a role", async ({ page, signIn }) => {
  await signIn("pilotOut");
  for (const path of ["/", "/inbox", "/team/open"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "SkyMail şu an deneme kullanımında" }), path).toBeVisible();
    await expect(page.getByText("Açılınca giriş yapabileceksin.")).toBeVisible();
    await expect(page.getByText("Kulüp adresi ya da SkyMail yetkisi olmayan hesap giremez.")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Çıkış yap" })).toBeVisible();
  }
});

test("Çıkış yap ends the Keycloak session from the server too, and the session cookie goes", async ({ page, signIn, context }) => {
  await signIn("outsider");
  await page.goto("/");
  await page.getByRole("button", { name: "Çıkış yap" }).click();
  await expect
    .poll(async () => ((await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as { logouts: { sub: string }[] }).logouts.filter((l) => l.sub === PROFILES.outsider.sub).length)
    .toBe(1);
  await expect.poll(async () => (await context.cookies()).filter((cookie) => cookie.name.startsWith("authjs.session-token")).length).toBe(0);
});

test("the top bar's search searches the view on screen", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/team/assigned");
  const search = page.getByRole("search", { name: "Postalarda ara" }).getByRole("searchbox");
  await search.fill("bütçe tablosu");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/team\/assigned\?q=b%C3%BCt%C3%A7e%20tablosu$/);
  await expect(search).toHaveValue("bütçe tablosu");
});

test("an address SkyMail does not have is 404, a malformed one never 500", async ({ page, signIn }) => {
  await signIn("yk");
  for (const path of ["/open", "/team/inbox", "/people/x/open"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    // In Turkish, inside the shell, with the way back: never Next's English page.
    await expect(page.getByRole("link", { name: "Ana sayfaya dön" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Adresler" })).toBeVisible();
    await expect(page.getByText("This page could not be found")).toHaveCount(0);
  }
  // Outside the shell's pages too.
  const deep = await page.goto("/yok/boyle/bir/sayfa");
  expect(deep?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Ana sayfaya dön" })).toBeVisible();
  // A segment that is not valid percent-encoding is refused (proxy, 400), never a 500.
  for (const path of ["/people/%E0", "/people/%E0/inbox", "/threads/%E0"]) {
    const response = await page.request.get(path);
    expect(response.status(), path).toBe(400);
  }
});

test("a lost connection is said above the page and goes once it is back", async ({ page, signIn, context }) => {
  await signIn("yk");
  await page.goto("/inbox");
  await expect(page).toHaveURL(/\/inbox$/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Bağlantı yok.", { exact: false })).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByRole("status").filter({ hasText: "Bağlantı yok." })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Bağlantı yok.", { exact: false })).toHaveCount(0);
});

/** A 1×1 PNG: what the media CDN serves as the fake backend's photos (fake-backend.mjs SHELLS). */
const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/** Serves the photos (the page fixture aborts every other host). */
async function serveCdn(page: Page) {
  await page.route(`${E2E_PICTURE_ORIGIN}/**`, (route) => route.fulfill({ status: 200, contentType: "image/png", body: PHOTO }));
}

/** The brand at the top of the menu as the app launcher (skylcn-ui SidebarBrand with consoles). */
const launcher = (page: Page) => menu(page).getByRole("button", { name: "Kulüp konsolları" });

test("YK opens every club app from the brand at the top left, and sees their photo at the top right", async ({ page, signIn }) => {
  await signIn("yk");
  await serveCdn(page);
  const browserCalls: string[] = [];
  page.on("request", (request) => browserCalls.push(request.url()));
  await page.goto("/inbox");
  const account = page.getByRole("button", { name: "Hesap: Ayşe Yılmaz" });
  // The photo, loaded by the browser from the CDN the policy allows (CSP_MODE=enforce).
  await expect(account.locator("img")).toHaveAttribute("src", `${E2E_PICTURE_ORIGIN}/images/ayse/card.jpg`);
  await launcher(page).click();
  const rows = [
    [/^Yönetim/, "https://admin.yildizskylab.com"],
    [/^Forms/, "https://forms.yildizskylab.com/admin"],
    [/^Notify/, "https://notify.yildizskylab.com"],
    [/^Hesap merkezi/, "https://my.yildizskylab.com"],
  ] as const;
  for (const [name, href] of rows) await expect(page.getByRole("menuitem", { name })).toHaveAttribute("href", href);
  // Mail is ticked, not linked; the rows keep the catalog's order.
  const mail = page.getByRole("menuitem", { name: /^Mail/ });
  await expect(mail).toBeVisible();
  await expect(mail).not.toHaveAttribute("href", /.*/);
  await expect(page.getByRole("menuitem")).toHaveText([/^Yönetim/, /^Forms/, /^Notify/, /^Mail/, /^Hesap merkezi/]);
  await page.keyboard.press("Escape");
  // The account menu shows the photo too.
  await account.click();
  await expect(page.getByRole("menu").locator("img")).toHaveAttribute("src", `${E2E_PICTURE_ORIGIN}/images/ayse/card.jpg`);
  await page.keyboard.press("Escape");
  // BFF: core is asked by the server; the browser only fetches the photo.
  expect(browserCalls.filter((url) => url.includes(`:${E2E_BACKEND_PORT}`) || url.includes("/v1/"))).toEqual([]);
});

test("an address holder without a role gets Mail and Hesap merkezi", async ({ page, signIn }) => {
  await signIn("member");
  await page.goto("/inbox");
  await launcher(page).click();
  await expect(page.getByRole("menuitem")).toHaveText([/^Mail/, /^Hesap merkezi/]);
  await page.keyboard.press("Escape");
  // The photo is not served here (the page fixture aborts the CDN): initials, never a broken image.
  await expect(page.getByRole("button", { name: "Hesap: Ali Veli" })).toContainText("AV");
});

test("Mail takes its catalog place when core leaves it out", async ({ page, signIn }) => {
  // waiting: the address is still pending, so core does not list Mail yet.
  await signIn("waiting");
  await page.goto("/");
  await launcher(page).click();
  await expect(page.getByRole("menuitem")).toHaveText([/^Mail/, /^Hesap merkezi/]);
});

test("DK sees the panel beside Mail, and their photo", async ({ page, signIn }) => {
  await signIn("dk");
  await serveCdn(page);
  await page.goto("/team/open");
  await expect(page.getByRole("button", { name: "Hesap: Zeynep Arslan" }).locator("img")).toHaveAttribute("src", `${E2E_PICTURE_ORIGIN}/images/zeynep/card.jpg`);
  await launcher(page).click();
  await expect(page.getByRole("menuitem")).toHaveText([/^Yönetim/, /^Mail/, /^Hesap merkezi/]);
});

// dkHolder: core refuses the token (401, as until the skymail client carries core's audience);
// ykFirst: core is down (503).
for (const [profile, initials] of [["dkHolder", "KK"], ["ykFirst", "ED"]] as const) {
  test(`without an answer from core the shell is as before: the plain brand and initials (${profile})`, async ({ page, signIn }) => {
    await signIn(profile);
    await serveCdn(page);
    await page.goto("/");
    await expect(menu(page).getByRole("link", { name: "SKY LAB Mail" }).first()).toHaveAttribute("href", "/");
    await expect(launcher(page)).toHaveCount(0);
    const account = page.getByRole("button", { name: `Hesap: ${PROFILES[profile].name}` });
    await expect(account).toContainText(initials);
    await expect(account.locator("img")).toHaveCount(0);
  });
}

test("an answer without a photo keeps the launcher and shows initials", async ({ page, signIn }) => {
  await signIn("ykNoAddress");
  await serveCdn(page);
  await page.goto("/");
  await expect(launcher(page)).toBeVisible();
  const account = page.getByRole("button", { name: "Hesap: Mert Kaya" });
  await expect(account).toContainText("MK");
  await expect(account.locator("img")).toHaveCount(0);
});

test("ADMIN (Adresler alone) gets the panel and the account center beside Mail, and their photo", async ({ page, signIn }) => {
  await signIn("admin");
  await serveCdn(page);
  await page.goto("/addresses");
  await expect(page.getByRole("button", { name: "Hesap: Yusuf Admin" }).locator("img")).toHaveAttribute("src", `${E2E_PICTURE_ORIGIN}/images/yusuf/card.jpg`);
  await launcher(page).click();
  // core does not list Mail for skymail:addresses alone: Mail takes its place.
  await expect(page.getByRole("menuitem")).toHaveText([/^Yönetim/, /^Mail/, /^Hesap merkezi/]);
});

test("the 403 page lists the other club apps the person may open, one click each", async ({ page, signIn }) => {
  await signIn("outsider");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "SkyMail'e erişimin yok" })).toBeVisible();
  const others = page.getByRole("navigation", { name: "Diğer uygulamalar" });
  await expect(others.getByRole("link")).toHaveText(["Forms", "Hesap merkezi"]);
  await expect(others.getByRole("link", { name: "Forms" })).toHaveAttribute("href", "https://forms.yildizskylab.com/admin");
  await expect(others.getByRole("link", { name: "Hesap merkezi" })).toHaveAttribute("href", "https://my.yildizskylab.com");
});
