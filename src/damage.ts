import type { SkillPart } from "./architect";

// Treat unrecognised stat sets as alternatives. A conditional hit (e.g. against
// broken armour) must never be added on top of the same hit in another state.
export function mode(part: SkillPart) {
  if (part.kind === "primary") return "main";
  if (part.kind === "trigger") return "trigger";
  if (
    part.kind === "linked" ||
    /^(?:Explosion|Tornado|Shard|Beam|Aftershock|Shockwave|Secondary Projectile|Nova)$/i.test(
      part.label,
    )
  )
    return "secondary";
  return "alternative";
}
export function maxTriggers({ stats: s }: SkillPart) {
  return Math.min(
    ...[
      s.TriggerRate,
      s.TriggerTime > 0 ? 1 / s.TriggerTime : 0,
      s.Cooldown > 0 ? 1 / s.Cooldown : 0,
      s.Speed,
    ].filter((v) => v > 0),
    100,
  );
}
export function maxExtra({ stats: s }: SkillPart) {
  return s.AverageDamage > 0 && s.Speed > 0 && !(s.DpsMultiplier > 1)
    ? Math.max(0, Math.floor(s.ProjectileCount || 1) - 1)
    : 0;
}
export type Assumptions = {
  profile: number;
  extras: number;
  active: number;
  dot: number;
  connections: Record<number, number>;
};
export const baseline: Assumptions = {
  profile: 0,
  extras: 0,
  active: 100,
  dot: 100,
  connections: {},
};
const clip = (n: number, limit = 1) =>
  Number.isFinite(n) ? Math.min(limit, Math.max(0, n)) : 0;
export function scenario(
  parts: SkillPart[],
  rates: { combined: number; sustained?: number },
  a: Assumptions,
) {
  const main =
    parts[a.profile] && mode(parts[a.profile]) === "alternative"
      ? parts[a.profile]
      : parts[0];
  const s = main.stats;
  const hit = s.TotalDPS || 0;
  const combined =
    main === parts[0]
      ? rates.combined
      : s.AverageOnly || s.CombinedDPS == null
        ? hit + (s.TotalDotDPS || 0)
        : s.CombinedDPS;
  const primaryDot = Math.max(0, Math.min(s.TotalDotDPS || 0, combined - hit));
  const other = Math.max(0, combined - hit - primaryDot);
  const extra =
    clip(a.extras, maxExtra(main)) * (s.AverageDamage || 0) * (s.Speed || 0);
  let follow = 0,
    trigger = 0,
    dot = primaryDot;
  for (const [i, p] of parts.entries()) {
    const stat = p.stats;
    const rate = a.connections[i] || 0;
    if (mode(p) === "trigger") {
      const frequency = clip(rate, maxTriggers(p));
      trigger += frequency * (stat.AverageDamage || 0);
    }
    if (mode(p) === "secondary") {
      const share = clip(rate / 100);
      follow += share * (stat.TotalDPS || 0);
      // The same ignite/bleed can appear on several profiles. Count one source.
      dot = Math.max(dot, share * (stat.TotalDotDPS || 0));
    }
  }
  const active = clip(a.active / 100);
  const mana =
    rates.sustained != null && rates.combined > 0
      ? clip(rates.sustained / rates.combined)
      : undefined;
  const components = [
    ["Main hit", hit],
    ["Additional hits", extra],
    ["Secondary hits", follow],
    ["Triggers", trigger],
    ["Damage over time", dot * clip(a.dot / 100)],
    ["Other PoB effects", other],
  ] as const;
  const total = components.reduce((t, [, v]) => t + v, 0);
  const factor = Math.min(active, mana ?? 1);
  return {
    total: factor * total,
    factor,
    mana,
    components: components
      .filter(([, v]) => v > 1e-6)
      .map(([name, v]) => ({ name, damage: v * factor })),
  };
}
