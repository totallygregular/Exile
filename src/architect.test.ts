import { test, expect } from "vitest";
import { zlibSync, strToU8 } from "fflate";
import {
  search,
  amount,
  defaults,
  priceKey,
  readSearch,
  type Trial,
  type Filters,
  type Edits,
} from "./architect";
import { inflate, type Character } from "./domain";

const character: Character = {
  id: "fixture",
  name: "Test",
  level: 90,
  class: "Sorceress",
  league: "Standard",
  skills: [{ typeLine: "Spark" }],
  equipment: [],
  jewels: [],
  passives: { hashes: [1, 2] },
};
const current: Trial = {
  id: "a",
  name: "Current",
  buttons: 2,
  needs: [],
  level: 90,
  ascendancy: "Stormweaver",
  batch: "example",
  baseClass: "Sorceress",
  source: "sample",
  main: "Spark",
  skills: [["Spark"]],
  nodes: [1, 2],
  gear: ["Oak Wand"],
  tree: "1_0",
  warnings: [],
  engine: "example",
  assumptions: "",
  scenario: "normal",
  xml: "",
  elemental: 70,
  net: 20,
  stats: {
    TotalDPS: 100,
    Speed: 2,
    PhysicalMaximumHitTaken: 80,
    EnergyShield: 50,
    Life: 20,
    ChaosResist: 10,
  },
};
const strong: Trial = {
  ...current,
  id: "b",
  name: "Swap",
  needs: ["Wand", "Gem"],
  gear: ["Ash Wand"],
  skills: [["Spark", "Support"]],
  nodes: [3, 4],
  net: -5,
  buttons: 4,
  stats: { ...current.stats, TotalDPS: 240, PhysicalMaximumHitTaken: 40 },
};
const known = {
  [priceKey("Divine Orb", "Wand")]: "1",
  [priceKey("Divine Orb", "Gem")]: "2",
};
function run(
  f: Partial<Filters>,
  prices: Edits = {},
  rows = [current, strong],
) {
  return search(rows, character, { ...defaults, ...f }, prices, {});
}
test("rank whole simulations with explicit goal weights", () => {
  expect(run({ goal: "Balanced" }).viable[0].score).toBeCloseTo(
    (0.35 * 100) / 240 + 0.35 + 0.2 + 0.1,
  );
  for (const goal of ["Comfort", "Fortress", "Balanced"] as const)
    expect(run({ goal }).viable[0].trial).toBe(current);
  for (const goal of ["Damage", "Experimental"] as const)
    expect(run({ goal }).viable[0].trial).toBe(strong);
  expect(run({ goal: "Value" }, known).viable.map((r) => r.score)).toEqual([
    100, 80,
  ]);
  expect(
    run({ concept: "spark + support, ASH" }).viable.map((r) => r.trial.id),
  ).toEqual(["b"]);
  expect(run({ concept: "Swap" }).viable).toHaveLength(0);
});
test("budget and value require actual prices in one currency", () => {
  expect(run({ budget: "0" }).rejected.get("Missing price")).toBe(1);
  expect(run({ goal: "Value" }).viable).toHaveLength(1);
  expect(run({ budget: "2" }, known).rejected.get("Over budget")).toBe(1);
  expect(run({ budget: "3" }, known).viable).toHaveLength(2);
  expect(run({ budget: "3", unit: "Chaos Orb" }, known).viable).toHaveLength(1);
  expect(
    run(
      { budget: "0" },
      Object.fromEntries(Object.keys(known).map((k) => [k, "0"])),
    ).viable,
  ).toHaveLength(2);
  for (const bad of ["", " ", "-1", "1.1", "NaN", "1e30"])
    expect(amount(bad)).toBeNull();
});
test("limits are inclusive and missing observations fail the corresponding constraint", () => {
  const missing = {
    ...current,
    stats: { TotalDPS: 200 },
    buttons: null,
    elemental: undefined,
    net: undefined,
  };
  const f = {
    es: "50",
    life: "20",
    res: "70",
    chaos: "10",
    hit: "80",
    buttons: "2",
    sustain: true,
  };
  const checked = run(f, {}, [current, strong, missing]);
  expect(checked.viable.map((r) => r.trial)).toEqual([current]);
  expect(checked.results[2].blocked).toHaveLength(7);
  expect(checked.rejected.get("Mana sustain")).toBe(2);
  expect(run({ goal: "Comfort" }, {}, [missing]).viable).toHaveLength(0);
  expect(run({ goal: "Fortress" }, {}, [missing]).viable).toHaveLength(0);
  expect(
    run({}, {}, [
      { ...current, level: 91 },
      { ...current, warnings: ["Spirit shortfall"] },
    ]).viable,
  ).toHaveLength(0);
});
test("reject malformed, nested, duplicated and oversized archives", () => {
  const pack = (s: string) =>
    Buffer.from(zlibSync(strToU8(s))).toString("base64");
  const row = {
    name: "Test",
    buttons: null,
    scenario: "A",
    xml: "<Build/>",
    needs: [],
  };
  const archive = (rows: unknown[]) =>
    "XARCH1:" + pack(JSON.stringify({ engine: "PoB", assumptions: "", rows }));
  expect(readSearch(archive([row])).rows).toEqual([row]);
  for (const bad of [
    "XARCH1:???",
    archive([]),
    archive([{ ...row, xml: pack(row.xml) }]),
    archive([{ ...row, needs: ["A", "A"] }]),
    archive(Array(513).fill(row)),
  ])
    expect(() => readSearch(bad)).toThrow();
  expect(() => inflate(pack("A".repeat(4096)), 1024)).toThrow(/large/);
});
