import { rotation } from "./rotation";
import type { Trial } from "./architect";
import type { JobSpec } from "./job-spec";
import { amount, priceKey } from "./generator-utils";
import { encounters, weaponFilter } from "./generator";

function weakest(t: Trial) {
  const values = ["Fire", "Cold", "Lightning"].map(
    (k) => t.stats[k + "MaximumHitTaken"],
  );
  if (values.every((v): v is number => v != null)) return Math.min(...values);
}
function cost(t: Trial, s: JobSpec) {
  if (t.lab)
    return t.lab.report.unit === s.unit ? t.lab.quote.total : undefined;
  const values = t.needs.map((n) => amount(s.prices[priceKey(s.unit, n)]));
  if (values.length && values.every((v): v is number => v !== null))
    return values.reduce((a, b) => a + b, 0);
}
// Accept paired results only when the generated configuration is identical.
const identity = (t: Trial) =>
  JSON.stringify([
    t.baseClass,
    t.ascendancy,
    t.level,
    t.main,
    t.tree,
    t.nodes,
    t.skills,
    t.modifiers,
    t.needs,
    t.engine,
    t.xml.match(/<AttributeOverride[^>]*>/)?.[0],
  ]);
export function comparisons(trials: Trial[], spec: JobSpec, period = 4) {
  const groups = new Map<string, Trial[]>();
  for (const t of trials) {
    const group = groups.get(t.name) ?? [];
    group.push(t);
    groups.set(t.name, group);
  }
  return Array.from(groups, ([name, pair]) => {
    const n = pair.find((t) => t.scenario === encounters.None);
    const b = pair.find((t) => t.scenario === encounters.Pinnacle);
    const sample = b ?? pair[0];
    const flags = new Set(pair.flatMap((t) => t.warnings));
    if (pair.length !== 2 || !n || !b) flags.add("Missing encounter");
    else if (identity(n) !== identity(b)) flags.add("Changed setup");
    if (
      pair.some(
        (t) =>
          t.level !== 85 ||
          t.tree !== "1_0" ||
          t.baseClass !== spec.base ||
          (t.ascendancy === "None" ? "" : t.ascendancy) !==
            (!spec.asc && spec.ascPoints ? t.lab?.quote.ascendancy : spec.asc),
      )
    )
      flags.add("Profile mismatch");
    for (const t of pair) {
      const link = t.lab?.quote.link;
      if (
        (spec.anchor && link?.id !== spec.anchor) ||
        (link &&
          (!t.nodes.includes(link.node) ||
            !t.gear.includes(link.item) ||
            t.ascendancy !== link.asc ||
            !link.skills.includes(t.main)))
      )
        flags.add("Build interaction missing");
    }
    const price = cost(sample, spec);
    if (spec.budget !== "" && (price == null || price > Number(spec.budget)))
      flags.add("Budget not verified");
    const goals = spec.lab?.goals;
    const rates = b?.lab?.rates;
    const caps = ["Fire", "Cold", "Lightning"];
    if (spec.include || spec.exclude) {
      const filter = weaponFilter(spec);
      const kind = sample.lab?.quote.weapon;
      if (filter.restricted && (!kind || !filter.accepts(kind)))
        flags.add(kind ? "Wrong weapon" : "Unverified weapon · rerun brief");
    }
    for (const miss of b?.lab?.misses ?? []) flags.add(miss);
    if (goals) {
      if (goals.dps && (rates?.[goals.basis] ?? -1) < goals.dps)
        flags.add("Boss DPS");
      if (goals.ehp && (b?.stats.TotalEHP ?? -1) < goals.ehp)
        flags.add("Effective HP");
      if (goals.capped)
        for (const k of caps) {
          if (
            (b?.stats[k + "Resist"] ?? -1) < 75 ||
            b?.stats["Missing" + k + "Resist"] !== 0
          )
            flags.add(k + " resistance");
        }
    }
    const rhythm = b?.lab?.secondary
      ? rotation(b.stats, b.lab.secondary, period)
      : undefined;
    return {
      rhythm,
      rotationHit: rhythm?.dps,
      score: b?.lab?.score,
      name,
      flags: [...flags],
      sample,
      normal: n,
      boss: b,
      price,
      normalHit: n?.stats.TotalDPS,
      bossHit: b?.stats.TotalDPS,
      bossCombined:
        rates?.combined ??
        (b?.stats.AverageOnly ? undefined : b?.stats.CombinedDPS),
      sustained: rates?.sustained,
      ehp: b?.stats.TotalEHP,
      physical: b?.stats.PhysicalMaximumHitTaken,
      elemental: b && weakest(b),
      chaos: b?.stats.ChaosMaximumHitTaken,
    };
  });
}
export type Comparison = ReturnType<typeof comparisons>[number];
export const criteria = {
  score: "Optimisation score",
  rotationHit: "15s rotation hit DPS · estimate",
  bossHit: "Pinnacle hit DPS",
  normalHit: "Normal hit DPS",
  bossCombined: "Pinnacle combined DPS",
  sustained: "15s sustained DPS · estimate",
  ehp: "Effective HP",
  physical: "Physical max hit",
  elemental: "Weakest elemental max hit",
  chaos: "Chaos max hit",
  price: "Lowest known cost",
};
export type Metric = keyof typeof criteria;
export function rank(
  rows: Comparison[],
  metric: Metric,
  basis: "hit" | "combined" | "sustained" = "hit",
) {
  return [...rows].sort((a, b) => {
    if (!!a.flags.length !== !!b.flags.length) return a.flags.length ? 1 : -1;
    const x = a[metric],
      y = b[metric];
    if (metric === "score" && x == null && y == null)
      return (
        (b.boss?.lab?.rates?.[basis] ?? -1) -
        (a.boss?.lab?.rates?.[basis] ?? -1)
      );
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return metric === "price" ? x - y : y - x;
  });
}
export function cadence(t: Trial) {
  const {
    Speed: s,
    Cooldown: cd,
    ManaUnreserved: pool,
    ManaCost: cost,
  } = t.stats;
  const interval = s && s > 0 ? Math.max(1 / s, cd ?? 0) : undefined;
  const drain = t.net != null && t.net < 0 ? -t.net : undefined;
  const seconds =
    drain && pool != null && cost != null && cost > 0 && pool >= cost
      ? pool / drain
      : undefined;
  return { interval, seconds };
}
