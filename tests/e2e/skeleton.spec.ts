import { expect, test } from "./fixtures";
import { E2E_BACKEND_PORT } from "./fixtures/env";
import { REVOKED_REFRESH_TOKEN } from "./fixtures/session";

test("a visitor without a session goes to the sign-in, which comes back to the address asked for", async ({ page }) => {
  await page.goto("/?tab=1");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2F%3Ftab%3D1$/);
  await expect(page.getByRole("button", { name: "SKY LAB ile giriş yap" })).toBeVisible();
  await expect(page).toHaveTitle("Giriş | SkyMail");
});

test("a YK member sees what skymail-backend says of them, called from the server", async ({ page, signIn }) => {
  await signIn("yk");
  const browserCalls: string[] = [];
  page.on("request", (request) => browserCalls.push(request.url()));
  await page.goto("/");
  await expect(page.getByText("Ayşe Yılmaz")).toBeVisible();
  const access = page.getByRole("list", { name: "Erişim" });
  await expect(access.getByText("Benim postalarım")).toBeVisible();
  await expect(access.getByText("info@ / Sahipsiz")).toBeVisible();
  await expect(page.getByRole("button", { name: "Çıkış yap" })).toBeVisible();
  // BFF: the browser never calls the backend itself.
  expect(browserCalls.filter((url) => url.includes(`:${E2E_BACKEND_PORT}`) || url.includes("/v1/"))).toEqual([]);
});

test("after a long break the first page refreshes the expired token on the server and calls with the new one", async ({ page, signIn }) => {
  await signIn("yk", { expired: true });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Erişim" }).getByText("Benim postalarım")).toBeVisible();
  await expect(page.getByText("Oturumun SkyMail tarafından kabul edilmedi")).toHaveCount(0);
});

test("a refresh Keycloak refuses sends the person to sign in again", async ({ page, signIn }) => {
  await signIn("yk", { expired: true, refresh: REVOKED_REFRESH_TOKEN });
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?.*error=SessionExpired/);
  await expect(page.getByRole("region", { name: "Giriş" }).getByRole("alert")).toHaveText("Oturumun sona erdi. Yeniden giriş yap.");
});

test("DK reads only", async ({ page, signIn }) => {
  await signIn("dk");
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Erişim" }).getByText("Salt okur (DK)")).toBeVisible();
});

test("someone without a SkyMail role is told so", async ({ page, signIn }) => {
  await signIn("member");
  await page.goto("/");
  await expect(page.getByRole("region", { name: "SkyMail" }).getByRole("alert")).toHaveText("SkyMail'e erişimin yok.");
});

test("the session the browser can read carries no token", async ({ page, signIn }) => {
  await signIn("yk");
  const response = await page.request.get("/api/auth/session");
  const body = await response.text();
  expect(body).toContain("skymail:use");
  expect(body).not.toContain("accessToken");
  expect(body).not.toContain("not-a-refresh-token");
});

test("every page carries the blocking policy and the health route answers without a session", async ({ page }) => {
  const response = await page.goto("/login");
  const policy = response?.headers()["content-security-policy"] ?? "";
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("connect-src 'self'");
  const health = await page.request.get("/api/health");
  expect(health.status()).toBe(200);
});
