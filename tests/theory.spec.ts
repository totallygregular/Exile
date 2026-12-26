import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strToU8, zlibSync } from "fflate";
function fixture(id: number, dps: number, config = "none") {
  return `<PathOfBuilding2><Build level="90" className="Sorceress" ascendClassName="Stormweaver" mainSocketGroup="1"><PlayerStat stat="TotalDPS" value="${dps}"/><PlayerStat stat="PhysicalMaximumHitTaken" value="80"/></Build>
  <Tree activeSpec="1"><Spec treeVersion="1_0" nodes="4,16"/></Tree>
  <Skills activeSkillSet="1"><SkillSet id="1"><Skill><Gem nameSpec="Spark"/><Gem nameSpec="Acceleration"/></Skill></SkillSet><SkillSet id="2"><Skill><Gem nameSpec="Arc"/></Skill></SkillSet></Skills>
  <Config><Input name="enemyIsBoss" string="${config}"/></Config>
  <Items activeItemSet="1"><Item id="1">Rarity: RARE
Tempest Call
Attuned Wand
Unique ID: secret
+20 to Mana</Item>
<Item id="2">Rarity: UNIQUE
Test Catalyst
Ash Wand
10% chance to Ignite</Item>
<ItemSet id="1"><Slot name="Weapon 1" itemId="${id}"/></ItemSet><ItemSet id="2"><Slot name="Weapon 1" itemId="2"/></ItemSet></Items><Import/><Notes>secret</Notes></PathOfBuilding2>`;
}
const rows = [
  { name: "Control", needs: [], xml: fixture(1, 100) },
  { name: "Catalyst", needs: ["Better Wand"], xml: fixture(2, 130) },
  { name: "Confounded", needs: ["Better Wand"], xml: fixture(2, 300, "boss") },
].map((v) => ({ ...v, scenario: "Mapping", buttons: 2 }));
async function start(page: Page, withFiles = true) {
  await page.goto("/");
  await page.locator("nav").getByText("Architect").click();
  await page.locator(".arch-setup select").first().selectOption("test-Vaelith");
  if (withFiles) {
    const raw =
      "XARCH1:" +
      Buffer.from(
        zlibSync(
          strToU8(
            JSON.stringify({ engine: "Fixture", assumptions: "Test", rows }),
          ),
        ),
      ).toString("base64");
    await page.getByLabel("Load PoB files").setInputFiles({
      name: "demo.xarch",
      mimeType: "text/plain",
      buffer: Buffer.from(raw),
    });
    await expect(page.locator(".arch-count")).toHaveText("3 of 3 fit");
  }
}
const tab = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Architect tools" })
    .getByRole("button", { name, exact: true })
    .click();
async function job(page: Page, name: string) {
  const next = page.waitForEvent("download");
  await page.getByRole("button", { name }).click();
  const raw = await readFile(await (await next).path(), "utf-8");
  expect(raw).not.toMatch(/secret|Unique ID|PlayerStat|<Notes|<Import/);
  return JSON.parse(raw).rows;
}
test("discovery, controlled swaps and a priced respec never write the account", async ({
  page,
}) => {
  const changes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") changes.push(r.url());
  });
  await start(page);
  await tab(page, "Discovery");
  await page
    .getByLabel("Find interactions")
    .fill("Stormweaver + Ignite + Spark");
  await expect(page.getByText("2 matches", { exact: true })).toBeVisible();
  await page.getByText("Generate combinations for this search").click();
  await page.getByRole("button", { name: "Find combinations" }).click();
  const combos = await job(page, "Download search");
  expect(combos).toHaveLength(1);
  expect(combos[0].xml).toContain('activeItemSet="2"');
  await tab(page, "Upgrade Finder");
  const trials = await job(page, "Generate swap trials");
  expect(trials).toHaveLength(2);
  expect(trials[1].xml).toContain('name="Weapon 1" itemId="2"');
  await expect(page.getByText("0 qualifying swaps")).toBeVisible();
  await page.getByText(/Price the changes/).click();
  await page.getByLabel("Better Wand").fill("2");
  await expect(page.getByText("1 qualifying swaps")).toBeVisible();
  await expect(page.getByText("+30 DPS", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Compare Catalyst" }).click();
  await tab(page, "Respec Planner");
  await expect(page.getByLabel("Target setup")).toHaveValue(/-1$/);
  await page.getByLabel("Gold per ascendancy refund").fill("500");
  await page.getByLabel("Price Weapon 1 Test Catalyst").fill("2");
  await expect(
    page.getByText("Catalyst · 2 Divine Orb + 500 gold"),
  ).toBeVisible();
  await page.getByLabel("Reuse Weapon 1 Test Catalyst").check();
  await expect(
    page.getByText("Catalyst · 0 Divine Orb + 500 gold"),
  ).toBeVisible();
  expect(changes).toEqual([]);
});
test("journal retains previous fields, DNA ranks rated builds and survives reload", async ({
  page,
}) => {
  await start(page);
  await tab(page, "Field tests");
  await page.getByLabel("Map or boss label").fill("Test arena");
  await page.getByLabel("Enjoyment").selectOption("5");
  await page.getByRole("button", { name: "Save run" }).click();
  await expect(page.getByText("Enter a map or boss time.")).toBeVisible();
  await page.getByLabel("Boss seconds").fill("23");
  await page.getByLabel("Run notes").fill("Good run");
  await page.getByRole("button", { name: "Save run" }).click();
  await expect(
    page.getByText("Run saved to the character journal."),
  ).toBeVisible();
  await expect(page.getByText("0:23", { exact: true })).toBeVisible();
  await tab(page, "Build DNA");
  await expect(page.getByText("5.0 / 5").first()).toBeVisible();
  await page.getByRole("button", { name: "Explore matching builds" }).click();
  await expect(page.getByText("DNA · 67/100").first()).toBeVisible();
  await start(page, false);
  await tab(page, "Field tests");
  await page.getByText(/Run history/).click();
  await expect(page.getByText("Good run")).toBeVisible();
  const account = await (
    await page.request.get("/api/account", { headers: { "X-Exile": "1" } })
  ).json();
  const note = account.events.find(
    (e: { data: { fieldRuns?: unknown } }) => e.data.fieldRuns,
  );
  expect(note.data.goals).toContain("Cap elemental resistances");
  await page.getByRole("button", { name: "Remove run" }).click();
  await page.getByRole("button", { name: "Confirm removal" }).click();
  await expect(
    page.getByText("Run removed from current results."),
  ).toBeVisible();
});
test("patch evidence from character and plan, mobile width and character isolation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await page.setViewportSize({ width: 360, height: 820 });
  await tab(page, "Patch Detective");
  await page
    .getByLabel("Patch notes")
    .fill(
      "Spark now arcs.\nEverlasting Gaze changed.\nArcane Power.\nGround effects last longer.",
    );
  await page.getByLabel("Other mechanics").fill("ground effects, Arc");
  await page.getByRole("button", { name: "Check impact" }).click();
  await expect(page.getByText("3 matching lines")).toBeVisible();
  await expect(
    page.getByText(/Plan · Lightning Archmage.*Everlasting Gaze/),
  ).toBeVisible();
  await expect(
    page.getByText(/Equipped · Vaelith.*Skill · Spark/),
  ).toBeVisible();
  for (const mode of [
    "Patch Detective",
    "Discovery",
    "Upgrade Finder",
    "Respec Planner",
    "Field tests",
    "Build DNA",
  ]) {
    await tab(page, mode);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      mode,
    ).toBeTruthy();
  }
  await page
    .locator(".arch-setup select")
    .first()
    .selectOption("test-Kaelthorn");
  await expect(page.locator(".arch-count")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("generator starts without a simulation, exports only priced drafts under a cap and fits mobile", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") writes.push(req.url());
  });
  await start(page, false);
  await tab(page, "Generate");
  await page
    .getByRole("combobox", { name: "Main skill", exact: true })
    .selectOption("Spark");
  await page
    .getByRole("combobox", { name: "Equipment", exact: true })
    .selectOption("Core");
  await page.getByLabel("Required mechanics or names").fill("Rapid Casting");
  await page.getByLabel("Spend limit").fill("12");
  await page
    .getByRole("button", { name: "Generate builds", exact: true })
    .click();
  const batch = page.getByRole("button", { name: "Download batch" });
  await expect(batch).toBeDisabled();
  const costs = page.locator(".gen-quote input");
  await expect(costs).toHaveCount(7);
  for (const field of await costs.all()) await field.fill("0");
  await costs.first().fill("13");
  await expect(batch).toBeDisabled();
  await costs.first().fill("12");
  const trials = await job(page, "Download batch");
  expect(trials.length).toBeGreaterThanOrEqual(2);
  expect(trials[0].xml).toContain('skillId="SparkPlayer"');
  expect(trials[0].xml).toContain('nameSpec="Rapid Casting');
  expect(trials[0].xml).not.toMatch(/Vaelith|test-Vaelith/);
  expect(trials[1].xml).toContain('name="enemyIsBoss" string="Pinnacle"');
  await page
    .getByRole("combobox", { name: "Currency", exact: true })
    .selectOption("Exalted Orb");
  await page.getByLabel("Spend limit").fill("12");
  await expect(batch).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 850 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("searchbox").fill("Tear Through Reality");
  await expect(
    page.getByText("Tear Through Reality · Attack", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Exclude", { exact: true }).fill("Spark");
  await expect(batch).toHaveCount(0);
  await page
    .getByRole("button", { name: "Generate builds", exact: true })
    .click();
  await expect(page.getByText(/No match in the sampled/)).toBeVisible();
  expect(writes).toEqual([]);
});
