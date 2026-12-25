import { test, expect, type Page } from "@playwright/test";
import { strToU8, zlibSync } from "fflate";
import type { Entry, Plan, Snap } from "../src/domain";

test.use({ serviceWorkers: "block" });
const meta = { at: "2026-01-01T00:00:00Z", version: 1, source: "fixture" };
const plan: Plan = {
  stage: "Active",
  league: "Fixture",
  name: "Stormcaller",
  character: "Caster",
  attachment: "",
  filename: "",
  guide: "",
  interactions: "",
  research: "",
  budget: 24,
  unit: "Exalted Orb",
  shopping: [{ name: "Storm Wand", cost: 10, owned: false, link: "" }],
};
const snap: Snap = {
  ...meta,
  id: "linked",
  subject: "fixture",
  kind: "snapshot",
  data: {
    base: "Sorceress",
    ascendancy: "Stormweaver",
    nodes: {},
    raw: {
      character: {
        id: "test-caster",
        name: "Caster",
        class: "Sorceress",
        league: "Fixture",
        level: 20,
        equipment: [{ inventoryId: "Weapon", name: "Imported wand" }],
        skills: [{ typeLine: "Imported skill" }],
        jewels: [],
        passives: { hashes: [40783] },
      },
    },
  },
};
const xml =
  '<PathOfBuilding2><Build level="80" className="Sorceress" ascendClassName="Stormweaver" mainSocketGroup="2">' +
  '<PlayerStat stat="TotalDPS" value="750"/><PlayerStat stat="Life" value="944"/></Build>' +
  '<Items activeItemSet="8"><Item id="1">Rarity: RARE\nStorm Caller\nAttuned Wand\nItem Level: 77\n+40 to maximum Mana</Item>' +
  '<Item id="2">Rarity: NORMAL\nTwig Focus</Item><Item id="3">Rarity: MAGIC\nTest Sapphire</Item>' +
  '<ItemSet id="1"><Slot name="Helmet" itemId="2"/></ItemSet>' +
  '<ItemSet id="8"><Slot name="Weapon 1" itemId="1"/><Slot name="Weapon 2" itemId="2"/></ItemSet></Items>' +
  '<Tree activeSpec="2"><Spec nodes="40783"/><Spec treeVersion="1_0" nodes="4,11578,999999">' +
  '<WeaponSet1 nodes="11578"/><Sockets><Socket nodeId="9" itemId="3"/></Sockets></Spec></Tree>' +
  '<Skills activeSkillSet="2"><SkillSet id="1"><Skill><Gem nameSpec="Inactive"/></Skill></SkillSet>' +
  '<SkillSet id="2"><Skill enabled="false"><Gem nameSpec="Disabled"/></Skill>' +
  '<Skill><Gem nameSpec="Spark" level="16"/><Gem nameSpec="Arcane Surge" level="12" quality="14"/>' +
  '<Gem nameSpec="Disabled" enabled="false"/></Skill></SkillSet></Skills>' +
  "<Notes>First line\nSecond line</Notes></PathOfBuilding2>";
const encode = (s: string) =>
  Buffer.from(zlibSync(strToU8(s))).toString("base64url");
async function setup(page: Page, data: Partial<Plan>) {
  const errors: string[] = [],
    writes: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.url());
  });
  const entry: Entry<"plan"> = {
    ...meta,
    id: "one",
    subject: "plan",
    kind: "plan",
    data: { ...plan, ...data },
  };
  await page.route("**/api/account*", (r) =>
    r.fulfill({
      json: {
        events: [entry, snap],
        demo: true,
        status: { watcher: "Demo", cloud: "Offline" },
      },
    }),
  );
  await page.route("https://web.poecdn.com/**", (r) => r.abort());
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const open = async () => {
    await page.locator("nav").getByText("Build Lab").click();
    await page.locator(".goal").filter({ hasText: entry.data.name }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  return {
    button,
    open,
    check: () => {
      expect(writes).toEqual([]);
      expect(errors).toEqual([]);
    },
  };
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

test("PoB code opens active slots, socket details, read-only tree and saved stats", async ({
  page,
}) => {
  const { button, open, check } = await setup(page, {
    filename: "Storm.txt",
    attachment: encode(xml),
  });
  await open();
  await expect(button("Weapon · Storm Caller")).toBeVisible();
  await expect(button("Offhand · Twig Focus")).toBeVisible();
  await expect(button("Jewel · #9 · Test Sapphire")).toBeVisible();
  await expect(page.locator(".inspection")).toContainText(
    "+40 to maximum Mana",
  );
  await expect(page.locator(".visual-gear")).not.toContainText("Imported wand");
  await button("List").click();
  await expect(page.locator(".gear .slots button")).toHaveCount(3);
  await button("Skills").click();
  await expect(page.locator(".gem-row")).toHaveCount(1);
  await expect(page.locator(".gem-row")).toContainText("Level 16");
  await button("Spark · Socket 1 · Arcane Surge").hover();
  await expect(page.locator(".inspection")).toContainText("Quality 14%");
  await expect(page.locator(".links")).not.toContainText("Disabled");
  await button("Passives").click();
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator(".map-status")).toContainText("2 / 3 IDs mapped");
  await expect(button("Track clicks")).toHaveCount(0);
  await expect(button("Act guide")).toHaveCount(0);
  const input = page.getByLabel("Find passive by name, stat or ID");
  await input.fill("#11578");
  await input.press("Enter");
  await page.locator("canvas").click();
  await page.keyboard.press("Enter");
  await expect(page.locator(".map-detail")).toContainText("Set 1");
  await button("List").click();
  await expect(page.locator(".build-points")).toContainText("Spreading Shocks");
  await expect(page.locator(".build-points")).toContainText("#999999");
  await expect(page.locator(".build-points")).not.toContainText("#40783");
  await button("Stats").click();
  await page.getByPlaceholder("Filter simulated stats").fill("DPS");
  await expect(page.locator(".build-stats")).toContainText("750");
  await expect(page.locator(".build-stats")).not.toContainText("Life");
  await button("Guide").click();
  await expect(page.locator(".build-notes")).toContainText("Second line");
  for (const width of [1920, 980, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await fits(page);
  }
  await button("Equipment").click();
  await expect(page.locator(".gear")).toBeVisible();
  await button("Loadout").click();
  await button("Weapon · Storm Caller").click();
  await expect(page.getByRole("dialog")).toContainText("Attuned Wand");
  await button("Close").click();
  await fits(page);
  check();
});

test("Overview opens a guide at the linked level, with previews and an ordered route", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { button, check } = await setup(page, {
    guide: "Level 1 · Start\nTry Arc.\nLevel 20 · Upgrade\nUse Spark.",
    research: "1 · Shock Chance · First · #4",
    filename: "Guide.build",
    attachment: JSON.stringify({
      name: "Stormcaller",
      description: "Guide text",
      skills: [
        { id: "SkillGemArc", level_interval: [1, 19] },
        {
          id: "SkillGemSpark",
          level_interval: [20, 100],
          support_skills: [
            { id: "SupportGemArcaneSurge", additional_text: "Use for mana." },
            { id: "SupportGemIgnitionThree", level_interval: [30, 100] },
          ],
        },
      ],
      inventory_slots: [
        {
          inventory_id: "Boots1",
          unique_name: "Fleet",
          additional_text: "Plan for speed.",
        },
      ],
      passives: [
        { id: "first" },
        { id: "unmapped", additional_text: "Choose an attribute." },
      ],
    }),
  });
  await page.locator(".goal").filter({ hasText: plan.name }).click();
  await expect(page.getByLabel("Guide level")).toHaveValue("20");
  await button("Boots · Fleet").click();
  await expect(page.getByRole("dialog")).toContainText("Plan for speed.");
  await button("Close").click();
  await button("Skills").click();
  await button("Spark · Socket 1 · Arcane Surge").click();
  await expect(page.getByRole("dialog")).toContainText("Use for mana.");
  await button("Close").click();
  await expect(page.locator(".links button")).toHaveCount(1);
  await page.getByLabel("Guide level").selectOption("30");
  await expect(page.locator(".links button")).toHaveCount(2);
  await page.getByLabel("Guide level").selectOption("10");
  await expect(page.locator(".gem-row")).toContainText("Arc");
  await expect(page.locator(".gem-row")).not.toContainText("Spark");
  await page.getByLabel("Guide level").selectOption("0");
  await expect(page.locator(".gem-row")).toHaveCount(2);
  await button("Passives").click();
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator(".map-note")).toContainText("1 guide");
  await page.getByLabel("Jump to guide point").selectOption("4");
  await expect(page.locator(".map-detail")).toContainText(
    "Guide point 1 · First",
  );
  await button("List").click();
  await expect(page.locator(".build-points")).toContainText("2. unmapped");
  await expect(page.locator(".build-points")).toContainText(
    "Choose an attribute",
  );
  await button("Guide").click();
  await expect(page.locator(".build-notes")).toContainText("Guide text");
  await fits(page);
  check();
});

test("native guide labels and socket details follow game IDs at each level", async ({
  page,
}) => {
  const { open, button, check } = await setup(page, {
    filename: "Gems.build",
    attachment: JSON.stringify({
      name: "Gem lookup",
      skills: [
        {
          id: "Metadata/Items/Gem/SkillGemShockburstRounds",
          level_interval: [14, 100],
          support_skills: [{ id: "SupportGemPrimalArmamentTwo" }],
        },
        {
          id: "Metadata/Items/Gems/SkillGemArtilleryBallista",
          level_interval: [50, 100],
          support_skills: [
            {
              id: "Metadata/Items/Gems/SupportGemFireInfusion",
              additional_text: "Use with fire skills.",
            },
          ],
        },
      ],
      passives: [],
      inventory_slots: [],
    }),
  });
  await open();
  await button("Skills").click();
  await page.getByLabel("Guide level").selectOption("49");
  await expect(page.locator(".gem-row")).toHaveCount(1);
  await page.getByLabel("Guide level").selectOption("100");
  await expect(page.locator(".gem-row")).toHaveCount(2);
  await button("Skill · Galvanic Rounds").hover();
  const details = page.locator(".inspection");
  await expect(details).toContainText("Galvanic Rounds");
  await expect(details).toContainText("Elemental Armament II");
  await button("Siege Ballista · Socket 1 · Fire Attunement").hover();
  await expect(details).toContainText("Fire Attunement");
  await expect(details).toContainText("Use with fire skills.");
  await expect(page.locator(".visual-gear")).not.toContainText(
    /Shockburst Rounds|Artillery Ballista|Fire Infusion|Primal Armament/,
  );
  check();
});

test("PoB XML gem IDs are distinct from game IDs and explicit names take priority", async ({
  page,
}) => {
  const { open, button, check } = await setup(page, {
    filename: "Gems.xml",
    attachment: xml
      .replace(
        'nameSpec="Spark"',
        'gemId="Metadata/Items/Gems/SkillGemArtilleryBallista"',
      )
      .replace(
        'nameSpec="Arcane Surge"',
        'nameSpec="Arcane Surge" gemId="SkillGemFrostbolt"',
      ),
  });
  await open();
  await button("Skills").click();
  await expect(
    button("Artillery Ballista · Socket 1 · Arcane Surge"),
  ).toBeVisible();
  check();
});

test("unassigned Architect variants are usable without ranking or an import", async ({
  page,
}) => {
  const attachment =
    "XARCH1:" +
    encode(
      JSON.stringify({
        engine: "Example engine",
        assumptions: "Assumed uptime",
        rows: [
          xml,
          xml
            .replace("750", "0")
            .replace("1_0", "0_4")
            .replace("Storm Caller", "Chill Rod"),
        ].map((xml, i) => ({
          name: "Variant " + i,
          scenario: "Boss",
          xml,
          buttons: null,
          needs: [],
        })),
      }),
    );
  const { open, check, button } = await setup(page, {
    stage: "Complete",
    character: "",
    attachment,
    filename: "Plans.xarch",
  });
  await open();
  await expect(button("View character")).toHaveCount(0);
  await expect(page.locator(".inspection")).toContainText("Storm Caller");
  await page.getByLabel("Variant").selectOption("1");
  await expect(page.locator(".inspection")).toContainText("Chill Rod");
  await button("Stats").click();
  await expect(page.locator(".build-stats")).toContainText("Total DPS0");
  await button("Passives").click();
  await expect(page.getByText(/No matching tree version/)).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  check();
});

test("a manual plan opens on its own shopping list without copying the linked character", async ({
  page,
}) => {
  const { open, button, check } = await setup(page, {});
  await open();
  await expect(page.locator(".build-shopping")).toContainText("Storm Wand");
  await expect(page.locator(".build-shopping")).toContainText(
    "10 / 24 Exalted Orb",
  );
  await expect(page.locator(".visual-gear")).toHaveCount(0);
  await button("View character").click();
  await expect(page.locator(".inspection")).toContainText("Imported wand");
  check();
});

test("a damaged attachment leaves the plan, shopping list and editor accessible", async ({
  page,
}) => {
  const { open, check, button } = await setup(page, {
    attachment: "<broken>",
    filename: "Damaged.xml",
    guide: "Use my notes",
    league: "Other",
  });
  await open();
  await expect(button("View character")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Could not read");
  await expect(page.locator(".build-notes")).toContainText("Use my notes");
  await button("Shopping").click();
  await expect(page.locator(".build-shopping")).toContainText("Storm Wand");
  await button("Edit plan").click();
  await expect(page.getByRole("dialog")).toContainText("Damaged.xml");
  await button("Cancel").click();
  await expect(page.locator(".build-shopping")).toContainText("Storm Wand");
  check();
});
