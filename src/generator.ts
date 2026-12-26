import { linkIdeas, eligibleAscendancies, type Link } from "./interactions.ts";
import ammunition from "./ammunition.json" with { type: "json" };
import { rareFor, rareRevision, weaponKind } from "./rare-gear.ts";
import {
  amount,
  keywords,
  priceKey,
  normal,
  plain,
} from "./generator-utils.ts";
import type { Edits } from "./architect";
import type { Part } from "./changes";
import type { Atlas, TreeNode } from "./tree-model";
type Gem = {
  name: string;
  id: string;
  path: string;
  variant: string;
  effect: string;
  kind: string;
  tier: number;
  tags: string;
  description: string;
};
export type Active = Gem & {
  types: string[];
  minions: string[];
  weapons: string[];
  levels: number[];
  req: number[];
  cannotBeSupported?: boolean;
  fromItem?: boolean;
};
export type Support = Gem & {
  require: string[];
  exclude: string[];
  add: string[];
  family: string[];
  ignoreMinionTypes?: boolean;
  isTrigger?: boolean;
  isLineage?: boolean;
};
export type Unique = {
  name: string;
  base: string;
  kind: string;
  mods: string;
  level: number;
  req?: number[];
  manual?: boolean;
};
export type Catalogue = {
  classes: Record<string, { id: number; asc: Record<string, string> }>;
  gems: (Active | Support)[];
  choices: number[];
  uniques: Unique[];
  revision: string;
};
export type Brief = {
  base: string;
  asc: string;
  level: number;
  points: number;
  ascPoints: number;
  links: number;
  main: string;
  include: string;
  exclude: string;
  focus: "Balanced" | "Damage" | "Defence" | "Speed";
  loadout: "Kit" | "Core" | "Reuse" | "Rare" | "Rare+";
  secondary?: string;
  anchor?: string;
  carry: Part[];
};
export const wearable = [
  "Helmet",
  "Body Armour",
  "Gloves",
  "Boots",
  "Belt",
  "Amulet",
  "Ring 1",
  "Ring 2",
];
export const encounters = {
  None: "Normal enemy",
  Boss: "Standard boss",
  Pinnacle: "Pinnacle boss",
};
export type Enemy = keyof typeof encounters;
export const isSupport = (g: Active | Support): g is Support => "family" in g;
const shots: Record<
  string,
  { fire: string; types: string[]; slot?: number } | undefined
> = ammunition;
// Keep the load gem in the XML. Its displayed attack handles projectile supports.
function firingTypes(g: Active): Active {
  const shot = shots[g.effect];
  return shot ? { ...g, types: [...new Set([...g.types, ...shot.types])] } : g;
}
export function mainSkills(catalogue: Catalogue, level: number) {
  return catalogue.gems
    .filter(
      (g): g is Active =>
        !isSupport(g) &&
        !g.fromItem &&
        !g.cannotBeSupported &&
        g.tier > 0 &&
        g.tier <= g.levels.length &&
        g.levels[g.tier - 1] <= level &&
        ["Attack", "Spell"].includes(g.kind) &&
        (g.types.includes("Hit") || shots[g.effect]?.slot === 2) &&
        !g.types.some((x) =>
          ["Triggered", "Persistent", "HasReservation", "UsedByProxy"].includes(
            x,
          ),
        ),
    )
    .map(firingTypes)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// PoB2's skill-type lists are postfix expressions with an implicit OR
// across the values left on the stack. Malformed expressions fail closed.
export function matchesTypes(expression: string[], types: Set<string>) {
  const stack: boolean[] = [];
  for (const t of expression) {
    if (t === "NOT") {
      if (!stack.length) return null;
      stack.push(!stack.pop());
    } else if (t === "AND" || t === "OR") {
      if (stack.length < 2) return null;
      const b = stack.pop()!,
        a = stack.pop()!;
      stack.push(t === "AND" ? a && b : a || b);
    } else stack.push(types.has(t));
  }
  return stack.some(Boolean);
}
export function compatible(main: Active, chosen: Support[], next: Support) {
  if (
    main.cannotBeSupported ||
    chosen.some((s) => s.family.some((f) => next.family.includes(f)))
  )
    return false;
  const types = new Set(main.types);
  for (const s of chosen) for (const t of s.add) types.add(t);
  function fits(s: Support) {
    return (
      matchesTypes(s.exclude, types) === false &&
      (!s.require.length ||
        matchesTypes(
          s.require,
          s.ignoreMinionTypes ? types : new Set([...types, ...main.minions]),
        ) === true)
    );
  }
  if (!fits(next)) return false;
  if (!next.add.length) return true;
  for (const t of next.add) types.add(t);
  return [...chosen, next].every(fits);
}

const lower = (s: string) => normal(plain(s));
const gemText = (g: Gem) =>
  lower([g.name, g.kind, g.tags, g.description].join(" "));
const gearText = (g: Unique) =>
  lower(
    g.name +
      " " +
      g.base +
      " " +
      g.mods.replace(/^(League|Source|Implicits):.*$/gm, ""),
  );
const words = (s: string) => [
  ...new Set(s.split(/[^a-z]+/).filter((w) => w.length >= 3)),
];
const hits = (s: string, terms: string[]) =>
  terms.filter((w) => s.includes(w)).length;
const mechanics: Record<string, RegExp> = {
  movement:
    /\b(movement|dash|blink|leap|teleport|vault|rush|charge forward|disengage|jump)\b/,
  "damage over time": /damage over time|ignite|bleed|poison|burning|decay/,
  chain: /chain|ricochet/,
};
function describe(g: Active) {
  let text = gemText(g) + " " + lower(g.weapons.join(" "));
  if (g.types.some((t) => t === "Movement" || t === "Travel"))
    text += " movement";
  for (const [name, re] of Object.entries(mechanics))
    if (re.test(text)) text += " " + name;
  return text;
}
const goals = {
  Damage: [
    "damage",
    "penetration",
    "critical",
    "magnitude",
    "as extra",
    "extra damage",
  ],
  Speed: [
    "attack speed",
    "cast speed",
    "movement speed",
    "cooldown recovery",
    "skill speed",
    "faster",
  ],
  Defence: [
    "maximum life",
    "energy shield",
    "evasion",
    "armour",
    "resistance",
    "deflection",
  ],
  Balanced: [
    "damage",
    "maximum life",
    "energy shield",
    "resistance",
    "speed",
    "evasion",
  ],
};
function rating(
  text: string,
  tags: string[],
  required: string[],
  focus: Brief["focus"],
) {
  return (
    70 * hits(text, required) +
    4 * hits(text, tags) +
    3 * hits(text, goals[focus])
  );
}

function linksFor(
  main: Active,
  supports: Support[],
  tags: string[],
  required: string[],
  focus: Brief["focus"],
  count: number,
  step: number,
) {
  const result: Support[] = [];
  const ranked = supports
    .map((g) => {
      const text = gemText(g);
      const conditional =
        /\b(if|while|recently|when|after|upon|unless|chance|until|against|instead|direction|stunning)\b/.test(
          text,
        );
      const direct =
        /^rapid (attacks|casting)|controlled destruction|considered casting|elemental penetration|martial tempo|spell echo|primal armament|heft|brutality|martial mastery|concentrated effect/.test(
          lower(g.name),
        );
      const elemental = main.types.some((t) =>
        ["Fire", "Cold", "Lightning"].includes(t),
      );
      const damageType = main.types.some((t) =>
        ["Fire", "Cold", "Lightning", "Chaos"].includes(t),
      );
      const conflict =
        (text.includes("damage over time") &&
          !/ignite|poison|bleed|damage over time/.test(
            describe(main) + " " + required.join(" "),
          )) ||
        (text.includes("brutality") &&
          (damageType || required.includes("poison"))) ||
        (text.includes("elemental confluence") && !elemental) ||
        (elemental &&
          /cannot deal elemental|deal no elemental|physical damage|brutality/.test(
            text,
          )) ||
        (!elemental && text.includes("elemental penetration")) ||
        (main.kind === "Spell" &&
          /melee hit|attack damage|stun buildup/.test(text));
      const synergy =
        main.types.some(
          (t) =>
            ["Fire", "Cold", "Lightning", "Chaos"].includes(t) &&
            lower(g.name) === lower(t + " Attunement"),
        ) ||
        (main.types.includes("Projectile") &&
          g.name === "Projectile Acceleration");
      const power =
        /more (?:\w+ ){0,3}damage|extra damage|cast faster|attack faster|penetrat|more quickly/.test(
          text,
        );
      return {
        g,
        score:
          rating(text, tags, required, focus) +
          hits(lower(g.name), required) * 100 +
          (direct ? 15 : 0) +
          (power ? 9 : 0) +
          (synergy ? 17 : 0) -
          (conditional ? 13 : 0) -
          (conflict ? 90 : 0) +
          (main.types.includes("CrossbowAmmoSkill") &&
          /reload speed|bolt loaded|ammunition/.test(text)
            ? 7
            : 0) +
          Math.min(5, g.tier) -
          (g.isLineage ? 2 : 0),
      };
    })
    .sort((a, b) => b.score - a.score);
  while (result.length < count) {
    const pool = ranked.filter((r) => compatible(main, result, r.g));
    if (!pool.length) break;
    const offset =
      pool[0].score >= 70 || result.length === 0
        ? 0
        : (step + result.length - 1) % Math.min(5, pool.length);
    result.push(pool[offset].g);
  }
  return result;
}

// Estimate only flat elemental resistance lines for drafting. PoB computes
// the actual results, including caps, negatives and conditional effects.
function resists(mods: string) {
  const totals = [0, 0, 0];
  for (const line of mods.split("\n")) {
    const m = /^\+(?:\((\d+)-(\d+)\)|(\d+))% to (.+?) Resistances?$/i.exec(
      line,
    );
    if (!m || /maximum/i.test(m[4])) continue;
    const value = m[3] ? Number(m[3]) : (Number(m[1]) + Number(m[2])) / 2;
    ["Fire", "Cold", "Lightning"].forEach((e, i) => {
      if (m[4].includes(e) || m[4] === "all Elemental") totals[i] += value;
    });
  }
  return totals;
}
const weaponFamilies: Record<string, string[]> = {
  bow: ["Bow"],
  crossbow: ["Crossbow"],
  wand: ["Wand"],
  staff: ["Staff"],
  quarterstaff: ["Quarterstaff"],
  dagger: ["Dagger"],
  spear: ["Spear"],
  flail: ["Flail"],
  claw: ["Claw"],
  talisman: ["Talisman"],
  shield: ["Targe", "Buckler"],
  buckler: ["Buckler"],
  targe: ["Targe"],
  unarmed: ["None"],
  ...Object.fromEntries(
    ["Sword", "Axe", "Mace"].flatMap((name) => {
      const one = "One Hand " + name,
        two = "Two Hand " + name;
      return [
        [lower(name), [one, two]],
        [lower(one), [one]],
        [lower(two), [two]],
      ];
    }),
  ),
};
export const choicesFor = (g: Active) =>
  g.weapons.length ? g.weapons : g.kind === "Spell" ? ["Staff", "Wand"] : [];
// Only weapon families count here. Descriptions can mention weapons the skill cannot use.
export function weaponFilter(
  b: Pick<Brief, "include" | "exclude" | "asc" | "base">,
) {
  const require: string[][] = [],
    avoid = new Set<string>();
  function parse(text: string, exclude: boolean) {
    const rest: string[] = [];
    for (const raw of keywords(text)
      .flatMap((term) => {
        const parts = term.split(/\s+and\s+/);
        return !exclude &&
          parts.some((p) => p === lower(b.asc) || p === lower(b.base))
          ? parts
          : [term];
      })
      .map(lower)) {
      let term = raw
        .replace(/\b(one|two)[ -]hand(?:ed)? /, "$1 hand ")
        .replace(/\bstaves\b/, "staff")
        .replace(/\b(xbow|x-bow)\b/, "crossbow");
      if (!exclude)
        for (const cls of [lower(b.asc), lower(b.base)].filter(Boolean)) {
          if (term === cls) term = "";
          else if (term.endsWith(" " + cls))
            term = term.slice(0, -cls.length).trim();
          else if (term.startsWith(cls + " "))
            term = term.slice(cls.length).trim();
        }
      const match = Object.keys(weaponFamilies)
        .sort((a, c) => c.length - a.length)
        .find((w) =>
          [w, w + "s", w + "es"].some(
            (v) =>
              term === v || term.endsWith(" " + v) || term.startsWith(v + " "),
          ),
        );
      if (match) {
        const kinds = weaponFamilies[match];
        if (exclude) kinds.forEach((k) => avoid.add(k));
        else require.push(kinds);
        term = term
          .replace(new RegExp("\\b" + match + "(?:es|s)?\\b"), "")
          .trim();
      }
      if (term) rest.push(term);
    }
    return rest;
  }
  const terms = parse(b.include, false),
    banned = parse(b.exclude, true);
  const accepts = (kind: string) =>
    !avoid.has(kind) && require.every((group) => group.includes(kind));
  return {
    terms,
    banned,
    accepts,
    restricted: require.length > 0 || avoid.size > 0,
    required: require.length > 0,
  };
}

function gearFor(
  main: Active,
  pool: Unique[],
  tags: string[],
  required: string[],
  b: Brief,
  step: number,
  link?: Link,
) {
  const ranked = pool
    .map((g) => {
      const text = gearText(g);
      const attr = ["strength", "dexterity", "intelligence"].filter(
        (_, i) => main.req[i] > 0,
      );
      const relevant = hits(text, [...attr, "all attributes"]);
      const burden = (g.req ?? []).reduce(
        (sum, r, i) => sum + (main.req[i] === 0 ? Math.max(0, r - 15) : 0),
        0,
      );
      const harmful =
        /reduced maximum life|use other rings|cannot deal|less maximum life|cannot gain|chaos inoculation/.test(
          text,
        );
      const score =
        rating(text, tags, required, b.focus) +
        hits(lower(g.name), required) * 180 +
        (text.includes(
          "level of all " + (main.kind === "Spell" ? "spell" : "melee"),
        ) && !text.includes("corrupted")
          ? 12
          : 0) -
        (harmful ? 26 : 0) -
        burden * 0.72 +
        7 * relevant +
        (/to all attributes/.test(text) ? 16 : 0) +
        3 * hits(text, ["maximum life", "resistance", "all attributes"]) +
        (text.includes("level of all") ? 5 : 0) -
        (text.includes("cannot deal") ? 20 : 0);
      return { g, score, res: resists(g.mods) };
    })
    .sort((a, b) => b.score - a.score);
  const equipped: Part[] = [];
  function equip(slot: string, item: Unique) {
    equipped.push({
      slot,
      id: "",
      name: item.name,
      raw: ["Rarity: UNIQUE", item.name, item.base, item.mods].join("\n"),
    });
  }
  const weapons = choicesFor(main).filter(weaponFilter(b).accepts);
  const rares = b.loadout === "Rare" || b.loadout === "Rare+";
  const rareWeapon = rares
    ? rareFor("Weapon 1", main, b, step, weapons, 0)
    : undefined;
  const requiredUnique = (u: Unique) =>
    required.some((term) => lower(u.name) === term);
  const shields = ["Targe", "Buckler"];
  const weapon = ranked.filter(
    (r) => weapons.includes(r.g.kind) && !shields.includes(r.g.kind),
  );
  if (link) {
    const chosen = weapon.find((r) => r.g.name === link.item);
    if (!chosen) return [];
    equip("Weapon 1", chosen.g);
  } else if (rareWeapon && !weapon.some((r) => requiredUnique(r.g)))
    equipped.push(rareWeapon);
  else if (weapons.every((k) => shields.includes(k)) && weapons.length) {
    const shield = ranked.find((r) => weapons.includes(r.g.kind));
    if (!shield) return [];
    equip("Weapon 2", shield.g);
  } else if (weapon.length)
    equip(
      "Weapon 1",
      weapon[weapon[0].score >= 70 ? 0 : step % Math.min(3, weapon.length)].g,
    );
  else if (!weapons.includes("None")) return [];
  const armour = ranked.filter(
    (r) => wearable.includes(r.g.kind) || r.g.kind === "Ring",
  );
  if (b.loadout === "Reuse") {
    for (const g of b.carry) if (wearable.includes(g.slot)) equipped.push(g);
  } else if (b.loadout === "Core") {
    const pick =
      armour[0]?.score >= 70
        ? armour[0]
        : armour[step % Math.min(5, armour.length)];
    if (pick) equip(pick.g.kind === "Ring" ? "Ring 1" : pick.g.kind, pick.g);
  } else {
    const totals = [0, 0, 0];
    for (const slot of wearable) {
      const items = armour.filter(
        ({ g }) =>
          g.kind === slot.replace(/ \d$/, "") &&
          !equipped.some((p) => p.name === g.name) &&
          (slot !== "Ring 2" ||
            (!/use other rings/i.test(g.mods) &&
              !equipped.some(
                (p) => p.slot === "Ring 1" && /use other rings/i.test(p.raw),
              ))),
      );
      if (
        rares &&
        !items.some((r) => requiredUnique(r.g)) &&
        !(
          slot === "Ring 2" &&
          equipped.some(
            (p) => p.slot === "Ring 1" && /use other rings/i.test(p.raw),
          )
        )
      ) {
        const piece = rareFor(
          slot,
          main,
          b,
          step,
          [slot.replace(/ \d$/, "")],
          wearable.indexOf(slot) + 1,
          link?.resource === "Spirit" &&
            !link.source.some((t) =>
              /cannot gain spirit from equipment/i.test(t),
            ) &&
            step % 3 !== 2 &&
            (slot === "Body Armour" || step % 3 === 1),
        );
        if (piece) {
          equipped.push(piece);
          continue;
        }
      }
      const merit = (item: (typeof items)[number]) =>
        item.score +
        (item.g.mods.includes("to all Elemental Resistances") ? 9 : 0) +
        item.res.reduce(
          (s, r, i) => s + Math.min(r, Math.max(0, 140 - totals[i])),
          0,
        ) *
          (b.focus === "Damage" ? 0.36 : 0.7);
      items.sort((a, c) => merit(c) - merit(a));
      if (items.length) {
        equip(slot, items[0].g);
        items[0].res.forEach((v, i) => (totals[i] += v));
      }
    }
  }
  return equipped;
}

type Route = {
  ids: number[];
  notables: string[];
  attrs: number[][];
  evidence: string;
  start: number;
  ascStart?: number;
  spent: number;
  ascend: number;
};
// Each addition is a shortest path from the connected set. Only regular
// travel nodes and notables can be allocated. No speculative keystone jumps.
const mentionsWeapon = Object.entries(weaponFamilies).map(([w, kinds]) => ({
  re: new RegExp("\\b" + w + "s?\\b"),
  kinds,
}));
function scaling(main: Active, text: string, focus: Brief["focus"]) {
  const spell = main.kind === "Spell";
  const elements = ["Fire", "Cold", "Lightning", "Chaos"]
    .filter((e) => main.types.includes(e))
    .map(lower);
  const projectile = main.types.includes("Projectile");
  const melee = main.types.includes("Melee");
  const unsuitable =
    (spell ? /\b(attack|attacks|melee)\b/ : /\b(spells?|cast speed)\b/).test(
      text,
    ) ||
    (!melee && /\bmelee\b/.test(text)) ||
    (!projectile && /\bprojectiles?\b/.test(text)) ||
    (/\b(minion|totem|companion)s?\b/.test(text) &&
      !main.types.includes("Minion")) ||
    mentionsWeapon.some(
      ({ re, kinds }) =>
        re.test(text) && !kinds.some((k) => choicesFor(main).includes(k)),
    );
  if (unsuitable) return -28;
  const offense = (
    spell
      ? ["spell damage", "cast speed", "level of all spell"]
      : ["attack damage", "attack speed", "damage with attacks"]
  ).concat(
    projectile ? ["projectile damage", "projectile skills"] : [],
    melee ? ["melee damage", "melee skills"] : [],
    elements.map((e) => e + " damage"),
    elements.some((e) => e !== "chaos") ? ["elemental damage"] : [],
    !spell ? ["physical damage"] : [],
    ["critical hit chance", "critical damage bonus"],
    choicesFor(main).map((k) => lower(k).replace(/^(one|two) hand /, "")),
  );
  if (
    /damage taken|reduced damage|less damage|increased damage you take/.test(
      text,
    )
  )
    return 0;
  const conditional = /recently|while |against |if |per charge|on kill/.test(
    text,
  );
  return (
    Math.min(2, hits(text, offense)) *
    (focus === "Damage" ? 17 : focus === "Defence" ? 4 : 10) *
    (conditional ? 0.35 : 1)
  );
}
function planner(
  atlas: Atlas,
  data: Catalogue,
  b: Brief,
  banned: string[],
  link?: Link,
) {
  const start = atlas.nodes.find((n) => n.classes?.includes(b.base));
  const ascStart = atlas.nodes.find(
    (n) => n.kind === "ascendancy" && n.asc === b.asc,
  );
  if (!start || (b.asc && !ascStart))
    throw Error("No matching start on this tree.");
  const blocked = new Set(data.choices);
  const graph = new Map<number, number[]>();
  const nodes = new Map<number, { n: TreeNode; name: string; text: string }>();
  for (const n of atlas.nodes) {
    const root = n === start || n === ascStart;
    if (
      !root &&
      (!["small", "notable", "attribute"].includes(n.kind) ||
        blocked.has(n.id) ||
        (n.requires && n.requires !== b.asc) ||
        (n.asc && n.asc !== b.asc))
    )
      continue;
    const version = n.variants?.[b.base] ?? n;
    const text = lower([version.name, ...(version.stats ?? [])].join(" "));
    // Avoid silently reserving more pools on top of the chosen engine.
    if (
      link &&
      n.asc &&
      n.id !== link.node &&
      /reserves? \d+% of (?:maximum )?life/i.test(text)
    )
      continue;
    if (!root && hits(text, banned)) continue;
    graph.set(n.id, []);
    nodes.set(n.id, { n, name: plain(version.name), text });
  }
  for (const [a, c] of atlas.edges) {
    if (
      graph.has(a) &&
      graph.has(c) &&
      nodes.get(a)!.n.asc === nodes.get(c)!.n.asc
    ) {
      graph.get(a)!.push(c);
      graph.get(c)!.push(a);
    }
  }
  return (
    main: Active,
    tags: string[],
    required: string[],
    focus: Brief["focus"],
  ) => {
    const scores = new Map<number, number>();
    for (const [id, { n, text }] of nodes) {
      const value = Math.max(
        0,
        rating(text, tags, required, focus) +
          scaling(main, text, focus) +
          (main.types.includes("TotemsAreBallistae") &&
          /totem limit|totems? deal|totem damage|totem attack speed/.test(text)
            ? 100
            : 0) +
          (link?.resource === "Spirit" && /increased maximum life/.test(text)
            ? 10
            : 0),
      );
      scores.set(
        id,
        id === link?.node
          ? 1e6
          : n.kind === "attribute"
            ? 3
            : value * (n.kind === "notable" ? 2 : 1),
      );
    }
    function connect(root: number, budget: number) {
      const chosen = new Set([root]);
      while (chosen.size <= budget) {
        const remaining = budget + 1 - chosen.size;
        const queue = [...chosen],
          prev = new Map<number, number>();
        let best = 0,
          target: number | undefined;
        let depth = 0,
          end = queue.length;
        for (let i = 0; i < queue.length; i++) {
          if (i === end) {
            depth++;
            end = queue.length;
          }
          if (depth >= Math.min(remaining, 20)) break;
          const at = queue[i];
          for (const id of graph.get(at)!) {
            if (chosen.has(id) || prev.has(id)) continue;
            prev.set(id, at);
            queue.push(id);
            const node = nodes.get(id)!.n;
            if (node.kind !== "notable" && depth > 0) continue;
            const s =
              (scores.get(id)! +
                (node.kind === "notable"
                  ? 6
                  : node.kind === "attribute"
                    ? 4
                    : 0.1)) /
              Math.pow(depth + 1, 0.68);
            if (s > best) {
              best = s;
              target = id;
            }
          }
        }
        if (target === undefined) break;
        const path: number[] = [];
        while (!chosen.has(target)) {
          path.push(target);
          target = prev.get(target)!;
        }
        for (const id of path.reverse()) chosen.add(id);
      }
      return [...chosen].slice(1);
    }
    const regular = connect(start.id, b.points),
      ascend = ascStart ? connect(ascStart.id, b.ascPoints) : [];
    const ids = [...regular, ...ascend];
    const path = ids.map((id) => nodes.get(id)!);
    const attrs: number[][] = [[], [], []];
    for (const { n } of path)
      if (n.kind === "attribute") {
        const priority = main.req.map((r, i) => r / (attrs[i].length + 1));
        attrs[priority.indexOf(Math.max(...priority))].push(n.id);
      }
    return {
      ids,
      start: start.id,
      ascStart: ascStart?.id,
      spent: regular.length,
      ascend: ascend.length,
      notables: path.filter((p) => p.n.kind === "notable").map((p) => p.name),
      attrs,
      evidence: path.map((p) => p.text).join("\n"),
    };
  };
}

export type Candidate = {
  weaponType?: string;
  ascendancy?: string;
  interaction?: Link;
  name: string;
  main: Active;
  secondary?: { gem: Active; level: number; supports: Support[] };
  supports: Support[];
  gear: Part[];
  route: Route;
  gemLevel: number;
  needs: string[];
  focus: Brief["focus"];
  matches: string[];
};
function sweep(
  data: Catalogue,
  atlas: Atlas,
  b: Brief,
  refine: boolean,
  limit: number,
  link?: Link,
  offset = 0,
) {
  const cls = data.classes[b.base];
  if (
    b.loadout.startsWith("Rare") &&
    (b.level !== 85 || data.revision !== rareRevision)
  )
    throw Error("Rare templates use level 85 and the matching catalogue.");
  if (!cls || (b.asc && !cls.asc[b.asc]) || atlas.version !== "1_0")
    throw Error("Choose a supported class and ascendancy.");
  if (
    ![b.level, b.points, b.ascPoints, b.links].every(Number.isInteger) ||
    b.level < 1 ||
    b.level > 100 ||
    b.points < 0 ||
    b.points > b.level + 23 ||
    b.ascPoints < 0 ||
    b.ascPoints > 8 ||
    b.links < 0 ||
    b.links > 5
  )
    throw Error("Review passive points and support sockets.");
  const { terms, banned, accepts, required, restricted } = weaponFilter(b);
  const skills = mainSkills(data, b.level)
    .filter(
      (g) =>
        (!restricted || choicesFor(g).some(accepts)) &&
        (!link || link.skills.includes(g.name)) &&
        (!g.types.includes("TotemsAreBallistae") ||
          (!b.secondary &&
            (link?.ballista ||
              !!b.main ||
              terms.some((t) => /totem|ballista/.test(t))))) &&
        (b.main
          ? g.variant === b.main
          : !/under the Cull threshold|can only be used against|can only be used on/i.test(
              g.description,
            )) &&
        !hits(describe(g), banned) &&
        terms
          .filter((t) =>
            [
              "movement",
              "dash",
              "melee",
              "spell",
              "attack",
              "projectile",
            ].includes(t),
          )
          .every((t) => describe(g).includes(t)),
    )
    .map((g) => ({
      g,
      score:
        (g.types.includes("CrossbowAmmoSkill") ? (required ? 6 : 0) : 0) +
        8 * hits(describe(g), terms) +
        12 * hits(lower(g.name), terms) +
        3 * hits(describe(g), goals[b.focus]) +
        hits(describe(g), ["projectile", "chain", "area", "movement"]),
    }))
    .sort((a, c) => c.score - a.score);
  const allowed = data.gems
    .filter(isSupport)
    .filter(
      (s) =>
        (s.tier > 0 || s.isLineage) &&
        !s.isTrigger &&
        !hits(gemText(s), banned),
    );
  const armour = data.uniques.filter(
    (g) => !g.manual && g.level <= b.level && !hits(gearText(g), banned),
  );
  const route = planner(atlas, data, b, banned, link);
  const candidates: Candidate[] = [];
  const signatures = new Set<string>();
  const options = skills.slice(0, refine ? 8 : 16);
  // Give different ascendancies different first trials in the limited PoB batch.
  if (!terms.length && options.length)
    options.push(...options.splice(0, offset % options.length));

  const secondaries = b.secondary
    ? mainSkills(data, b.level).filter(
        (g) =>
          !g.types.includes("TotemsAreBallistae") &&
          !hits(describe(g), banned) &&
          (b.secondary === "auto"
            ? !g.types.some((t) =>
                [
                  "Channel",
                  "Payoff",
                  "UsedByProxy",
                  "RequiresCorpse",
                  "Triggered",
                  "PerfectTiming",
                  "ReadiedSkill",
                  "RequiresTargetCorpse",
                  "PerformsFinalStrike",
                ].includes(t),
              )
            : g.variant === b.secondary),
      )
    : [];
  const uniqueKind = new Map(armour.map((u) => [u.base, u.kind]));
  const focuses = [
    ...new Set([b.focus, "Damage", "Speed", "Defence"] as const),
  ];
  // Sweep across different mains before spending the remaining trials on refinements.
  for (let step = 0; step < 6 && candidates.length < limit; step++) {
    for (const { g: main } of options) {
      const focus = focuses[step % focuses.length];
      const tags = words(
        lower(
          [
            main.kind,
            main.tags,
            main.types
              .filter((t) =>
                [
                  "Physical",
                  "Fire",
                  "Cold",
                  "Lightning",
                  "Projectile",
                  "Chaos",
                  "Melee",
                ].includes(t),
              )
              .join(" "),
            main.weapons.join(" "),
          ].join(" "),
        ),
      );
      const text = describe(main);
      const need = terms.filter((t) => !text.includes(t));
      const supports = linksFor(
        main,
        allowed,
        tags,
        terms.filter(
          (t) => need.includes(t) || ["poison", "ignite", "bleed"].includes(t),
        ),
        focus,
        b.links,
        step,
      );
      if (supports.length < b.links) continue;
      const gems = [main, ...supports],
        links = gems.map(gemText).join("\n");
      const gear = gearFor(
        main,
        armour,
        tags,
        need.filter((t) => !links.includes(t)),
        { ...b, focus },
        step,
        link,
      );
      if (!gear.length) continue;
      const weapon = gear.find(
        (g) => g.slot === "Weapon 1" || g.slot === "Weapon 2",
      );
      const kind = weapon
        ? (weaponKind(weapon.raw) ?? uniqueKind.get(weapon.raw.split("\n")[2]))
        : "None";
      if (restricted && (!kind || !accepts(kind))) continue;
      const second = secondaries
        .filter(
          (g) =>
            g.kind === main.kind &&
            g.effect !== main.effect &&
            g.name !== main.name &&
            (g.weapons.length === 0 || g.weapons.includes(kind ?? "None")),
        )
        .map((g) => ({
          g,
          score:
            4 * hits(gemText(g), tags) +
            (g.types.includes("Cooldown") !== main.types.includes("Cooldown")
              ? 12
              : 0) +
            (g.types.includes("Cooldown") && main.types.includes("Cooldown")
              ? -20
              : 0) -
            (g.description.match(
              /requires|corpse|only be used|cull threshold|detonat|mark an enemy|must be|can only/i,
            )
              ? 24
              : 0) +
            ([
              "Sand Scour",
              "Arc",
              "Spark",
              "Lightning Arrow",
              "Fireball",
              "Viper Strike",
            ].includes(g.name)
              ? 24
              : 0),
        }))
        .sort((a, b) => b.score - a.score)[0]?.g;
      if (b.secondary && b.secondary !== "auto" && !second) continue;
      const secondary = second
        ? {
            gem: second,
            level: second.levels.findLastIndex((l) => l <= b.level) + 1,
            supports: linksFor(
              second,
              allowed.filter(
                (g) =>
                  !supports.some(
                    (link) =>
                      g.family.some((id) => link.family.includes(id)) ||
                      g.effect === link.effect,
                  ),
              ),
              words(lower(second.tags)),
              [],
              focus,
              Math.min(2, b.links),
              step,
            ),
          }
        : undefined;
      const items = lower(gear.map((g) => g.raw).join("\n"));
      if (hits(items, banned)) continue;
      const path = route(main, [...tags, ...terms], need, focus);
      if (link && !path.ids.includes(link.node)) continue;
      const evidence = [text, links, items, path.evidence].join("\n");
      if (hits(evidence, terms) !== terms.length) continue;
      const signature = JSON.stringify([
        main.effect,
        supports.map((s) => s.effect).sort(),
        gear.map((p) => p.raw),
        secondary?.gem.effect,
        secondary?.supports.map((s) => s.effect),
        path.ids,
      ]);
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      const gemLevel = main.levels.findLastIndex((l) => l <= b.level) + 1;
      candidates.push({
        weaponType: kind,
        ascendancy: b.asc,
        interaction: link,
        name:
          main.name +
          (link ? " · " + link.item : "") +
          " · " +
          focus +
          " " +
          (candidates.length + 1),
        main,
        secondary,
        supports,
        gear,
        gemLevel,
        route: path,
        focus,
        needs: [
          ...gems,
          ...(secondary ? [secondary.gem, ...secondary.supports] : []),
          ...gear,
        ].map(({ name }, i, all) =>
          all.findIndex((g) => g.name === name) === i
            ? name
            : name + " (copy " + (i + 1) + ")",
        ),
        matches: [
          ...(required ? ["Weapon · " + kind] : []),
          ...terms.map(
            (t) =>
              t +
              " · " +
              (text.includes(t)
                ? main.name
                : (supports.find((s) => gemText(s).includes(t))?.name ??
                  gear.find((g) => lower(g.raw).includes(t))?.name ??
                  "passive tree")),
          ),
        ],
      });
      if (candidates.length === limit) break;
    }
    if (!candidates.length && step >= 2) break;
  }
  return candidates;
}
export function namedProfile(data: Catalogue, text: string) {
  const tokens = keywords(text.replace(/\s+and\s+/gi, " + "));
  const matches = (n: string) =>
    tokens.some((t) => {
      const name = lower(n);
      if (t === name) return true;
      if (!t.startsWith(name + " ") && !t.endsWith(" " + name)) return false;
      // Do not treat gem names such as Shadow Assault as a class change.
      return weaponFilter({ base: n, asc: "", include: t, exclude: "" })
        .required;
    });
  for (const [base, cls] of Object.entries(data.classes)) {
    const asc = Object.keys(cls.asc).find(matches);
    if (asc) return { base, asc };
  }
  const base = Object.keys(data.classes).find(matches);
  return base ? { base, asc: "" } : undefined;
}
export function discover(data: Catalogue, atlas: Atlas, b: Brief) {
  return linkIdeas(data, atlas, b, weaponFilter(b), mainSkills(data, b.level));
}

// Interleave a small group of mechanic-led builds with conventional candidates.
// A pinned link is rebuilt from the local catalogue. Never relax it on failure.
export function generateBuilds(
  data: Catalogue,
  atlas: Atlas,
  b: Brief,
  refine = false,
) {
  const limit = refine ? 48 : 12;
  const filter = weaponFilter(b);
  const classes = eligibleAscendancies(data, b, atlas).filter(
    (a) => !hits(lower(a), filter.banned),
  );
  const ideas = discover(data, atlas, b).filter((i) =>
    b.anchor
      ? i.id === b.anchor
      : filter.required || filter.terms.includes(lower(i.item)),
  );
  const groups: Candidate[][] = [];
  for (const idea of ideas.slice(0, 3)) {
    const group = sweep(
      data,
      atlas,
      { ...b, asc: idea.asc },
      refine,
      b.anchor ? limit : refine ? 6 : 2,
      idea,
    );
    if (group.length) groups.push(group);
  }
  if (!b.anchor)
    for (const [index, asc] of classes.entries()) {
      groups.push(
        sweep(
          data,
          atlas,
          { ...b, asc },
          refine,
          Math.ceil(limit / classes.length),
          undefined,
          index,
        ),
      );
    }
  const result: Candidate[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < limit && result.length < limit; i++) {
    for (const group of groups) {
      const c = group[i];
      if (!c) continue;
      const key = JSON.stringify([
        c.ascendancy,
        c.main.effect,
        c.supports.map((s) => s.effect).sort(),
        c.route.ids,
        c.gear.map((g) => g.raw),
        c.secondary,
      ]);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!b.asc && b.ascPoints) c.name += " · " + c.ascendancy;
      result.push(c);
      if (result.length === limit) break;
    }
  }
  return result;
}
export function priceOf(
  c: Candidate,
  prices: Edits,
  unit: string,
  budget: string,
) {
  const costs = c.needs.map((n) => amount(prices[priceKey(unit, n)]));
  const total = costs.includes(null)
    ? null
    : costs.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const max = amount(budget);
  return {
    total,
    eligible: budget === "" || (max !== null && total !== null && total <= max),
  };
}
function escape(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export function buildXml(
  data: Catalogue,
  b: Brief,
  c: Candidate,
  enemy: Enemy,
) {
  const cls = data.classes[b.base],
    asc = c.ascendancy ?? b.asc,
    path = c.route;
  const ids = [
    path.start,
    ...(path.ascStart ? [path.ascStart] : []),
    ...path.ids,
  ];
  const gem = (g: Gem, level: number) =>
    '<Gem enabled="true" nameSpec="' +
    escape(g.name) +
    '" gemId="Metadata/Items/' +
    escape(g.path + "/" + g.id) +
    '" variantId="' +
    escape(g.variant) +
    '" skillId="' +
    escape(g.effect) +
    '" level="' +
    level +
    '" quality="0"/>';
  const xml = [
    "<PathOfBuilding2>",
    '<Build targetVersion="0_1" characterLevelAutoMode="false" viewMode="TREE" level="' +
      b.level +
      '" className="' +
      escape(b.base) +
      '" ascendClassName="' +
      escape(asc || "None") +
      '" mainSocketGroup="1"/>',
    '<Tree activeSpec="1"><Spec treeVersion="1_0" nodes="' +
      ids.join(",") +
      '" classInternalId="' +
      cls.id +
      '" ascendancyInternalId="' +
      escape(cls.asc[asc] || "") +
      '">',
    '<Overrides><AttributeOverride strNodes="' +
      path.attrs[0] +
      '" dexNodes="' +
      path.attrs[1] +
      '" intNodes="' +
      path.attrs[2] +
      '"/></Overrides>',
    "</Spec></Tree>",
    '<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="true" mainActiveSkill="' +
      (shots[c.main.effect]?.slot ?? 1) +
      '">',
    gem(c.main, c.gemLevel),
    ...c.supports.map((s) => gem(s, 1)),
    ...(c.secondary
      ? [
          '</Skill><Skill enabled="true" set1="true" mainActiveSkill="1">',
          gem(c.secondary.gem, c.secondary.level),
          ...c.secondary.supports.map((s) => gem(s, 1)),
        ]
      : []),
    "</Skill></SkillSet></Skills>",
    '<Items activeItemSet="1">',
    ...c.gear.map(
      (p, i) => '<Item id="' + (i + 1) + '">' + escape(p.raw) + "</Item>",
    ),
    '<ItemSet id="1" weaponSet="1">',
    ...c.gear.map(
      (p, i) =>
        '<Slot name="' + escape(p.slot) + '" itemId="' + (i + 1) + '"/>',
    ),
    "</ItemSet></Items>",
    '<Config activeConfigSet="1"><ConfigSet id="1"><Input name="enemyIsBoss" string="' +
      enemy +
      '"/></ConfigSet></Config>',
    "</PathOfBuilding2>",
  ].join("\n");
  if (xml.length > 1500000)
    throw Error("This item set exceeds the PoB file limit.");
  return xml;
}
export function generationJob(
  data: Catalogue,
  b: Brief,
  candidates: Candidate[],
  enemies: Enemy[],
) {
  const rows = candidates.flatMap((c) =>
    enemies.map((enemy) => ({
      name: c.name,
      scenario: encounters[enemy],
      buttons: c.secondary ? 2 : 1,
      needs: c.needs,
      xml: buildXml(data, b, c, enemy),
    })),
  );
  const raw = JSON.stringify({
    format: "exile-search/1",
    generatedBy: "architect/1",
    assumptions:
      "Generated from PoB2 " +
      data.revision.slice(0, 10) +
      ". Zero gem quality, default enemy configuration except boss type. Check item rolls, attribute and socket requirements, uptime, passives, resistances and costs before committing. Gear and supports are theoretical. Verify conditional skills in game.",
    rows,
  });
  if (
    !rows.length ||
    rows.length > 128 ||
    new TextEncoder().encode(raw).length > 24000000
  )
    throw Error("Choose a smaller nonempty batch.");
  return raw;
}
