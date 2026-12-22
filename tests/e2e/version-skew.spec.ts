import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * A tab opened before a release (src/lib/version-skew.ts): the server does not
 * know its Server Actions any more. Next answers those with this header.
 */
async function oldTab(page: Page) {
  const seen = { documents: 0 };
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.documents += 1;
    if (request.method() === "POST" && request.headers()["next-action"]) {
      return route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1" }, contentType: "text/plain", body: "Server action not found." });
    }
    return route.fallback();
  });
  return seen;
}

test("an action the server no longer knows loads the page once; the next one does not loop", async ({ page, signIn }) => {
  await signIn("yk");
  const seen = await oldTab(page);
  await page.goto("/inbox");
  const star = page.getByRole("list", { name: "İletiler" }).filter({ visible: true }).getByRole("button", { name: /^Yıldız: / }).first();
  await star.click();
  await expect.poll(() => seen.documents).toBe(2);

  await expect(star).toBeVisible();
  const refused = page.waitForResponse((response) => response.request().method() === "POST" && response.status() === 404);
  await star.click();
  await refused;
  await page.waitForTimeout(1000);
  expect(seen.documents).toBe(2);
});

test("with a dialog open the browser asks before the page is loaded again", async ({ page, signIn }) => {
  await signIn("yk");
  const seen = await oldTab(page);
  const asked: string[] = [];
  page.on("dialog", (question) => {
    asked.push(question.type());
    void question.dismiss();
  });
  const notes: string[] = [];
  page.on("console", (line) => {
    if (line.text().startsWith("[tanı]") || line.text().includes("beforeunload")) notes.push(line.text());
  });
  await page.addInitScript(() => {
    const note = (what: string) => console.log("[tanı]", what, "etkin:", navigator.userActivation.hasBeenActive, "pencere:", document.querySelectorAll('[role="dialog"]').length);
    for (const what of ["DOMContentLoaded", "pointerdown", "keydown", "unhandledrejection", "beforeunload", "pagehide"]) window.addEventListener(what, () => note(what), true);
  });
  await page.goto("/addresses");
  await page.getByRole("button", { name: "Adres ver", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Adres ver" });
  // Typed key by key: the browser asks only after a person has used the page, which fill() is not.
  await dialog.getByRole("combobox", { name: "Üye" }).pressSequentially("ece");
  await expect.poll(() => asked, { message: "soru" }).toEqual(["beforeunload"]).catch((error: unknown) => {
    throw new Error(`${String(error)}\n${notes.join("\n")}`);
  });
  await expect(dialog).toBeVisible();
  expect(seen.documents).toBe(1);
});
