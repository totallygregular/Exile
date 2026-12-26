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
  await page
    .getByRole("combobox", { name: "Second skill", exact: true })
    .selectOption("auto");
  await page.getByLabel("Exalts per rare").fill("15");
  await page.getByRole("button", { name: "80k DPS · 4k EHP · caps" }).click();
  await page.getByLabel("Boss DPS metric").selectOption("sustained");
  const post = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/jobs"),
  );
  await page.getByText("Simulate at 85", { exact: true }).click();
  const entry = (await post).postDataJSON();
  expect(entry.spec).toMatchObject({
    points: 108,
    ascPoints: 8,
    include: "Movement + poison",
    secondary: "auto",
    loadout: "Rare",
    lab: {
      rounds: 2,
      rareAllowance: 15,
      goals: { dps: 80000, ehp: 4000, capped: true, basis: "sustained" },
    },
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

test("rare prices, optimisation rounds and shared boss actions survive a saved run", async ({
  page,
}) => {
  const needs = ["Spark", "Arc", "Gale Crown"];
  const rows = ["Normal enemy", "Pinnacle boss"].map((scenario) => ({
    name: "Test pair",
    scenario,
    buttons: 2,
    needs,
    parts: [
      {
        kind: "primary",
        effect: "A",
        label: "Projectile",
        stats: { TotalDPS: 200, Speed: 1 },
      },
      {
        kind: "part",
        effect: "A",
        label: "Explosion",
        stats: { TotalDPS: 120 },
      },
    ],
    lab: {
      rates: { hit: 200, combined: 200, sustained: 200 },
      round: 1,
      parent: "Seed",
      score: 200,
      inherited: true,
      report: {
        state: "fallback",
        league: "League",
        focus: "Damage",
        unit: "Divine Orb",
        rate: 200,
        fetched: 1700000000,
        history: [
          { tested: 1, score: 100, winner: "Seed" },
          { tested: 1, score: 200, winner: "Test pair" },
        ],
      },
      quote: {
        main: "Spark",
        focus: "Damage",
        total: 0.12,
        lines: [
          { name: "Gale Crown", source: "allowance", price: 0.1 },
          {
            name: "Spark",
            source: "uncut",
            price: 0.02,
            match: "Uncut Skill Gem (Level 19)",
          },
          { name: "Arc", source: "manual", price: 0 },
        ],
      },
      secondary: { TotalDPS: 400, Speed: 1, ManaCost: 10 },
    },
    xml: '<PathOfBuilding2><Build level="85" className="Sorceress" ascendClassName="Stormweaver" mainSocketGroup="1"><PlayerStat stat="TotalDPS" value="200"/><PlayerStat stat="Speed" value="1"/><PlayerStat stat="ManaCost" value="10"/><PlayerStat stat="ManaUnreserved" value="150"/><PlayerStat stat="ManaRegenRecovery" value="10"/></Build><Tree><Spec treeVersion="1_0" nodes="1"/></Tree><Skills><Skill><Gem nameSpec="Spark"/></Skill><Skill><Gem nameSpec="Arc"/></Skill></Skills></PathOfBuilding2>',
  }));
  const raw =
    "XARCH1:" +
    deflateSync(
      JSON.stringify({ rows, engine: "Fixture", assumptions: "Test" }),
    ).toString("base64");
  await page.route("**/api/jobs**", (route) =>
    route.fulfill({
      json: route.request().url().includes("?")
        ? [
            {
              id: "lab",
              status: "complete",
              tried: 2,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              spec: {
                base: "Sorceress",
                asc: "Stormweaver",
                unit: "Divine Orb",
                focus: "Damage",
                revision: "0".repeat(40),
                budget: "1",
                prices: {},
                links: 4,
                points: 108,
                ascPoints: 8,
                loadout: "Rare",
                secondary: "auto",
              },
            },
          ]
        : raw,
    }),
  );
  await open(page);
  await expect(page.getByText("1 ranked")).toBeVisible();
  await expect(page.locator(".sim-panel")).toContainText("older snapshot");
  await expect(page.locator(".sim-detail")).toContainText("tree from Seed");
  await expect(page.locator(".sim-detail")).toContainText("11 × Spark");
  const estimate = page.locator(".sim-damage [aria-live]");
  await expect(estimate).toHaveText("200");
  await page.getByLabel("Explosion connection rate").press("End");
  await expect(estimate).toHaveText("320");
  await page.getByRole("button", { name: "Reset assumptions" }).click();
  await expect(estimate).toHaveText("200");
  await page.getByLabel("Rank builds by").selectOption("rotationHit");
  await page.getByLabel("Second skill interval").selectOption("8");
  await expect(page.locator(".sim-detail")).toContainText("13 × Spark");
  await expect(page.locator(".sim-detail")).toContainText("0.12 Divine Orb");
  await page.getByText("Price breakdown", { exact: false }).click();
  await expect(page.getByText("Rare allowance", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 850 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("a class and weapon brief finds and pins the Spirit interaction on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await open(page);
  await page
    .getByLabel("Required mechanics or names")
    .fill("Witch and Crossbow");
  await expect(
    page.getByRole("combobox", { name: "Build class", exact: true }),
  ).toHaveValue("Witch");
  await expect(
    page.getByRole("combobox", { name: "Build ascendancy", exact: true }),
  ).toHaveValue("*");
  const card = page.locator(".build-link").first();
  for (const text of [
    "Infernalist",
    "Beidat's Will",
    "Ancestral Arbalest",
    "Artillery Ballista",
    "Siege Ballista",
  ])
    await expect(card).toContainText(text);
  await card.getByRole("button", { name: "Focus on this interaction" }).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const post = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/api/jobs"),
  );
  await page.getByText("Simulate at 85", { exact: true }).click();
  const { spec } = (await post).postDataJSON();
  expect(spec).toMatchObject({
    anchor: "46644|Ancestral Arbalest",
    base: "Witch",
    asc: "",
    ascPoints: 8,
    main: "",
  });
  expect(JSON.stringify(spec)).not.toMatch(
    /xml|equipment|Vaelith|carry|payoff/i,
  );
  await expect(page.locator(".sim-state")).toHaveText("queued");
  await page.getByText("Cancel simulation").click();
  await expect(page.locator(".sim-state")).toHaveText("cancelled");
});
