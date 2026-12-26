import type { Trial } from "./architect";

const horizon = 15;
type Stats = Trial["stats"];
function skill(stats: Stats) {
  const {
    TotalDPS,
    Speed,
    Cooldown = 0,
    ActionRate = Speed,
    ManaCost,
    LifeCost = 0,
  } = stats;
  if (
    !TotalDPS ||
    TotalDPS <= 0 ||
    !Speed ||
    Speed <= 0 ||
    !ActionRate ||
    ActionRate <= 0 ||
    ManaCost == null ||
    ManaCost < 0 ||
    LifeCost > 0
  )
    return;
  return {
    duration: 1 / ActionRate,
    cooldown: Math.max(Cooldown, 1 / Speed),
    cost: ManaCost,
    hit: TotalDPS / Speed,
  };
}

// The cooldown starts when the action starts. Mana is spent then, hits land on completion.
export function rotation(main: Stats, other: Stats, period = 4) {
  const primary = skill(main),
    secondary = skill(other);
  const { ManaUnreserved: pool, ManaRegenRecovery: regen } = main;
  if (
    !primary ||
    !secondary ||
    pool == null ||
    regen == null ||
    regen < 0 ||
    Math.max(primary.cost, secondary.cost) > pool ||
    !(period > 0)
  )
    return;
  const filler = (main.Cooldown ?? 0) > primary.duration + 0.001;
  function run(
    skills: NonNullable<ReturnType<typeof skill>>[],
    capacity: number,
    recovery: number,
  ) {
    const events: { at: number; index: number }[] = [];
    let mana = capacity,
      clock = 0,
      damage = 0,
      waiting = 0;
    const ready = [0, 0],
      counts = [0, 0];
    while (clock < horizon && events.length < 500) {
      const starts = skills.map((s, i) => {
        const missing = s.cost - mana;
        const delay =
          missing <= 1e-7 ? 0 : recovery > 0 ? missing / recovery : Infinity;
        return Math.max(clock + delay, ready[i]);
      });
      const i =
        skills.length === 1 ||
        starts[0] < starts[1] ||
        (filler && starts[0] === starts[1])
          ? 0
          : 1;
      const start = starts[i],
        s = skills[i],
        end = start + s.duration;
      if (end > horizon + 1e-8) break;
      waiting += start - clock;
      mana = Math.min(
        capacity,
        Math.max(
          0,
          Math.min(capacity, mana + (start - clock) * recovery) - s.cost,
        ) +
          s.duration * recovery,
      );
      events.push({ at: start, index: i });
      damage += s.hit;
      counts[i]++;
      ready[i] = start + Math.max(s.cooldown, i === 1 && !filler ? period : 0);
      clock = end;
    }
    if (events.length === 500 || !events.length) return;
    return { events, counts, waiting, dps: damage / horizon };
  }
  const mixed = run([primary, secondary], pool, regen),
    solo = run([primary], pool, regen);
  if (!mixed || !solo || !mixed.counts[1] || !mixed.counts[0]) return;
  return { ...mixed, solo: solo.dps, filler };
}
