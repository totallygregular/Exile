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
  loadout: z.enum(["Kit", "Core"]),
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
): JobSpec {
  if (b.level !== 85 || b.loadout === "Reuse")
    throw Error(
      "Select level 85 and generated gear for automatic simulations.",
    );
  if (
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
  });
  if (!parsed.success) throw Error("Check your brief, points and prices.");
  return parsed.data;
}

// The Windows runner rebuilds inputs from local data. No XML or gear travels to it.
export function prepare(data: Catalogue, atlas: Atlas, raw: unknown) {
  const s = jobSchema.parse(raw);
  if (s.revision !== data.revision) return { error: "revision" };
  if (
    !Object.hasOwn(data.classes, s.base) ||
    (s.asc && !Object.hasOwn(data.classes[s.base].asc, s.asc)) ||
    (!s.asc && s.ascPoints) ||
    (s.main && !mainSkills(data, 85).some((g) => g.variant === s.main))
  )
    return { error: "invalid" };
  const b: Brief = { ...s, level: 85, carry: [] };
  const all = generateBuilds(data, atlas, b);
  if (!all.length) return { error: "empty" };
  const accepted = all.filter(
    (d) => priceOf(d, s.prices, s.unit, s.budget).eligible,
  );
  if (!accepted.length) return { error: "budget" };
  return {
    recipe: generationJob(data, b, accepted, ["None", "Pinnacle"]),
    tried: accepted.length,
  };
}
