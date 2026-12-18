import { test, expect } from "vitest";
import { acts, steps, changeSteps, countSteps } from "./campaign";
import { readGuide, guideAt } from "./levelling";
import type { Plan, Character } from "./domain";

test("route keys are stable, rewards are labelled, and there are 12 distinct point pairs", () => {
  expect(acts.map((a) => a.number)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
  expect(steps.filter((s) => s.kind !== "story").every((s) => s.reward)).toBe(
    true,
  );
  expect(
    acts.map(
      (a) => a.steps.filter((s) => s.reward === "+2 weapon set points").length,
    ),
  ).toEqual([2, 2, 2, 2, 2, 2]);
  expect(
    steps
      .filter((s) => s.reward.endsWith(" Spirit"))
      .reduce((n, s) => n + parseInt(s.reward), 0),
  ).toBe(100);
});
test("catch up preserves other acts and leaves permanent checks open", () => {
  const rows = acts[0].steps;
  const before = ["1-mud", "2-relics", "future-id"];
  const after = changeSteps(
    before,
    rows.filter((s) => s.kind === "story").map((s) => s.id),
    true,
  );
  const counts = countSteps(rows, new Set(after));
  expect(counts.total - counts.completed).toBe(counts.bonuses);
  expect(after).not.toContain("1-beira");
  expect(after).toEqual(expect.arrayContaining(before));
  expect(changeSteps(after, ["1-beach"], false)).not.toContain("1-beach");
  expect(before).toHaveLength(3);
  const nonOptional = new Set(
    rows.filter((s) => s.kind !== "optional").map((s) => s.id),
  );
  expect(countSteps(rows, nonOptional).total).toBe(nonOptional.size);
});
test("level, equipped names, sockets and actual allocated hashes drive guide hints", () => {
  const plan = {
    guide: "Level 1 · Start\nA\n\nLevel 20 · Upgrade\nB",
    interactions: "",
    research: "1 · Speed · From start · #41\n2 · Armour · From 1 · #33",
    attachment: JSON.stringify({
      skills: [
        {
          id: "SkillGemArc",
          level_interval: [10, 19],
          support_skills: [{ id: "SupportGemArcaneSurge" }],
        },
      ],
      inventory_slots: [{ inventory_id: "Boots1", unique_name: "Fleet" }],
      passives: [{ id: "p" }, { id: "q" }],
    }),
  } as Plan;
  const c = {
    level: 19,
    passives: { hashes: [33, 78] },
    equipment: [{ name: "Fleet" }],
    skills: [
      { typeLine: "Arc", socketedItems: [{ typeLine: "Arcane Surge" }] },
    ],
  } as Character;
  const guide = readGuide(plan)!;
  const a = guideAt(plan, guide, c);
  expect(a.skills[0].supports[0].equipped).toBe(true);
  expect(a.gear[0].equipped).toBe(true);
  expect(a.current?.title).toBe("Start");
  expect(a.next?.text).toBe("B");
  expect(a.passives.map((p) => p.owned)).toEqual([false, true]);
  expect(guideAt(plan, guide, { ...c, level: 20 }).skills).toEqual([]);
  for (const attachment of ["{", "XARCH1:abc", "<script>", "{}"])
    expect(readGuide({ ...plan, attachment })).toBeUndefined();
});
