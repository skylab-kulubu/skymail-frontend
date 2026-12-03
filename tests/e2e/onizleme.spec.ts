import { expect, test } from "./fixtures";

test("the mail parts' preview exists under next dev only, never in a production build", async ({ page, signIn }) => {
  await signIn("yk");
  const response = await page.goto("/onizleme/posta");
  expect(response?.status()).toBe(404);
});
