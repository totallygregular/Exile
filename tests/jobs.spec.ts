import { test, expect, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

async function open(page: Page) {
  await page.goto("/");
  await page.locator("nav").getByText("Architect").click();
  await page.locator(".arch-setup select").first().selectOption("test-Vaelith");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
}
test("a brief survives reopening, can be cancelled and retried, and never includes gear or XML", async ({
  page,
}) => {
  await open(page);
  await page
    .getByLabel("Required mechanics or names")
    .fill("Movement + poison");
  const post = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/jobs"),
  );
  await page.getByText("Simulate at 85", { exact: true }).click();
  const entry = (await post).postDataJSON();
  expect(entry.spec).toMatchObject({
    points: 108,
    ascPoints: 8,
    include: "Movement + poison",
  });
  expect(JSON.stringify(entry.spec)).not.toMatch(
    /xml|carry|Vaelith|equipment/i,
  );
  await expect(page.locator(".sim-state")).toHaveText("queued");
  await open(page);
  await expect(page.locator(".sim-panel")).toContainText("Movement + poison");
  await page.getByText("Cancel simulation").click();
  await expect(page.locator(".sim-state")).toHaveText("cancelled");
  await page.getByText("Run same brief again").click();
  await expect(page.locator(".sim-state")).toHaveText("queued");
  await page.getByText("Cancel simulation").click();
  await expect(page.locator(".sim-state")).toHaveText("cancelled");
  page.on("dialog", (d) => d.accept());
  await page.getByText("Remove run").click();
  await expect(
    page.getByLabel("Recent simulations").locator("option"),
  ).toHaveCount(1);
});
test("worker results load automatically, compare different skills, pin a baseline and fit a phone", async ({
  page,
}) => {
  let state = "running";
  const rows = ["Spark", "Arc"].flatMap((name, i) =>
    ["Normal enemy", "Pinnacle boss"].map((scenario) => ({
      name,
      scenario,
      needs: [name],
      buttons: 1,
      xml:
        '<PathOfBuilding2><Build level="85" className="Sorceress" ascendClassName="Stormweaver" mainSocketGroup="1"><PlayerStat stat="TotalDPS" value="' +
        (100 + i * 100) +
        '"/><PlayerStat stat="PhysicalMaximumHitTaken" value="' +
        (500 - 100 * i) +
        '"/></Build><Tree><Spec treeVersion="1_0" nodes="1"/></Tree><Skills><Skill><Gem nameSpec="' +
        name +
        '"/></Skill></Skills></PathOfBuilding2>',
    })),
  );
  const raw =
    "XARCH1:" +
    deflateSync(
      JSON.stringify({ rows, engine: "Fixture", assumptions: "Test" }),
    ).toString("base64");
  await page.route("**/api/jobs**", (route) => {
    if (!route.request().url().includes("?"))
      return route.fulfill({ json: raw });
    return route.fulfill({
      json: [
        {
          id: "mock",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          status: state,
          spec: {
            base: "Sorceress",
            asc: "Stormweaver",
            focus: "Damage",
            revision: "0".repeat(40),
            budget: "",
            prices: {},
            links: 4,
            points: 108,
            ascPoints: 8,
            loadout: "Kit",
          },
          attempt: 1,
          tried: 2,
        },
      ],
    });
  });
  await open(page);
  await expect(page.locator(".sim-state")).toHaveText("running");
  state = "complete";
  await expect(page.getByText("2 ranked")).toBeVisible({ timeout: 10000 });
  const buttons = page.locator(".sim-list button");
  await expect(buttons.first()).toContainText("Arc");
  await page.getByText("Pin baseline").click();
  await page.getByLabel("Rank builds by").selectOption("physical");
  await expect(buttons.first()).toContainText("Spark");
  await expect(page.locator(".sim-detail")).toContainText("Changes versus Arc");
  await expect(page.locator(".sim-detail")).toContainText("Cost unknown");
  await page.setViewportSize({ width: 390, height: 850 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByText("Review in Build Lab", { exact: true }).click();
  await expect(page.getByRole("dialog").getByLabel("Plan name")).toHaveValue(
    "Spark · Spark",
  );
});
