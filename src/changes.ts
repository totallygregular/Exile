import { amount, pobSections, type Trial, type Result } from "./architect";
import { pobDocument, type Character } from "./domain";
import type { Atlas } from "./tree-model";

export type Part = { slot: string; name: string; raw: string; id: string };
export function cleanBuild(raw: string) {
  const doc = pobDocument(raw);
  doc
    .querySelectorAll(
      "Import,Notes,NotesTab,Build > PlayerStat,Build > MinionStat",
    )
    .forEach((node) => node.remove());
  for (const item of doc.querySelectorAll("Items > Item")) {
    for (const node of item.childNodes)
      if ((node.nodeType === 3 || node.nodeType === 4) && node.nodeValue)
        node.nodeValue = node.nodeValue.replace(/^\s*Unique ID:.*$/gim, "");
  }
  return doc;
}
function parts(doc: Document, set: Element | undefined | null) {
  const items = new Map(
    [...doc.querySelectorAll("Items > Item[id]")].map((i) => [
      i.getAttribute("id"),
      i,
    ]),
  );
  return [...(set?.querySelectorAll("Slot") ?? [])].flatMap((el) => {
    const slot = el.getAttribute("name"),
      id = el.getAttribute("itemId"),
      item = items.get(id);
    if (!slot || !id || !item || id === "0") return [];
    const raw = item.textContent.trim().replace(/\r/g, ""),
      name = raw.split("\n")[1]?.trim();
    return name ? [{ slot, id, raw, name }] : [];
  });
}
export function slotKey(s: string) {
  return s
    .replace(/^Weapon 1/, "Weapon")
    .replace(/^Weapon 2/, "Offhand")
    .replace(/^Helmet/, "Helm")
    .replace(/ Swap$/, "2")
    .replace(/ Set 3$/, "3")
    .replaceAll(" ", "")
    .replace(/^Ring1$/, "Ring")
    .toLowerCase();
}
function fingerprint(node: Element) {
  return new XMLSerializer().serializeToString(node).replace(/>\s+</g, "><");
}
// Preserve complete active skills (including levels), trees, all configs and jewel
// rolls. The item pool may contain unrelated spare gear. Compare worn slots only.
const cache = new WeakMap<Trial, ReturnType<typeof readLoadout>>();
export function loadout(trial: Trial) {
  let value = cache.get(trial);
  if (!value) {
    value = readLoadout(trial);
    cache.set(trial, value);
  }
  return value;
}
function readLoadout(trial: Trial) {
  const doc = cleanBuild(trial.xml);
  const { b, itemSet, spec } = pobSections(doc);
  const gear = parts(doc, itemSet);
  const itemMap = new Map(
    [...doc.querySelectorAll("Items > Item[id]")].map((i) => [
      i.getAttribute("id"),
      i,
    ]),
  );
  const jewels = [
    ...(spec?.querySelectorAll("Sockets > Socket") ?? []),
  ].flatMap((s) => {
    const id = s.getAttribute("itemId"),
      item = itemMap.get(id);
    if (!id || id === "0" || !item) return [];
    const raw = item.textContent.trim();
    return [
      {
        slot: "Jewel #" + s.getAttribute("nodeId"),
        id,
        raw,
        name: raw.split("\n")[1]?.trim() || "Jewel",
      },
    ];
  });
  const sets = Array.from(spec?.children ?? []).filter((n) =>
    /^WeaponSet\d+$/.test(n.tagName),
  );
  const special = Object.fromEntries(
    sets.map((el) => [
      el.tagName.replace("WeaponSet", "set"),
      (el.getAttribute("nodes") ?? "")
        .split(",")
        .filter(Boolean)
        .map(Number)
        .filter(Number.isSafeInteger),
    ]),
  );
  const control = JSON.stringify([
    trial.engine,
    trial.assumptions,
    trial.scenario,
    trial.main,
    fingerprint(b),
    ...Array.from(
      doc.querySelectorAll("Skills,Config,Tree,Bandit,Calcs"),
      fingerprint,
    ),
    jewels.map((j) => j.raw),
    itemSet?.getAttribute("useSecondWeaponSet"),
    Array.from(itemSet?.querySelectorAll("Slot") ?? [], (s) => [
      s.getAttribute("name"),
      s.getAttribute("active"),
    ]).sort(),
  ]);
  const valid =
    !!spec &&
    !!itemSet &&
    gear.length > 0 &&
    ![...(itemSet?.querySelectorAll("Slot") ?? [])].some((s) => {
      const id = s.getAttribute("itemId");
      return (
        id &&
        id !== "0" &&
        !gear.some((g) => g.id === id && g.slot === s.getAttribute("name"))
      );
    });
  return { control, gear, jewels, special, valid };
}
export type Loadout = ReturnType<typeof loadout>;
export function oneSwap(a: Loadout, b: Loadout) {
  if (
    !a.valid ||
    !b.valid ||
    a.control !== b.control ||
    a.gear.length !== b.gear.length
  )
    return;
  const changed = b.gear.filter(
    (item) => !a.gear.some((i) => i.slot === item.slot && i.raw === item.raw),
  );
  const next = changed[0],
    prev = a.gear.find((i) => i.slot === next?.slot);
  if (changed.length !== 1 || !prev || / Swap$| Set \d+$/.test(next.slot))
    return;
  return { prev, next };
}

export function upgrades(
  base: Result,
  rows: Result[],
  mode: "damage" | "defence",
) {
  const key = mode === "damage" ? "TotalDPS" : "PhysicalMaximumHitTaken";
  const start = base.trial.stats[key];
  if (start == null) return [];
  const baseline = loadout(base.trial);
  return rows
    .flatMap((r) => {
      if (
        r.trial.id === base.trial.id ||
        r.blocked.length > 0 ||
        r.cost == null
      )
        return [];
      const value = r.trial.stats[key];
      if (value == null || value <= start) return [];
      const diff = oneSwap(baseline, loadout(r.trial));
      if (!diff) return [];
      const gain = value - start;
      return [
        {
          ...diff,
          r,
          gain,
          cost: r.cost,
          efficiency: r.cost === 0 ? Infinity : gain / r.cost,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.efficiency - a.efficiency || b.gain - a.gain || a.cost - b.cost,
    );
}

// Generate controlled experiments from alternative items already in this PoB.
// The browser never executes PoB, copies files from disk or fabricates stats.
export function swapJob(base: Result) {
  const doc = cleanBuild(base.trial.xml),
    { itemSet } = pobSections(doc);
  const original = parts(doc, itemSet);
  const row = (name: string, needs: string[]) => ({
    name: name.slice(0, 350),
    needs,
    scenario: base.trial.scenario,
    buttons: base.buttons,
    xml: new XMLSerializer().serializeToString(doc),
  });
  const rows = [row("Baseline · " + base.trial.name, [])];
  if (rows[0].xml.length > 1500000)
    return { error: "Reduce this export to fit the XML size limit." };
  const seen = new Set<string>();
  let size = new TextEncoder().encode(JSON.stringify(rows[0])).length;
  for (const s of doc.querySelectorAll("Items > ItemSet")) {
    if (s === itemSet) continue;
    for (const alternative of parts(doc, s)) {
      const prior = original.find((i) => i.slot === alternative.slot);
      const key = JSON.stringify([alternative.slot, alternative.raw]);
      if (
        !prior ||
        prior.raw === alternative.raw ||
        seen.has(key) ||
        / Swap$| Set \d+$/.test(alternative.slot)
      )
        continue;
      const slot = Array.from(itemSet!.querySelectorAll("Slot")).find(
        (i) => i.getAttribute("name") === alternative.slot,
      )!;
      seen.add(key);
      slot.setAttribute("itemId", alternative.id);
      const title = (
        alternative.slot +
        " #" +
        alternative.id +
        " · " +
        alternative.name
      ).slice(0, 350);
      const test = row(title, [title]);
      slot.setAttribute("itemId", prior.id);
      size += new TextEncoder().encode(JSON.stringify(test)).length;
      if (rows.length >= 128 || size > 16000000 || test.xml.length > 1500000)
        return {
          error:
            "Reduce the number or size of equipment sets before generating.",
        };
      rows.push(test);
    }
  }
  return rows.length < 2
    ? {
        error:
          "Save a second item set in the same PoB export with an alternative in at least one occupied slot.",
      }
    : {
        data: JSON.stringify({
          format: "exile-search/1",
          assumptions:
            "Same starting setup. One slot changed per trial. Price each replacement from the baseline. " +
            base.trial.assumptions.slice(0, 5790),
          rows,
        }),
      };
}

const nodeMaps = new WeakMap<Atlas, Map<number, Atlas["nodes"][number]>>();
export function passiveDelta(
  c: Character,
  t: Trial,
  special: Record<string, number[]>,
  atlas?: Atlas | null,
) {
  if (
    (c.metadata?.version && !/^1[._]0(?:[._]|$)/.test(c.metadata.version)) ||
    !atlas ||
    t.tree.replaceAll(".", "_") !== atlas.version ||
    !t.nodes.length ||
    !c.passives.hashes.length
  )
    return;
  let map = nodeMaps.get(atlas);
  if (!map) {
    map = new Map(atlas.nodes.map((n) => [n.id, n]));
    nodeMaps.set(atlas, map);
  }
  const extra = c.passives.specialisations ?? {};
  const alloc = (hashes: number[], sets: Record<string, number[]>) => {
    const keyed = new Map<
      string,
      { id: number; label: string; asc: boolean }
    >();
    const specialised = new Set(Object.values(sets).flat());
    for (const [set, ids] of [
      ["", hashes.filter((n) => !specialised.has(n))],
      ...Object.entries(sets),
    ] as [string, number[]][]) {
      for (const id of ids) {
        const node = map.get(id);
        if (node?.kind === "ascendancy" || node?.kind === "start") continue;
        const label =
          (node?.name ?? "Unknown") + " #" + id + (set ? " · " + set : "");
        keyed.set(set + "-" + id, { id, label, asc: !!node?.asc });
      }
    }
    return keyed;
  };
  const source = alloc(c.passives.hashes, extra),
    target = alloc(t.nodes, special);
  const remove = [...source].filter(([k]) => !target.has(k)).map(([, v]) => v);
  const add = [...target].filter(([k]) => !source.has(k)).map(([, v]) => v);
  return {
    remove,
    add,
    keep: source.size - remove.length,
    asc: remove.filter((x) => x.asc).length,
    unknown: remove.some((x) => !map.has(x.id)),
  };
}
export function refundCost(
  delta: ReturnType<typeof passiveDelta>,
  regular: string,
  asc: string,
) {
  if (!delta || delta.unknown) return null;
  const a = amount(regular),
    b = amount(asc),
    n = delta.remove.length - delta.asc;
  if ((n && a == null) || (delta.asc && b == null)) return null;
  const total = n * (a ?? 0) + delta.asc * (b ?? 0);
  return Number.isSafeInteger(total) ? total : null;
}

// Plan a minimum-refund path. Take peripheral refunds first, keeping every
// remaining allocation reachable. Build a new bridge before cutting an old one.
// Each refund and each addition is used at most once, with separate point pools.
export function routeSteps(
  atlas: Atlas,
  base: string,
  ascendancy: string | undefined,
  hashes: number[],
  target: number[],
  specialised: boolean,
) {
  if (specialised)
    return {
      warning:
        "Weapon-set allocations need a manual connectivity check. Use the ID list below.",
    };
  const start = atlas.nodes
    .filter(
      (n) =>
        n.classes?.includes(base) ||
        (n.kind === "ascendancy" && !!ascendancy && n.asc === ascendancy),
    )
    .map((n) => n.id);
  const current = new Set([...hashes, ...start]),
    goal = new Set([...target, ...start]);
  if (!start.length || current.size + goal.size > 800)
    return { warning: "No supported starting path for this tree." };
  const nodes = new Map(atlas.nodes.map((n) => [n.id, n]));
  const edges = new Map<number, number[]>();
  for (const [a, b] of atlas.edges) {
    if (!(current.has(a) || goal.has(a)) || !(current.has(b) || goal.has(b)))
      continue;
    edges.set(a, [...(edges.get(a) ?? []), b]);
    edges.set(b, [...(edges.get(b) ?? []), a]);
  }
  const connected = (set: Set<number>) => {
    const seen = new Set(start);
    for (const node of seen)
      for (const id of edges.get(node) ?? []) if (set.has(id)) seen.add(id);
    return seen.size === set.size;
  };
  if (!connected(current) || !connected(goal))
    return {
      warning: "The map cannot confirm both paths. Check the IDs in PoB.",
    };
  const output: string[] = [];
  const spare = [0, 0],
    needed = [0, 0];
  const pool = (n: number) => (nodes.get(n)?.asc ? 1 : 0);
  while (true) {
    let removed = false;
    for (const n of current) {
      if (goal.has(n)) continue;
      const next = new Set(current);
      next.delete(n);
      if (!connected(next)) continue;
      spare[pool(n)]++;
      current.delete(n);
      output.push("Refund " + nodes.get(n)?.name + " #" + n);
      removed = true;
      break;
    }
    if (removed) continue;
    const frontier = [...goal].filter(
      (n) => !current.has(n) && edges.get(n)?.some((v) => current.has(v)),
    );
    frontier.sort((a, b) => spare[pool(b)] - spare[pool(a)]);
    if (!frontier.length) break;
    const n = frontier[0],
      p = pool(n);
    if (!spare[p]) needed[p]++;
    else spare[p]--;
    current.add(n);
    output.push("Take " + nodes.get(n)?.name + " #" + n);
  }
  if (current.size !== goal.size || [...goal].some((n) => !current.has(n)))
    return { warning: "Check this transition manually in PoB." };
  return { output, needed };
}
