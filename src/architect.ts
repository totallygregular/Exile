import { amount, keywords, priceKey } from "./generator-utils";
import { z } from "zod";
import { pobGemName } from "./gems";
import { inflate, pobDocument, type Character, type Plan } from "./domain";

const name = z.string().trim().min(1).max(350);
const part = z.object({
  kind: z.enum(["primary", "part", "linked", "trigger"]),
  effect: name,
  label: name,
  stats: z.record(z.string().max(64), z.number()),
});
export type SkillPart = z.infer<typeof part>;
const lab = z.object({
  misses: z.array(name).max(8).optional(),
  rates: z
    .object({
      hit: z.number(),
      combined: z.number(),
      sustained: z.number().optional(),
    })
    .optional(),
  round: z.number().int().min(0).max(2),
  parent: name.optional(),
  inherited: z.boolean().optional(),
  score: z.number().positive().optional(),
  report: z.object({
    focus: name,
    league: z.string().max(180),
    unit: name,
    rate: z.number().positive().optional(),
    fetched: z.number().int().positive().optional(),
    state: z.enum(["off", "cached", "fresh", "unavailable", "fallback"]),
    history: z
      .array(
        z.object({
          tested: z.number().int().min(1).max(12),
          winner: name.optional(),
          score: z.number().positive().optional(),
        }),
      )
      .max(3),
  }),
  quote: z.object({
    weapon: name.optional(),
    ascendancy: name.optional(),
    link: z
      .object({
        id: name,
        asc: name,
        passive: name,
        node: z.number().int().positive(),
        item: name,
        kind: name,
        resource: name,
        source: z.array(name).max(12),
        payoff: z.array(name).max(12),
        conditions: z.array(name).max(16),
        rule: name.optional(),
        rules: z.array(name).max(12),
        skills: z.array(name).max(600),
        ballista: z.boolean(),
        note: name.optional(),
      })
      .optional(),
    main: name,
    focus: name,
    total: z.number().nonnegative().optional(),
    lines: z
      .array(
        z.object({
          name,
          source: z.enum(["manual", "market", "allowance", "unknown", "uncut"]),
          match: name.optional(),
          price: z.number().nonnegative().optional(),
        }),
      )
      .max(100),
  }),
  secondary: z.record(z.string().max(64), z.number()).optional(),
});
const schema = z.object({
  engine: name,
  assumptions: z.string().max(6000),
  rows: z
    .array(
      z.object({
        name,
        scenario: name,
        parts: z.array(part).max(8).optional(),
        lab: lab.optional(),
        xml: z.string().min(1).max(1500000).regex(/^\s*</),
        buttons: z.number().int().positive().max(100).nullable(),
        needs: z
          .array(name)
          .max(100)
          .refine((a) => new Set(a).size === a.length),
      }),
    )
    .min(1)
    .max(512),
});
export function readSearch(raw: string) {
  if (!raw.startsWith("XARCH1:") || raw.length > 1500000)
    throw Error("Expected an Architect archive");
  return schema.parse(JSON.parse(inflate(raw.slice(7), 24000000)));
}
export type Trial = z.infer<typeof schema>["rows"][number] & {
  id: string;
  batch: string;
  baseClass: string;
  engine: string;
  assumptions: string;
  source: string;
  main: string;
  skills: string[][];
  gear: string[];
  modifiers?: { name: string; text: string }[];
  nodes: number[];
  ascendancy: string;
  tree: string;
  level: number;
  warnings: string[];
  stats: Record<string, number | undefined>;
  net?: number;
  elemental?: number;
};
export type Source = { key: string; title: string; raw: string; plan?: Plan };
// Inspectors can display a partial export even when it cannot be ranked.
export function pobSections(xml: Document) {
  const b = xml.querySelector(
    "PathOfBuilding2 > Build, PathOfBuilding > Build",
  )!;
  const stats: Trial["stats"] = Object.create(null);
  for (const s of b.querySelectorAll("PlayerStat")) {
    const k = s.getAttribute("stat"),
      v = s.getAttribute("value")?.trim();
    if (k && v && Number.isFinite(Number(v))) stats[k] = Number(v);
  }
  const active = (root: string, set: string, attr: string) => {
    const section = xml.querySelector(root),
      n = section?.getAttribute(attr) || "1";
    const sets = Array.from(section?.querySelectorAll(set) || []);
    return (
      sets.find((s) => s.getAttribute("id") === n) ??
      sets[Number(n) - 1] ??
      section
    );
  };
  const skillset = active("Skills", "SkillSet", "activeSkillSet");
  const groups = Array.from(skillset?.querySelectorAll("Skill") || []);
  const mainGroup = groups[Number(b.getAttribute("mainSocketGroup") || 1) - 1];
  const spec = active("Tree", "Spec", "activeSpec");
  const enemy = active("Config", "ConfigSet", "activeConfigSet")
    ?.querySelector('Input[name="enemyIsBoss"]')
    ?.getAttribute("string");
  const itemSet = active("Items", "ItemSet", "activeItemSet");
  return { b, stats, groups, mainGroup, spec, itemSet, enemy };
}

export function activeSetup(
  xml: Document,
  {
    groups,
    mainGroup,
    spec,
    itemSet,
  }: Pick<
    ReturnType<typeof pobSections>,
    "groups" | "mainGroup" | "spec" | "itemSet"
  >,
) {
  const gems = (group?: Element) =>
    Array.from(group?.querySelectorAll("Gem") || [])
      .filter((g) => g.getAttribute("enabled") !== "false")
      .map(pobGemName)
      .filter(Boolean);
  const firstGem = mainGroup?.querySelector("Gem");
  const main =
    firstGem?.getAttribute("enabled") === "false"
      ? ""
      : gems(mainGroup)[0] || "";
  if (
    !main ||
    mainGroup.getAttribute("enabled") === "false" ||
    mainGroup.getAttribute("removed") === "true"
  )
    throw Error(
      "Select an active main skill and save in PoB2 with positive TotalDPS.",
    );
  const skills = [
    gems(mainGroup),
    ...groups
      .filter(
        (g) =>
          g !== mainGroup &&
          g.getAttribute("enabled") !== "false" &&
          g.getAttribute("removed") !== "true" &&
          g.querySelector("Gem")?.getAttribute("enabled") !== "false",
      )
      .map(gems)
      .filter((g) => g.length),
  ];
  const nodes = (spec?.getAttribute("nodes") || "")
    .split(",")
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);
  const items = new Map(
    Array.from(xml.querySelectorAll("Items > Item")).map((i) => [
      i.getAttribute("id"),
      i.textContent.trim().split(/\r?\n/)[1]?.trim(),
    ]),
  );
  const gear = Array.from(itemSet?.querySelectorAll("Slot") || [])
    .filter((i) => !/(Swap| Set \d+)$/.test(i.getAttribute("name") || ""))
    .map((i) => items.get(i.getAttribute("itemId")) || "")
    .filter(Boolean);
  const rawItems = new Map(
    Array.from(xml.querySelectorAll("Items > Item[id]"), (i) => [
      i.getAttribute("id"),
      i.textContent.trim(),
    ]),
  );
  const modifiers = Array.from(itemSet?.querySelectorAll("Slot") ?? []).flatMap(
    (slot) => {
      if (/(Swap| Set \d+)$/.test(slot.getAttribute("name") || "")) return [];
      const id = slot.getAttribute("itemId"),
        name = items.get(id),
        raw = rawItems.get(id);
      if (!name || !raw) return [];
      return [
        {
          name,
          text: raw
            .split(/\r?\n/)
            .slice(2)
            .filter((s) => !/^Unique ID:/i.test(s))
            .join(" · "),
        },
      ];
    },
  );
  return { main, skills, nodes, gear, modifiers };
}

function readVariant(
  row: z.infer<typeof schema>["rows"][number],
  batch: string,
  index: number,
  source: string,
  engine: string,
  assumptions: string,
): Trial {
  const xml = pobDocument(row.xml);
  if (xml.documentElement.tagName !== "PathOfBuilding2")
    throw Error("Expected PoB2");
  const { b, stats, groups, mainGroup, spec, itemSet, enemy } =
    pobSections(xml);
  if (!stats.TotalDPS || stats.TotalDPS <= 0)
    throw Error("Select a main skill with positive saved DPS");
  const { main, skills, nodes, gear, modifiers } = activeSetup(xml, {
    groups,
    mainGroup,
    spec,
    itemSet,
  });
  const warnings: string[] = [];
  const resist = [stats.FireResist, stats.ColdResist, stats.LightningResist];
  const elemental = resist.every((x): x is number => x !== undefined)
    ? Math.min(...resist)
    : undefined;
  for (const a of ["Dex", "Int", "Str"]) {
    const req = stats["Req" + a];
    if (req && (stats[a] ?? -1) < req) warnings.push(a + " requirement");
  }
  if ((stats.SpiritUnreserved ?? 0) < 0) warnings.push("Spirit shortfall");
  if (
    (stats.ManaUnreserved ?? 0) < 0 ||
    (stats.ManaUnreserved ?? Infinity) < (stats.ManaCost ?? 0)
  )
    warnings.push("Mana shortfall");
  const net =
    stats.ManaRegenRecovery != null && stats.ManaPerSecondCost != null
      ? stats.ManaRegenRecovery - stats.ManaPerSecondCost
      : undefined;
  return {
    ...row,
    id: batch + "-" + index,
    batch,
    baseClass: b.getAttribute("className") || "",
    engine,
    source,
    assumptions,
    stats,
    main,
    skills,
    gear,
    modifiers,
    nodes,
    net,
    elemental,
    warnings,
    tree: spec?.getAttribute("treeVersion") || "Unknown",
    level: Number(b.getAttribute("level")) || 0,
    ascendancy: b.getAttribute("ascendClassName") || "",
    scenario:
      row.scenario ||
      "Saved exports · " + (enemy && enemy !== "None" ? enemy : "normal enemy"),
  };
}

export function library(sources: Source[]) {
  const trials: Trial[] = [],
    errors: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const { key, title, raw, plan } of sources) {
    if (seen.has(raw) || (plan && raw.trim().startsWith("{"))) continue;
    seen.add(raw);
    try {
      if (!raw || raw.length > 1500000) throw Error("Invalid source size");
      const batch = raw.startsWith("XARCH1:")
        ? readSearch(raw)
        : {
            engine: "Saved PoB2 export",
            assumptions:
              "Uses the exported configuration and main skill. Verify comparable gear, enemy and buff settings. Enter a total cost and button count if known.",
            rows: [
              {
                name: title,
                scenario: "",
                buttons: null,
                xml: raw,
                needs: [title],
              },
            ],
          };
      if (trials.length + batch.rows.length > 512)
        throw Error("Too many variants");
      const size = batch.rows.reduce((n, r) => n + r.xml.length, 0);
      if (total + size > 24000000) throw Error("Limit exceeded");
      const variants = batch.rows.map((row, i) =>
        readVariant(row, key, i, title, batch.engine, batch.assumptions),
      );
      total += size;
      trials.push(...variants);
    } catch {
      errors.push(title + (plan ? " (Build Lab)" : ""));
    }
  }
  return { trials, errors };
}

export const goals = {
  Balanced:
    "Weigh damage and physical protection equally, then rotation and cost.",
  Damage: "Maximise main-skill DPS. Break ties with physical max hit.",
  Fortress: "Maximise physical max hit. Break ties with damage.",
  Comfort: "Favour fewer buttons, spare mana and fast casts.",
  Value: "Maximise damage per unit spent. A free setup counts as one unit.",
  Experimental:
    "Explore different tree paths and skill links while retaining damage.",
};
export type Objective = keyof typeof goals;
export const limits = {
  es: "Min. energy shield",
  life: "Min. life",
  hit: "Min. physical hit",
  res: "Min. elemental %",
  chaos: "Min. chaos %",
  buttons: "Max. buttons",
};
export const defaults = {
  es: "",
  life: "",
  hit: "",
  res: "",
  chaos: "",
  buttons: "",
  budget: "",
  sustain: false,
  goal: "Balanced" as Objective,
  concept: "",
  unit: "Divine Orb",
};
export type Filters = typeof defaults;
export type Edits = Record<string, string>;
export type Result = {
  trial: Trial;
  cost: number | null;
  buttons: number | null;
  score: number;
  changes: number;
  blocked: string[];
};
export { amount, keywords, priceKey };
export function search(
  trials: Trial[],
  c: Character,
  filters: Filters,
  prices: Edits,
  actions: Edits,
) {
  const terms = keywords(filters.concept);
  const rejected = new Map<string, number>();
  const owned = new Set(c.passives.hashes);
  const links = new Set(
    c.skills
      .flatMap((g) => [g, ...(g.socketedItems || [])])
      .map((g) => g.typeLine),
  );
  const results: Result[] = trials.map((t) => {
    const names = [...t.skills.flat(), ...t.gear].map((s) => s.toLowerCase());
    const blocked = [...t.warnings],
      s = t.stats;
    if (!t.level) blocked.push("Missing level");
    if (t.level > c.level) blocked.push("Above level");
    if (!terms.every((term) => names.some((n) => n.includes(term))))
      blocked.push("Concept");
    const costs = t.needs.map((n) => amount(prices[priceKey(filters.unit, n)]));
    const cost = costs.includes(null)
      ? null
      : costs.reduce<number>((a, b) => a + (b ?? 0), 0);
    const buttons =
      actions[t.id] != null ? amount(actions[t.id]) || null : t.buttons;
    if (filters.budget !== "" || filters.goal === "Value") {
      if (cost == null) blocked.push("Missing price");
      else if (
        filters.budget !== "" &&
        (amount(filters.budget) == null || cost > Number(filters.budget))
      )
        blocked.push("Over budget");
    }
    const values = {
      es: s.EnergyShield,
      life: s.Life,
      hit: s.PhysicalMaximumHitTaken,
      res: t.elemental,
      chaos: s.ChaosResist,
      buttons,
    };
    for (const k of Object.keys(limits) as (keyof typeof limits)[]) {
      const bound = filters[k],
        v = values[k];
      if (
        bound !== "" &&
        (amount(bound) == null ||
          v == null ||
          (k === "buttons" ? v > Number(bound) : v < Number(bound)))
      )
        blocked.push(limits[k]);
    }
    if (filters.sustain && (t.net == null || t.net < 0))
      blocked.push("Mana sustain");
    if (filters.goal === "Fortress" && s.PhysicalMaximumHitTaken == null)
      blocked.push("Missing maximum hit");
    if (filters.goal === "Comfort" && !buttons) blocked.push("Missing buttons");
    const changes =
      t.nodes.filter((n) => !owned.has(n)).length +
      t.skills.flat().filter((g) => !links.has(g)).length;
    for (const k of blocked) rejected.set(k, (rejected.get(k) || 0) + 1);
    return { trial: t, cost, buttons, score: 0, changes, blocked };
  });
  const viable = results.filter((r) => !r.blocked.length);
  const norm = (f: (r: Result) => number) => {
    const peak = Math.max(0.001, ...viable.map(f));
    return (r: Result) => Math.min(1, Math.max(0, f(r) / peak));
  };
  const attack = norm((r) => r.trial.stats.TotalDPS ?? 0);
  const defence = norm((r) => r.trial.stats.PhysicalMaximumHitTaken ?? 0);
  const ease = norm((r) => (r.buttons ? 1 / r.buttons : 0));
  const speed = norm((r) => r.trial.stats.Speed ?? 0);
  const mana = norm((r) => r.trial.net ?? 0);
  const novelty = norm((r) => r.changes);
  const cheap = norm((r) => (r.cost != null ? 1 / (1 + r.cost) : 0));
  for (const r of viable) {
    const d = attack(r),
      p = defence(r),
      h = ease(r) * 0.55 + speed(r) * 0.2 + mana(r) * 0.25;
    r.score = {
      Balanced: 0.35 * d + 0.35 * p + 0.2 * h + 0.1 * cheap(r),
      Damage: r.trial.stats.TotalDPS!,
      Fortress: r.trial.stats.PhysicalMaximumHitTaken ?? 0,
      Value: r.trial.stats.TotalDPS! / Math.max(1, r.cost ?? 1),
      Comfort: h,
      Experimental: 0.6 * novelty(r) + 0.4 * d,
    }[filters.goal];
  }
  viable.sort(
    (a, b) =>
      b.score - a.score ||
      attack(b) - attack(a) ||
      defence(b) - defence(a) ||
      (a.cost ?? Infinity) - (b.cost ?? Infinity) ||
      a.trial.name.localeCompare(b.trial.name),
  );
  return { viable, results, rejected };
}

export function trialPlan(
  c: Pick<Character, "league" | "name">,
  t: Trial,
  {
    unit,
    budget,
    prices,
    goal,
  }: { unit: string; budget: string; prices: Edits; goal: string },
): Plan {
  return {
    name: (t.main + " · " + t.name).slice(0, 180),
    league: c.league,
    character: c.name,
    stage: "Concept",
    budget: amount(budget) ?? 0,
    unit,
    filename: t.xml.startsWith("<") ? "Architect.xml" : "Architect.txt",
    attachment: t.xml,
    shopping: t.needs.flatMap((n) => {
      const cost = amount(prices[priceKey(unit, n)]);
      return cost == null
        ? []
        : [{ name: n.slice(0, 180), owned: cost === 0, cost, link: "" }];
    }),
    interactions: t.skills.map((g) => g.join(" + ")).join("\n"),
    guide: [
      t.name,
      t.scenario,
      goal +
        " · " +
        (t.stats.TotalDPS ?? 0).toLocaleString("en-US", {
          maximumFractionDigits: 1,
        }) +
        " simulated main-skill DPS",
      "PoB " + t.engine + " · Tree " + t.tree,
      t.assumptions,
    ].join("\n"),
    research: [
      ...(t.lab && t.lab.report.unit === unit
        ? [
            "Simulation estimates · " +
              unit +
              (t.lab.report.fetched
                ? " · " + new Date(t.lab.report.fetched * 1000).toLocaleString()
                : ""),
            ...t.lab.quote.lines
              .filter((line) => line.price != null && line.source !== "manual")
              .map(
                (line) =>
                  line.name +
                  " · " +
                  line.price?.toLocaleString(undefined, {
                    maximumFractionDigits: 5,
                  }) +
                  " (" +
                  line.source +
                  ")",
              ),
          ]
        : []),
      !budget ? "Budget unset. Enter a budget before saving." : "",
      ...t.needs
        .filter(
          (n) =>
            amount(prices[priceKey(unit, n)]) == null &&
            !(
              t.lab &&
              t.lab.report.unit === unit &&
              t.lab.quote.lines.some(
                (line) => line.name === n && line.price != null,
              )
            ),
        )
        .map((n) => "Price needed · " + n),
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
