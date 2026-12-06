import { expect, test } from "./fixtures";

/** "Denetim kaydı" (SPEC §4): DK's reading of others' mail, for YK and DK, against the fake backend. */

for (const profile of ["yk", "dk"] as const) {
  test(`${profile} reads who read whose mail, newest first`, async ({ page, signIn }) => {
    await signIn(profile);
    await page.goto("/");
    await page.locator("aside").getByRole("link", { name: "Denetim kaydı" }).click();
    await expect(page).toHaveURL(/\/audit$/);
    await expect(page.getByRole("heading", { name: "Denetim kaydı", level: 1 })).toBeVisible();
    const lines = page.getByRole("list", { name: "Kayıtlar" }).getByRole("listitem");
    await expect(lines).toHaveCount(5);
    await expect(lines.nth(0)).toContainText("Zeynep Arslan · Eki açtı");
    await expect(lines.nth(0)).toContainText("Kağan Kıvanç · Benim postalarım · İleti 1002");
    await expect(lines.nth(2)).toContainText("“sponsor” · bütün görünümler · ekli");
    await expect(lines.nth(3)).toContainText("info@ / Sahipsiz · Açık");
    // A reader core gives no name for is still listed.
    await expect(lines.nth(4)).toContainText("Adı okunamayan DK üyesi · Konuşmayı açtı");
    await expect(page.getByRole("navigation", { name: "Sayfalar" })).toHaveCount(0);
  });
}

test("someone with an address and no role has no audit log", async ({ page, signIn }) => {
  await signIn("member");
  await page.goto("/inbox");
  await expect(page.locator("aside").getByRole("link", { name: "Denetim kaydı" })).toHaveCount(0);
  await page.goto("/audit");
  await expect(page.getByRole("heading", { name: "Bu sayfayı açma yetkin yok." })).toBeVisible();
});
