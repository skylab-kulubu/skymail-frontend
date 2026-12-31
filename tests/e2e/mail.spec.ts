import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_URL, E2E_PICTURE_ORIGIN } from "./fixtures/env";
import { PROFILES } from "./fixtures/session";

/**
 * "Benim postalarım" (ticket 23) against the fake backend's made-up mail
 * (fixtures/fake-mail.mjs): every address holder gets the same mail with a
 * state of their own, so each test that changes state signs in as someone no
 * other test changes.
 */

const KAGAN = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const SPONSOR = "Sponsorluk görüşmesi için takvim";

type Log = { changes: { sub: string; action: string; thread_ids?: number[] }[]; remoteMost: number; remoteFetched: number };

async function backendLog(page: Page): Promise<Log> {
  return (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as Log;
}

const list = (page: Page) => page.getByRole("list", { name: "İletiler" }).filter({ visible: true });
/** A row's open button (not its star). */
const row = (page: Page, subject: string) =>
  list(page)
    .locator('[data-slot="message-row"]')
    .filter({ hasText: subject })
    .getByRole("button")
    .and(page.locator(":not([aria-pressed])"));
const frameOf = (page: Page, subject: string) => page.frameLocator(`iframe[title="İleti: ${subject}"]`);

/** Every write control a mail page could draw. */
const WRITE_CONTROL = /^(Arşivle|Çöpe at|Yıldızla|Yıldızı kaldır|Okundu yap|Okunmadı yap|Tümünü seç|Çöpü boşalt|Çöpten çıkar|Gelen kutusuna taşı|Yanıtla|İlet)$|^(Seç|Yıldız): /;

/** A command of the open conversation, from the bar or, where the bar has no room for it, its "⋯" menu. */
async function command(page: Page, name: string) {
  const bar = page.getByRole("toolbar", { name: "İleti işlemleri" });
  await expect(bar).toBeVisible();
  const more = bar.getByRole("button", { name: "Diğer eylemler" });
  if (await more.isVisible()) {
    await more.click();
    const item = page.getByRole("menuitem", { name });
    const folded = await item.waitFor({ timeout: 3000 }).then(
      () => true,
      () => false,
    );
    if (folded) return item.click();
    await page.keyboard.press("Escape");
  }
  await bar.getByRole("button", { name, exact: true }).click();
}

async function expectNoWriteControl(page: Page) {
  await expect(page.getByRole("button", { name: WRITE_CONTROL })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
}

test("the person reads their own mail: the conversation, its attachments and its remote images through SkyMail", async ({ page, signIn }) => {
  await signIn("yk");
  const browserCalls: string[] = [];
  page.on("request", (request) => browserCalls.push(request.url()));
  await page.goto("/inbox");
  await expect(list(page).getByRole("listitem")).toHaveCount(4);
  // Text from a sender stays text.
  await expect(list(page).getByText("Re: Bütçe tablosu <b>son</b>")).toBeVisible();
  // The menu counts the unread conversations.
  await expect(page.locator("aside").getByRole("link", { name: /Gelen.*2 okunmamış/ })).toBeVisible();

  await row(page, SPONSOR).click();
  await expect(page).toHaveURL(/\/inbox\?thread=101$/);
  await expect(page.getByRole("heading", { name: SPONSOR, level: 2 })).toBeVisible();
  await expect(page.getByText("Salt okur")).toHaveCount(0);
  // Yanıtla, Tümünü yanıtla and İlet open the writing window beside the list (compose.spec.ts).
  await expect(page.getByRole("button", { name: /^(Yanıtla|Tümünü yanıtla|İlet)$/ })).toHaveCount(3);
  // Opening one's own conversation marks it read, with a POST.
  await expect.poll(async () => (await backendLog(page)).changes.filter((c) => c.sub === PROFILES.yk.sub && c.action === "read").length).toBe(1);

  // Attachments: the PDF downloads only, the image previews, names lose their bidi characters.
  const attachments = page.getByRole("list", { name: "Ekler" });
  await expect(attachments.getByRole("button", { name: "İndir: sponsorluk-sunumu.pdf" })).toHaveAttribute("href", "/api/mail/v1/me/messages/1002/attachments/AAMkAD-sunum");
  await expect(attachments.getByRole("button", { name: /Ön izle: sponsorluk-sunumu/ })).toHaveCount(0);
  await expect(attachments.getByText("afis‮gnp.exe")).toHaveCount(0);
  await attachments.getByRole("button", { name: "Ön izle: afisgnp.exe" }).click();
  const preview = page.getByRole("dialog");
  await expect(preview.getByRole("img", { name: "afisgnp.exe" })).toHaveAttribute("src", "/api/mail/v1/me/messages/1002/attachments/AAMkAD-afis?inline=1");
  await expect.poll(() => preview.getByRole("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  // The logo the body shows through cid: is not listed again.
  await expect(attachments.getByRole("listitem")).toHaveCount(2);

  const pdf = await page.request.get("/api/mail/v1/me/messages/1002/attachments/AAMkAD-sunum");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["content-disposition"]).toMatch(/^attachment;/);
  expect(pdf.headers()["x-content-type-options"]).toBe("nosniff");
  const image = await page.request.get("/api/mail/v1/me/messages/1002/attachments/AAMkAD-afis?inline=1");
  expect(image.headers()["content-security-policy"]).toContain("sandbox");

  // The body: the cid: image shows, the remote ones wait for the reader, then load through the proxy, 8 at a time.
  const body = frameOf(page, SPONSOR);
  await expect(body.getByText("Gelecek hafta salı")).toBeVisible();
  await expect.poll(() => body.getByRole("img", { name: "Örnek Şirket" }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByText("Uzak görseller gösterilmiyor (12).")).toBeVisible();
  expect((await backendLog(page)).remoteFetched).toBe(0);
  await page.getByRole("button", { name: "Görselleri göster" }).click();
  await expect
    .poll(() => body.locator('img[alt^="görsel"]').evaluateAll((images: HTMLImageElement[]) => images.filter((img) => img.naturalWidth > 0).length), { timeout: 20_000 })
    .toBe(12);
  const sources = await body.locator('img[alt^="görsel"]').evaluateAll((images: HTMLImageElement[]) => images.map((img) => img.getAttribute("src")));
  for (const source of sources) expect(source).toMatch(/^\/api\/mail\/v1\/me\/messages\/1002\/remote-images\/\d+$/);
  expect((await backendLog(page)).remoteMost).toBeLessThanOrEqual(8);

  // Keys: j and k walk the list, ? lists them.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("j");
  await expect(page).toHaveURL(/thread=102$/);
  await page.keyboard.press("k");
  await expect(page).toHaveURL(/thread=101$/);
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Klavye kısayolları" })).toBeVisible();
  await page.keyboard.press("Escape");

  // BFF: the browser never calls the backend, nor any other host: the account button's photo
  // on the media CDN is the one image it loads from elsewhere (CSP img-src), never a mail's.
  expect(browserCalls.filter((url) => !url.startsWith("http://localhost:") && !url.startsWith(`${E2E_PICTURE_ORIGIN}/`))).toEqual([]);
});

test("search and filters live in the address and survive a reload", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/inbox");
  const search = page.getByRole("search", { name: "Postalarda ara" }).getByRole("searchbox");
  await search.fill("salon");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/inbox\?q=salon$/);
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await expect(list(page)).toContainText("Atölye salonu");
  await expect(page.getByText("Arama: salon")).toBeVisible();

  await page.goto("/inbox");
  await page.getByRole("button", { name: /^Süz/ }).click();
  await page.getByRole("checkbox", { name: "Ekli" }).click();
  await page.getByRole("textbox", { name: "Kimden" }).fill("ece");
  await page.getByRole("button", { name: "Uygula" }).click();
  await expect(page).toHaveURL(/\/inbox\?has_attachments=1&from=ece$/);
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await page.reload();
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("Kimden: ece")).toBeVisible();
  await page.getByRole("button", { name: "Kimden: ece filtresini kaldır" }).click();
  await expect(page).toHaveURL(/\/inbox\?has_attachments=1$/);
  await expect(list(page).getByRole("listitem")).toHaveCount(2);

  await page.goto("/inbox?q=yokboyle");
  await expect(page.getByRole("heading", { name: "Eşleşen ileti yok" })).toBeVisible();

  // Bitiş is inclusive: the same day as Başlangıç is that day's mail, not none.
  await page.goto("/inbox?after=2026-12-03&until=2026-12-03");
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Bitiş: 3 Ara 2026")).toBeVisible();
});

test("a page past the last one opens the last one: an emptied last page is no empty box", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/inbox?page=2");
  await expect(list(page).getByRole("listitem")).toHaveCount(4);
  await expect(page).toHaveURL(/\/inbox$/);
  // Nothing at all is the empty state, not a page before.
  await page.goto("/inbox?q=yokboyle&page=3");
  await expect(page.getByRole("heading", { name: "Eşleşen ileti yok" })).toBeVisible();
  await expect(page).toHaveURL(/\/inbox\?q=yokboyle$/);
});

test("j and k walk the drafts while focus is in the list, never from the text being written", async ({ page, signIn }) => {
  await signIn("dkHolder");
  const ids: number[] = [];
  for (const subject of ["Tuş taslağı eski", "Tuş taslağı yeni"]) {
    const made = await page.request.post("/api/mail/v1/me/drafts", {
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" },
      data: { from: "kagan.kivanc@yildizskylab.com", to: [{ address: "ece@ornek-sirket.com" }], subject, body: { content_type: "html", content: "<div>Deneme</div>" } },
    });
    expect(made.status()).toBe(201);
    ids.push(((await made.json()) as { id: number }).id);
  }
  const [older, newer] = ids;
  await page.goto("/drafts");
  await row(page, "Tuş taslağı yeni").click();
  await expect(page).toHaveURL(new RegExp(`draft=${newer}$`));
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue("Tuş taslağı yeni");
  await page.keyboard.press("j");
  await expect(page).toHaveURL(new RegExp(`draft=${older}$`));
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue("Tuş taslağı eski");
  await page.keyboard.press("k");
  await expect(page).toHaveURL(new RegExp(`draft=${newer}$`));
  await expect(page.getByRole("textbox", { name: "Konu" })).toHaveValue("Tuş taslağı yeni");
  // Focus in the window (one of its buttons, or none): the draft stays.
  await page.getByRole("button", { name: "Taslağı sil" }).focus();
  await page.keyboard.press("j");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("j");
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(new RegExp(`draft=${newer}$`));
});

test("the person files, stars and empties the trash; every change is a POST of their own", async ({ page, signIn }) => {
  await signIn("member");
  await page.goto("/inbox");
  await expect(list(page).getByRole("listitem")).toHaveCount(4);

  await list(page).getByRole("button", { name: "Yıldız: Etkinlik kayıt formu çalışmıyor" }).click();
  await expect(list(page).getByRole("button", { name: "Yıldız: Etkinlik kayıt formu çalışmıyor" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/starred");
  await expect(list(page)).toContainText("Etkinlik kayıt formu çalışmıyor");

  await page.goto("/inbox");
  await list(page).getByRole("checkbox", { name: "Seç: Re: Bütçe tablosu <b>son</b>" }).click();
  await list(page).getByRole("checkbox", { name: "Seç: Etkinlik kayıt formu çalışmıyor" }).click();
  await page.getByRole("button", { name: "Arşivle" }).click();
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await page.goto("/archive");
  await expect(list(page).getByRole("listitem")).toHaveCount(3);

  await page.goto("/inbox");
  await row(page, "Atölye salonu").click();
  await command(page, "Çöpe at");
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(list(page).getByRole("listitem")).toHaveCount(1);

  await page.goto("/trash");
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Çöpü boşalt" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Çöp boşaltılsın mı?");
  await confirm.getByRole("button", { name: "Çöpü boşalt" }).click();
  await expect(page.getByRole("heading", { name: "Burada ileti yok" })).toBeVisible();

  // Not conversation 101: replies.spec.ts opens it as the same person, maybe at the same moment.
  const changes = (await backendLog(page)).changes.filter((c) => c.sub === PROFILES.member.sub && !c.thread_ids?.includes(101)).map((c) => c.action);
  expect(changes).toEqual(["star", "archive", "read", "trash", "empty-trash"]);
});

test("DK reads an address holder's mail: no write control, nothing marked read, the hidden ones marked", async ({ page, signIn }) => {
  await signIn("dk");
  await page.goto(`/people/${KAGAN}/inbox`);
  await expect(page.getByText("Salt okur", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(list(page).getByRole("listitem")).toHaveCount(4);
  await expectNoWriteControl(page);

  await row(page, SPONSOR).click();
  await expect(page).toHaveURL(new RegExp(`/people/${KAGAN}/inbox\\?thread=101$`));
  await expect(frameOf(page, SPONSOR).getByText("Gelecek hafta salı")).toBeVisible();
  await expect(page.getByRole("region", { name: SPONSOR }).getByText("Salt okur")).toBeVisible();
  await expectNoWriteControl(page);
  const pdf = page.getByRole("button", { name: "İndir: sponsorluk-sunumu.pdf" });
  await expect(pdf).toHaveAttribute("href", `/api/mail/v1/people/${KAGAN}/messages/1002/attachments/AAMkAD-sunum`);
  expect((await page.request.get((await pdf.getAttribute("href"))!)).status()).toBe(200);
  // Still unread for its holder: DK's opening changed nothing.
  await page.reload();
  await expect(list(page).locator('[data-unread]')).toHaveCount(2);
  expect((await backendLog(page)).changes.filter((c) => c.sub === PROFILES.dk.sub)).toEqual([]);

  // Personal drafts are their owner's alone: not in DK's menu, said so by their address.
  await expect(page.locator(`a[href="/people/${KAGAN}/drafts"]`)).toHaveCount(0);
  await expect(page.locator(`a[href="/people/${KAGAN}/sent"]`)).toHaveCount(1);
  await page.goto(`/people/${KAGAN}/drafts`);
  await expect(page.getByRole("heading", { name: "Kişisel taslaklar yalnız sahibine görünür." })).toBeVisible();

  await page.goto(`/people/${KAGAN}/trash`);
  await row(page, "Gizlenen ileti").click();
  await expect(page.getByText("Gizlendi")).toBeVisible();
  await expectNoWriteControl(page);

  // DK's own view is not theirs to open, and someone SkyMail does not know is said so.
  await page.goto("/people/0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f/inbox");
  await expect(page.getByRole("heading", { name: "Kişi bulunamadı." })).toBeVisible();
  expect((await page.request.get(`/api/mail/v1/me/messages/1002`)).status()).toBe(403);
});

test("a conversation on its own page draws no write control until the backend says it may", async ({ page, signIn }) => {
  await signIn("yk");
  await page.goto("/threads/102");
  await expect(page.getByRole("heading", { name: "Atölye salonu", level: 2 })).toBeVisible();
  await expectNoWriteControl(page);
  await expect(page.getByText("Salt okur")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Postalarımda aç" })).toHaveAttribute("href", "/inbox?thread=102");
});

test("the file route passes only a message, an attachment or a remote image", async ({ page, signIn }) => {
  await signIn("yk");
  for (const path of ["/api/mail/v1/me/counts", "/api/mail/v1/me/messages/1002/read", "/api/mail/v1/me/threads/101", "/api/mail/v1/me/messages/1002?x=1", "/api/mail/v1/addresses"]) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
  expect((await page.request.post("/api/mail/v1/me/messages/1002/attachments/AAMkAD-sunum")).status()).toBe(405);
  // Another site's image or link never reads as the person (no audit entry, no tracking pixel fetched).
  for (const site of ["same-site", "cross-site"]) {
    for (const path of ["/api/mail/v1/me/messages/1002", "/api/mail/v1/me/messages/1002/remote-images/0", "/api/mail/v1/me/messages/1002/attachments/AAMkAD-sunum"]) {
      expect((await page.request.get(path, { headers: { "Sec-Fetch-Site": site } })).status(), `${site} ${path}`).toBe(403);
    }
  }
  expect((await page.request.get("/api/mail/v1/me/messages/1002", { headers: { "Sec-Fetch-Site": "same-origin" } })).status()).toBe(200);
  // A dot segment the URL parser keeps (an encoded slash between) is refused; %2e%2e alone the parser resolves before it is sent.
  for (const id of ["..%2f..", "%252e%252e", "AAA%2f..%2fBBB"]) {
    expect((await page.request.get(`/api/mail/v1/me/messages/1002/attachments/${id}`)).status(), id).toBe(404);
  }
    // Each answer carries a policy of its own, never the page's (which would drop the backend's sandbox).
  const message = await page.request.get("/api/mail/v1/me/messages/1002");
  expect(message.status()).toBe(200);
  expect(message.headers()["content-security-policy"]).toContain("sandbox");
  expect((await message.json()).html).toContain('data-skymail-remote-src="/api/mail/v1/me/messages/1002/remote-images/0"');
  // A PDF only downloads, sandboxed as every file (skymail-backend #48), and is never framed (the site's X-Frame-Options).
  const pdf = await page.request.get("/api/mail/v1/me/messages/1002/attachments/AAMkAD-sunum");
  expect(pdf.headers()["content-security-policy"]).toBe("sandbox");
  expect(pdf.headers()["content-disposition"]).toMatch(/^attachment;/);
  expect(pdf.headers()["x-frame-options"]).toBe("DENY");
});

test("on a phone the list and the conversation take the screen in turn", async ({ page, signIn }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn("dk");
  await page.goto(`/people/${KAGAN}/inbox`);
  await row(page, "Atölye salonu").click();
  await expect(page.getByRole("heading", { name: "Atölye salonu", level: 2 })).toBeVisible();
  await expect(list(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Listeye dön" }).click();
  await expect(page).toHaveURL(new RegExp(`/people/${KAGAN}/inbox$`));
  await expect(list(page)).toBeVisible();
  await page.getByRole("search", { name: "Bu görünümde ara" }).getByRole("searchbox").fill("bütçe");
  await page.getByRole("search", { name: "Bu görünümde ara" }).getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(new RegExp(`/people/${KAGAN}/inbox\\?q=b%C3%BCt%C3%A7e$`));
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
});
