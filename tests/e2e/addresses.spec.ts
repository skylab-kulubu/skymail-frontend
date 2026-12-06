import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_URL } from "./fixtures/env";
import { PROFILES } from "./fixtures/session";

/**
 * "Adresler" (ticket 25) against the fake backend: it changes only the rows
 * marked e2eOnly there (fixtures/fake-backend.mjs), one test after another.
 */
test.describe.configure({ mode: "serial" });

type Change = { sub: string; by?: string; action: string; address?: string; owner_sub?: string; from_sub?: string; to_sub?: string };
type Log = { changes: Change[]; denied: { sub: string }[]; searches: string[] };

async function backendLog(page: Page): Promise<Log> {
  return (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as Log;
}

async function changes(page: Page): Promise<Change[]> {
  return (await backendLog(page)).changes.filter((c) => c.sub === "addresses");
}

/** Answers the confirmation window that asks before a change. */
async function confirm(page: Page, title: string, action: string) {
  const dialog = page.getByRole("alertdialog", { name: title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: action, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

const row = (page: Page, address: string) => page.getByRole("list", { name: "Adresler" }).getByRole("listitem").filter({ hasText: address });

test("DK reads the whole of Adresler and changes nothing: no button, no write sent (Yusuf, 2026-12-04)", async ({ page, signIn }) => {
  await signIn("dk");
  await page.goto("/");
  await page.locator("aside").getByRole("link", { name: "Adresler" }).click();
  await expect(page).toHaveURL(/\/addresses$/);
  await expect(page.getByText("Salt okur", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Özet" }).getByText("Karar bekleyen", { exact: true })).toBeVisible();
  const list = page.getByRole("list", { name: "Adresler" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  // Every row is there, the open release question too (this test runs before YK answers it), and no row has a button.
  await expect(row(page, "can.ozturk@yildizskylab.com").getByText("YK'dan çıktı. Adres bırakılsın mı?")).toBeVisible();
  // The owners' names, the open reassignment and the failed Exchange command are read too.
  await expect(row(page, "can.ozturk@yildizskylab.com").getByText("Can Öztürk", { exact: true })).toBeVisible();
  await expect(row(page, "eski.uye@yildizskylab.com").getByText(/^Postası devredildi: Ayşe Yılmaz \(ayse\.yilmaz@yildizskylab\.com\), 2 ileti/)).toBeVisible();
  await expect(row(page, "mert.demir@yildizskylab.com").getByText("Exchange'e eklenemedi: adres Exchange'te başka bir alıcıda")).toBeVisible();
  await expect(list.getByRole("button")).toHaveCount(0);
  for (const name of ["Adres ver", "Bırak", "Kalsın", "Geri ver", "İletileri devret", "Exchange'te eklendi", "Atamayı geri al", "Devri geri al", "Exchange'e yeniden gönder", "Bu adresi ver"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  await page.getByRole("searchbox", { name: "Adres ya da ad ara" }).fill("ece");
  await expect(list.getByRole("listitem")).toHaveCount(1);

  // Reading the plan is reading.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exchange planını indir" }).click();
  expect((await download).suggestedFilename()).toMatch(/^exchange-plani-/);

  await page.waitForTimeout(1000);
  expect((await backendLog(page)).denied.filter((d) => d.sub === PROFILES.dk.sub)).toEqual([]);
});

test("Adres ver: YK finds any Member by name and gives the suggested ad.soyad address, checked as it is typed", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  await page.getByRole("button", { name: "Adres ver", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Adres ver" });
  const give = dialog.getByRole("button", { name: "Ver", exact: true });
  await expect(give).toBeDisabled();

  // Someone who already has an address is named with it and cannot be given a second.
  await dialog.getByRole("combobox", { name: "Üye" }).fill("ayşe yıl");
  await page.getByRole("option", { name: /^Ayşe Yılmaz/ }).click();
  await expect(dialog.getByText("Ayşe Yılmaz kişisinin adresi var: ayse.yilmaz@yildizskylab.com (Etkin).")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Adres" })).toHaveCount(0);
  await expect(give).toBeDisabled();
  await dialog.getByRole("button", { name: "Vazgeç" }).click();
  await expect(dialog).toHaveCount(0);

  // Any Member, in YK or not; the search is the name without Turkish letters too.
  await page.getByRole("button", { name: "Adres ver", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Üye" }).fill("gul");
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.getByRole("option", { name: /^Gülşen Öztürk/ }).click();
  const field = dialog.getByRole("textbox", { name: "Adres" });
  await expect(field).toHaveValue("gulsen.ozturk");
  await expect(give).toBeEnabled();

  for (const [typed, problem] of [
    ["gülşen", "Yalnız a–z, rakam, nokta ve tire."],
    ["gulsen..ozturk", "Nokta ya da tire başta, sonda ya da yan yana olamaz."],
    ["info", "Bu adres ayrılmış; kimseye verilmez."],
  ]) {
    await field.fill(typed);
    await expect(dialog.getByText(problem)).toBeVisible();
    await expect(give).toBeDisabled();
  }
  // Capitals are lower-cased, a pasted domain dropped.
  await field.fill("Gulsen.Ozturk@yildizskylab.com");
  await expect(field).toHaveValue("gulsen.ozturk");
  await give.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "gulsen.ozturk@yildizskylab.com verildi. Exchange'te eklenince etkin olur." })).toBeVisible();
  await expect(row(page, "gulsen.ozturk@yildizskylab.com").getByText("Exchange bekliyor", { exact: true })).toBeVisible();
  expect((await changes(page)).filter((c) => c.action === "give")).toEqual([
    expect.objectContaining({ address: "gulsen.ozturk@yildizskylab.com", owner_sub: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d" }),
  ]);
  // One search a typed line, never a search per key.
  expect((await backendLog(page)).searches).toEqual(expect.arrayContaining(["ayşe yıl", "gul"]));
});

test("Adres ver lists YK without an address before anything is typed; one press chooses them", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  await page.getByRole("button", { name: "Adres ver", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Adres ver" });
  const list = dialog.getByRole("region", { name: "Adresi olmayan YK üyeleri" });
  await expect(list.getByRole("button")).toHaveText(["Gülay Şahin", "Bora Yıldız"]);
  // Ayşe holds an address: not offered.
  await expect(list.getByRole("button", { name: "Ayşe Yılmaz" })).toHaveCount(0);
  await list.getByRole("button", { name: "Bora Yıldız" }).click();
  await expect(dialog.getByRole("combobox", { name: "Üye" })).toHaveValue("Bora Yıldız");
  await expect(dialog.getByRole("textbox", { name: "Adres" })).toHaveValue("bora.yildiz");
  await expect(dialog.getByRole("button", { name: "Ver", exact: true })).toBeEnabled();
  await expect(list).toHaveCount(0);
  await dialog.getByRole("button", { name: "Vazgeç" }).click();
  await expect(dialog).toHaveCount(0);
});

test("with no address given yet, the empty list offers Adres ver too", async ({ page, signIn }) => {
  await signIn("ykFirst");
  await page.goto("/addresses");
  await expect(page.getByRole("heading", { name: "Henüz adres yok" })).toBeVisible();
  const buttons = page.getByRole("button", { name: "Adres ver", exact: true });
  await expect(buttons).toHaveCount(2);
  await buttons.last().click();
  await expect(page.getByRole("dialog", { name: "Adres ver" })).toBeVisible();
});

test("YK sees every address with the strip, the filters and what each row waits for", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  await expect(page.getByRole("heading", { name: "Adresler", level: 1 })).toBeVisible();
  const strip = page.getByRole("group", { name: "Özet" });
  for (const label of ["Etkin", "Exchange bekliyor", "Bırakılmış", "Karantina bitti", "YK'da değil", "Karar bekleyen"]) await expect(strip.getByText(label, { exact: true })).toBeVisible();

  const can = row(page, "can.ozturk@yildizskylab.com");
  await expect(can.getByText("YK'da değil", { exact: true })).toBeVisible();
  await expect(can.getByText("Hesaba yazılamadı: adres başka bir hesapta")).toBeVisible();
  await expect(can.getByText("YK'dan çıktı. Adres bırakılsın mı?")).toBeVisible();
  await expect(row(page, "selim.tas@yildizskylab.com").getByText("Hesaba yazılıyor")).toBeVisible();
  await expect(row(page, "eski.uye@yildizskylab.com")).toContainText("Karantina bitişi: 2 Kas 2027");
  // Each row names its owner; an erased one is said so, one core gives no name for shows the address alone.
  await expect(row(page, "selim.tas@yildizskylab.com").getByText("Selim Taş", { exact: true })).toBeVisible();
  await expect(row(page, "eski.sayman@yildizskylab.com").getByText("Silinmiş kullanıcı", { exact: true })).toBeVisible();
  // The search finds a name, Turkish letters or not.
  const search = page.getByRole("searchbox", { name: "Adres ya da ad ara" });
  await search.fill("selim tas");
  await expect(page.getByRole("list", { name: "Adresler" }).getByRole("listitem")).toHaveCount(1);
  await search.fill("Öztürk");
  await expect(row(page, "can.ozturk@yildizskylab.com")).toBeVisible();
  await search.fill("");

  await page.getByRole("radio", { name: /^Karar bekleyen/ }).or(page.getByRole("button", { name: /^Karar bekleyen/ })).first().click();
  await expect(page.getByRole("list", { name: "Adresler" }).getByRole("listitem")).toHaveCount(1);
  await can.getByRole("button", { name: "Kalsın" }).click();
  await expect.poll(async () => (await changes(page)).some((c) => c.action === "release-question keep" && c.address === "can.ozturk@yildizskylab.com")).toBe(true);
  await expect(page.getByText("Eşleşen adres yok")).toBeVisible();

  await page.getByRole("searchbox", { name: "Adres ya da ad ara" }).fill("ece.kaya");
  await page.getByRole("radio", { name: "Tümü" }).or(page.getByRole("button", { name: "Tümü" })).first().click();
  await expect(page.getByRole("list", { name: "Adresler" }).getByRole("listitem")).toHaveCount(1);
});

test("the alias added in Exchange makes a pending address active; a released one is asked off and said off", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  const ece = row(page, "ece.kaya@yildizskylab.com");
  await expect(ece.getByText("Exchange bekliyor", { exact: true })).toBeVisible();
  await ece.getByRole("button", { name: "Exchange'te eklendi" }).click();
  await confirm(page, "Exchange'te eklendi mi?", "Exchange'te eklendi");
  await expect(ece.getByText("Etkin", { exact: true })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "ece.kaya@yildizskylab.com etkin." })).toBeVisible();

  const sayman = row(page, "eski.sayman@yildizskylab.com");
  // The person was erased: the address is never given back to them.
  await expect(sayman.getByRole("button", { name: "Geri ver" })).toHaveCount(0);
  await sayman.getByRole("button", { name: "Exchange'ten kaldırıldı" }).click();
  await confirm(page, "Exchange'ten kaldırıldı mı?", "Exchange'ten kaldırıldı");
  await expect(sayman.getByText("Kaldırıldı", { exact: true })).toBeVisible();
  expect((await changes(page)).map((c) => `${c.action} ${c.address}`)).toEqual(
    expect.arrayContaining(["confirm-exchange ece.kaya@yildizskylab.com", "confirm-removed eski.sayman@yildizskylab.com"]),
  );
});

test("a leaver's mail goes to a successor and can be taken back", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  await row(page, "ayrilan.uye@yildizskylab.com").getByRole("button", { name: "İletileri devret" }).click();
  const dialog = page.getByRole("dialog", { name: "İletileri devret" });
  await dialog.getByRole("combobox", { name: "Kime" }).fill("selim");
  await page.getByRole("option", { name: /^Selim Taş \(selim\.tas@yildizskylab\.com\)/ }).click();
  await dialog.getByRole("button", { name: "Devret" }).click();
  await expect(page.getByText("3 ileti selim.tas@yildizskylab.com adresine devredildi.")).toBeVisible();
  expect((await changes(page)).filter((c) => c.action === "reassign").at(-1)).toMatchObject({
    from_sub: "3f4a5b6c-7d8e-4f9a-0b1c-2d3e4f5a6b7c",
    to_sub: "1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a",
  });
  // The row says where the mail went, for as long as it stays given.
  const leaver = row(page, "ayrilan.uye@yildizskylab.com");
  await expect(leaver.getByText(/^Postası devredildi: Selim Taş \(selim\.tas@yildizskylab\.com\), 3 ileti/)).toBeVisible();
  await page.getByRole("button", { name: "Geri al", exact: true }).click();
  await expect.poll(async () => (await changes(page)).some((c) => c.action === "revoke 9")).toBe(true);
  await expect(page.getByRole("status").filter({ hasText: "Devir geri alındı." })).toBeVisible();
  await expect(leaver.getByText(/^Postası devredildi/)).toHaveCount(0);
});

test("a reassignment made earlier is listed under its filter and taken back from the leaver's row", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  await page.getByRole("radio", { name: /^Postası devredilen/ }).or(page.getByRole("button", { name: /^Postası devredilen/ })).first().click();
  const list = page.getByRole("list", { name: "Adresler" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  const eski = row(page, "eski.uye@yildizskylab.com");
  await expect(eski.getByText(/^Postası devredildi: Ayşe Yılmaz \(ayse\.yilmaz@yildizskylab\.com\), 2 ileti, 2 Ara 2026$/)).toBeVisible();
  await eski.getByRole("button", { name: "Devri geri al" }).click();
  await confirm(page, "Devir geri alınsın mı?", "Devri geri al");
  await expect.poll(async () => (await changes(page)).some((c) => c.action === "revoke 7")).toBe(true);
  await expect(page.getByRole("status").filter({ hasText: "eski.uye@yildizskylab.com: devir geri alındı." })).toBeVisible();
  await expect(page.getByText("Eşleşen adres yok")).toBeVisible();
});

test("auto mode: a failed Exchange command is said on the row and sent again", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  const mert = row(page, "mert.demir@yildizskylab.com");
  await expect(mert.getByText("Exchange'e eklenemedi: adres Exchange'te başka bir alıcıda")).toBeVisible();
  await mert.getByRole("button", { name: "Exchange'e yeniden gönder" }).click();
  await expect(page.getByRole("status").filter({ hasText: "mert.demir@yildizskylab.com Exchange'e yeniden gönderildi." })).toBeVisible();
  await expect(mert.getByText("Exchange'e ekleniyor", { exact: true })).toBeVisible();
  await expect(mert.getByRole("button", { name: "Exchange'e yeniden gönder" })).toHaveCount(0);
  expect((await changes(page)).map((c) => `${c.action} ${c.address}`)).toContain("exchange-retry mert.demir@yildizskylab.com");
});

test("auto mode: asking an alias off says it goes to the Exchange worker, not into a plan", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  const baskan = row(page, "eski.baskan@yildizskylab.com");
  await baskan.getByRole("button", { name: "Exchange'ten kaldırılsın" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Exchange'ten kaldırılsın mı?" });
  await expect(dialog.getByText("Oya Kurt, eski.baskan@yildizskylab.com. Kaldırma isteği Exchange işçisine gönderilir.")).toBeVisible();
  await expect(dialog.getByText(/planına/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Exchange'ten kaldırılsın", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "eski.baskan@yildizskylab.com Exchange işçisine gönderildi." })).toBeVisible();
  expect((await changes(page)).map((c) => `${c.action} ${c.address}`)).toContain("request-removal eski.baskan@yildizskylab.com");
});

test("Bu adresi ver: a free row opens Adres ver with its address, kept whoever is chosen", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  // Quarantine still running: only its owner may have it back, nobody new.
  await expect(row(page, "ayrilan.uye@yildizskylab.com").getByRole("button", { name: "Bu adresi ver" })).toHaveCount(0);
  await row(page, "eski.baskan@yildizskylab.com").getByRole("button", { name: "Bu adresi ver" }).click();
  const dialog = page.getByRole("dialog", { name: "Adres ver" });
  await expect(dialog.getByText("eski.baskan@yildizskylab.com seçilen üyeye verilir.")).toBeVisible();
  const field = dialog.getByRole("textbox", { name: "Adres" });
  await expect(field).toHaveValue("eski.baskan");
  const give = dialog.getByRole("button", { name: "Ver", exact: true });
  await expect(give).toBeDisabled();
  await dialog.getByRole("combobox", { name: "Üye" }).fill("gulay");
  await page.getByRole("option", { name: /^Gülay Şahin/ }).click();
  // No ad.soyad suggestion replaces the row's address.
  await page.waitForTimeout(500);
  await expect(field).toHaveValue("eski.baskan");
  await give.click();
  await expect(dialog).toHaveCount(0);
  // Asked off Exchange in the test before: pending until the alias is added again.
  await expect(page.getByRole("status").filter({ hasText: "eski.baskan@yildizskylab.com verildi. Exchange'te eklenince etkin olur." })).toBeVisible();
  const baskan = row(page, "eski.baskan@yildizskylab.com");
  await expect(baskan.getByText("Gülay Şahin", { exact: true })).toBeVisible();
  await expect(baskan.getByText("Exchange bekliyor", { exact: true })).toBeVisible();
  expect((await changes(page)).map((c) => `${c.action} ${c.address}`)).toContain("assign eski.baskan@yildizskylab.com");
});

test("Bırak asks first and releases; the Exchange plan downloads as a file", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/addresses");
  const selim = row(page, "selim.tas@yildizskylab.com");
  await selim.getByRole("button", { name: "Bırak" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Adres bırakılsın mı?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Bırak" }).click();
  await expect(selim.getByText("Bırakıldı", { exact: true })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exchange planını indir" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^exchange-plani-\d{4}-\d{2}-\d{2}\.json$/);
  const plan = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(plan.mailbox).toBe("info@yildizskylab.com");
  expect(plan.add.map((line: { address: string }) => line.address)).toContain("deniz.ak@yildizskylab.com");
});

test("ADMIN (skymail:addresses alone) runs Adresler and reads no mail (Yusuf, 2026-12-06)", async ({ page, signIn }) => {
  await signIn("admin");
  await page.goto("/");
  await expect(page).toHaveURL(/\/addresses$/);
  const menu = page.locator("aside");
  await expect(menu.getByRole("link", { name: "Adresler" })).toBeVisible();
  for (const name of ["Gelen", "Açık", "Atanan", "Kişi listesi", "Denetim kaydı", "Ayarlar"]) await expect(menu.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Yeni posta" })).toHaveCount(0);
  await expect(page.getByRole("search", { name: "Postalarda ara" })).toHaveCount(0);
  await expect(page.getByText("Salt okur", { exact: true })).toHaveCount(0);

  // Adres ver: the YK without an address before anything is typed, as for YK.
  await page.getByRole("button", { name: "Adres ver", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Adres ver" });
  await dialog.getByRole("region", { name: "Adresi olmayan YK üyeleri" }).getByRole("button", { name: "Bora Yıldız" }).click();
  await expect(dialog.getByRole("textbox", { name: "Adres" })).toHaveValue("bora.yildiz");
  await dialog.getByRole("button", { name: "Ver", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const bora = row(page, "bora.yildiz@yildizskylab.com");
  await expect(bora.getByText("Exchange bekliyor", { exact: true })).toBeVisible();
  // And takes it back.
  await bora.getByRole("button", { name: "Atamayı geri al" }).click();
  await confirm(page, "Atama geri alınsın mı?", "Atamayı geri al");
  await expect(bora).toHaveCount(0);
  const mine = (await backendLog(page)).changes.filter((c) => c.by === PROFILES.admin.sub);
  expect(mine.map((c) => c.action)).toEqual(["give", "cancel bora.yildiz@yildizskylab.com"]);

  // No mail of anyone's: the team box, Kişiler, the reading log, writing.
  for (const path of ["/team/open", "/people", "/audit", "/inbox", "/compose", "/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." }), path).toBeVisible();
  }
});
