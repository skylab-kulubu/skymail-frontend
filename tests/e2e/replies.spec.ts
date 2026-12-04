import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_URL } from "./fixtures/env";
import { PROFILES } from "./fixtures/session";

/**
 * Yanıtla, Tümünü yanıtla and İlet (ticket 24) beside the open conversation,
 * against the fake backend (fixtures/fake-send.mjs): a reply's draft is made
 * at once, with its defaults and the quote, and the reply is sent from it.
 */

type Log = {
  sends: { sub: string; way: string; draft?: number; subject: string; to: { address: string }[]; body: { content: string } }[];
  drafts: { sub: string; action: string; id: number; request?: { answers?: { message_id: number; mode: string }; quote?: string; revision?: number } }[];
};

async function backendLog(page: Page): Promise<Log> {
  return (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as Log;
}

const SPONSOR = "Sponsorluk görüşmesi için takvim";
const pane = (page: Page) => page.getByRole("main");

/** The answer drafts `sub` made of message 1002 in `mode`. */
async function answerDrafts(page: Page, sub: string, mode: string) {
  return (await backendLog(page)).drafts.filter((c) => c.sub === sub && c.action === "create" && c.request?.answers?.message_id === 1002 && c.request.answers.mode === mode);
}

test("Yanıtla opens beside the conversation from the defaults; the original is shown apart and quoted by the send", async ({ page, signIn }) => {
  await signIn("member");
  await page.goto("/inbox?thread=101");
  await expect(pane(page).getByRole("heading", { name: SPONSOR, level: 2 })).toBeVisible();
  await pane(page).getByRole("button", { name: "Yanıtla", exact: true }).click();

  await expect(pane(page).getByRole("heading", { name: "Yanıtla", level: 2 })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue(`RE: ${SPONSOR}`);
  await expect(page.getByRole("combobox", { name: "Kime" }).locator("xpath=..")).toContainText("Ece Ak");
  const body = page.getByRole("textbox", { name: "İleti metni" });
  // The text holds only what the person writes; the original is below it, folded and read only.
  await expect(body).not.toContainText("Kimden:");
  // Nothing is written yet: no draft. The caret waits at the start of the text.
  expect(await answerDrafts(page, PROFILES.member.sub, "reply")).toHaveLength(0);
  await expect(body).toBeFocused();
  await page.keyboard.type("Salı olur.");
  await expect(body).toContainText(/^Salı olur\./);
  await page.getByRole("button", { name: "Önceki ileti" }).click();
  await expect(page.locator(`iframe[title="Önceki ileti: ${SPONSOR}"]`)).toBeVisible();
  await expect.poll(async () => (await answerDrafts(page, PROFILES.member.sub, "reply")).length, { timeout: 15_000 }).toBe(1);
  await page.getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(pane(page).getByRole("status").filter({ hasText: /^Gönderildi\.$/ })).toBeVisible();

  const [sent] = (await backendLog(page)).sends.filter((s) => s.sub === PROFILES.member.sub && s.subject === `RE: ${SPONSOR}`);
  expect(sent).toMatchObject({ way: "draft", to: [{ address: "ece.ak@ornek-sirket.com" }] });
  expect(sent.body.content).toContain("Salı olur.");
  // The backend quotes the original at the send.
  expect(sent.body.content).toContain("Kimden:");

  await pane(page).getByRole("button", { name: "Kapat" }).click();
  await expect(pane(page).getByRole("heading", { name: SPONSOR, level: 2 })).toBeFocused();
});

test("İlet carries the original's files; a reply closed before a word is written makes no draft", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/inbox?thread=101");
  await pane(page).getByRole("button", { name: "İlet", exact: true }).click();
  await expect(pane(page).getByRole("heading", { name: "İlet", level: 2 })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue(`FW: ${SPONSOR}`);
  await expect(page.getByRole("combobox", { name: "Kime" })).toBeFocused();
  await expect(page.getByRole("list", { name: "Ekler" }).last()).toContainText("sponsorluk-sunumu.pdf");

  await page.getByRole("button", { name: "Kapat" }).click();
  await expect(pane(page).getByRole("heading", { name: SPONSOR, level: 2 })).toBeVisible();
  expect(await answerDrafts(page, PROFILES.yk.sub, "forward")).toHaveLength(0);

  // r opens a reply, as in Gmail and Outlook. A word written and taken back leaves no draft either,
  // after the save's few seconds or on closing.
  await page.keyboard.press("r");
  await expect(pane(page).getByRole("heading", { name: "Yanıtla", level: 2 })).toBeVisible();
  await page.keyboard.type("x");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(6500);
  expect(await answerDrafts(page, PROFILES.yk.sub, "reply")).toHaveLength(0);
  await page.getByRole("button", { name: "Kapat" }).click();
  await expect(pane(page).getByRole("heading", { name: SPONSOR, level: 2 })).toBeVisible();
  expect(await answerDrafts(page, PROFILES.yk.sub, "reply")).toHaveLength(0);
});

for (const [subject, said] of [
  ["e2e: asıl yok", "Asıl ileti artık yok."],
  ["e2e: büyük", "Alıntıyla birlikte ileti 25 MB’ı aşıyor."],
  ["e2e: büyük metin", "Alıntıyla birlikte ileti metni çok büyük."],
] as const) {
  test(`a send refused for its quote (${said}) goes without it on request`, async ({ page, signIn }) => {
    await signIn("dkHolder");
    await page.goto("/inbox?thread=101");
    await pane(page).getByRole("button", { name: "Yanıtla", exact: true }).click();
    await expect(pane(page).getByRole("heading", { name: "Yanıtla", level: 2 })).toBeVisible();
    await page.keyboard.type("Tamam.");
    await page.getByRole("textbox", { name: "Konu" }).fill(subject);
    await page.getByRole("button", { name: "Gönder", exact: true }).click();
    await expect(page.locator("section footer").getByRole("alert")).toContainText(said);

    await page.getByRole("button", { name: "Alıntısız gönder" }).click();
    await expect(pane(page).getByRole("status").filter({ hasText: /^Gönderildi\.$/ })).toBeVisible();
    const log = await backendLog(page);
    const sends = log.sends.filter((s) => s.subject === subject);
    expect(sends.at(-1)?.body.content).toContain("Tamam.");
    expect(sends.at(-1)?.body.content).not.toContain("Kimden:");
    const dropped = log.drafts.filter((c) => c.id === sends.at(-1)?.draft && c.action === "save" && c.request?.quote === "none");
    expect(dropped).toHaveLength(1);
    expect(dropped[0].request?.revision).toBeGreaterThan(0);
  });
}

test("DK reads a person's conversation with no Yanıtla, Tümünü yanıtla or İlet", async ({ page, signIn }) => {
  await signIn("dk");
  await page.goto(`/people/${PROFILES.yk.sub}/inbox?thread=101`);
  await expect(pane(page).getByRole("heading", { name: SPONSOR, level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Yanıtla|Tümünü yanıtla|İlet)$/ })).toHaveCount(0);
  await page.keyboard.press("r");
  await expect(page.getByRole("textbox", { name: "İleti metni" })).toHaveCount(0);
});
