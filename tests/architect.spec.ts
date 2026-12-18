import { test, expect } from "@playwright/test";
import { zlibSync, strToU8 } from "fflate";
import { readFile } from "node:fs/promises";
function fixture(dps: number, hit: number, extra = "") {
  return (
    '<PathOfBuilding2><Build ascendClassName="Stormweaver" level="90" mainSocketGroup="1">' +
    '<PlayerStat stat="TotalDPS" value="' +
    dps +
    '"/><PlayerStat stat="PhysicalMaximumHitTaken" value="' +
    hit +
    '"/>' +
    extra +
    '</Build><Tree activeSpec="1"><Spec treeVersion="1_0" nodes="1,2"/><Spec treeVersion="1_0" nodes="4"/></Tree>' +
    '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true"><Gem nameSpec="Spark"/><Gem nameSpec="Acceleration"/></Skill></SkillSet></Skills>' +
    '<Items activeItemSet="1"><ItemSet id="1"/><ItemSet id="8"/></Items><Notes>private</Notes><Import/></PathOfBuilding2>'
  );
}
const rows = [
  {
    name: "Guard",
    scenario: "Mapping",
    buttons: 2,
    needs: [],
    xml: fixture(100, 80),
  },
  {
    name: "Burst",
    scenario: "Mapping",
    buttons: 4,
    needs: ["Sample wand"],
    xml: fixture(150, 40),
  },
  {
    name: "Burst",
    scenario: "Boss",
    buttons: 4,
    needs: ["Sample wand"],
    xml: fixture(50, 40),
  },
];
const pack =
  "XARCH1:" +
  Buffer.from(
    zlibSync(
      strToU8(
        JSON.stringify({
          engine: "PoB fixture",
          assumptions: "Fixture only",
          rows,
        }),
      ),
    ),
  ).toString("base64");
const file = (name: string, raw: string) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(raw),
});
test("compare, filter, generate and preview a draft on desktop and mobile", async ({
  page,
}) => {
  const writes: string[] = [],
    errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.url());
  });
  await page.goto("/");
  await page.locator("nav").getByText("Architect").click();
  await page.locator(".arch-setup select").first().selectOption("test-Vaelith");
  const load = page.getByLabel("Load PoB files");
  await load.setInputFiles(file("test.xarch", pack));
  const count = page.locator(".arch-count");
  await expect(count).toHaveText("2 of 2 fit");
  await page.getByRole("button", { name: "Damage", exact: true }).click();
  await expect(page.locator(".arch-inset h3").first()).toHaveText("Burst");
  await page.getByRole("button", { name: "Set baseline" }).click();
  await page.locator(".arch-plot button").first().click();
  await expect(page.locator(".arch-stats")).toContainText("-50");
  await page.getByLabel("Spend limit").fill("2");
  await expect(count).toHaveText("1 of 2 fit");
  await page.getByLabel("Sample wand").fill("2");
  await expect(count).toHaveText("2 of 2 fit");
  await page.getByLabel("Min. energy shield").fill("1");
  await expect(count).toHaveText("0 of 2 fit");
  await page.getByLabel("Min. energy shield").fill("");
  await page.getByLabel("Max. buttons").fill("2");
  await expect(count).toHaveText("1 of 2 fit");
  await page.getByLabel("Max. buttons").fill("");
  await page.getByLabel("Skill and encounter").selectOption({ index: 1 });
  await expect(count).toHaveText("1 of 1 fit");
  await expect(page.locator(".arch-stats")).toContainText("Skill DPS50");
  await page.getByText("Generate a new search from this setup").click();
  const gen = page.locator(".arch-generator");
  await gen.getByText("Acceleration").click();
  await gen.getByLabel("All 2 passive trees").check();
  await gen.getByLabel("All 2 equipment sets").check();
  const download = page.waitForEvent("download");
  await gen.getByText("Generate 8 variants").click();
  const job = JSON.parse(
    await readFile(await (await download).path(), "utf-8"),
  );
  expect(job.rows).toHaveLength(8);
  expect(job.rows[7].xml).toContain('activeItemSet="8"');
  expect(job.rows[7].xml).toContain('activeSpec="2"');
  expect(job.rows[7].xml).toContain('enabled="false"');
  expect(JSON.stringify(job)).not.toMatch(/PlayerStat|private|Import/);
  for (const width of [1024, 360]) {
    await page.setViewportSize({ width, height: 818 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
  await page.getByText("Review in Build Lab").click();
  const draft = page.getByRole("dialog");
  await expect(draft.getByLabel("Plan name")).toHaveValue("Spark · Burst");
  await expect(draft.getByLabel("Stage")).toHaveValue("Concept");
  await draft.getByText("Cancel").click();
  await expect(draft).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
test("PoB exports, attribute and spirit shortfalls, and unusable files", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("nav").getByText("Architect").click();
  await page.locator(".arch-setup select").first().selectOption("test-Vaelith");
  const xml = fixture(12, 30);
  const encoded = Buffer.from(zlibSync(strToU8(xml))).toString("base64url");
  await page
    .getByLabel("Load PoB files")
    .setInputFiles([
      file("raw.xml", xml),
      file("code.txt", encoded),
      file(
        "unusable.xml",
        fixture(
          24,
          50,
          '<PlayerStat stat="SpiritUnreserved" value="-1"/><PlayerStat stat="ReqDex" value="20"/><PlayerStat stat="Dex" value="10"/>',
        ),
      ),
      file("unsafe.xml", "<!DOCTYPE Bad>" + xml),
      file("nostats.xml", fixture(0, 1)),
    ]);
  await expect(page.locator(".arch-count")).toHaveText("2 of 3 fit");
  await expect(page.getByRole("alert")).toContainText(
    "unsafe.xml, nostats.xml",
  );
  await expect(page.locator(".arch-rejected")).toContainText(
    "Spirit shortfall",
  );
  await expect(page.locator(".arch-rejected")).toContainText("Dex requirement");
  await page.getByLabel("Required skills").fill("Spark + unavailable");
  await expect(page.locator(".arch-count")).toHaveText("0 of 3 fit");
  await page.getByRole("button", { name: "Clear local files" }).click();
  await expect(page.locator(".arch-count")).toHaveCount(0);
});
