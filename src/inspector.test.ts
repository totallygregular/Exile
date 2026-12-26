import { readFileSync } from "node:fs";
import {
  changesFor,
  trackedCharacter,
  toggled,
  canToggle,
} from "./passive-progress";
import { expect, test } from "vitest";
import { artwork, layout, sockets } from "./loadout";
import { fit, hit, matches, treeFor, zoomAt, type Atlas } from "./tree-model";
import type { Snap } from "./domain";

test("only static PoE image links can load", () => {
  const ok = "https://web.poecdn.com/gen/image/skills/Spark.png";
  expect(artwork(ok)).toBe(ok);
  for (const bad of [
    "javascript:alert(0)",
    ok + "?x=y",
    ok.replace("https:", "http:"),
    ok.replace(".com/", ".com.invalid/"),
    ok.replace("skills", ".."),
    ok.replace("Spark", "BlankGem"),
  ])
    expect(artwork(bad)).toBeUndefined();
});
test("preserve empty sockets, granted skills and undeclared support positions", () => {
  const grant = { typeLine: "Granted", frameType: 4, gemSkill: "SomeSkill" };
  const gem = { typeLine: "Support", socket: 1 };
  expect(
    sockets({ sockets: [{}, {}, {}], socketedItems: [grant, gem] }),
  ).toEqual([undefined, gem, undefined]);
  expect(sockets({ socketedItems: [gem] })).toEqual([undefined, gem]);
  const rune = { typeLine: "Rune" };
  expect(sockets({ sockets: [{}], socketedItems: [grant, rune] })).toEqual([
    rune,
  ]);
  expect(sockets({ socketedItems: [{ socket: 1000000 }] })).toHaveLength(1);
  expect(sockets({ gemSockets: ["G", "G"], socketedItems: [rune] })).toEqual([
    rune,
    undefined,
  ]);
});
test("keep weapon swaps, duplicate slots and jewels outside the main equipment grid", () => {
  const wand = { inventoryId: "Weapon" },
    swap = { inventoryId: "Weapon2" },
    charm = { inventoryId: "Flask", x: 3 },
    jewel = { name: "Sapphire" };
  const { body, extra, flasks } = layout([wand, swap, wand, charm], [jewel]);
  expect(body.get("Weapon")).toBe(wand);
  expect(flasks.get(3)).toBe(charm);
  expect(extra).toEqual([swap, wand, jewel]);
});
const atlas: Atlas = JSON.parse(
  readFileSync("public/passives-1_0.json", "utf8"),
);
const snap: Snap = {
  kind: "snapshot",
  id: "test",
  source: "fixture",
  version: 1,
  subject: "a",
  at: "",
  data: {
    base: "Sorceress",
    ascendancy: "Stormweaver",
    nodes: {},
    raw: {
      character: {
        id: "a",
        name: "Test",
        league: "Test",
        level: 20,
        class: "Sorceress",
        equipment: [],
        skills: [],
        jewels: [],
        passives: {
          hashes: [4, -5],
          specialisations: { set1: [4] },
          skill_overrides: {
            "4": { name: "Custom", stats: ["Test [Element|Lightning]"] },
          },
        },
      },
    },
  },
};
const source = { ...snap.data, passives: snap.data.raw.character.passives };
test("shipped tree has unique nodes, finite positions and intact links", () => {
  const ids = new Set(atlas.nodes.map((n) => n.id));
  expect(atlas.version).toBe("1_0");
  expect(ids.size).toBe(5459);
  expect(
    atlas.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)),
  ).toBe(true);
  expect(atlas.edges.length).toBeGreaterThan(5000);
  expect(
    atlas.edges.every(
      ([a, b, r]) => ids.has(a) && ids.has(b) && a !== b && Number.isFinite(r),
    ),
  ).toBe(true);
});
test("merge imported overrides and sets, keep unknown IDs and distinguish guide targets", () => {
  const t = treeFor(atlas, source, [
    { point: 1, name: "A", hash: 4 },
    { point: 2, name: "B", hash: 11578 },
  ]);
  expect(t.owned).toHaveLength(1);
  expect(t.missing).toEqual([-5]);
  expect(t.owned[0]).toMatchObject({
    name: "Custom",
    stats: ["Test Lightning"],
    sets: ["set1"],
  });
  expect(t.path.some((n) => n.start && n.classes?.includes("Sorceress"))).toBe(
    true,
  );
  expect(t.asc.some((n) => n.start && n.name === "Stormweaver")).toBe(true);
  expect(t.next?.id).toBe(11578);
  expect(t.next?.allocated).toBe(false);
  expect(
    treeFor(atlas, source, [
      { point: 1, name: "Unknown" },
      { point: 2, name: "B", hash: 11578 },
    ]).next,
  ).toBeUndefined();
  expect(matches(t.nodes, "#11578")[0]).toBe(t.next);
  expect(matches(t.nodes, "test lightning")[0]).toBe(t.owned[0]);
  const node = t.owned[0];
  expect(hit(t, fit([node], 520, 320), { x: 0, y: 0 })).toBe(node);
});
test("zoom keeps the cursor on the same world point even at limits", () => {
  const initial = fit(atlas.nodes, 460, 480);
  const p = { x: -15, y: 80 };
  for (const r of [0.001, 1.5, 500]) {
    const after = zoomAt(initial, p, r);
    for (const axis of ["x", "y"] as const)
      expect(after[axis] + p[axis] / after.zoom).toBeCloseTo(
        initial[axis] + p[axis] / initial.zoom,
        6,
      );
  }
});
test("manual clicks are scoped to one snapshot and preserve imported weapon sets", () => {
  const note = {
    ...snap,
    kind: "note" as const,
    subject: snap.data.raw.character.id,
    data: {
      goals: [],
      notes: "",
      passiveTracker: { snapshot: snap.id, toggled: [4, 11578] },
    },
  };
  const original = structuredClone(snap);
  expect(changesFor({ ...snap, id: "new" }, note)).toEqual([]);
  expect(changesFor(snap, { ...note, subject: "other" })).toEqual([]);
  const diff = changesFor(snap, note);
  const result = trackedCharacter(snap, diff);
  expect(result.passives.hashes).toEqual([-5, 11578]);
  expect(result.passives.specialisations).toEqual({ set1: [] });
  const restored = trackedCharacter(snap, toggled(toggled(diff, 4), 11578));
  expect(restored.passives).toEqual(original.data.raw.character.passives);
  expect(snap).toEqual(original);
  const tree = treeFor(atlas, source, []);
  for (const n of tree.nodes.filter(
    (n) => n.kind === "start" || n.kind === "motif" || n.kind === "ascendancy",
  ))
    expect(canToggle(n)).toBe(false);
});
