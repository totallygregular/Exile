import type { FieldRun } from "./domain";
import type { Trial } from "./architect";
import { normal } from "./stash-model";

// Name hints are deliberately inspectable and correctable when logging a run.
const cues = [
  [
    "Movement",
    /\b(dash|blink|leap|charge|flicker|vault|shattering palm|whirling blades|shield charge)\b/i,
  ],
  [
    "Damage over time",
    /\b(ignite|ignition|poison|bleed|bleeding|decay|contagion|essence drain|damage over time)\b/i,
  ],
  ["Channelling", /\b(channel|channelling|flameblast|incinerate)\b/i],
  ["Triggers", /\b(cast on|cast when|trigger|cast while)\b/i],
  [
    "Chain clear",
    /\b(chain|chaining|arc|fork|herald|proliferation|explosive)\b/i,
  ],
  ["Minions", /\b(minion|skeletal|spectre|zombie|skeleton|summon)\b/i],
  ["Critical", /\b(crit|critical)\b/i],
  ["Freeze", /\b(freeze|freezing|frost|glaciation|cold)\b/i],
  ["Chaos", /\b(chaos|wither|despair|contagion)\b/i],
] as const;
export const traitOptions = [
  ...cues.map(([tag]) => tag),
  "1–2 buttons",
  "3+ buttons",
  "Durable",
  "Close range",
  "Ranged",
  "Boss burst",
  "Fast mapping",
];
export function inferTraits(names: string[], buttons?: number | null) {
  return [
    ...cues
      .filter(([, re]) => names.some((n) => re.test(n)))
      .map(([tag]) => String(tag)),
    ...(buttons ? [buttons <= 2 ? "1–2 buttons" : "3+ buttons"] : []),
  ];
}
export const traitsOf = (t: Trial, buttons = t.buttons) =>
  inferTraits([...t.skills.flat(), ...t.gear], buttons);

// Each run supplies one vote per trait. Shrink towards neutral (3/5) with
// two neutral observations to keep one spectacular run from owning the list.
export function profile(runs: FieldRun[]) {
  const votes = new Map<string, number[]>();
  for (const r of runs)
    for (const trait of new Set(r.traits))
      votes.set(trait, [...(votes.get(trait) ?? []), r.enjoyment]);
  return [...votes]
    .map(([trait, ratings]) => {
      const sum = ratings.reduce((s, n) => s + n, 0);
      return {
        trait,
        count: ratings.length,
        mean: sum / ratings.length,
        weight: (sum - 3 * ratings.length) / (ratings.length + 2),
      };
    })
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        b.count - a.count ||
        a.trait.localeCompare(b.trait),
    );
}
export function affinity(dna: ReturnType<typeof profile>, traits: string[]) {
  const matches = dna.filter((d) => traits.includes(d.trait));
  const score = matches.length
    ? Math.round(
        50 + (25 * matches.reduce((s, v) => s + v.weight, 0)) / matches.length,
      )
    : null;
  return { matches, score };
}
function median(values: (number | null)[]) {
  const rows = values
    .filter((n): n is number => n != null)
    .sort((a, b) => a - b);
  return rows.length
    ? (rows[Math.floor(rows.length / 2)] +
        rows[Math.floor((rows.length - 1) / 2)]) /
        2
    : null;
}
export function benchmarks(runs: FieldRun[]) {
  const groups = new Map<string, FieldRun[]>();
  for (const r of runs) {
    const k = JSON.stringify([
      r.league,
      normal(r.course),
      r.setup,
      r.skill,
      r.encounter,
      r.dps,
      r.hit,
      r.snapshot,
    ]);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups].map(([key, rows]) => ({
    key,
    first: rows[0],
    count: rows.length,
    map: median(rows.map((r) => r.mapSeconds)),
    boss: median(rows.map((r) => r.bossSeconds)),
    deaths: rows.reduce((n, r) => n + r.deaths, 0),
    enjoyment: rows.reduce((n, r) => n + r.enjoyment, 0) / rows.length,
  }));
}
