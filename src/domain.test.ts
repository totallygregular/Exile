import { describe, it, expect } from "vitest";
import {
  account,
  buildInfo,
  parseItem,
  edits,
  compare,
  type Character,
  type Entry,
} from "./domain";
describe("English clipboard", () => {
  it("retains properties and modifier blocks", () => {
    const raw =
      "Item Class: Jewels\r\nRarity: Rare\r\nVoid Knot\r\nSapphire\r\n--------\r\nQuality: +14%\r\nSockets: R G\r\n--------\r\nRequirements:\r\nLevel: 54\r\n--------\r\n+31 to Mana (implicit)\r\n--------\r\nCorrupted";
    expect(parseItem(raw)).toMatchObject({
      name: "Void Knot",
      base: "Sapphire",
      category: "Jewels",
      properties: { Quality: "+14%", Sockets: "R G", Level: "54" },
      modifiers: ["+31 to Mana (implicit)"],
      corrupted: true,
    });
    expect(parseItem("broken")).toBeNull();
    expect(
      parseItem(
        "Item Class: Support Gems\nRarity: Gem\nFrost Bite\n--------\nSupport",
      ),
    ).toMatchObject({ rarity: "Gem", name: "Frost Bite" });
  });
  it("rejects negative currency and unassigned reservations", () => {
    expect(
      edits.currency.safeParse({
        name: "Orb",
        league: "A",
        amount: -2,
        reason: "sale",
      }).success,
    ).toBe(false);
    expect(
      edits.item.safeParse({
        raw: "Rarity: Magic\nGem",
        league: "A",
        state: "Reserved",
        target: "",
        location: "",
      }).success,
    ).toBe(false);
  });
});
it("uses revision order across clocks", () => {
  const events = [2, 1].map((version) => ({
    kind: "currency",
    subject: "X",
    version,
    at: new Date(1000 / version).toISOString(),
    data: { league: "A" },
  }));
  expect(account(events as Entry[]).balances[0].version).toBe(2);
});
it("detects changes in identical named items", () => {
  const c = {
    level: 2,
    equipment: [{ name: "Glove", inventoryId: "Gloves" }],
    skills: [],
    jewels: [],
    passives: { hashes: [] },
  } as unknown as Character;
  expect(
    compare(c, { ...c, equipment: [{ ...c.equipment[0], ilvl: 45 }] }),
  ).toEqual(["Gloves · Glove changed"]);
});
it("handles build guides and rejects unrelated data", () => {
  expect(
    buildInfo(
      "guide.build",
      '{"name":"Arc","skills":[],"inventory_slots":[],"passives":[]}',
    ).title,
  ).toBe("Arc");
  expect(() => buildInfo("broken.build", "{}")).toThrow();
});
