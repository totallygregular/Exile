import { expect, test } from "@playwright/test";
test.use({ serviceWorkers: "block" });
test("stash art fallback, category navigation, keyboard previews and per-league counts", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.route("https://web.poecdn.com/**", (r) => r.abort());
  await page.goto("/");
  await button("Stash").click();
  const gear = page
    .locator(".item-tray")
    .getByRole("button", { name: /Everlasting Gaze/ });
  await gear.first().hover();
  await expect(page.locator(".vault-aside")).toContainText(
    "+42 to maximum Mana",
  );
  await expect(gear.first().locator(".stash-fallback")).toBeVisible();
  await button("List").click();
  await expect(
    page.locator(".goal").filter({ hasText: "Everlasting Gaze" }).first(),
  ).toBeVisible();
  await button("Stash tab").click();
  await button("Uniques").click();
  await button("Next stash page").click();
  await expect(page.locator(".vault-pager")).toContainText("2 /");
  await button("Accessories").click();
  await page.getByLabel("Collection status").selectOption("Recorded");
  await expect(page.locator(".collection-tray .unrecorded")).toHaveCount(0);
  await page.getByLabel("Collection status").selectOption("No entry");
  await page
    .getByPlaceholder("Find a unique, base or modifier")
    .fill("Astramentis");
  const item = button("Astramentis · No entry");
  await item.focus();
  await expect(page.locator(".vault-aside")).toContainText("Stellar Amulet");
  await item.click();
  await expect(page.getByRole("dialog")).toContainText("No entry");
  await page.keyboard.press("Escape");
  await button("Currency").click();
  const league = page.getByLabel("Balance league");
  await league.selectOption("Dawn of Ash");
  await button("Divine Orb · 18").hover();
  await expect(page.locator(".coin-reference")).toContainText("Initial count");
  await league.selectOption("Standard");
  await button("Divine Orb · No balance").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("League")).toHaveValue("Standard");
  await expect(dialog.getByLabel("New balance")).toHaveValue("");
  await button("Cancel").click();
  await page.getByPlaceholder("Find currency").fill("Perfect Regal");
  await expect(page.locator(".coin-tray button")).toHaveCount(1);
  await expect(page.locator(".coin-tray i")).toHaveText("III");
  await button("List").click();
  await expect(page.locator(".money")).toContainText("Dawn of Ash");
  expect(errors).toEqual([]);
});
test("missing catalogue leaves existing stash records usable", async ({
  page,
}) => {
  await page.route("**/stash-index.json", (r) =>
    r.fulfill({ status: 404, body: "" }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Stash", exact: true }).click();
  await expect(page.getByText(/Artwork index unavailable/)).toBeVisible();
  await page.locator(".item-tray button").first().click();
  await expect(page.getByRole("dialog")).toContainText("Stash item");
});
