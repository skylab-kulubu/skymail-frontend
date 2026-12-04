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

type Change = { sub: string; action: string; address?: string; from_sub?: string; to_sub?: string };
type Log = { changes: Change[]; denied: { sub: string }[] };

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
  await expect(list.getByRole("button")).toHaveCount(0);
  for (const name of ["Bırak", "Kalsın", "Geri ver", "İletileri devret", "Exchange'te eklendi", "Atamayı geri al"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Adres ara" }).fill("ece");
  await expect(list.getByRole("listitem")).toHaveCount(1);

  // Reading the plan is reading.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exchange planını indir" }).click();
  expect((await download).suggestedFilename()).toMatch(/^exchange-plani-/);

  await page.waitForTimeout(1000);
  expect((await backendLog(page)).denied.filter((d) => d.sub === PROFILES.dk.sub)).toEqual([]);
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

  await page.getByRole("radio", { name: /^Karar bekleyen/ }).or(page.getByRole("button", { name: /^Karar bekleyen/ })).first().click();
  await expect(page.getByRole("list", { name: "Adresler" }).getByRole("listitem")).toHaveCount(1);
  await can.getByRole("button", { name: "Kalsın" }).click();
  await expect.poll(async () => (await changes(page)).some((c) => c.action === "release-question keep" && c.address === "can.ozturk@yildizskylab.com")).toBe(true);
  await expect(page.getByText("Eşleşen adres yok")).toBeVisible();

  await page.getByRole("searchbox", { name: "Adres ara" }).fill("ece.kaya");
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
  await page.getByRole("option", { name: "selim.tas@yildizskylab.com" }).click();
  await dialog.getByRole("button", { name: "Devret" }).click();
  await expect(page.getByText("3 ileti selim.tas@yildizskylab.com adresine devredildi.")).toBeVisible();
  expect((await changes(page)).filter((c) => c.action === "reassign").at(-1)).toMatchObject({
    from_sub: "3f4a5b6c-7d8e-4f9a-0b1c-2d3e4f5a6b7c",
    to_sub: "1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a",
  });
  await page.getByRole("button", { name: "Geri al", exact: true }).click();
  await expect.poll(async () => (await changes(page)).some((c) => c.action === "revoke 9")).toBe(true);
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
