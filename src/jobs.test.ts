import { baseline, scenario } from "./damage";
import { weaponFilter } from "./generator";
import type { SkillPart } from "./architect";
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

test("rare tiers, a second group and market inputs are reconstructed locally", () => {
  const upgrades = { ...b, loadout: "Rare+" as const, secondary: "auto" };
  const drafts = generateBuilds(data, atlas, upgrades);
  expect(drafts.length).toBeGreaterThan(1);
  for (const c of drafts) {
    expect(c.gear.length).toBe(9);
    for (const g of c.gear) {
      expect(g.raw).toContain("Rarity: RARE");
      expect(g.raw).toContain("Item Level: 82");
      const [, implicit, rest] = g.raw.split(/Implicits: (\d+)\n/);
      const mods = rest.split("\n").slice(Number(implicit));
      expect(mods.length).toBeLessThanOrEqual(5);
      expect(mods.length).toBeGreaterThanOrEqual(3);
      expect(new Set(mods).size).toBe(mods.length);
      expect(mods.join(" ")).not.toMatch(/\(\d+-\d+\)/);
    }
    expect(c.secondary?.gem.name).toBe("Sand Scour");
    expect(
      c.secondary?.supports.every(
        (s) =>
          !c.supports.some(
            (t) =>
              t.effect === s.effect ||
              t.family.some((id) => s.family.includes(id)),
          ),
      ),
    ).toBe(true);
  }
  const options = { rounds: 2, league: "Test League", rareAllowance: 12 };
  const saved = makeSpec(
    data.revision,
    upgrades,
    unit,
    "2",
    { [priceKey(unit, drafts[0].main.name)]: "0" },
    drafts,
    options,
  );
  const result = prepare(data, atlas, saved);
  if (!("recipe" in result) || !result.offers)
    throw Error("missing local offers");
  expect(result.offers[0].needs[0]).toMatchObject({
    manual: 0,
    kind: "gem",
    token: "Uncut Skill Gem (Level 19)",
  });
  expect(result.offers[0].needs.at(-1)?.kind).toBe("rare");
  const row = JSON.parse(result.recipe).rows[0];
  expect(row.xml.match(/<Skill enabled=/g)).toHaveLength(2);
  expect(row.buttons).toBe(2);
  expect(
    jobSchema.safeParse({ ...saved, lab: { ...options, rounds: 3 } }).success,
  ).toBe(false);
  expect(
    jobSchema.safeParse({
      ...saved,
      lab: { ...options, url: "https://example.org" },
    }).success,
  ).toBe(false);
  expect(
    generateBuilds(data, atlas, { ...upgrades, secondary: "Spark" }),
  ).toHaveLength(0);
});
test("shared actions and mana limit completed hit damage and respect cooldowns", async () => {
  const { rotation } = await import("./rotation");
  const main = {
    Speed: 0.25,
    Cooldown: 4,
    ActionRate: 2,
    ManaCost: 10,
    ManaUnreserved: 100,
    ManaRegenRecovery: 25,
    TotalDPS: 100,
  };
  const second = { Speed: 2, ManaCost: 5, TotalDPS: 50 };
  const first = rotation(main, second)!;
  expect(first.counts).toEqual([4, 26]);
  expect(first.solo).toBeCloseTo(1600 / 15);
  expect(first.dps).toBeCloseTo(2250 / 15);
  expect(first.events.filter((e) => !e.index).map((e) => e.at)).toEqual([
    0, 4, 8, 12,
  ]);
  expect(
    rotation({ ...main, ManaUnreserved: 15, ManaRegenRecovery: 0 }, second)
      ?.counts,
  ).toEqual([1, 1]);
  expect(rotation(main, { ...second, ManaCost: 101 })).toBeUndefined();
  expect(rotation(main, { ...second, LifeCost: 2 })).toBeUndefined();
  expect(rotation(main, {})).toBeUndefined();
  const limited = rotation(
    { ...main, ManaCost: 154, ManaUnreserved: 656, ManaRegenRecovery: 30.2 },
    { ...second, ManaCost: 81, Speed: 1.82 },
  )!;
  expect(limited.events.filter((e) => e.index === 0).map((e) => e.at)).toEqual([
    0, 4, 8, 12,
  ]);
  expect(limited.counts[1]).toBeGreaterThan(1);
  const cast = { ...main, Speed: 2, Cooldown: 0 };
  expect(rotation(cast, second, 4)?.counts).toEqual([26, 4]);
  expect(rotation(cast, second, 8)?.counts).toEqual([28, 2]);
});

test("weapon terms filter real gem requirements and equipped bases before testing", () => {
  const witch = {
    ...b,
    base: "Witch",
    asc: "Infernalist",
    main: "",
    include: "Crossbow Infernalist",
    exclude: "bow",
    loadout: "Rare" as const,
  };
  const candidates = generateBuilds(data, atlas, witch);
  expect(candidates.length).toBeGreaterThan(1);
  expect(new Set(candidates.map((c) => c.main.name)).size).toBeGreaterThan(1);
  for (const c of candidates) {
    expect(c.main.weapons).toContain("Crossbow");
    expect(c.main.name).not.toBe("Tornado Shot");
    expect(c.weaponType).toBe("Crossbow");
  }
  expect(
    generateBuilds(data, atlas, { ...witch, main: "TornadoShot", exclude: "" }),
  ).toEqual([]);
  const bows = weaponFilter({ ...witch, include: "Bow", exclude: "" });
  expect(bows.accepts("Bow")).toBe(true);
  expect(bows.accepts("Crossbow")).toBe(false);
  const lab = {
    rounds: 2,
    league: "",
    rareAllowance: 10,
    goals: { basis: "sustained" as const, dps: 80000, ehp: 4000, capped: true },
  };
  const saved = makeSpec(data.revision, witch, unit, "", {}, undefined, lab);
  const result = prepare(data, atlas, saved);
  if (!("offers" in result)) throw Error("Missing offers");
  expect(result.options?.goals).toEqual(lab.goals);
  expect(result.offers?.every((o) => o.weapon === "Crossbow")).toBe(true);
  expect(
    jobSchema.safeParse({
      ...saved,
      lab: { ...lab, goals: { ...lab.goals, dps: -1 } },
    }).success,
  ).toBe(false);
  const old = comparisons(pair("Tornado Shot", 999999, 9000), {
    ...spec,
    include: "crossbow",
    lab,
  });
  expect(old[0].flags).toEqual(
    expect.arrayContaining([
      "Unverified weapon · rerun brief",
      "Boss DPS",
      "Effective HP",
      "Fire resistance",
    ]),
  );
});
test("model adds only explicit overlaps and triggers, never a conditional copy of the main hit", () => {
  const parts: SkillPart[] = [
    {
      kind: "primary",
      label: "Projectile",
      effect: "A",
      stats: {
        TotalDPS: 100,
        Speed: 2,
        AverageDamage: 50,
        TotalDotDPS: 20,
        ProjectileCount: 3,
      },
    },
    {
      kind: "part",
      label: "Explosion",
      effect: "A",
      stats: { TotalDPS: 40, TotalDotDPS: 10 },
    },
    {
      kind: "part",
      label: "Vs Armour Broken",
      effect: "A",
      stats: { TotalDPS: 700 },
    },
    {
      kind: "trigger",
      label: "Blast",
      effect: "B",
      stats: { AverageDamage: 40, TriggerRate: 2, Speed: 5 },
    },
    {
      kind: "part",
      label: "Tornado",
      effect: "A",
      stats: { TotalDPS: 0, TotalDotDPS: 60 },
    },
  ];
  const rates = { combined: 120, sustained: 90 };
  expect(scenario(parts, rates, baseline).total).toBe(90);
  expect(scenario(parts, rates, { ...baseline, profile: 2 }).total).toBe(525);
  expect(
    scenario(parts, rates, {
      ...baseline,
      active: 50,
      extras: 8,
      connections: { 1: 50, 2: 100, 3: 10 },
    }).total,
  ).toBe((100 + 20 + 200 + 20 + 80) * 0.5);
  expect(
    scenario(parts, rates, { ...baseline, connections: { 4: 100 }, dot: 50 })
      .total,
  ).toBe((100 + 30) * 0.75);
  expect(
    scenario(parts, { combined: 120 }, { ...baseline, active: 0 }).total,
  ).toBe(0);
});
