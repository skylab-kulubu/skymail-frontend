import type { Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_PORT, E2E_BACKEND_URL } from "./fixtures/env";
import { PROFILES } from "./fixtures/session";

/**
 * "Yeni posta" (ticket 24) against the fake backend's sending
 * (fixtures/fake-send.mjs): the subject says which answer a test gets, and
 * each test finds its own sends by subject.
 */

type Send = { sub: string; key: string; contentType: string; from: string; to: { name?: string; address: string }[]; subject: string; body: { content_type: string; content: string }; files: { name: string; size: number }[] };

async function sendsOf(page: Page, subject: string): Promise<Send[]> {
  const log = (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as { sends: Send[] };
  return log.sends.filter((send) => send.subject === subject);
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
const outcome = (page: Page) => page.getByRole("status").filter({ hasText: /\S/ });
/** What the window says under the text after a try (not an attachment's own error). */
const problem = (page: Page) => page.locator("section footer").getByRole("alert");

function sendCalls(requests: Request[]) {
  return {
    posts: requests.filter((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/mail/v1/me/messages"),
    polls: requests.filter((r) => r.method() === "GET" && /^\/api\/mail\/v1\/me\/sends\/[0-9a-f-]{36}$/.test(new URL(r.url()).pathname)),
  };
}

test("an address holder sends a new message with an attachment; the record is polled, the POST never repeated", async ({ page, signIn }) => {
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

  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderildi.");

  const [sent, ...more] = await sendsOf(page, subject);
  expect(more).toEqual([]);
  expect(sent).toMatchObject({
    sub: PROFILES.member.sub,
    contentType: "multipart/form-data",
    from: "ali.veli@yildizskylab.com",
    to: [{ name: "Ece Ak", address: "ece@ornek-sirket.com" }],
    files: [{ name: "afis.pdf" }],
  });
  expect(sent.key).toMatch(UUID);
  expect(sent.body.content_type).toBe("html");
  expect(sent.body.content).toContain("Merhaba, afiş ekte.");
  const { posts, polls } = sendCalls(requests);
  expect(posts).toHaveLength(1);
  expect(polls.length).toBeGreaterThan(0);
  // BFF: the browser never calls the backend itself.
  expect(requests.filter((r) => r.url().includes(`:${E2E_BACKEND_PORT}`))).toEqual([]);

  await page.getByRole("button", { name: "Yeni posta" }).click();
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue("");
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

test("YK writes from their own address until info@ sending is there; without one they are told so", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/compose");
  await expect(page.getByRole("combobox", { name: "Kimden" })).toHaveCount(0);
  await expect(page.getByText("ayse.yilmaz@yildizskylab.com", { exact: true })).toBeVisible();
  await expect(page.getByText("info@yildizskylab.com")).toHaveCount(0);
  // Drafts and signatures wait for skymail-backend (ticket 17): no control for them.
  await expect(page.getByRole("button", { name: "Taslağı sil" })).toHaveCount(0);
});

test("YK without an address has no Yeni posta until info@ sending is there", async ({ page, signIn }) => {
  await signIn("ykNoAddress");
  await page.goto("/compose");
  await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Yeni posta" })).toHaveCount(0);
});

test("the limits and Exchange's refusal are said in Turkish; a changed message gets a new key", async ({ page, signIn }) => {
  await signIn("yk");
  await write(page, { to: "mert@ornek-universite.edu.tr", subject: "e2e: sınır", text: "Deneme" });
  await sendButton(page).click();
  await expect(problem(page)).toHaveText("Dakikada en çok 10 ileti gönderebilirsin. 42 sn sonra yeniden dene.");
  await expect(page.getByRole("button", { name: /^Yeniden dene/ })).toHaveCount(0);

  await page.getByRole("textbox", { name: "Konu" }).fill("e2e: exchange");
  await sendButton(page).click();
  await expect(problem(page)).toHaveText("Adresin Exchange'te henüz yok.");
  await expect(page.getByRole("button", { name: /^Yeniden dene/ })).toHaveCount(0);

  const [limited] = await sendsOf(page, "e2e: sınır");
  const [denied] = await sendsOf(page, "e2e: exchange");
  expect(limited.key).toMatch(UUID);
  expect(denied.key).toMatch(UUID);
  expect(denied.key).not.toBe(limited.key);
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

test("an unclear send is never sent again; a blocked file is named", async ({ page, signIn }) => {
  await signIn("yk");
  const requests: Request[] = [];
  page.on("request", (request) => requests.push(request));
  await write(page, { to: "ece@ornek-sirket.com", subject: "e2e: dosya", text: "Deneme" });
  await page.locator('input[type="file"]').setInputFiles([
    { name: "notlar.txt", mimeType: "text/plain", buffer: Buffer.from("not") },
    { name: "kur.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") },
  ]);
  await sendButton(page).click();
  await expect(problem(page)).toHaveText("“kur.exe” gönderilemez: programlar ve betikler ek olamaz.");
  await expect(page.getByRole("list", { name: "Ekler" }).getByText("Bu tür dosya gönderilemez.")).toBeVisible();
  await page.getByRole("button", { name: "Kaldır: kur.exe" }).click();

  await page.getByRole("textbox", { name: "Konu" }).fill("e2e: belirsiz");
  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("Gönderim durumu belirsiz; Gönderilmiş’e bak.");
  await expect(page.getByRole("main").getByRole("link", { name: "Gönderilmiş", exact: true })).toHaveAttribute("href", "/sent");
  await expect(page.getByRole("button", { name: /^(Yeniden dene|Gönder)/ })).toHaveCount(0);
  await page.waitForTimeout(3500);
  const unclear = await sendsOf(page, "e2e: belirsiz");
  expect(unclear).toHaveLength(1);
  expect(unclear[0].files.map((file) => file.name)).toEqual(["notlar.txt"]);
  expect(sendCalls(requests).posts).toHaveLength(2);
});

test("a send that went out from another address is warned of, and stays warned of", async ({ page, signIn }) => {
  await signIn("dkHolder");
  await write(page, { to: "ece@ornek-sirket.com", subject: "e2e: adres", text: "Deneme" });
  await sendButton(page).click();
  await expect(outcome(page)).toHaveText("İleti beklenen adresten çıkmadı. Gönderilmiş’teki kopyasına bak.");
  await page.goto("/compose");
  await expect(page.getByText("Bir gönderin beklenen adresten çıkmadı.")).toBeVisible();
});

test("only this site's own pages send, and only to the one path", async ({ page, signIn }) => {
  await signIn("yk");
  const message = JSON.stringify({ from: "ayse.yilmaz@yildizskylab.com", to: [{ address: "ece@ornek-sirket.com" }], cc: [], bcc: [], subject: "e2e: başka site", body: { content_type: "text", content: "x" } });
  const headers = { "Content-Type": "application/json", "Idempotency-Key": "6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6" };
  for (const site of [undefined, "same-site", "cross-site", "none"]) {
    const answer = await page.request.post("/api/mail/v1/me/messages", { headers: site ? { ...headers, "Sec-Fetch-Site": site } : headers, data: message });
    expect(answer.status(), String(site)).toBe(403);
  }
  expect(await sendsOf(page, "e2e: başka site")).toEqual([]);
  for (const path of ["/api/mail/v1/me/messages/batch", "/api/mail/v1/me/sends", "/api/mail/v1/me/messages?x=1"]) {
    expect((await page.request.post(path, { headers: { ...headers, "Sec-Fetch-Site": "same-origin" }, data: message })).status(), path).toBe(405);
  }
  expect((await page.request.post("/api/mail/v1/me/messages", { headers: { "Content-Type": "text/plain", "Sec-Fetch-Site": "same-origin" }, data: "x" })).status()).toBe(415);
  // The backend's own message never reaches the browser: the window says each code in its own words.
  const limited = await page.request.post("/api/mail/v1/me/messages", {
    headers: { ...headers, "Idempotency-Key": "e2e-mesaj-yok", "Sec-Fetch-Site": "same-origin" },
    data: message.replace("e2e: başka site", "e2e: sınır"),
  });
  expect(limited.status()).toBe(429);
  expect(limited.headers()["retry-after"]).toBe("42");
  expect(await limited.json()).toEqual({ status: 429, code: "mail.rate_limited", params: { limit: "messages_per_minute", max: 10, retry_after: 42 } });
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
  for (const path of ["/api/mail/v1/me/messages/1002", "/api/mail/v1/me/sends/6f0e5c9a-1b2c-4d3e-8f90-a1b2c3d4e5f6"]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(401);
  }
});
