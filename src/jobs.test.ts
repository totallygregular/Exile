import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { jobSchema, makeSpec, prepare } from "./job-spec";
import { type Brief, generateBuilds } from "./generator";
import { priceKey, type Trial } from "./architect";
import { cadence, comparisons, rank } from "./benchmark";
const data = JSON.parse(readFileSync("public/architect-1_0.json", "utf8"));
const atlas = JSON.parse(readFileSync("public/passives-1_0.json", "utf8"));
const b: Brief = {
  level: 85,
  base: "Shadow",
  asc: "Infiltrator",
  main: "RendingDash",
  include: "",
  exclude: "",
  points: 108,
  ascPoints: 8,
  links: 4,
  focus: "Balanced",
  loadout: "Kit",
  carry: [],
};
const unit = "Divine Orb";
const spec = makeSpec(data.revision, b, unit, "", {});
test("the PC rebuilds both encounters at 85 from a strictly bounded brief", () => {
  const run = (v: unknown) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        ["--experimental-strip-types", "scripts/generate-job.ts"],
        { input: JSON.stringify(v), encoding: "utf8" },
      ),
    );
  const result = run(spec);
  expect(result.tried).toBeGreaterThan(0);
  const rows = JSON.parse(result.recipe).rows;
  expect(rows).toHaveLength(result.tried * 2);
  expect(rows[0].xml).toContain('level="85"');
  expect(rows[1].xml).toContain('string="Pinnacle"');
  expect(run({ ...spec, xml: "<malicious/>", engine: "Z:/" })).toEqual({
    error: "invalid",
  });
  for (const d of [
    { level: 90 },
    { points: 109 },
    { version: 2 },
    { loadout: "Reuse" },
    { carry: [] },
    { include: "x".repeat(181) },
  ])
    expect(jobSchema.safeParse({ ...spec, ...d }).success).toBe(false);
  expect(prepare(data, atlas, { ...spec, base: "constructor" }).error).toBe(
    "invalid",
  );
  expect(
    prepare(data, atlas, { ...spec, revision: "0".repeat(40) }).error,
  ).toBe("revision");
});
test("only current draft prices are saved, including zero, and local generation enforces the cap", () => {
  const drafts = generateBuilds(data, atlas, b);
  const prices = Object.fromEntries(
    drafts[0].needs.map((n) => [priceKey(unit, n), "0"]),
  );
  prices["private"] = "99";
  const saved = makeSpec(data.revision, b, unit, "0", prices, drafts);
  expect(saved.prices).not.toHaveProperty("private");
  expect(prepare(data, atlas, saved).tried).toBeGreaterThan(0);
  expect(prepare(data, atlas, { ...saved, prices: {} }).error).toBe("budget");
  expect(() => makeSpec(data.revision, b, unit, "0", {}, drafts)).toThrow(
    /price/,
  );
});
function pair(name: string, hit: number, physical: number) {
  return ["Normal enemy", "Pinnacle boss"].map(
    (scenario) =>
      ({
        name,
        scenario,
        baseClass: b.base,
        ascendancy: b.asc,
        tree: "1_0",
        level: 85,
        main: name,
        needs: [name],
        warnings: [],
        xml: "",
        stats: {
          TotalDPS: hit,
          PhysicalMaximumHitTaken: physical,
          FireMaximumHitTaken: 3,
          ColdMaximumHitTaken: 5,
          LightningMaximumHitTaken: 4,
        },
      }) as unknown as Trial,
  );
}
test("comparison pairs both scenarios, and never promotes changed, short or incomplete builds", () => {
  const bad = pair("Changed", 9999, 1000);
  bad[1].nodes = [1];
  const short = pair("Short", 999, 500);
  short[0].warnings = ["Mana shortfall"];
  const wrong = pair("Wrong", 999, 500);
  wrong[0].level = 90;
  const rows = comparisons(
    [
      ...pair("Fast", 100, 10),
      ...pair("Tank", 20, 100),
      ...bad,
      ...short,
      ...wrong,
      pair("One", 1, 1)[0],
    ],
    { ...spec, prices: { [priceKey(unit, "Tank")]: "0" } },
  );
  expect(rank(rows, "bossHit")[0].name).toBe("Fast");
  expect(rank(rows, "physical")[0].name).toBe("Tank");
  expect(rank(rows, "price")[0].name).toBe("Tank");
  expect(rows[0].price).toBeUndefined();
  expect(rows[0].elemental).toBe(3);
  expect(rows.filter((r) => !r.flags.length)).toHaveLength(2);
  expect(
    comparisons(pair("Fast", 1, 1), { ...spec, budget: "1" })[0].flags,
  ).toContain("Budget not verified");
});
test("single skill cadence respects cooldown, reports regen-only mana pressure and preserves missing values", () => {
  const t = pair("Example", 1, 2)[0];
  expect(cadence(t).interval).toBeUndefined();
  expect(
    cadence({
      ...t,
      net: -40,
      stats: { Cooldown: 4, Speed: 2, ManaUnreserved: 200, ManaCost: 80 },
    }),
  ).toEqual({ interval: 4, seconds: 5 });
});
