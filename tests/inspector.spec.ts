import { expect, test } from "@playwright/test";
import type { Entry } from "../src/domain";

test.use({ serviceWorkers: "block" });
test("visual equipment, linked supports, passive navigation and list fallback", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/account*", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const e of (body.events ?? []) as Entry[]) {
      if (e.kind !== "snapshot") continue;
      const c = e.data.raw.character;
      if (c.name !== "Vaelith" || c.level !== 92) continue;
      c.metadata = { version: "1.0.0" };
      c.passives = { hashes: [4, 11578, -1] };
      c.skills[0].sockets = [{}, {}];
      c.skills[0].socketedItems![0].socket = 1;
    }
    await route.fulfill({ response, json: body });
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await page.locator("nav").getByText("Characters").click();
  await page.locator(".heroRow").filter({ hasText: "Vaelith" }).first().click();
  const details = page.locator(".inspection");
  await page.locator(".cell-Helm").hover();
  await expect(details).toContainText("Veil of Winter");
  await button("Pin details").click();
  await page.locator(".cell-Weapon").hover();
  await expect(details).toContainText("Veil of Winter");
  await button("Unpin").click();
  await page.locator(".cell-Weapon").focus();
  await expect(details).toContainText("Tempest Call");
  await button("List").click();
  await expect(page.locator(".doll")).toHaveCount(0);
  await button("Loadout").click();
  await page.setViewportSize({ width: 360, height: 770 });
  await page.locator(".cell-Helm").click();
  await expect(page.getByRole("dialog")).toContainText("Veil of Winter");
  await button("Close").click();
  await button("Skills").click();
  await expect(page.locator(".empty-link")).toHaveCount(1);
  await page.locator("button.link").click();
  await expect(page.getByRole("dialog")).toContainText("Spark · Socket 2");
  await expect(page.getByRole("dialog")).toContainText("Acceleration");
  await button("Close").click();
  await button("Passives").click();
  await expect(page.locator(".map-status")).toContainText("2 / 3 IDs mapped");
  const map = page.locator(".map-surface canvas");
  await expect(map).toBeVisible();
  await expect(button("Act guide")).toHaveAttribute("aria-pressed", "false");
  await button("Act guide").click();
  await expect(page.locator(".act-guide")).toBeVisible();
  await button("Act guide").click();
  await button("Full tree").click();
  await button("Ascendancy").click();
  await expect(button("Ascendancy")).toHaveAttribute("aria-pressed", "true");
  const search = page.getByRole("searchbox");
  await search.fill("#11578");
  await search.press("Enter");
  await expect(button("Ascendancy")).toHaveAttribute("aria-pressed", "false");
  const info = page.locator(".map-detail");
  await expect(info).toContainText("Spreading Shocks");
  await expect(info).toContainText("Shocking Hits");
  await button("Zoom in").click();
  await map.press("-");
  await button("Track clicks").click();
  await map.click();
  await expect(page.locator(".map-actions")).toContainText("As imported");
  await expect(info).toContainText("Spreading Shocks");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await button("List").click();
  await expect(page.locator(".nodes").first()).toContainText("#-1");
  await button("Tree").click();
  await page.getByLabel("Snapshot", { exact: true }).selectOption({ index: 1 });
  await expect(page.locator(".map-note")).toContainText(
    "no matching tree version",
  );
  await expect(page.locator(".nodes").first()).toContainText("Shock Chance");
  expect(errors).toEqual([]);
});
