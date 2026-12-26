import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { priceKey } from "./architect";
import {
  buildXml,
  compatible,
  generateBuilds,
  generationJob,
  isSupport,
  mainSkills,
  matchesTypes,
  priceOf,
  type Brief,
  type Catalogue,
} from "./generator";
import type { Atlas } from "./tree-model";
const data: Catalogue = JSON.parse(
  readFileSync("public/architect-1_0.json", "utf8"),
);
const atlas: Atlas = JSON.parse(
  readFileSync("public/passives-1_0.json", "utf8"),
);
const brief: Brief = {
  base: "Sorceress",
  asc: "Stormweaver",
  level: 85,
  points: 90,
  ascPoints: 6,
  links: 4,
  main: "Spark",
  include: "",
  exclude: "",
  focus: "Balanced",
  loadout: "Kit",
  carry: [],
};
const candidates = generateBuilds(data, atlas, brief);
test("pinned catalogue distinguishes references from automatic links", () => {
  expect(data.gems).toHaveLength(1250);
  expect(data.gems.filter(isSupport)).toHaveLength(661);
  expect(data.uniques).toHaveLength(507);
  expect(data.uniques.every((g) => g.base && g.kind && g.mods)).toBe(true);
  const mains = mainSkills(data, 85);
  expect(mains.every((m) => !m.fromItem && m.types.includes("Hit"))).toBe(true);
  expect(mains.some((m) => m.name === "Tear Through Reality")).toBe(false);
  expect(mains.filter((m) => m.name === "Spark")).toHaveLength(1);
  expect(mainSkills(data, 1).some((g) => g.name === "Arc")).toBe(false);
  expect(data.classes.Shadow.asc.Infiltrator).toBeTruthy();
});
test("postfix types, added types, incompatible links and family conflicts", () => {
  const types = new Set(["Hit", "Spell"]);
  expect(matchesTypes(["Attack", "Hit", "OR", "Spell", "AND"], types)).toBe(
    true,
  );
  expect(matchesTypes(["Hit", "Spell", "NOT", "AND"], types)).toBe(false);
  expect(matchesTypes(["Attack", "Spell"], types)).toBe(true);
  expect(matchesTypes(["Hit", "OR"], types)).toBeNull();
  const { main } = candidates[0];
  const find = (name: string) =>
    data.gems.filter(isSupport).find((s) => s.name === name)!;
  expect(compatible(main, [], find("Rapid Casting II"))).toBe(true);
  expect(
    compatible(main, [find("Rapid Casting II")], find("Rapid Casting I")),
  ).toBe(false);
  expect(compatible(main, [], find("Rapid Attacks II"))).toBe(false);
  expect(
    compatible(main, [find("Rapid Casting II")], {
      ...find("Controlled Destruction"),
      add: ["Instant"],
    }),
  ).toBe(false);
});
test("fresh builds use the real skill IDs, connected routes and separate encounters", () => {
  expect(candidates.length).toBeGreaterThan(2);
  const nodeMap = new Map(atlas.nodes.map((n) => [n.id, n]));
  const edges = new Set(
    atlas.edges.flatMap(([a, b]) => [a + "-" + b, b + "-" + a]),
  );
  for (const c of candidates) {
    const { route: r } = c;
    expect(r.spent).toBe(brief.points);
    expect(r.ascend).toBeLessThanOrEqual(brief.ascPoints);
    const seen = new Set([r.start, r.ascStart!]);
    for (const id of r.ids) {
      expect(seen.has(id)).toBe(false);
      expect([...seen].some((n) => edges.has(n + "-" + id))).toBe(true);
      seen.add(id);
      const node = nodeMap.get(id)!;
      expect(!node.asc || node.asc === brief.asc).toBe(true);
      expect(["notable", "attribute", "small"]).toContain(node.kind);
    }
    expect(r.attrs.flat().sort()).toEqual(
      r.ids.filter((i) => nodeMap.get(i)!.kind === "attribute").sort(),
    );
    expect(c.supports).toHaveLength(brief.links);
    expect(c.gear.filter((g) => g.slot === "Weapon 1")).toHaveLength(1);
    expect(new Set(c.gear.map((g) => g.slot)).size).toBe(c.gear.length);
    expect(
      c.gear.every((g) => !g.raw.includes("use other Rings")) ||
        c.gear.filter((g) => g.slot.startsWith("Ring")).length === 1,
    ).toBe(true);
    const raw = buildXml(data, brief, c, "Pinnacle");
    expect(raw).toContain('gemId="Metadata/Items/Gems/SkillGemSpark"');
    expect(raw).toContain('ascendancyInternalId="Sorceress1"');
    expect(raw).toContain('name="enemyIsBoss" string="Pinnacle"');
    expect(raw).not.toMatch(/<PlayerStat|<Import|<Notes/);
    expect(c.needs).toEqual([
      c.main.name,
      ...c.supports.map((s) => s.name),
      ...c.gear.map((g) => g.name),
    ]);
  }
  const batch = JSON.parse(
    generationJob(data, brief, candidates, ["None", "Pinnacle"]),
  );
  expect(batch.rows).toHaveLength(candidates.length * 2);
  expect(batch.rows[0].name).toBe(batch.rows[1].name);
  expect(batch.rows[0].scenario).not.toBe(batch.rows[1].scenario);
  expect(() => generationJob(data, brief, [], ["None"])).toThrow();
});
test("mechanic search works without a seed and exclusions and budgets stay hard", () => {
  const b = {
    ...brief,
    main: "",
    include: "movement + poison",
    base: "Shadow",
    asc: "Infiltrator",
    exclude: "Viper Strike + Goldrim",
  };
  const rows = generateBuilds(data, atlas, b);
  expect(rows.length).toBeGreaterThan(1);
  expect(rows.length).toBeLessThanOrEqual(12);
  expect(JSON.stringify(rows)).not.toMatch(/Viper Strike|Goldrim/i);
  expect(rows.every((c) => c.matches.length === 2)).toBe(true);
  expect(generateBuilds(data, atlas, { ...brief, exclude: "spark" })).toEqual(
    [],
  );
  expect(() =>
    generateBuilds(data, atlas, { ...brief, points: 900 }),
  ).toThrow();
  const c = rows[0],
    unit = "Divine Orb";
  const prices = Object.fromEntries(
    c.needs.map((n) => [priceKey(unit, n), "0"]),
  );
  expect(priceOf(c, {}, unit, "12")).toEqual({ eligible: false, total: null });
  expect(priceOf(c, prices, unit, "0").eligible).toBe(true);
  prices[priceKey(unit, c.needs[0])] = "12";
  expect(priceOf(c, prices, unit, "12").eligible).toBe(true);
  expect(priceOf(c, prices, unit, "11").eligible).toBe(false);
  expect(priceOf(c, prices, "Exalted Orb", "12").eligible).toBe(false);
});
