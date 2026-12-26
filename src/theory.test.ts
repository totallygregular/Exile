import { routeSteps } from "./changes";
import { test, expect } from "vitest";
import { type Character, runSchema } from "./domain";
import { type Trial } from "./architect";
import { inferTraits, profile, affinity, benchmarks } from "./field";
import { passiveDelta, refundCost, oneSwap, type Loadout } from "./changes";
import { detect, matchesBrief } from "./discovery";
import type { Atlas } from "./tree-model";

const run = runSchema.parse({
  id: "31dc0492-2086-45a1-b8a7-75c732623e7f",
  at: "2026-01-01T12:00:00.000Z",
  league: "Test",
  snapshot: "1",
  setup: "Wand",
  skill: "Spark",
  course: "T1",
  encounter: "Mapping",
  mapSeconds: 90,
  bossSeconds: null,
  enjoyment: 5,
  deaths: 0,
  dps: 100,
  hit: 80,
  traits: ["Movement", "Chain clear"],
  comment: "",
});
test("runs need a valid timer, bounded enjoyment, finite DPS and whole deaths", () => {
  for (const invalid of [
    { mapSeconds: null },
    { bossSeconds: 0 },
    { dps: Infinity },
    { deaths: 1.5 },
    { enjoyment: 6 },
    { comment: "x".repeat(401) },
  ])
    expect(runSchema.safeParse({ ...run, ...invalid }).success).toBe(false);
});
test("compare like courses and snapshots with separate missing times", () => {
  const out = benchmarks([
    run,
    { ...run, course: " t1 ", bossSeconds: 10, mapSeconds: 60, deaths: 1 },
    { ...run, course: "T2" },
    { ...run, dps: 101 },
    { ...run, snapshot: "2" },
  ]);
  expect(out).toHaveLength(4);
  expect(out[0]).toMatchObject({ count: 2, map: 75, boss: 10, deaths: 1 });
});
test("no evidence stays unknown and a single rating is tempered", () => {
  expect(inferTraits(["Rending Dash", "Ignite III"], 2)).toEqual([
    "Movement",
    "Damage over time",
    "1–2 buttons",
  ]);
  const dna = profile([
    run,
    { ...run, traits: ["Chaos", "Chaos"], enjoyment: 1 },
  ]);
  expect(affinity(dna, ["Chaos"]).score).toBe(33);
  expect(affinity(dna, ["Movement"]).score).toBe(67);
  expect(affinity(dna, ["Movement", "Chaos"]).score).toBe(50);
  expect(affinity(dna, ["Freeze"]).score).toBeNull();
});
test("one occupied slot only, same controls, changed rolls, no swaps", () => {
  const gear = [
    { slot: "Boots", raw: "A", name: "Sole", id: "1" },
    { slot: "Helmet", raw: "B", name: "Cap", id: "2" },
  ];
  const l: Loadout = {
    control: "1",
    valid: true,
    gear,
    jewels: [],
    special: {},
  };
  const both = gear.map((g) => ({ ...g, raw: g.raw + "+" }));
  expect(oneSwap(l, { ...l, gear: [both[0], gear[1]] })?.next.raw).toBe("A+");
  expect(
    oneSwap(l, { ...l, control: "2", gear: [both[0], gear[1]] }),
  ).toBeUndefined();
  expect(oneSwap(l, { ...l, gear: both })).toBeUndefined();
  expect(oneSwap(l, { ...l, gear: [both[0]] })).toBeUndefined();
});
test("split specialisations and price regular and ascendancy points independently", () => {
  const c = {
    passives: { hashes: [1, 2, 3, 4], specialisations: { set1: [3] } },
  } as unknown as Character;
  const t = { tree: "1_0", nodes: [1, 5] } as Trial;
  const atlas = {
    version: "1_0",
    nodes: [
      { id: 1 },
      { id: 2, asc: "Sample" },
      { id: 3 },
      { id: 4 },
      { id: 5 },
    ],
  } as Atlas;
  const delta = passiveDelta(c, t, { set2: [3] }, atlas);
  expect(delta?.remove.map((n) => n.id)).toEqual([2, 4, 3]);
  expect(delta?.add.map((n) => n.id)).toEqual([5, 3]);
  expect(refundCost(delta, "100", "")).toBeNull();
  expect(refundCost(delta, "100", "500")).toBe(700);
  expect(passiveDelta(c, { ...t, tree: "other" }, {}, atlas)).toBeUndefined();
  expect(
    refundCost(passiveDelta(c, t, {}, { ...atlas, nodes: [] }), "100", "500"),
  ).toBeNull();
});
test("distinct terms can match separate evidence, exclusions win", () => {
  const e = [
    { kind: "Item", label: "Test", text: "Wand with 25% ignite" },
    { kind: "Skill", label: "Arc", text: "Arc" },
  ];
  expect(matchesBrief(e, "arc + ignite", "bleed")).toHaveLength(2);
  expect(matchesBrief(e, "arc + poison", "")).toBeNull();
  expect(matchesBrief(e, "arc", "ignite")).toBeNull();
});
test("patch matches boundaries, curly apostrophes, non-tiered notes and explicit tiers", () => {
  const entries = [
    { label: "Arc", source: "A", kind: "Skill" },
    { label: "Queen's Way", source: "B", kind: "Item" },
    { label: "Ignite II", source: "B", kind: "Support" },
  ];
  expect(
    detect(
      "Arcane\nArc.\nQUEEN’S WAY\nIgnite III\nIgnite\nIgnite II",
      entries,
    ).map((r) => r.number),
  ).toEqual([2, 3, 5, 6]);
});
test("bridge shared nodes before losing connectivity and flag weapon-set paths", () => {
  const atlas = {
    version: "1_0",
    nodes: [
      { id: 1, name: "Root", classes: ["Example"] },
      { id: 2, name: "Old" },
      { id: 3, name: "Shared" },
      { id: 4, name: "New" },
    ],
    edges: [
      [1, 2, 0],
      [2, 3, 0],
      [1, 4, 0],
      [4, 3, 0],
    ],
  } as Atlas;
  const route = routeSteps(atlas, "Example", undefined, [2, 3], [3, 4], false);
  expect(route.output).toEqual(["Take New #4", "Refund Old #2"]);
  expect(route.needed).toEqual([1, 0]);
  expect(
    routeSteps(atlas, "Example", undefined, [2, 3], [3, 4], true).warning,
  ).toMatch(/Weapon-set/);
});
