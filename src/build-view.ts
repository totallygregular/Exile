import { pobSections, readSearch, type Trial } from "./architect";
import { gearName, pobDocument, slot, type Gear, type Plan } from "./domain";
import { guideRoute, readGuide, skillName, type Guide } from "./levelling";
import { graphicUrl, normal, uniqueKey, type Catalogue } from "./stash-model";

export function cost(p: Plan) {
  return p.shopping.reduce((sum, i) => sum + (i.owned ? 0 : i.cost), 0);
}

type Range = [number, number];
export type PlannedItem = Gear & {
  range?: Range;
  socketedItems?: PlannedItem[];
};
type Passive = { hash?: number; name?: string; hint?: string; set?: string };
export type BuildView = {
  source: "Build plan" | "Levelling guide" | "Saved PoB export" | "Architect";
  base?: string;
  ascendancy?: string;
  level?: string;
  main?: string;
  version?: string;
  scenario?: string;
  stats?: Trial["stats"];
  notes?: string;
  equipment: PlannedItem[];
  skills: PlannedItem[];
  passives: Passive[];
  error?: string;
};

// Native guide slots are numbered by set. PoB numbers the two hands instead.
function position(name: string, pob = false) {
  const hand = pob && /^Weapon ([12])( Swap| Set 3)?$/.exec(name);
  if (hand)
    return {
      inventoryId:
        (hand[1] === "1" ? "Weapon" : "Offhand") +
        (hand[2] === " Swap" ? "2" : hand[2] ? "3" : ""),
    };
  const id = name.replaceAll(" ", "").replace(/^Helmet/, "Helm");
  const flask = /^(Flask|Charm)([1-3])$/.exec(id);
  if (flask)
    return {
      inventoryId: "Flask",
      x: Number(flask[2]) + (flask[1] === "Charm" ? 1 : -1),
    };
  return { inventoryId: id.replace(/1$/, "") };
}

function guideBuild(p: Plan, guide: Guide): BuildView {
  const gem = (g: Guide["skills"][number]): PlannedItem => ({
    typeLine: skillName(g.id),
    rarity: "Gem",
    range: g.level_interval,
    secDescrText: g.additional_text,
  });
  return {
    source: "Levelling guide",
    ascendancy: guide.ascendancy,
    notes: guide.description,
    equipment: guide.inventory_slots.map((i) => {
      const pos = position(i.inventory_id);
      return {
        ...pos,
        typeLine: i.unique_name || slot(pos),
        rarity: i.unique_name ? "Unique" : undefined,
        range: i.level_interval,
        secDescrText: i.additional_text,
      };
    }),
    skills: guide.skills.map((g) => ({
      ...gem(g),
      socketedItems: g.support_skills?.map(gem),
    })),
    passives: guideRoute(p, guide).map((r) => ({
      ...r,
      hash: r.hash ?? (/^\d+$/.test(r.name) ? Number(r.name) : undefined),
    })),
  };
}

function pobItem(raw: string): Gear {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim());
  const rarity = lines[0].match(/^Rarity: (\w+)/i)?.[1].toLowerCase();
  if (rarity) lines.shift();
  const title = lines.shift();
  const base =
    (rarity === "rare" || rarity === "unique") &&
    lines[0] &&
    !/^(?:[^:]+:|---)/.test(lines[0])
      ? lines.shift()
      : undefined;
  return {
    name: base ? title : undefined,
    typeLine: base || title,
    rarity: rarity && rarity[0].toUpperCase() + rarity.slice(1),
    secDescrText: lines
      .filter((l) => !/^(?:Unique ID|Base Type Id):/.test(l))
      .join("\n"),
  };
}

function pobGem(g: Element): Gear {
  const level = g.getAttribute("level"),
    quality = g.getAttribute("quality");
  return {
    typeLine:
      g.getAttribute("nameSpec") ||
      g.getAttribute("skillId") ||
      skillName(g.getAttribute("gemId") || ""),
    rarity: "Gem",
    properties: level ? [{ name: "Level", values: [[level, 0]] }] : [],
    secDescrText: quality ? "Quality " + quality + "%" : "",
  };
}
function pobBuild(raw: string): BuildView {
  const doc = pobDocument(raw);
  const { b, stats, groups, mainGroup, spec, itemSet, enemy } =
    pobSections(doc);
  const items = new Map(
    Array.from(
      doc.querySelectorAll("Items > Item[id]"),
      (i) => [i.getAttribute("id"), pobItem(i.textContent)] as const,
    ),
  );
  const equipment: Gear[] = [];
  for (const s of itemSet?.querySelectorAll("Slot") ?? []) {
    const item = items.get(s.getAttribute("itemId"));
    if (item)
      equipment.push({
        ...item,
        ...position(s.getAttribute("name") || "Item", true),
      });
  }
  for (const s of spec?.querySelectorAll("Sockets > Socket") ?? []) {
    const item = items.get(s.getAttribute("itemId"));
    if (item)
      equipment.push({
        ...item,
        inventoryId: "Jewel · #" + s.getAttribute("nodeId"),
      });
  }
  const skills: Gear[] = [];
  let main: string | undefined;
  for (const group of groups) {
    if (
      group.getAttribute("enabled") === "false" ||
      group.getAttribute("removed") === "true"
    )
      continue;
    const [first, ...supports] = group.querySelectorAll("Gem");
    if (!first || first.getAttribute("enabled") === "false") continue;
    const gem = pobGem(first);
    if (!gem.typeLine) continue;
    gem.socketedItems = supports
      .filter((s) => s.getAttribute("enabled") !== "false")
      .map(pobGem);
    if (group === mainGroup) {
      main = gem.typeLine;
      skills.unshift(gem);
    } else skills.push(gem);
  }
  const ids = (el?: Element | null) =>
    (el?.getAttribute("nodes") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s))
      .map(Number);
  const passives = new Map<number, Passive>();
  for (const hash of ids(spec)) passives.set(hash, { hash });
  for (const set of spec?.children ?? []) {
    const n = /^WeaponSet(\d+)$/.exec(set.tagName)?.[1];
    if (n) for (const hash of ids(set)) passives.set(hash, { hash, set: n });
  }
  return {
    source: "Saved PoB export",
    base: b.getAttribute("className") || undefined,
    ascendancy: b.getAttribute("ascendClassName") || undefined,
    level: b.getAttribute("level") || undefined,
    version:
      doc.documentElement.tagName === "PathOfBuilding2"
        ? spec?.getAttribute("treeVersion")?.replaceAll("_", ".")
        : undefined,
    main,
    stats,
    equipment,
    skills,
    passives: [...passives.values()],
    scenario: enemy && enemy !== "None" ? enemy : undefined,
    notes: doc.querySelector("Notes")?.textContent.trim(),
  };
}

export function archiveFor(raw: string) {
  if (!raw.startsWith("XARCH1:")) return;
  try {
    return readSearch(raw);
  } catch {
    return;
  }
}
export function inspectPlan(
  p: Plan,
  variant?: NonNullable<ReturnType<typeof archiveFor>>["rows"][number],
): BuildView {
  const manual: BuildView = {
    source: "Build plan",
    skills: [],
    equipment: [],
    passives: [],
  };
  try {
    if (variant)
      return {
        ...pobBuild(variant.xml),
        source: "Architect",
        scenario: variant.scenario,
      };
    const guide = readGuide(p);
    if (p.attachment && !guide) return pobBuild(p.attachment);
    const build = guide ? guideBuild(p, guide) : manual;
    const names = new Set(build.skills.map((s) => normal(gearName(s))));
    for (const line of p.interactions.split("\n")) {
      const [name, ...links] = line
        .split("→")
        .map((v) => v.trim())
        .filter(Boolean);
      if (!links.length || names.has(normal(name))) continue;
      names.add(normal(name));
      build.skills.push({
        typeLine: name,
        rarity: "Gem",
        secDescrText: "From skill interactions",
        socketedItems: links.map((typeLine) => ({ typeLine, rarity: "Gem" })),
      });
    }
    return build;
  } catch {
    return {
      ...manual,
      error:
        "Could not read this attachment. You can still download it or replace it in Edit plan.",
    };
  }
}

export function atLevel(item: PlannedItem, level: number) {
  const range = item.range;
  return !level || !range || (level >= range[0] && level <= range[1]);
}

// Only use known catalogue art. Never turn free text from a plan into a URL.
export function previewItems(
  items: PlannedItem[],
  level: number,
  index: Catalogue,
): PlannedItem[] {
  return items
    .filter((item) => atLevel(item, level))
    .map((item) => {
      const graphic =
        (item.rarity === "Unique" &&
          index.uniques.get(uniqueKey(gearName(item)))) ||
        index.bases.get(normal(item.typeLine || ""));
      return {
        ...item,
        icon: graphicUrl(graphic),
        socketedItems:
          item.socketedItems && previewItems(item.socketedItems, level, index),
      };
    });
}
