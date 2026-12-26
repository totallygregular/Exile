import { normal, plain } from "./generator-utils.ts";
import type { Active, Brief, Catalogue, Unique } from "./generator";
import type { Atlas, TreeNode } from "./tree-model";

// Match a produced stat to a modifier that consumes it. Mere mentions of a stat,
// especially costs, penalties and enemy stats, aren't producers.
const signals = [
  {
    name: "Spirit",
    produces: /^\+\d+ to (?:Maximum )?Spirit\b/i,
    scales: /\bper \d+ Spirit\b/i,
  },
  {
    name: "Life cost",
    produces: /^Skills gain a Base Life Cost/i,
    scales: /\bper \d+ Life Cost\b/i,
    note: "Check the final cost in PoB2. Conversion and additional costs can interact, and sustained Life recovery needs testing.",
  },
  {
    name: "Curses",
    produces: /^Curses you inflict have infinite Duration/i,
    scales: /\bper Curse on target/i,
    note: "Apply curses separately. The staff or wand may change their magnitude or limit. No curse count is assumed.",
  },
  {
    name: "Strength",
    produces: /^(?:\d+% increased Strength|\+\d+ to Strength)/i,
    scales: /\bper \d+ Strength\b/i,
  },
  {
    name: "Intelligence",
    produces: /^(?:\d+% increased Intelligence|\+\d+ to Intelligence)/i,
    scales: /\bper \d+ Intelligence\b/i,
  },
  {
    name: "Dexterity",
    produces: /^(?:\d+% increased Dexterity|\+\d+ to Dexterity)/i,
    scales: /\bper \d+ Dexterity\b/i,
  },
  {
    name: "Impale",
    produces: /^Hits with Empowered Attacks Impale/i,
    scales: /\bper Impale on them/i,
    note: "Requires an empowered attack and a kill. The explosion cannot be counted as single-target boss damage.",
  },
];
export type Link = {
  id: string;
  asc: string;
  passive: string;
  node: number;
  item: string;
  kind: string;
  resource: string;
  source: string[];
  payoff: string[];
  conditions: string[];
  skills: string[];
  ballista: boolean;
  rule?: string;
  rules: string[];
  note?: string;
};
type Filter = {
  required: boolean;
  accepts: (k: string) => boolean;
  terms: string[];
  banned: string[];
};
const norm = (s: string) => normal(plain(s));
const has = (text: string, terms: string[]) =>
  terms.some((t) => norm(text).includes(t));

export function eligibleAscendancies(data: Catalogue, b: Brief, atlas: Atlas) {
  if (!Object.hasOwn(data.classes, b.base)) return [];
  const names = Object.keys(data.classes[b.base].asc).filter((a) =>
    atlas.nodes.some((n) => n.kind === "ascendancy" && n.asc === a),
  );
  return b.asc ? names.filter((n) => n === b.asc) : b.ascPoints ? names : [""];
}

// An ascendancy notable must fit in a connected route with the current point cap.
function reachable(
  atlas: Atlas,
  data: Catalogue,
  names: string[],
  budget: number,
  banned: string[],
) {
  const nodes = new Map<number, TreeNode>(),
    distances = new Map<number, number>();
  const blocked = new Set(data.choices);
  for (const n of atlas.nodes) {
    if (
      !n.asc ||
      !names.includes(n.asc) ||
      blocked.has(n.id) ||
      (n.requires && n.requires !== n.asc)
    )
      continue;
    if (n.kind === "ascendancy") distances.set(n.id, 0);
    else if (
      !["small", "notable", "attribute"].includes(n.kind) ||
      has([n.name, ...(n.stats ?? [])].join(" "), banned)
    )
      continue;
    nodes.set(n.id, n);
  }
  const edges = atlas.edges.filter(
    ([a, b]) =>
      nodes.has(a) && nodes.has(b) && nodes.get(a)?.asc === nodes.get(b)?.asc,
  );
  for (let d = 1; d <= Math.min(8, budget); d++) {
    for (const [a, b] of edges) {
      if (distances.get(a) === d - 1 && !distances.has(b)) distances.set(b, d);
      if (distances.get(b) === d - 1 && !distances.has(a)) distances.set(a, d);
    }
  }
  return [...nodes.values()].filter(
    (n) => n.kind === "notable" && distances.has(n.id),
  );
}

export function linkIdeas(
  data: Catalogue,
  atlas: Atlas,
  b: Brief,
  filter: Filter,
  skills: Active[],
) {
  const { required, accepts, banned, terms } = filter;
  if (!b.ascPoints || b.loadout === "Reuse") return [];
  const names = eligibleAscendancies(data, b, atlas).filter(
    (a) => !has(a, banned),
  );
  const weapons = data.uniques.filter(
    (u) =>
      !u.manual &&
      u.level <= b.level &&
      accepts(u.kind) &&
      (required ||
        terms.includes(norm(u.name)) ||
        !!b.main ||
        !b.include.trim()) &&
      !has([u.name, u.base, u.mods].join(" "), banned) &&
      /\bper\b/i.test(u.mods),
  );
  if (!weapons.length) return [];
  const options = skills.filter(
    (g) =>
      (!b.main || g.variant === b.main) &&
      !has([g.name, g.tags, g.description, g.kind].join(" "), banned),
  );
  const ideas: Link[] = [];
  const reachableNodes = reachable(atlas, data, names, b.ascPoints, banned);
  for (const item of weapons) {
    const lines = item.mods.split("\n").map(plain);
    const compatible = options.filter((g) => canUse(g, item));
    if (!compatible.length) continue;
    const rule = atlas.nodes.find(
      (n) => n.kind === "keystone" && lines.includes(n.name),
    );
    if (rule && has([rule.name, ...(rule.stats ?? [])].join(" "), banned))
      continue;
    for (const signal of signals) {
      const payoff = lines.filter(
        (l) => signal.scales.test(l) && /damage|speed|area of effect/i.test(l),
      );
      if (!payoff.length) continue;
      const ballistas = compatible.filter((g) =>
        g.types.includes("TotemsAreBallistae"),
      );
      const ballista = !!(
        ballistas.length &&
        !b.secondary &&
        lines.some((l) => /placing a Ballista Totem/i.test(l))
      );
      const choices = ballista
        ? ballistas
        : compatible.filter((g) => !g.types.includes("SummonsTotem"));
      if (!choices.length) continue;
      for (const n of reachableNodes) {
        const source = n.stats?.map(plain) ?? [];
        if (!source.some((l) => signal.produces.test(l))) continue;
        const signature = norm(
          [
            n.name,
            ...source,
            item.name,
            item.base,
            item.mods,
            rule?.name,
            ...(rule?.stats ?? []),
          ].join(" "),
        );
        const selected = choices.filter((g) =>
          terms.every(
            (t) =>
              signature.includes(t) ||
              norm([g.name, g.tags, g.description, g.kind].join(" ")).includes(
                t,
              ),
          ),
        );
        if (!selected.length) continue;
        const conditions = lines.filter((l) =>
          /Reservation Efficiency|placing a Ballista|Magnitudes of Curses|ignore Curse limit|Mana Costs Converted|^\+.*to Spirit$/.test(
            l,
          ),
        );
        ideas.push({
          id: n.id + "|" + item.name,
          asc: n.asc!,
          passive: n.name,
          node: n.id,
          item: item.name,
          kind: item.kind,
          resource: signal.name,
          source,
          payoff,
          conditions,
          rule: rule?.name,
          rules: rule?.stats ?? [],
          ballista,
          skills: selected.map((g) => g.name),
          note: signal.note,
        });
      }
    }
  }
  return ideas.sort(
    (a, b) =>
      Number(b.ballista) - Number(a.ballista) || a.item.localeCompare(b.item),
  );
}
function canUse(g: Active, u: Unique) {
  return (
    g.weapons.length ? g.weapons : g.kind === "Spell" ? ["Staff", "Wand"] : []
  ).includes(u.kind);
}

// A generated group starts with one Ballista enabled. Restore only its own
// reservation so that other reserved Spirit stays unavailable.
export function deployment(s: Record<string, number>) {
  const {
    ActiveTotemLimit: limit,
    PlacementSpirit: cost,
    SpiritUnreserved: free,
    Spirit: total,
  } = s;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    !Number.isFinite(cost) ||
    cost <= 0 ||
    !Number.isFinite(free) ||
    !Number.isFinite(total)
  )
    return;
  const available = Math.max(0, Math.min(total, free + cost));
  const count = Math.min(limit, Math.floor(available / cost));
  return {
    limit,
    cost,
    available,
    count,
    remaining: available - count * cost,
    shortfall: count < limit ? (count + 1) * cost - available : 0,
  };
}

// Life grants scale before modifiers. The weapon uses total Spirit even when
// part of it has been reserved, unlike the placement budget.
export function spiritScaling(idea: Link, stats: Record<string, number>) {
  const grant = idea.source
    .join(" ")
    .match(/\+(\d+) to Maximum Spirit per (\d+) Maximum Life/i);
  const threshold = Number(
    idea.payoff.join(" ").match(/per (\d+) Spirit/i)?.[1],
  );
  if (idea.resource !== "Spirit" || !(threshold > 0) || !(stats.Spirit >= 0))
    return;
  return {
    base:
      grant && Number(grant[2]) > 0 && stats.Life > 0
        ? Math.floor(stats.Life / Number(grant[2])) * Number(grant[1])
        : undefined,
    increments: Math.floor(stats.Spirit / threshold),
    next: threshold - (stats.Spirit % threshold),
  };
}
