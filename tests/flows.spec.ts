import { test, expect, type Page } from "@playwright/test";
import { zlibSync, strToU8 } from "fflate";
const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByText("Fixture mode")).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));
function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
async function fit(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("dialog")].every(
          (d) => d.scrollWidth <= d.clientWidth + 1,
        ),
    ),
  ).toBeTruthy();
}
test("installable, activity, sync, export and layout", async ({ page }) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const manifest = await (
    await page.request.get("/manifest.webmanifest")
  ).json();
  expect(manifest.display).toEqual("standalone");
  for (const [width, height] of [
    [7680, 2160],
    [1920, 1080],
    [1366, 768],
    [1024, 768],
    [768, 1024],
    [412, 915],
    [360, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await fit(page);
    await expect(button(page, "Build Lab").first()).toBeVisible();
  }
  await page.locator(".activity button").first().click();
  await expect(page.getByText("Character Inspector")).toBeVisible();
  await button(page, "Exile home").click();
  await button(page, "View all").last().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await button(page, "Close").click();
  await button(page, "Settings").click();
  await button(page, "Retry sync").click();
  await expect(page.getByText(/Checked at/)).toBeVisible();
  const download = page.waitForEvent("download");
  await button(page, "Export private account").click();
  expect((await download).suggestedFilename()).toContain("exile-private");
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    for (const k of await caches.keys()) {
      const c = await caches.open(k);
      if ((await c.keys()).some((r) => r.url.includes("/api/")))
        throw Error("Private request cached");
    }
  });
});
test("roster, inspector and character journal", async ({ page }) => {
  await page.getByLabel("League filter").selectOption("Standard");
  await expect(page.getByText("Vaelith", { exact: true })).toHaveCount(0);
  await page.getByLabel("League filter").selectOption("");
  await button(page, "View all").first().click();
  await page.getByLabel("Sort characters").selectOption("Level");
  await page.getByPlaceholder("Search characters or classes").fill("storm");
  await page.locator(".heroRow").first().click();
  await page.route("**/api/simulation", (route) =>
    route.fulfill({
      json: {
        context: { name: "Test Tree", level: 90 },
        output: { Life: 1300, FireResist: 72, ChaosResist: null },
      },
    }),
  );
  await button(page, "PoB simulation").click();
  await button(page, "Read current build").click();
  const simulation = page.getByRole("dialog");
  await expect(simulation).toContainText("Test Tree");
  await expect(simulation).toContainText("72%");
  await expect(simulation).not.toContainText("Chaos Resist");
  await button(page, "Close").click();
  await page.getByText("Ash Staff").first().click();
  await button(page, "Skills").click();
  await expect(page.locator(".skills")).toContainText("Acceleration");
  await button(page, "Passives").click();
  await page.getByPlaceholder("Filter node names or IDs").fill("shock");
  await expect(page.locator(".nodes").first()).toContainText("Shock Chance");
  await button(page, "Compare").click();
  await expect(page.getByText(/Level 91 → 92/)).toBeVisible();
  await page.getByLabel("Snapshot", { exact: true }).selectOption({ index: 1 });
  await button(page, "Edit journal").first().click();
  await page.getByLabel("Character notes").fill("Playwright note");
  await button(page, "Save changes").click();
  await button(page, "Journal").click();
  await expect(page.getByText("Playwright note")).toBeVisible();
  await button(page, "Roster").click();
  await expect(page.locator(".heroRow")).toHaveCount(3);
});
test("manual stash and ledger on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await button(page, "Stash").click();
  await button(page, "Uniques").click();
  await page.getByText("Everlasting Gaze").click();
  await fit(page);
  await button(page, "Cancel").click();
  await button(page, "Items").click();
  await button(page, "Paste item").click();
  await page
    .getByLabel("Original item text")
    .fill(
      "Item Class: Jewels\nRarity: Rare\nTest Knot\nRuby\n--------\nSockets: G\n--------\nCorrupted",
    );
  await page.getByLabel("Item state").selectOption("Reserved");
  await page.getByLabel("Character or build").fill("Vaelith");
  await page.getByLabel("Stash tab").fill("Jewel tab");
  await fit(page);
  await button(page, "Add item").click();
  await page.getByLabel("State", { exact: true }).selectOption("Reserved");
  await page.getByLabel("Item type").selectOption("Jewels");
  await page.getByLabel("Sort items").selectOption("Name");
  await page
    .getByPlaceholder("Search items, modifiers or location")
    .fill("Knot");
  await page.getByText("Test Knot").click();
  await page.getByLabel("Item state").selectOption("Equipped");
  await button(page, "Save item").click();
  await expect(page.getByText("Test Knot")).toHaveCount(0);
  await button(page, "Currency").click();
  await button(page, "Add balance").click();
  await page.getByRole("dialog").getByLabel("Currency").fill("Custom orb");
  await page.getByRole("spinbutton", { name: "New balance" }).fill("42");
  await page.getByLabel("Reason").fill("Test count");
  await button(page, "Save balance").click();
  await page.locator(".money").getByText("Custom orb").click();
  await page.getByRole("spinbutton", { name: "New balance" }).fill("41");
  await page.getByLabel("Reason").fill("Purchase");
  await button(page, "Save balance").click();
  await expect(page.locator(".activity")).toContainText("Purchase");
  await fit(page);
});
test("build lab file, code, shopping and ownership", async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 824 });
  await page.locator("nav").getByText("Build Lab").click();
  await button(page, "New plan").click();
  await page.locator("summary").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "Arc.build",
    mimeType: "application/json",
    buffer: Buffer.from(
      '{"name":"Arc","passives":[],"skills":[],"inventory_slots":[]}',
    ),
  });
  await expect(page.getByLabel("Plan name")).toHaveValue("Arc");
  const code = Buffer.from(
    zlibSync(strToU8('<PathOfBuilding2><Build level="70"/></PathOfBuilding2>')),
  ).toString("base64url");
  await page.getByPlaceholder("Paste PoB export code").fill(code);
  await button(page, "Read code").click();
  await expect(page.locator("pre")).toContainText("70");
  await page
    .getByRole("combobox", { name: "Stage", exact: true })
    .selectOption("Active");
  await page
    .getByRole("combobox", { name: "Character", exact: true })
    .selectOption("Vaelith");
  await page.getByLabel("Budget").fill("24");
  await button(page, "Required item").click();
  await page.getByLabel("Required item").fill("Storm Wand");
  await page.getByLabel("Estimated price").fill("12");
  await page
    .getByLabel("Trade link")
    .fill("https://www.pathofexile.com/trade2/search/poe2/Standard");
  await page.getByLabel("Owned").check();
  await page.getByLabel("Skill interactions").fill("Test interaction");
  await fit(page);
  await button(page, "Save plan").click();
  await page.getByLabel("Plan stage").selectOption("Active");
  await page
    .getByPlaceholder("Search plans, gear or mechanics")
    .fill("interaction");
  await page.getByText("Arc", { exact: true }).click();
  await expect(page.getByLabel("Owned")).toBeChecked();
  await button(page, "Remove item").click();
  await button(page, "Save plan").click();
  await fit(page);
});
