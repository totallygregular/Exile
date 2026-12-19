import { z } from "zod";
import type { Plan, Character } from "./domain";

const interval = z.tuple([z.number(), z.number()]).optional();
const hint = z.string().optional();
const link = z.object({
  id: z.string(),
  additional_text: hint,
  level_interval: interval,
});
const schema = z.object({
  description: hint,
  ascendancy: z.string().catch(""),
  skills: z
    .array(link.extend({ support_skills: z.array(link).optional() }))
    .max(128),
  inventory_slots: z
    .array(
      z.object({
        inventory_id: z.string(),
        unique_name: hint,
        additional_text: hint,
        level_interval: interval,
      }),
    )
    .max(128),
  passives: z
    .array(z.object({ id: z.string(), additional_text: hint }))
    .max(512),
});
export function readGuide(plan: Plan) {
  if (!plan.attachment.trimStart().startsWith("{")) return;
  try {
    return schema.parse(JSON.parse(plan.attachment));
  } catch {
    return;
  }
}
export type Guide = NonNullable<ReturnType<typeof readGuide>>;
export function stages(guide: string) {
  const lines = [...guide.matchAll(/^Level (\d{1,3}) · (.+)$/gm)];
  return lines
    .map((m, i) => ({
      level: Number(m[1]),
      title: m[2].trim(),
      text: guide.slice(m.index! + m[0].length, lines[i + 1]?.index).trim(),
    }))
    .sort((a, b) => a.level - b.level);
}
export function skillName(id: string) {
  const code = id
    .split("/")
    .pop()!
    .replace(/^(SkillGem|SupportGem)/, "");
  const aliases: Record<string, string> = {
    StripAway: "Potent Exposure",
    IgnitionThree: "Ignite III",
    ExpediteTwo: "Short Fuse II",
    MartialTempoTwo: "Rapid Attacks II",
    MartialTempo: "Rapid Attacks I",
  };
  return Object.hasOwn(aliases, code)
    ? aliases[code]
    : code
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(
          / (One|Two|Three)$/,
          (s) => ({ " One": " I", " Two": " II", " Three": " III" })[s] || s,
        );
}
export function guideAt(plan: Plan, g: Guide, c: Character) {
  const range = (v: { level_interval?: [number, number] }) =>
    !v.level_interval ||
    (c.level >= v.level_interval[0] && c.level <= v.level_interval[1]);
  const normalize = (s: string) => s.toLowerCase().replaceAll("’", "'");
  const matches = (a: string, b?: string) =>
    !!b && normalize(a) === normalize(b);
  const levels = stages(plan.guide);
  const current = levels.findLast((s) => s.level <= c.level);
  const next = levels.find((s) => s.level > c.level);
  const skills = g.skills.filter(range).map((v) => {
    const name = skillName(v.id);
    const equipped = c.skills.find((k) => matches(name, k.typeLine));
    return {
      name,
      equipped: !!equipped,
      hint: v.additional_text,
      supports: (v.support_skills || []).filter(range).map((s) => {
        const name = skillName(s.id);
        return {
          name,
          equipped: !!equipped?.socketedItems?.some((i) =>
            matches(name, i.typeLine),
          ),
          hint: s.additional_text,
        };
      }),
    };
  });
  // Item-granted skills may only appear in the plan's written link groups.
  for (const line of plan.interactions.split("\n")) {
    const [name, ...links] = line
      .split("→")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!links.length || skills.some((s) => matches(s.name, name))) continue;
    const equipped = c.skills.find((k) => matches(name, k.typeLine));
    if (equipped)
      skills.push({
        name,
        equipped: true,
        hint: undefined,
        supports: links.map((s) => ({
          name: s,
          equipped: !!equipped.socketedItems?.some((i) =>
            matches(s, i.typeLine),
          ),
          hint: undefined,
        })),
      });
  }
  const gear = g.inventory_slots.filter(range).map((v) => ({
    name: v.unique_name,
    slot: v.inventory_id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/1$/, ""),
    equipped:
      !!v.unique_name &&
      c.equipment.some((i) => matches(v.unique_name!, i.name)),
    hint: v.additional_text,
  }));
  const allocated = new Set([
    ...c.passives.hashes,
    ...Object.values(c.passives.specialisations ?? {}).flat(),
  ]);
  const passives = guideRoute(plan, g).map((row) => ({
    ...row,
    owned: row.hash != null ? allocated.has(row.hash) : undefined,
  }));
  return { levels, current, next, skills, gear, passives };
}

export function guideRoute(plan: Plan, g: Guide) {
  // Optional route annotations use a numbered label, description and final numeric tree ID.
  const labels = new Map<
    number,
    { name: string; detail: string; hash: number }
  >();
  for (const line of plan.research.split("\n")) {
    const m = /^(\d+) · (.+?) · (.+) · #(\d+)$/.exec(line);
    if (m)
      labels.set(Number(m[1]), {
        name: m[2],
        detail: m[3],
        hash: Number(m[4]),
      });
  }
  return g.passives.map((v, i) => {
    const row = labels.get(i + 1);
    return {
      point: i + 1,
      hash: row?.hash,
      name: row?.name || v.id,
      hint: row?.detail || v.additional_text,
    };
  });
}
