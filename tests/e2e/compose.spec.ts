import type { Page, Request, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_PORT, E2E_BACKEND_URL } from "./fixtures/env";
import { PROFILES } from "./fixtures/session";

/**
 * "Yeni posta" and drafts (ticket 24) against the fake backend's writing
 * (fixtures/fake-send.mjs): the subject says which answer a test gets, and
 * each test finds its own sends and drafts by subject. The fake backend is
 * shared by the tests running at once, so nothing here counts another
 * test's drafts.
 */

type Send = {
  sub: string;
  key: string;
  way: string;
  draft?: number;
  contentType: string;
  from: string;
  to: { name?: string; address: string }[];
  subject: string;
  body: { content_type: string; content: string };
  files: { name: string; size: number }[];
};
type DraftChange = { sub: string; action: string; id: number; request?: Record<string, unknown>; files?: string[] };
type Log = { sends: Send[]; drafts: DraftChange[] };

async function backendLog(page: Page): Promise<Log> {
  return (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as Log;
}

async function sendsOf(page: Page, subject: string): Promise<Send[]> {
  return (await backendLog(page)).sends.filter((send) => send.subject === subject);
}

/** The draft made with `subject` (its id), once the window has saved it. */
async function draftOf(page: Page, subject: string): Promise<number> {
  let id = 0;
  await expect
    .poll(async () => {
      const made = (await backendLog(page)).drafts.find((change) => change.action === "create" && change.request?.subject === subject);
      id = made?.id ?? 0;
      return id;
    })
    .toBeGreaterThan(0);
  return id;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function write(page: Page, { to, subject, text }: { to: string; subject: string; text: string }) {
  await page.goto("/compose");
  await expect(page.getByRole("heading", { name: "Yeni posta", level: 2 })).toBeVisible();
  const recipients = page.getByRole("combobox", { name: "Kime" });
  await recipients.fill(to);
  await recipients.press("Enter");
  await page.getByRole("textbox", { name: "Konu" }).fill(subject);
  await page.getByRole("textbox", { name: "İleti metni" }).click();
  await page.keyboard.type(text);
}

const sendButton = (page: Page) => page.getByRole("button", { name: "Gönder", exact: true });
/** How the send went: the card that takes the window's place. */
const outcome = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 }).getByRole("status");
/** What the window says under the text after a try (not an attachment's own error). */
const problem = (page: Page) => page.locator("section footer").getByRole("alert");

function sendCalls(requests: Request[]) {
  const path = (r: Request) => new URL(r.url()).pathname;
  return {
    posts: requests.filter((r) => r.method() === "POST" && (path(r) === "/api/mail/v1/me/messages" || /^\/api\/mail\/v1\/me\/drafts\/\d+\/send$/.test(path(r)))),
    polls: requests.filter((r) => r.method() === "GET" && /^\/api\/mail\/v1\/me\/sends\/[0-9a-f-]{36}$/.test(path(r))),
  };
}

test("a new message is kept as a draft, its file put on it, and sent from it; the record is polled, the POST never repeated", async ({ page, signIn }) => {
  await signIn("member");
  const requests: Request[] = [];
  page.on("request", (request) => requests.push(request));
  const subject = "Atölye afişi";
  await write(page, { to: "Ece Ak <ece@ornek-sirket.com>", subject, text: "Merhaba, afiş ekte." });
  // Kimden is their own address, not a choice.
  await expect(page.getByRole("combobox", { name: "Kimden" })).toHaveCount(0);
  await expect(page.getByText("ali.veli@yildizskylab.com")).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: "afis.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 afiş") });
  await expect(page.getByRole("list", { name: "Ekler" }).getByText("afis.pdf")).toBeVisible();
  // The file goes on the draft, made for it.
  const id = await draftOf(page, subject);
  await expect.poll(async () => (await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "attach").map((c) => c.files)).toEqual([["afis.pdf"]]);
  await expect(page.getByRole("button", { name: "Taslağı sil" })).toBeVisible();

  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderildi.");

  const [sent, ...more] = await sendsOf(page, subject);
  expect(more).toEqual([]);
  expect(sent).toMatchObject({ sub: PROFILES.member.sub, way: "draft", draft: id, from: "ali.veli@yildizskylab.com", to: [{ name: "Ece Ak", address: "ece@ornek-sirket.com" }], files: [{ name: "afis.pdf" }] });
  expect(sent.key).toMatch(UUID);
  expect(sent.body.content).toContain("Merhaba, afiş ekte.");
  const { posts, polls } = sendCalls(requests);
  expect(posts).toHaveLength(1);
  expect(polls.length).toBeGreaterThan(0);
  // BFF: the browser never calls the backend itself.
  expect(requests.filter((r) => r.url().includes(`:${E2E_BACKEND_PORT}`))).toEqual([]);

  await page.getByRole("button", { name: "Yeni posta" }).click();
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue("");
  // Sent, it is no longer a draft.
  await page.goto("/drafts");
  await expect(page.getByRole("main").getByText(subject)).toHaveCount(0);
});

test("a draft is saved every few seconds with only what changed; Taslaklar opens it beside the list and deletes it", async ({ page, signIn }) => {
  await signIn("dkHolder");
  const subject = "Bütçe taslağı";
  await write(page, { to: "mert@ornek-universite.edu.tr", subject, text: "İlk satır." });
  const id = await draftOf(page, subject);

  await page.getByRole("textbox", { name: "Konu" }).fill(`${subject} 2`);
  await expect
    .poll(async () => (await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "save").map((c) => c.request), { timeout: 15_000 })
    .toEqual([{ subject: `${subject} 2`, revision: 1 }]);

  await page.goto("/drafts");
  const row = page.getByRole("list", { name: "İletiler" }).filter({ visible: true }).locator('[data-slot="message-row"]').filter({ hasText: `${subject} 2` });
  await expect(row).toContainText("Kime: mert@ornek-universite.edu.tr");
  await row.getByRole("button").click();
  await expect(page).toHaveURL(new RegExp(`/drafts\\?draft=${id}$`));
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue(`${subject} 2`);
  await expect(page.getByRole("textbox", { name: "İleti metni" })).toContainText("İlk satır.");

  await page.getByRole("button", { name: "Taslağı sil" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Taslağı sil" }).click();
  await expect(page).toHaveURL(/\/drafts$/);
  await expect(page.getByRole("main").getByText(`${subject} 2`)).toHaveCount(0);
  expect((await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "delete")).toHaveLength(1);
});

test("a draft changed in another window is said so; its last text opens on request", async ({ page, signIn, context }) => {
  await signIn("dkHolder");
  const subject = "İki pencere";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Bir." });
  const id = await draftOf(page, subject);

  const other = await context.newPage();
  await other.goto(`/drafts?draft=${id}`);
  await expect(other.getByRole("textbox", { name: "Konu" })).toHaveValue(subject);

  await page.getByRole("textbox", { name: "Konu" }).fill(`${subject} A`);
  await expect.poll(async () => (await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "save").length, { timeout: 15_000 }).toBe(1);

  await other.getByRole("textbox", { name: "Konu" }).fill(`${subject} B`);
  await expect(other.locator("section footer").getByRole("alert").first()).toContainText("Taslak başka bir pencerede değişti.", { timeout: 15_000 });
  // Sending says what is in the way instead of doing nothing.
  await other.getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(other.locator("section footer")).toContainText("önce son hâlini aç ya da kendi metnini kaydet");
  await other.getByRole("button", { name: "Son hâlini aç" }).click();
  await expect(other.getByRole("textbox", { name: "Konu" })).toHaveValue(`${subject} A`);
});

/**
 * The next save of the draft reaches the backend; its answer does not come back: the connection breaks, or
 * (`hangs`) nothing ever comes. Answers the status that was lost, 0 until then.
 */
async function loseNextSave(page: Page, id: number, { hangs = false } = {}): Promise<() => number> {
  const path = `**/api/mail/v1/me/drafts/${id}`;
  let lost = 0;
  const lose = async (route: Route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await page.unroute(path, lose);
    // The browser adds Sec-Fetch-Site itself; without it the site refuses the save (403).
    lost = (await route.fetch({ headers: { ...route.request().headers(), "sec-fetch-site": "same-origin" } })).status();
    if (!hangs) await route.abort("connectionreset");
  };
  await page.route(path, lose);
  return () => lost;
}

const savesOf = async (page: Page, id: number) => (await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "save").map((c) => c.request);

test("a save whose answer is lost is the window's own: no other window is blamed, and the message goes", async ({ page, signIn }) => {
  await signIn("dkHolder");
  const subject = "Kayıp yanıt";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Bir." });
  const id = await draftOf(page, subject);
  const lost = await loseNextSave(page, id);
  await page.getByRole("textbox", { name: "Konu" }).fill(`${subject} 2`);
  await expect(page.getByText("Taslak kaydedilemedi; bağlantı geri gelince yeniden denenecek.")).toBeVisible();
  expect(lost()).toBe(200);
  await page.getByRole("textbox", { name: "Konu" }).fill(`${subject} 3`);
  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderildi.");
  expect(await sendsOf(page, `${subject} 3`)).toHaveLength(1);
  expect(await savesOf(page, id)).toEqual([
    { subject: `${subject} 2`, revision: 1 },
    { subject: `${subject} 3`, revision: 2 },
  ]);
});

test("a save that is never answered is given up on, said so, and made again by itself; nothing written is lost", async ({ page, signIn }) => {
  // Whatever limit the window sets is 2 s here; with none it would say "Kaydediliyor…" for ever.
  await page.addInitScript(() => {
    const own = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "timeout")!;
    Object.defineProperty(XMLHttpRequest.prototype, "timeout", {
      ...own,
      set(this: XMLHttpRequest, limit: number) {
        own.set!.call(this, limit > 0 ? 2000 : 0);
      },
    });
  });
  await signIn("dkHolder");
  const subject = "Hiç gelmeyen yanıt";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Bir." });
  const id = await draftOf(page, subject);
  await expect(page.getByText("Kaydedildi")).toBeVisible();
  const lost = await loseNextSave(page, id, { hangs: true });
  await page.getByRole("textbox", { name: "Konu" }).fill(`${subject} 2`);
  await expect(page.getByText("Kaydediliyor…")).toBeVisible();
  await expect(page.getByText("Taslak kaydedilemedi; bağlantı geri gelince yeniden denenecek.")).toBeVisible();
  expect(lost()).toBe(200);

  // Written meanwhile, and saved without a press of anything.
  await page.getByRole("textbox", { name: "Konu" }).fill(`${subject} 3`);
  await expect(page.getByText("Kaydedildi")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Taslak başka bir pencerede değişti.")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue(`${subject} 3`);
  await expect(page.getByRole("textbox", { name: "İleti metni" })).toContainText("Bir.");
  expect(await savesOf(page, id)).toEqual([
    { subject: `${subject} 2`, revision: 1 },
    { subject: `${subject} 3`, revision: 2 },
  ]);
});

test("files added after a save whose answer is lost: the save is found first, and a body written otherwise is saved again", async ({ page, signIn }) => {
  await signIn("dkHolder");
  const subject = "Kayıp yanıt ve ek";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Bir." });
  const id = await draftOf(page, subject);
  // Read back, the same words are in other markup, as Exchange writes them.
  await page.route(`**/api/mail/v1/me/drafts/${id}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch({ headers: { ...route.request().headers(), "sec-fetch-site": "same-origin" } });
    const draft = (await response.json()) as { body: { content: string } };
    await route.fulfill({ response, json: { ...draft, body: { ...draft.body, content: `<html><body>${draft.body.content}</body></html>` } } });
  });
  const lost = await loseNextSave(page, id);
  await page.getByRole("textbox", { name: "Konu" }).fill(`${subject} 2`);
  await expect(page.getByText("Taslak kaydedilemedi; bağlantı geri gelince yeniden denenecek.")).toBeVisible();
  expect(lost()).toBe(200);

  // The upload fails half way and moves the revision once more.
  const attachments = page.getByRole("list", { name: "Ekler" });
  const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.locator('input[type="file"]').setInputFiles([pdf("kalan.pdf"), pdf("düşen.pdf")]);
  await expect(attachments.getByRole("button", { name: /^Yeniden dene/ })).toHaveCount(1);
  await expect(attachments.getByText("kalan.pdf")).toHaveCount(1);
  await expect(page.getByText("Taslak başka bir pencerede değişti.")).toHaveCount(0);
  await attachments.getByRole("button", { name: "Kaldır: düşen.pdf" }).click();

  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderildi.");
  expect(await sendsOf(page, `${subject} 2`)).toMatchObject([{ draft: id, files: [{ name: "kalan.pdf" }] }]);
  expect(await savesOf(page, id)).toEqual([
    { subject: `${subject} 2`, revision: 1 },
    { body: { content_type: "html", content: expect.stringContaining("Bir.") }, revision: 3 },
  ]);
});

test("the window cannot be closed, nor its draft deleted, while the send goes", async ({ page, signIn }) => {
  await signIn("member");
  const subject = "e2e: yavaş, kapanmaz";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Deneme" });
  await draftOf(page, subject);
  await expect(page.getByRole("button", { name: "Kapat" })).toBeEnabled();
  await sendButton(page).click();
  await expect(page.getByRole("button", { name: "Kapat" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Taslağı sil" })).toBeDisabled();
  await expect(outcome(page)).toHaveText("Gönderildi.");
});

test("with 200 drafts already the window still sends, straight away, its files with it", async ({ page, signIn }) => {
  await signIn("member");
  const subject = "e2e: taslak dolu";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Deneme" });
  await expect(page.getByText("En çok 200 taslak olabilir; Taslaklar’dan eskileri sil.")).toBeVisible({ timeout: 15_000 });
  await page.locator('input[type="file"]').setInputFiles({ name: "not.txt", mimeType: "text/plain", buffer: Buffer.from("not") });
  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderildi.");
  const [sent] = await sendsOf(page, subject);
  expect(sent).toMatchObject({ way: "new", contentType: "multipart/form-data", files: [{ name: "not.txt" }] });
});

test("a second Ctrl+Enter while the first send goes sends nothing", async ({ page, signIn }) => {
  await signIn("member");
  const requests: Request[] = [];
  page.on("request", (request) => requests.push(request));
  await write(page, { to: "ece@ornek-sirket.com", subject: "e2e: yavaş", text: "Deneme" });
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Enter");
  await expect(outcome(page)).toHaveText("Gönderildi.");
  expect(await sendsOf(page, "e2e: yavaş")).toHaveLength(1);
  expect(sendCalls(requests).posts).toHaveLength(1);
});

test("a DK member with an address writes from it alone", async ({ page, signIn }) => {
  await signIn("dkHolder");
  await page.goto("/compose");
  await expect(page.getByRole("heading", { name: "Yeni posta", level: 2 })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Kimden" })).toHaveCount(0);
  await expect(page.getByText("kagan.kivanc@yildizskylab.com", { exact: true })).toBeVisible();
  await expect(page.getByText("info@yildizskylab.com")).toHaveCount(0);
});

test("YK chooses Kimden: their own address keeps the draft in Benim postalarım, info@ in the team's drafts (ticket 25)", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/compose");
  const from = page.getByRole("combobox", { name: "Kimden" });
  await expect(from).toContainText("ayse.yilmaz@yildizskylab.com");
  // Nothing written yet: no draft to delete, and Kapat leaves at once.
  await expect(page.getByRole("button", { name: "Taslağı sil" })).toHaveCount(0);
  await page.getByRole("button", { name: "Kapat" }).click();
  await expect(page).toHaveURL(/\/inbox$/);

  const subject = "e2e: info@ adına";
  await page.goto("/compose");
  await from.click();
  await page.getByRole("option", { name: /info@yildizskylab\.com/ }).click();
  await expect(from).toContainText("info@yildizskylab.com");
  const recipients = page.getByRole("combobox", { name: "Kime" });
  await recipients.fill("selin@ornek-dernek.org");
  await recipients.press("Enter");
  await page.getByRole("textbox", { name: "Konu" }).fill(subject);
  await page.getByRole("textbox", { name: "İleti metni" }).click();
  await page.keyboard.type("Merhaba, ekip adına yazıyoruz.");
  const id = await draftOf(page, subject);
  const made = (await backendLog(page)).drafts.find((c) => c.id === id && c.action === "create") as DraftChange & { base?: string };
  expect(made).toMatchObject({ sub: "team", base: "/v1/team", request: { from: "info@yildizskylab.com" } });
  // A draft keeps the box it was made in: Kimden no longer changes.
  await expect(page.getByRole("combobox", { name: "Kimden" })).toHaveCount(0);
  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderildi.");
  expect(await sendsOf(page, subject)).toMatchObject([{ sub: "team", way: "draft", draft: id, from: "info@yildizskylab.com" }]);
  await expect(page.getByRole("main").getByRole("link", { name: "Gönderilmiş" })).toHaveAttribute("href", "/team/sent");
});

test("a file taken off a draft goes by its id as Graph writes it (= and + in it)", async ({ page, signIn }) => {
  await signIn("member");
  const subject = "Ek kaldırma";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Deneme" });
  await page.locator('input[type="file"]').setInputFiles({ name: "taslak.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  const id = await draftOf(page, subject);
  await expect.poll(async () => (await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "attach").length).toBe(1);
  const attachments = page.getByRole("list", { name: "Ekler" });
  await expect(attachments.getByRole("button", { name: "Kaldır: taslak.pdf" })).toBeEnabled();
  await attachments.getByRole("button", { name: "Kaldır: taslak.pdf" }).click();
  await expect(page.getByRole("list", { name: "Ekler" })).toHaveCount(0);
  await expect.poll(async () => (await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "detach").length).toBe(1);
  await expect(page.getByText("Kaldırılamadı.")).toHaveCount(0);
});

test("an upload that fails half way shows what the draft really holds; only what is shown goes", async ({ page, signIn }) => {
  await signIn("member");
  const subject = "Yarım ek";
  await write(page, { to: "ece@ornek-sirket.com", subject, text: "Deneme" });
  const id = await draftOf(page, subject);
  const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  const attachments = page.getByRole("list", { name: "Ekler" });

  // Taken back whole: both files are the window's own, failed.
  await page.locator('input[type="file"]').setInputFiles([pdf("a.pdf"), pdf("düşen.pdf")]);
  await expect(attachments.getByRole("button", { name: /^Yeniden dene/ })).toHaveCount(2);
  await attachments.getByRole("button", { name: "Kaldır: a.pdf" }).click();
  await attachments.getByRole("button", { name: "Kaldır: düşen.pdf" }).click();
  await expect(attachments).toHaveCount(0);

  // One could not be taken back: it is shown as the draft's, once, and taken off it.
  await page.locator('input[type="file"]').setInputFiles([pdf("kalan.pdf"), pdf("düşen.pdf")]);
  await expect(attachments.getByRole("button", { name: /^Yeniden dene/ })).toHaveCount(1);
  await expect(attachments.getByText("kalan.pdf")).toHaveCount(1);
  await attachments.getByRole("button", { name: "Kaldır: düşen.pdf" }).click();
  await attachments.getByRole("button", { name: "Kaldır: kalan.pdf" }).click();
  await expect(attachments).toHaveCount(0);
  await expect.poll(async () => (await backendLog(page)).drafts.filter((c) => c.id === id && c.action === "detach").length).toBe(1);

  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderildi.");
  expect(await sendsOf(page, subject)).toMatchObject([{ draft: id, files: [] }]);
});

test("YK without an address writes as info@, in the team's drafts", async ({ page, signIn }) => {
  await signIn("ykNoAddress");
  await page.goto("/team/open");
  await page.getByRole("link", { name: "Yeni posta" }).first().click();
  await expect(page).toHaveURL(/\/compose$/);
  await expect(page.getByRole("combobox", { name: "Kimden" })).toHaveCount(0);
  await expect(page.getByText("SKY LAB <info@yildizskylab.com>")).toBeVisible();
  const subject = "e2e: adressiz YK";
  const recipients = page.getByRole("combobox", { name: "Kime" });
  await recipients.fill("selin@ornek-dernek.org");
  await recipients.press("Enter");
  await page.getByRole("textbox", { name: "Konu" }).fill(subject);
  await page.getByRole("textbox", { name: "İleti metni" }).click();
  await page.keyboard.type("Deneme");
  const id = await draftOf(page, subject);
  expect((await backendLog(page)).drafts.find((c) => c.id === id && c.action === "create")).toMatchObject({ sub: "team", base: "/v1/team" });
  await page.getByRole("button", { name: "Kapat" }).click();
  await expect(page).toHaveURL(/\/team\/open$/);
});

test("the limits and Exchange's refusal are said in Turkish; a changed message gets a new key", async ({ page, signIn }) => {
  await signIn("yk");
  await write(page, { to: "mert@ornek-universite.edu.tr", subject: "e2e: sınır", text: "Deneme" });
  await sendButton(page).click();
  await expect(problem(page)).toHaveText("Dakikada en çok 10 ileti gönderebilirsin. 42 sn sonra yeniden dene.");
  await expect(page.getByRole("button", { name: /^Yeniden dene/ })).toHaveCount(0);

  await page.getByRole("textbox", { name: "Konu" }).fill("e2e: kutu sınırı");
  await sendButton(page).click();
  await expect(problem(page)).toHaveText("Kulüp kutusunun gönderim sınırı doldu (günde 800 dış alıcı). 1 sa sonra yeniden dene.");

  await page.getByRole("textbox", { name: "Konu" }).fill("e2e: uzun metin");
  await sendButton(page).click();
  await expect(problem(page)).toHaveText("İletinin metni en çok 1 MB olabilir.");

  await page.getByRole("textbox", { name: "Konu" }).fill("e2e: exchange");
  await sendButton(page).click();
  await expect(problem(page)).toHaveText("Adresin Exchange'te henüz yok.");
  await expect(page.getByRole("button", { name: /^Yeniden dene/ })).toHaveCount(0);

  // The refused draft stays, and says its last send failed.
  await page.goto("/drafts");
  const failed = page.getByRole("list", { name: "İletiler" }).filter({ visible: true }).locator('[data-slot="message-row"]').filter({ hasText: "e2e: exchange" });
  await expect(failed).toContainText("Gönderilemedi");
  await failed.getByRole("button").click();
  await expect(page.getByText("Bu taslağın son gönderimi başarısız oldu; yeniden gönderebilirsin.")).toBeVisible();

  const keys = [...(await sendsOf(page, "e2e: sınır")), ...(await sendsOf(page, "e2e: kutu sınırı")), ...(await sendsOf(page, "e2e: exchange"))].map((send) => send.key);
  expect(keys).toHaveLength(3);
  for (const key of keys) expect(key).toMatch(UUID);
  expect(new Set(keys).size).toBe(3);
});

test("a passing failure is tried again by hand after Retry-After, with the same key", async ({ page, signIn }) => {
  await signIn("member");
  await write(page, { to: "ece@ornek-sirket.com", subject: "e2e: tekrar", text: "Deneme" });
  await sendButton(page).click();
  await expect(problem(page)).toContainText("Posta sunucusu şu an yoğun. 1 sn sonra yeniden dene.");
  const retry = page.getByRole("button", { name: /^Yeniden dene/ });
  await expect(retry).toBeEnabled();
  await retry.click();
  await expect(outcome(page)).toHaveText("Gönderildi.");
  const sends = await sendsOf(page, "e2e: tekrar");
  expect(sends).toHaveLength(2);
  expect(sends[1].key).toBe(sends[0].key);
});

test("a blocked file is named and never put on the draft; an unclear send is never sent again", async ({ page, signIn }) => {
  await signIn("yk");
  const requests: Request[] = [];
  page.on("request", (request) => requests.push(request));
  await write(page, { to: "ece@ornek-sirket.com", subject: "e2e: belirsiz", text: "Deneme" });
  await page.locator('input[type="file"]').setInputFiles({ name: "kur.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(page.getByRole("list", { name: "Ekler" }).getByText("Bu tür dosya gönderilemez.")).toBeVisible();
  await page.getByRole("button", { name: "Kaldır: kur.exe" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "notlar.txt", mimeType: "text/plain", buffer: Buffer.from("not") });
  await expect(page.getByRole("list", { name: "Ekler" }).getByText("notlar.txt")).toBeVisible();
  await expect(page.getByRole("list", { name: "Ekler" }).getByRole("button", { name: "Kaldır: notlar.txt" })).toBeEnabled();

  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderim durumu belirsiz; Gönderilmiş’e bak.");
  await expect(page.getByRole("main").getByRole("link", { name: "Gönderilmiş", exact: true })).toHaveAttribute("href", "/sent");
  await expect(page.getByRole("button", { name: /^(Yeniden dene|Gönder)/ })).toHaveCount(0);
  await page.waitForTimeout(3500);
  const unclear = await sendsOf(page, "e2e: belirsiz");
  expect(unclear).toHaveLength(1);
  expect(unclear[0].files.map((file) => file.name)).toEqual(["notlar.txt"]);
  expect(sendCalls(requests).posts).toHaveLength(1);
});

test("a send that went out from another address is warned of, and stays warned of", async ({ page, signIn }) => {
  await signIn("dkHolder");
  await write(page, { to: "ece@ornek-sirket.com", subject: "e2e: adres", text: "Deneme" });
  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("İleti beklenen adresten çıkmadı. Gönderilmiş’teki kopyasına bak.");
  await page.goto("/compose");
  await expect(page.getByText("Bir gönderin beklenen adresten çıkmadı.")).toBeVisible();
});

test("YK without an address is warned of a send as info@ that went out from another address", async ({ page, signIn }) => {
  await signIn("ykFirst");
  await page.goto("/compose");
  await expect(page.getByText("SKY LAB <info@yildizskylab.com>")).toBeVisible();
  await expect(page.getByText("Bir gönderin beklenen adresten çıkmadı.")).toHaveCount(0);
  await write(page, { to: "ece@ornek-sirket.com", subject: "e2e: adres ekip", text: "Deneme" });
  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("İleti beklenen adresten çıkmadı. Gönderilmiş’teki kopyasına bak.");
  await page.goto("/compose");
  await expect(page.getByText("Bir gönderin beklenen adresten çıkmadı.")).toBeVisible();
});

test("only this site's own pages write, and only to the paths the window uses", async ({ page, signIn }) => {
  await signIn("yk");
  const message = JSON.stringify({ from: "ayse.yilmaz@yildizskylab.com", to: [{ address: "ece@ornek-sirket.com" }], cc: [], bcc: [], subject: "e2e: başka site", body: { content_type: "text", content: "x" } });
  const headers = { "Content-Type": "application/json", "Idempotency-Key": "6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6" };
  for (const site of [undefined, "same-site", "cross-site", "none"]) {
    const answer = await page.request.post("/api/mail/v1/me/messages", { headers: site ? { ...headers, "Sec-Fetch-Site": site } : headers, data: message });
    expect(answer.status(), String(site)).toBe(403);
    const draft = await page.request.post("/api/mail/v1/me/drafts", { headers: site ? { ...headers, "Sec-Fetch-Site": site } : headers, data: message });
    expect(draft.status(), `draft ${site}`).toBe(403);
  }
  expect(await sendsOf(page, "e2e: başka site")).toEqual([]);
  const same = { ...headers, "Sec-Fetch-Site": "same-origin" };
  for (const path of ["/api/mail/v1/me/messages/batch", "/api/mail/v1/me/sends", "/api/mail/v1/me/messages?x=1", "/api/mail/v1/me/drafts/1/send", "/api/mail/v1/me/signature"]) {
    expect((await page.request.post(path, { headers: same, data: message })).status(), path).toBe(405);
  }
  // A draft is deleted only with the revision the window saw.
  expect((await page.request.delete("/api/mail/v1/me/drafts/1", { headers: same })).status()).toBe(405);
  expect((await page.request.post("/api/mail/v1/me/messages", { headers: { "Content-Type": "text/plain", "Sec-Fetch-Site": "same-origin" }, data: "x" })).status()).toBe(415);
  expect((await page.request.post("/api/mail/v1/me/drafts/1/attachments", { headers: same, data: message })).status()).toBe(415);
  // The backend's own message never reaches the browser: the window says each code in its own words.
  const limited = await page.request.post("/api/mail/v1/me/messages", {
    headers: { ...headers, "Idempotency-Key": "e2e-mesaj-yok", "Sec-Fetch-Site": "same-origin" },
    data: message.replace("e2e: başka site", "e2e: sınır"),
  });
  expect(limited.status()).toBe(429);
  expect(limited.headers()["retry-after"]).toBe("42");
  expect(await limited.json()).toEqual({ status: 429, code: "mail.rate_limited", params: { limit: "messages_per_minute", max: 10, retry_after: 42 } });
  const missing = await page.request.get("/api/mail/v1/me/drafts/999999");
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toEqual({ status: 404, code: "mail.draft_not_found", params: {} });
  // A send's record reads as data, someone else's or a made-up one not at all.
  expect((await page.request.get("/api/mail/v1/me/sends/6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6")).status()).toBe(404);
  expect((await page.request.get("/api/mail/v1/me/sends/6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6", { headers: { "Sec-Fetch-Site": "cross-site" } })).status()).toBe(403);
});

test("without a session the site's data routes answer 401, never a sign-in page", async ({ request }) => {
  const send = await request.post("/api/mail/v1/me/messages", {
    headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", "Idempotency-Key": "e2e-oturum-yok" },
    data: "{}",
    maxRedirects: 0,
  });
  expect(send.status()).toBe(401);
  const save = await request.patch("/api/mail/v1/me/drafts/1", { headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" }, data: "{}", maxRedirects: 0 });
  expect(save.status()).toBe(401);
  for (const path of ["/api/mail/v1/me/messages/1002", "/api/mail/v1/me/sends/6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6", "/api/mail/v1/me/drafts/1"]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(401);
  }
});
