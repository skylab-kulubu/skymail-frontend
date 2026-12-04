import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_BACKEND_URL } from "./fixtures/env";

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
  await expect.poll(async () => (await signatureLog(page)).at(-1)?.html ?? "").toContain("Kağan Kıvanç");

  await page.goto("/compose");
  await expect(page.getByRole("textbox", { name: "İleti metni" })).toContainText("Kağan Kıvanç");
  // A reload shows what was kept.
  await page.goto("/settings");
  await expect(page.getByRole("textbox", { name: "İmza" })).toContainText("Kağan Kıvanç");
});

test("YK edits info@'s signature too; the notification setting is not offered yet; DK without an address has no settings", async ({ page, signIn, context }) => {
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
  await expect(page.getByText(/Bildirim/)).toHaveCount(0);

  await context.clearCookies();
  await signIn("dk");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." })).toBeVisible();
});
