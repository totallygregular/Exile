import { z } from "zod";
import { amount, priceKey } from "./generator-utils.ts";
import {
  generateBuilds,
  generationJob,
  mainSkills,
  priceOf,
  type Brief,
  type Candidate,
  type Catalogue,
} from "./generator.ts";
import type { Atlas } from "./tree-model";
import type { Edits } from "./architect";

const text = z.string().max(180);
const quote = z
  .string()
  .max(16)
  .refine((v) => amount(v) !== null);
const minimum = z.number().int().min(0).max(1_000_000_000);
const goals = z.strictObject({
  dps: minimum,
  ehp: minimum,
  capped: z.boolean(),
  basis: z.enum(["hit", "combined", "sustained"]),
});
export type Goals = z.infer<typeof goals>;
export const jobSchema = z.strictObject({
  version: z.literal(1),
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  base: text.min(1),
  asc: text,
  main: text,
  include: text,
  exclude: text,
  links: z.number().int().min(0).max(5),
  points: z.number().int().min(0).max(108),
  ascPoints: z.number().int().min(0).max(8),
  focus: z.enum(["Balanced", "Speed", "Defence", "Damage"]),
  loadout: z.enum(["Kit", "Core", "Rare", "Rare+"]),
  secondary: text.optional(),
  anchor: text.optional(),
  lab: z
    .strictObject({
      rounds: z.number().int().min(0).max(2),
      league: text,
      goals: goals.optional(),
      rareAllowance: z.number().int().min(0).max(1000000),
    })
    .optional(),
  unit: text.min(1),
  budget: z.union([z.literal(""), quote]),
  prices: z.record(z.string().max(512), quote),
});
export type JobSpec = z.infer<typeof jobSchema>;
export function makeSpec(
  revision: string,
  b: Brief,
  unit: string,
  budget: string,
  prices: Edits,
  drafts?: Candidate[],
  lab?: JobSpec["lab"],
): JobSpec {
  if (b.level !== 85 || b.loadout === "Reuse")
    throw Error(
      "Select level 85 and generated gear for automatic simulations.",
    );
  if (
    !lab &&
    budget !== "" &&
    !drafts?.some((d) => priceOf(d, prices, unit, budget).eligible)
  )
    throw Error(
      "Generate builds and price at least one within budget, or clear the spend limit.",
    );
  const keys = new Set(
    drafts?.flatMap((d) => d.needs.map((n) => priceKey(unit, n))),
  );
  const estimates = Object.fromEntries(
    Object.entries(prices).filter(
      ([k, v]) => keys.has(k) && amount(v) !== null,
    ),
  );
  const {
    base,
    asc,
    main,
    include,
    exclude,
    points,
    ascPoints,
    links,
    focus,
    loadout,
  } = b;
  const parsed = jobSchema.safeParse({
    version: 1,
    revision,
    base,
    asc,
    main,
    include,
    exclude,
    points,
    ascPoints,
    links,
    focus,
    loadout,
    unit,
    budget,
    prices: estimates,
    lab,
    secondary: b.secondary,
    anchor: b.anchor,
  });
  if (!parsed.success)
    throw Error("Check your brief, whole-number targets, points and prices.");
  return parsed.data;
}

// The Windows runner rebuilds inputs from local data. No XML or gear travels to it.
export function prepare(data: Catalogue, atlas: Atlas, raw: unknown) {
  const s = jobSchema.parse(raw);
  if (s.revision !== data.revision) return { tried: 0, error: "revision" };
  if (
    !Object.hasOwn(data.classes, s.base) ||
    (s.asc && !Object.hasOwn(data.classes[s.base].asc, s.asc)) ||
    (s.main && !mainSkills(data, 85).some((g) => g.variant === s.main))
  )
    return { tried: 0, error: "invalid" };
  const b: Brief = { ...s, level: 85, carry: [] };
  const all = generateBuilds(data, atlas, b, !!s.lab?.rounds);
  if (!all.length) return { tried: 0, error: "empty" };
  const accepted = all.filter(
    (d) => !!s.lab || priceOf(d, s.prices, s.unit, s.budget).eligible,
  );
  if (!accepted.length) return { tried: 0, error: "budget" };
  return {
    recipe: generationJob(data, b, accepted, ["None", "Pinnacle"]),
    ...(s.lab
      ? {
          options: {
            ...s.lab,
            cap: amount(s.budget),
            unit: s.unit,
            focus: s.focus,
          },
          offers: accepted.map((c) => {
            const gems = [
              { ...c.main, tier: c.gemLevel },
              ...c.supports,
              ...(c.secondary
                ? [
                    { ...c.secondary.gem, tier: c.secondary.level },
                    ...c.secondary.supports,
                  ]
                : []),
            ];
            return {
              name: c.name,
              focus: c.focus,
              main: c.main.name,
              weapon: c.weaponType,
              ascendancy: c.ascendancy,
              link: c.interaction,
              flexTree:
                !c.interaction &&
                !c.matches.some((m) => m.endsWith(" · passive tree")),
              needs: c.needs.map((name, i) => {
                const manual =
                  amount(s.prices[priceKey(s.unit, name)]) ?? undefined;
                if (i < gems.length) {
                  const g = gems[i];
                  const token =
                    "isLineage" in g && g.isLineage
                      ? g.name
                      : "Uncut " +
                        ("family" in g ? "Support" : "Skill") +
                        " Gem (Level " +
                        g.tier +
                        ")";
                  return { name, manual, token, kind: "gem" };
                }
                const item = c.gear[i - gems.length];
                return {
                  name,
                  manual,
                  token: item.name + " " + item.raw.split("\n")[2],
                  kind: item.raw.startsWith("Rarity: RARE") ? "rare" : "unique",
                };
              }),
            };
          }),
        }
      : {}),
    tried: Math.min(12, accepted.length),
  };
}
