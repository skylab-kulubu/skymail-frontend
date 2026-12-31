import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_URL } from "./fixtures/env";
import { accessToken, PROFILES } from "./fixtures/session";

/**
 * "info@ / Sahipsiz" (ticket 25) against the fake backend's team box
 * (fixtures/fake-team.mjs). Its state is one for all of YK and these tests
 * change it, so they run one after another.
 */
test.describe.configure({ mode: "serial" });

type Change = { sub: string; by?: string; action: string; thread_ids?: number[]; message_ids?: number[]; addresses?: string[] };
type Log = {
  changes: Change[];
  denied: { sub: string; method: string; path: string }[];
  sends: { sub: string; way: string; subject: string; from: string }[];
  drafts: { sub: string; base?: string; action: string; id: number; request?: { from?: string; answers?: { message_id: number } } }[];
};

async function backendLog(page: Page): Promise<Log> {
  return (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as Log;
}

const teamChanges = async (page: Page, by: string) => (await backendLog(page)).changes.filter((c) => c.sub === "team" && c.by === by);
const pane = (page: Page) => page.getByRole("main");
/** The open conversation's header: its subject, hint, assignees and commands. */
const paneHeader = (page: Page) => pane(page).locator("section > header");
/** A list row's link: its name holds the subject (the star's "Yıldız: …" button is not it). */
const row = (page: Page, subject: string) => page.getByRole("button", { name: new RegExp(`^(?!Yıldız: ).*${subject}`) });
const KAGAN = "kagan.kivanc@yildizskylab.com";
const ALI = "ali.veli@yildizskylab.com";
const AYSE = "ayse.yilmaz@yildizskylab.com";

test("Ata says when the active addresses cannot be read, apart from a list that is empty", async ({ page, signIn }) => {
  // ykFirst's read of the active addresses fails (fake-backend.mjs); thread 204 is already read, so opening it changes nothing.
  await signIn("ykFirst");
  await page.goto("/team/assigned?thread=204");
  await pane(page).getByRole("button", { name: "Ata", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Ata" });
  await expect(dialog.getByRole("alert").filter({ hasText: "Etkin adresler okunamadı." })).toBeVisible();
});

test("YK reads Açık with its filter, why each message came and whom it was given to", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/team/open");
  // The menu counts the team's unread conversations (nothing is opened yet).
  await expect(page.locator("aside").getByRole("link", { name: /^Açık \(3 okunmamış\)$/ })).toBeVisible();
  await expect(row(page, "Re: Ortak etkinlik önerisi")).toBeVisible();
  await expect(row(page, "Geçen ayki atölye")).toBeVisible();
  await expect(row(page, "Röportaj isteği")).toBeVisible();
  // Given to someone: under Atanan, not Açık.
  await expect(row(page, "Salon değişikliği")).toHaveCount(0);

  await page.getByRole("button", { name: "Sahipsiz", exact: true }).click();
  await expect(page).toHaveURL(/\/team\/open\?source=unowned$/);
  await expect(row(page, "Re: Ortak etkinlik önerisi")).toHaveCount(0);
  await row(page, "Röportaj isteği").click();
  await expect(pane(page).getByRole("heading", { name: "Röportaj isteği", level: 2 })).toBeVisible();
  await expect(pane(page).getByText("Bcc ile geldi", { exact: true })).toBeVisible();
  await row(page, "Geçen ayki atölye").click();
  await expect(pane(page).getByText("Bırakılmış adres", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "info@", exact: true }).click();
  await expect(page).toHaveURL(/\/team\/open\?source=info$/);
  await expect(row(page, "Röportaj isteği")).toHaveCount(0);

  await page.goto("/team/assigned");
  await expect(row(page, "Salon değişikliği")).toBeVisible();
  await expect(page.getByText("Atanan: ali.veli@yildizskylab.com").first()).toBeVisible();
});

test("YK opens a message for all of YK, assigns it and takes it back", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/team/open?thread=201");
  await expect(pane(page).getByRole("heading", { name: "Re: Ortak etkinlik önerisi", level: 2 })).toBeVisible();
  await expect(pane(page).getByText("info@'ya geldi", { exact: true })).toBeVisible();
  // Opening marks it read in the team's state, one for all of YK.
  await expect.poll(async () => (await teamChanges(page, PROFILES.yk.sub)).some((c) => c.action === "read" && c.thread_ids?.includes(201))).toBe(true);

  const dialog = page.getByRole("dialog", { name: "Ata" });
  const openAta = async () => {
    await pane(page).getByRole("button", { name: "Ata", exact: true }).click();
    await expect(dialog).toBeVisible();
  };
  const pick = async (address: string) => {
    await dialog.getByRole("combobox", { name: "Kişiler" }).click();
    await page.getByRole("option", { name: address }).click();
    await page.keyboard.press("Escape");
  };

  // People are listed by name and address and found by name; Vazgeç forgets the choice: the window opens again from what is assigned.
  await openAta();
  await dialog.getByRole("combobox", { name: "Kişiler" }).fill("Ayşe");
  await expect(page.getByRole("option")).toHaveText([`Ayşe Yılmaz (${AYSE})`]);
  await page.getByRole("option", { name: `Ayşe Yılmaz (${AYSE})` }).click();
  await expect(dialog.getByRole("button", { name: `Ayşe Yılmaz (${AYSE}) çıkar` })).toBeVisible();
  await dialog.getByRole("button", { name: "Vazgeç" }).click();
  await expect(dialog).toHaveCount(0);
  await openAta();
  await expect(dialog.getByRole("button", { name: `Ayşe Yılmaz (${AYSE}) çıkar` })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Kaydet" })).toBeDisabled();

  // Another YK member assigns it while this page shows it, before Ata is pressed and with no reload: the
  // window opens from the conversation read again, saving adds this one's choice and takes nothing back.
  await dialog.getByRole("button", { name: "Vazgeç" }).click();
  await expect(dialog).toHaveCount(0);
  const other = await page.request.post(`${E2E_BACKEND_URL}/v1/team/messages/2001/assign`, {
    headers: { Authorization: `Bearer ${accessToken("ykNoAddress")}` },
    data: { addresses: [ALI] },
  });
  expect(other.status()).toBe(200);
  await expect(paneHeader(page).getByText(new RegExp(`^Atanan: .*${ALI}`))).toHaveCount(0);
  await openAta();
  await expect(dialog.getByRole("button", { name: `Ali Veli (${ALI}) çıkar` })).toBeVisible();
  await pick(KAGAN);
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(paneHeader(page).getByText(new RegExp(`^Atanan: .*${KAGAN}`))).toBeVisible();
  await expect(paneHeader(page).getByText(new RegExp(`^Atanan: .*${ALI}`))).toBeVisible();
  const mine = await teamChanges(page, PROFILES.yk.sub);
  expect(mine.filter((c) => c.action === "assign").at(-1)).toMatchObject({ message_ids: [2001], addresses: [KAGAN] });
  expect(mine.filter((c) => c.action === "unassign")).toEqual([]);

  // Taken off: every message that carries the assignee gives it back; the other member's stays.
  await openAta();
  await expect(dialog.getByRole("button", { name: `Ali Veli (${ALI}) çıkar` })).toBeVisible();
  await dialog.getByRole("button", { name: `${KAGAN} çıkar` }).click();
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(paneHeader(page).getByText(new RegExp(`^Atanan: .*${KAGAN}`))).toHaveCount(0);
  const unassigned = (await teamChanges(page, PROFILES.yk.sub)).filter((c) => c.action === "unassign");
  expect(unassigned).toHaveLength(1);
  expect(unassigned[0]).toMatchObject({ message_ids: [2001], addresses: [KAGAN] });
});

test("Ata takes 20 people at a time, as the backend does, and says so at the 21st", async ({ page, signIn }) => {
  // ykNoAddress is offered 21 people more (fake-backend.mjs); nothing is saved.
  await signIn("ykNoAddress");
  await page.goto("/team/assigned?thread=204");
  await pane(page).getByRole("button", { name: "Ata", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Ata" });
  const people = dialog.getByRole("combobox", { name: "Kişiler" });
  const pick = async (n: number) => {
    const name = `Kalabalık ${String(n).padStart(2, "0")}`;
    await people.fill(name);
    await page.getByRole("option", { name }).click();
  };
  const chosen = dialog.getByRole("button", { name: /^Kalabalık .* çıkar$/ });
  for (let n = 1; n <= 20; n += 1) await pick(n);
  await expect(chosen).toHaveCount(20);
  await expect(dialog.getByText("Bir seferde en çok 20 kişi")).toHaveCount(0);
  await pick(21);
  // In sight where the person left the window, however many are chosen.
  await expect(dialog.getByText("Bir seferde en çok 20 kişi")).toBeInViewport({ ratio: 1 });
  await expect(chosen).toHaveCount(20);
  await chosen.first().click();
  await expect(chosen).toHaveCount(19);
  await expect(dialog.getByText("Bir seferde en çok 20 kişi")).toHaveCount(0);
});

test("YK replies as info@ from the team box; the draft is the team's", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/team/assigned?thread=204");
  await expect(pane(page).getByRole("heading", { name: "Salon değişikliği", level: 2 })).toBeVisible();
  await pane(page).getByRole("button", { name: "Yanıtla", exact: true }).click();
  await expect(pane(page).getByRole("heading", { name: "Yanıtla", level: 2 })).toBeVisible();
  const from = page.getByRole("combobox", { name: "Kimden" });
  await expect(from).toContainText("info@yildizskylab.com");
  // The caret waits at the start of the text, above info@'s signature (another test may have set one).
  await expect(page.getByRole("textbox", { name: "İleti metni" })).toBeFocused();
  await page.keyboard.type("Teşekkürler, duyuruyu güncelledik.");
  await expect
    .poll(async () => (await backendLog(page)).drafts.filter((c) => c.sub === "team" && c.action === "create" && c.request?.answers?.message_id === 2004).length, { timeout: 15_000 })
    .toBe(1);
  await page.getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(pane(page).getByRole("status").filter({ hasText: /^Gönderildi\.$/ })).toBeVisible();
  expect((await backendLog(page)).sends.filter((s) => s.subject === "RE: Salon değişikliği").at(-1)).toMatchObject({ sub: "team", way: "draft", from: "info@yildizskylab.com" });
});

test("a team draft is YK's together; DK reads it and the box, and changes nothing", async ({ page, signIn, context }) => {
  await signIn("yk");
  await page.goto("/team/open?thread=202");
  await pane(page).getByRole("button", { name: "İlet", exact: true }).click();
  const body = page.getByRole("textbox", { name: "İleti metni" });
  await body.click();
  // At the start of the text, above info@'s signature (another test may have set one).
  await body.evaluate((editor) => {
    const range = document.createRange();
    range.setStart(editor, 0);
    range.collapse(true);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.keyboard.type("DK okusun diye taslak.");
  await expect
    .poll(async () => (await backendLog(page)).drafts.filter((c) => c.sub === "team" && c.action === "create" && c.request?.answers?.message_id === 2002).length, { timeout: 15_000 })
    .toBe(1);
  await page.getByRole("button", { name: "Kapat" }).click();
  await page.goto("/team/drafts");
  await expect(row(page, "FW: Geçen ayki atölye")).toBeVisible();

  await context.clearCookies();
  await signIn("dk");
  const before = (await teamChanges(page, PROFILES.dk.sub)).length;
  await page.goto("/team/drafts");
  await row(page, "FW: Geçen ayki atölye").click();
  await expect(pane(page).getByRole("heading", { name: "FW: Geçen ayki atölye", level: 2 })).toBeVisible();
  await expect(pane(page).getByText("Salt okur", { exact: true })).toBeVisible();
  await expect(page.frameLocator('iframe[title^="İleti"]').getByText("DK okusun diye taslak.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "İleti metni" })).toHaveCount(0);

  await page.goto("/team/open?thread=203");
  await expect(pane(page).getByRole("heading", { name: "Röportaj isteği", level: 2 })).toBeVisible();
  await expect(pane(page).getByText("Bcc ile geldi", { exact: true })).toBeVisible();
  for (const name of ["Yanıtla", "Ata", "Arşivle", "Çöpe at", "Yıldızla"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  // Opening marks nothing read, and no write is even tried: the page sends none, not one the backend refuses.
  // A late "read" would come within a moment of the opening; the log is read after it.
  await page.waitForTimeout(2000);
  await expect.poll(async () => (await backendLog(page)).denied.filter((d) => d.sub === PROFILES.dk.sub)).toEqual([]);
  expect((await teamChanges(page, PROFILES.dk.sub)).length).toBe(before);
});

test("YK stars and files team mail for all of YK", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/team/open");
  await page.getByRole("button", { name: "Yıldız: Röportaj isteği" }).click();
  await expect.poll(async () => (await teamChanges(page, PROFILES.yk.sub)).some((c) => c.action === "star" && c.thread_ids?.includes(203))).toBe(true);
  await page.getByRole("checkbox", { name: "Seç: Röportaj isteği" }).check();
  await page.getByRole("button", { name: "Arşivle" }).first().click();
  await expect(row(page, "Röportaj isteği")).toHaveCount(0);
  expect((await teamChanges(page, PROFILES.yk.sub)).some((c) => c.action === "archive" && c.thread_ids?.includes(203))).toBe(true);
  await page.goto("/team/archive");
  await expect(row(page, "Röportaj isteği")).toBeVisible();
});
