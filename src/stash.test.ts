import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseItem } from "./domain";
import {
  catalogue,
  collection,
  family,
  findGraphic,
  graphicUrl,
  locationTab,
  normal,
  pack,
  standard,
  stackLabel,
  trays,
  type Stored,
  type Balance,
  type Graphic,
} from "./stash-model";
const source: Graphic[] = JSON.parse(
  readFileSync("public/stash-index.json", "utf8"),
);
const index = catalogue(source);
function row(
  name: string,
  base: string,
  rarity = "Unique",
  id = "test",
): Stored {
  const raw =
    "Item Class: Amulets\nRarity: " +
    rarity +
    "\n" +
    name +
    "\n" +
    base +
    "\n--------\nLevel: 39";
  return {
    e: {
      id,
      subject: id,
      source: "fixture",
      at: "",
      kind: "item",
      version: 1,
      data: {
        raw,
        league: "Standard",
        location: "Gear · A1",
        state: "Available",
        target: "",
      },
    },
    p: parseItem(raw)!,
  };
}
test("the local index supplies approved artwork, valid sizes and currency slots", () => {
  expect(index.uniques.size).toBeGreaterThan(480);
  expect(
    source.every(
      (g) =>
        !g.path ||
        graphicUrl(g)?.startsWith("https://web.poecdn.com/gen/image/"),
    ),
  ).toBe(true);
  expect(
    source.every(
      (g) => [1, 2, 3, 4].includes(g.w ?? 1) && [1, 2, 3, 4].includes(g.h ?? 1),
    ),
  ).toBe(true);
  expect(new Set(standard).size).toBe(standard.length);
  expect(
    standard.filter((name) => !graphicUrl(index.bases.get(normal(name)))),
  ).toEqual(["Gold"]);
  expect(
    graphicUrl({ name: "bad", category: "", path: "../file.png" }),
  ).toBeUndefined();
});
test("unique name, rare base, magic affixes and unknown items resolve independently", () => {
  expect(
    findGraphic(index, row("Everlasting Gaze", "Azure Amulet").p)?.name,
  ).toBe("The Everlasting Gaze");
  expect(
    findGraphic(index, row("Example", "Gothic Quarterstaff", "Rare").p),
  ).toMatchObject({ w: 2, h: 4 });
  expect(
    findGraphic(
      index,
      row("Example", "Brisk Azure Amulet of Sparks", "Magic").p,
    )?.name,
  ).toBe("Azure Amulet");
  expect(
    findGraphic(index, row("Example", "Unknown Base", "Rare").p),
  ).toBeUndefined();
  expect(family("Quarterstaves")).toBe("Weapons");
  expect(locationTab("Armour · B5")).toBe("Armour");
  expect(locationTab("")).toBe("Unsorted");
});
test("repeated copies retain their IDs and replace just one catalogue slot", () => {
  const copies = [
    row("The Everlasting Gaze", "Azure Amulet"),
    row("Everlasting Gaze", "Azure Amulet", "Unique", "second"),
  ];
  const gallery = collection(index, [
    ...copies,
    row("New unique", "New base"),
    row("Rare", "Boots", "Rare"),
  ]);
  expect(gallery.length).toBe(index.uniques.size + 2);
  expect(gallery.filter((r) => r.record)).toHaveLength(3);
  expect(
    gallery
      .filter((r) => r.graphic?.name === "The Everlasting Gaze")
      .map((r) => r.record?.e.id),
  ).toEqual(["test", "second"]);
});
test("multiple pages keep each item within bounds without collisions", () => {
  const records = Array.from({ length: 250 }, (_, i) =>
    row(
      "Test",
      ["Gothic Quarterstaff", "Ruby", "Azure Amulet"][i % 3],
      "Rare",
      "item" + i,
    ),
  );
  for (const cols of [8, 12]) {
    const placed = pack(records, index, cols),
      cells = new Set<string>();
    expect(placed.at(-1)!.page).toBeGreaterThan(0);
    expect(placed.map((g) => g.record.e.id)).toEqual(
      records.map((g) => g.e.id),
    );
    for (const g of placed) {
      expect(g.x + g.w - 1).toBeLessThanOrEqual(cols);
      expect(g.y + g.h - 1).toBeLessThanOrEqual(12);
      for (let x = 0; x < g.w; x++)
        for (let y = 0; y < g.h; y++) {
          const k = [g.page, g.x + x, g.y + y].join("/");
          expect(cells.has(k)).toBe(false);
          cells.add(k);
        }
    }
  }
});
test("zero, unrecorded, custom names and league-specific balances stay distinct", () => {
  const entry = (name: string, amount: number, league = "A"): Balance => ({
    kind: "currency",
    source: "fixture",
    at: "",
    id: name,
    subject: name,
    version: 1,
    data: { league, name, amount, reason: "Test" },
  });
  const list = [
    entry("Divine Orb", 0),
    entry("Divine Orb", 43, "B"),
    entry("Custom", 34),
    entry("divine orb", 2),
  ];
  const slots = trays(list, "A").flatMap((g) => g.slots);
  expect(slots.filter((r) => r.balance)).toHaveLength(3);
  expect(slots.find((r) => r.name === "Divine Orb")?.balance?.data.amount).toBe(
    0,
  );
  expect(slots.find((r) => r.name === "Chaos Orb")?.balance).toBeUndefined();
  expect(slots.find((r) => r.name === "Custom")?.balance?.data.amount).toBe(34);
  expect(stackLabel(1048000)).toBe("1.05M");
});
