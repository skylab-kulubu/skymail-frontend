import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_URL } from "./fixtures/env";
import { PROFILES } from "./fixtures/session";

/** Ayarlar (ticket 24): the person's signature, info@'s for YK, against the fake backend (fixtures/fake-send.mjs). */

async function signatureLog(page: Page) {
  const log = (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as { drafts: { sub: string; action: string; html?: string }[] };
  return log.drafts.filter((change) => change.action === "signature");
}

test("the person's signature is saved and goes under a new message's text", async ({ page, signIn }) => {
  await signIn("dkHolder");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Ayarlar" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "info@ imzası" })).toHaveCount(0);
  const editor = page.getByRole("textbox", { name: "İmza" });
  await editor.click();
  await page.keyboard.press("Control+b");
  await page.keyboard.type("Kağan Kıvanç");
  await page.getByRole("button", { name: "Kaydet" }).click();
  // Their own: the next test may save info@'s at the same moment.
  await expect.poll(async () => (await signatureLog(page)).filter((change) => change.sub === PROFILES.dkHolder.sub).at(-1)?.html ?? "").toContain("Kağan Kıvanç");

  await page.goto("/compose");
  await expect(page.getByRole("textbox", { name: "İleti metni" })).toContainText("Kağan Kıvanç");
  // A reload shows what was kept.
  await page.goto("/settings");
  await expect(page.getByRole("textbox", { name: "İmza" })).toContainText("Kağan Kıvanç");
});

test("YK edits info@'s signature too; DK without an address has no settings", async ({ page, signIn, context }) => {
  await signIn("yk");
  // The session is split in parts, as a real Keycloak one is: the proxy's cookie rule must judge it whole.
  expect((await context.cookies()).map((cookie) => cookie.name).filter((name) => name.startsWith("authjs.session-token")).sort()).toEqual(["authjs.session-token.0", "authjs.session-token.1"]);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "İmza", exact: true })).toBeVisible();
  const team = page.getByRole("textbox", { name: "info@ imzası" });
  await team.click();
  await page.keyboard.type("SKY LAB Yönetim Kurulu");
  await page.getByRole("button", { name: "Kaydet" }).last().click();
  await expect.poll(async () => (await signatureLog(page)).filter((change) => change.sub === "team").at(-1)?.html ?? "").toContain("SKY LAB Yönetim Kurulu");

  await context.clearCookies();
  await signIn("dk");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." })).toBeVisible();
});

async function notificationLog(page: Page) {
  const log = (await (await page.request.get(`${E2E_BACKEND_URL}/__log`)).json()) as { drafts: { sub: string; action: string; mode?: string }[] };
  return log.drafts.filter((change) => change.action === "notification");
}

test("the address holder chooses new mail notices: daily by default, kept at once", async ({ page, signIn }) => {
  await signIn("member");
  await page.goto("/settings");
  const group = page.getByRole("radiogroup", { name: "Yeni posta bildirimi" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio", { name: /Günde bir özet/ })).toBeChecked();
  await group.getByRole("radio", { name: /Anlık/ }).click();
  await expect(page.getByText("Kaydedildi")).toBeVisible();
  await expect.poll(async () => (await notificationLog(page)).filter((change) => change.sub === "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41").at(-1)?.mode).toBe("instant");
  // A reload shows what was kept.
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Yeni posta bildirimi" }).getByRole("radio", { name: /Anlık/ })).toBeChecked();
});

test("YK without an address has no notice to choose; a signature that cannot be read cannot be saved over", async ({ page, signIn }) => {
  await signIn("ykFirst");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Ayarlar" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Yeni posta bildirimi" })).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "info@ imzası okunamadı" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "info@ imzası" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Kaydet" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Yeniden dene" })).toBeVisible();
});
