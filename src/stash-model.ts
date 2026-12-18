import { type Entry, parseItem } from "./domain";
import { artwork } from "./loadout";

export type Graphic = {
  name: string;
  category: string;
  base?: string;
  w?: number;
  h?: number;
  path?: string;
};
export type Catalogue = ReturnType<typeof catalogue>;
export type Parsed = NonNullable<ReturnType<typeof parseItem>>;
export type Stored = { e: Entry<"item">; p: Parsed };
export const normal = (s: string) =>
  s.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
export const uniqueKey = (s: string) => normal(s).replace(/^the /, "");
export function catalogue(rows: Graphic[]) {
  const uniques = new Map<string, Graphic>();
  const bases = new Map<string, Graphic>();
  for (const row of rows) {
    if (row.base) uniques.set(uniqueKey(row.name), row);
    else bases.set(normal(row.name), row);
  }
  return { uniques, bases };
}
export const graphicUrl = (g?: Graphic) =>
  g?.path ? artwork("https://web.poecdn.com/gen/image/" + g.path) : undefined;
export function findGraphic(index: Catalogue, p: Parsed) {
  if (p.rarity === "Unique") {
    const exact = index.uniques.get(uniqueKey(p.name));
    if (exact) return exact;
  }
  const base = normal(p.base);
  const exact = index.bases.get(base) ?? index.bases.get(normal(p.name));
  if (exact || p.rarity !== "Magic") return exact;
  // Magic items may have both a prefix and a suffix. Prefer the longest base name.
  const words = base.split(" ").slice(0, 20);
  for (let len = words.length - 1; len > 0; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const g = index.bases.get(words.slice(i, i + len).join(" "));
      if (g && !["Currency", "Gem", "QuestItem"].includes(g.category)) return g;
    }
  }
}
export function family(category: string) {
  const s = category.toLowerCase();
  if (/boots|gloves|helmet|armour|shield|targe|buckler|focus|foci/.test(s))
    return "Armour";
  if (
    /bow|mace|sword|wand|dagger|sceptre|staf|stave|spear|talisman|quiver|axe|flail/.test(
      s,
    )
  )
    return "Weapons";
  if (/ring|amulet|belt/.test(s)) return "Accessories";
  if (/charm|flask/.test(s)) return "Flasks & charms";
  if (/jewel/.test(s)) return "Jewels";
  return "Other";
}
export const families = [
  "All",
  "Weapons",
  "Armour",
  "Accessories",
  "Flasks & charms",
  "Jewels",
  "Other",
];
export type Collectible = {
  name: string;
  base: string;
  category: string;
  graphic?: Graphic;
  record?: Stored;
};
export function collection(index: Catalogue, list: Stored[]) {
  const recorded = new Set<string>();
  const entries: Collectible[] = [];
  for (const record of list) {
    const { p } = record;
    if (p.rarity !== "Unique") continue;
    const g = index.uniques.get(uniqueKey(p.name));
    recorded.add(uniqueKey(p.name));
    entries.push({
      name: p.name,
      base: p.base,
      category: g?.category ?? p.category,
      graphic: g,
      record,
    });
  }
  const references = [...index.uniques].sort(
    ([, a], [, b]) =>
      Number(!!b.path) - Number(!!a.path) || a.name.localeCompare(b.name),
  );
  for (const [key, g] of references) {
    if (!recorded.has(key))
      entries.push({
        name: g.name,
        base: g.base!,
        category: g.category,
        graphic: g,
      });
  }
  return entries;
}
export function locationTab(text: string) {
  return text.split(/\s*·\s*/)[0].trim() || "Unsorted";
}
function dimensions(p: Parsed, graphic?: Graphic) {
  if (graphic) return [graphic.w ?? 1, graphic.h ?? 1];
  const cat = p.category.toLowerCase();
  if (/bow|two hand|stave|staff/.test(cat)) return [2, 4];
  if (/armour|shield|quiver/.test(cat)) return [2, 3];
  if (/boots|helm|glove/.test(cat)) return [2, 2];
  if (/wand|sceptre|sword|mace|dagger/.test(cat)) return [1, 3];
  if (/flask/.test(cat)) return [1, 2];
  return /belt/.test(cat) ? [2, 1] : [1, 1];
}
// First fit in reading order, on separate pages. Never infer in-game positions.
export function pack(rows: Stored[], index: Catalogue, columns: number) {
  const capacity = columns * 12;
  const used = new Uint8Array(capacity);
  let page = 0;
  return rows.map((record) => {
    const graphic = findGraphic(index, record.p);
    const [w, h] = dimensions(record.p, graphic);
    const fits = (i: number) => {
      if ((i % columns) + w > columns || i + (h - 1) * columns + w > capacity)
        return false;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) if (used[i + y * columns + x]) return false;
      return true;
    };
    let i = used.findIndex((cell, j) => !cell && fits(j));
    if (i === -1) {
      page++;
      used.fill(0);
      i = 0;
    }
    for (let y = 0; y < h; y++)
      used.fill(1, i + y * columns, i + y * columns + w);
    return {
      record,
      graphic,
      page,
      w,
      h,
      x: (i % columns) + 1,
      y: Math.floor(i / columns) + 1,
    };
  });
}
const core = [
  "Orb of Transmutation",
  "Orb of Augmentation",
  "Regal Orb",
  "Exalted Orb",
  "Chaos Orb",
  "Jeweller's Orb",
];
export const currencyGroups = [
  {
    title: "Crafting",
    names: ["", "Greater ", "Perfect "].flatMap((t) =>
      core.map((n) => (t || (n === "Jeweller's Orb" ? "Lesser " : "")) + n),
    ),
  },
  {
    title: "Rare currency",
    names: [
      "Orb of Alchemy",
      "Orb of Chance",
      "Vaal Orb",
      "Orb of Annulment",
      "Divine Orb",
      "Mirror of Kalandra",
      "Fracturing Orb",
      "Artificer's Orb",
      "Orb of Extraction",
      "Hinekora's Lock",
      "Architect's Orb",
      "Gold",
    ],
  },
  {
    title: "Quality & shards",
    names: [
      "Blacksmith's Whetstone",
      "Armourer's Scrap",
      "Arcanist's Etcher",
      "Glassblower's Bauble",
      "Gemcutter's Prism",
      "Scroll of Wisdom",
      "Transmutation Shard",
      "Regal Shard",
      "Chance Shard",
      "Artificer's Shard",
    ],
  },
];
export const standard = currencyGroups.flatMap((g) => g.names);
export type Balance = Entry<"currency">;
const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumSignificantDigits: 3,
});
export function stackLabel(amount: number) {
  return amount >= 100000 ? compact.format(amount) : amount.toLocaleString();
}
export function trays(balances: Balance[], league: string) {
  const byName = new Map<string, Balance>();
  const extra: Balance[] = [];
  const known = new Set(standard.map(normal));
  for (const e of balances) {
    if (e.data.league !== league) continue;
    const key = normal(e.data.name);
    if (known.has(key) && !byName.has(key)) byName.set(key, e);
    else extra.push(e);
  }
  const groups = currencyGroups.map(({ title, names }) => ({
    title,
    slots: names.map((name) => ({ name, balance: byName.get(normal(name)) })),
  }));
  if (extra.length)
    groups.push({
      title: "Other currency",
      slots: extra.map((balance) => ({ name: balance.data.name, balance })),
    });
  return groups;
}
