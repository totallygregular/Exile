import { z } from "zod";
import { Unzlib } from "fflate";
import { pobGemName, skillName } from "./gems";

export function parseItem(raw: string) {
  const [header, ...blocks] = raw
    .replace(/\r/g, "")
    .split(/^-{5,}[ \t]*$/m)
    .map((x) => x.trim());
  const title = header.split("\n").map((x) => x.trim());
  const names = title.filter((x) => x && !x.includes(":"));
  const rarity = title.find((x) => x.startsWith("Rarity: "))?.slice(8);
  if (!rarity || !names.length) return null;
  const category =
    title.find((x) => x.startsWith("Item Class: "))?.slice(12) || "Other";
  const lines = blocks.flatMap((b) => b.split("\n"));
  const properties = Object.fromEntries(
    lines
      .filter((l) => l.includes(": ") && !l.startsWith("{"))
      .map((l) => [l.split(": ")[0], l.slice(l.indexOf(": ") + 2)]),
  );
  const modifiers = lines.filter(
    (l) =>
      !l.includes(": ") &&
      !["Requirements:", "Corrupted", "Unidentified", "Mirrored"].includes(l),
  );
  return {
    rarity,
    category,
    name: names[0],
    base: names.at(-1)!,
    blocks,
    properties,
    modifiers,
    corrupted: blocks.includes("Corrupted"),
  };
}
const name = z.string().trim().min(1).max(180),
  text = z.string().max(100000),
  amount = z.number().int().min(0).max(9e12);
export const trade = /^https:\/\/(www\.)?pathofexile\.com\/trade2?\//;
const shortLabel = z.string().trim().min(1).max(350);
const seconds = z.number().int().positive().max(86400);
export const runSchema = z
  .object({
    id: z.uuid(),
    league: name,
    snapshot: name,
    at: z.iso.datetime(),
    setup: shortLabel,
    skill: shortLabel,
    encounter: shortLabel,
    course: name,
    mapSeconds: seconds.nullable(),
    bossSeconds: seconds.nullable(),
    deaths: z.number().int().min(0).max(999),
    enjoyment: z.number().int().min(1).max(5),
    dps: z.number().positive().nullable(),
    hit: z.number().nonnegative().nullable(),
    traits: z.array(z.string().trim().min(1).max(60)).max(20),
    comment: z.string().max(400),
  })
  .refine(
    (r) => r.mapSeconds !== null || r.bossSeconds !== null,
    "Enter a map or boss time.",
  );
export type FieldRun = z.infer<typeof runSchema>;
export const edits = {
  currency: z.object({ league: name, name, amount, reason: name }),
  note: z.object({
    notes: text,
    goals: z.array(name).max(100),
    campaign: z.array(name).max(512).optional(),
    fieldRuns: z.array(runSchema).max(200).optional(),
    passiveTracker: z
      .object({
        snapshot: name,
        toggled: z.array(z.number().int().min(0).max(2147483647)).max(6000),
      })
      .nullish(),
  }),
  item: z
    .object({
      league: name,
      raw: text.refine((x) => !!parseItem(x)),
      location: z.string().max(300),
      state: z.enum(["Available", "Reserved", "Equipped"]),
      target: z.string().trim().max(180),
    })
    .refine((x) => !!x.target === (x.state !== "Available")),
  plan: z.object({
    name,
    league: name,
    character: z.string().max(180),
    budget: amount,
    unit: name,
    stage: z.enum(["Concept", "Active", "Complete"]),
    shopping: z
      .array(
        z.object({
          name,
          cost: amount,
          owned: z.boolean(),
          link: z
            .string()
            .max(2000)
            .refine((s) => !s || trade.test(s)),
        }),
      )
      .max(200),
    interactions: text,
    guide: text,
    research: text,
    filename: z.string().max(240),
    attachment: z.string().max(1500000),
  }),
};
export type Plan = z.infer<typeof edits.plan>;
export type Item = z.infer<typeof edits.item>;
export type Money = z.infer<typeof edits.currency>;
export type Gear = {
  id?: string;
  icon?: string;
  socket?: number;
  gemSockets?: string[];
  frameType?: number;
  gemSkill?: unknown;
  name?: string;
  typeLine?: string;
  inventoryId?: string;
  rarity?: string;
  baseType?: string;
  ilvl?: number;
  x?: number;
  y?: number;
  corrupted?: boolean;
  sockets?: unknown[];
  socketedItems?: Gear[];
  properties?: Property[];
  requirements?: Property[];
  secDescrText?: string;
};
type Property = { name: string; values: [string, number][] };
export type Character = {
  name: string;
  id: string;
  league: string;
  level: number;
  class: string;
  experience?: number;
  metadata?: { version: string };
  equipment: Gear[];
  skills: Gear[];
  jewels: Gear[];
  passives: {
    hashes: number[];
    specialisations?: Record<string, number[]>;
    skill_overrides?: Record<string, { name: string; stats?: string[] }>;
  };
};
export type Snapshot = {
  raw: { character: Character };
  base: string;
  ascendancy?: string;
  nodes: Record<string, string>;
};
export type Kind = keyof typeof edits;
type Payload = { [K in Kind]: z.infer<(typeof edits)[K]> } & {
  snapshot: Snapshot;
};
export type Entry<K extends keyof Payload = keyof Payload> = {
  [P in K]: {
    id: string;
    subject: string;
    at: string;
    kind: P;
    version: number;
    source: string;
    data: Payload[P];
  };
}[K];
export type Snap = Entry<"snapshot">;
export const character = (e: Snap) => e.data.raw.character;
export function account(events: Entry[]) {
  const sorted = [...events].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
  const all = <K extends keyof Payload>(kind: K) =>
    sorted.filter((e) => e.kind === kind) as Entry<K>[];
  function current<K extends Kind>(kind: K) {
    const map = new Map<string, Entry<K>>();
    for (const e of all(kind))
      if ((map.get(e.subject)?.version ?? 0) < e.version) map.set(e.subject, e);
    return [...map.values()];
  }
  const snapshots = all("snapshot");
  const groups = new Map<string, Snap[]>();
  for (const e of snapshots) {
    const id = character(e).id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(e);
  }
  const roster = [...groups.values()].map((g) => g[0]);
  const history = (id: string) => groups.get(id) || [];
  const items = current("item"),
    balances = current("currency"),
    plans = current("plan"),
    notes = current("note");
  const leagues = [
    ...new Set([
      ...roster.map((e) => character(e).league),
      ...[...items, ...balances, ...plans].map((e) => e.data.league),
    ]),
  ];
  return {
    sorted,
    roster,
    history,
    items,
    balances,
    plans,
    notes,
    leagues,
    snapshots,
  };
}
export function gearName(i?: Gear) {
  return i?.name || i?.typeLine || i?.baseType || "Empty";
}
export function slot(i: Gear) {
  const k = i.inventoryId || "Jewel",
    x = i.x ?? 0;
  if (k === "Flask") return x > 1 ? "Charm " + (x - 1) : "Flask " + (x + 1);
  if (k === "PassiveJewels" || k === "Jewel") return "Jewel " + (x + 1);
  return k
    .replace("BodyArmour", "Body armour")
    .replace(/(Weapon|Offhand)2/, "$1 · Swap")
    .replace(/(Weapon|Offhand)3/, "$1 · Set 3")
    .replace("Ring2", "Ring 2");
}
export function compare(a: Character, b: Character) {
  const changes: string[] = [];
  if (a.level !== b.level) changes.push("Level " + a.level + " → " + b.level);
  if (a.class !== b.class) changes.push(a.class + " → " + b.class);
  const equipment = (c: Character) =>
    new Map([...c.equipment, ...c.jewels].map((i) => [slot(i), i]));
  const old = equipment(a),
    current = equipment(b);
  for (const k of new Set([...old.keys(), ...current.keys()])) {
    const left = old.get(k),
      right = current.get(k);
    if (JSON.stringify(left) !== JSON.stringify(right)) {
      const l = gearName(left),
        r = gearName(right);
      changes.push(
        k.replace(/ 0$/, "") +
          " · " +
          (l === r ? r + " changed" : l + " → " + r),
      );
    }
  }
  const diff = (x: number[], y: number[]) => x.filter((i) => !y.includes(i));
  const { hashes: x } = a.passives,
    { hashes: y } = b.passives;
  if (diff(x, y).length || diff(y, x).length)
    changes.push("Passives +" + diff(y, x).length + " / −" + diff(x, y).length);
  if (
    JSON.stringify(a.passives.specialisations) !==
    JSON.stringify(b.passives.specialisations)
  )
    changes.push("Weapon specialisations changed");
  if (JSON.stringify(a.skills) !== JSON.stringify(b.skills))
    changes.push("Skills or supports changed");
  if (a.experience !== b.experience)
    changes.push("Experience " + a.experience + " → " + b.experience);
  return changes;
}
export function ago(at?: string) {
  if (!at) return "Never";
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60000));
  return m < 1
    ? "Just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
export const stale = (at: string) => Date.now() - Date.parse(at) > 48 * 3600000;
export const date = (at?: string) =>
  at ? new Date(at).toLocaleString() : "Never";
export const orbs = [
  "Exalted Orb",
  "Divine Orb",
  "Chaos Orb",
  "Orb of Alchemy",
  "Regal Orb",
  "Vaal Orb",
  "Orb of Transmutation",
  "Gold",
];
export function buildInfo(filename: string, raw: string) {
  if (!raw.trim() || raw.length > 1500000)
    throw Error("Choose a text build up to 1.5 million characters.");
  if (/\.build$/i.test(filename) || raw.trim().startsWith("{")) {
    const b = JSON.parse(raw);
    if (
      !b?.name ||
      ![b.skills, b.passives, b.inventory_slots].every(Array.isArray)
    )
      throw Error("Expected a PoE2 .build guide.");
    return {
      title: String(b.name),
      details: [
        b.ascendancy,
        b.description,
        b.passives.length + " passives",
        ...b.skills.map(
          (i: {
            id: string;
            additional_text?: string;
            support_skills?: { id: string }[];
          }) =>
            [
              skillName(i.id),
              ...(i.support_skills || []).map((j) => skillName(j.id)),
              i.additional_text,
            ]
              .filter(Boolean)
              .join(" · "),
        ),
        ...b.inventory_slots.map(
          (i: { inventory_id: string; additional_text: string }) =>
            i.inventory_id + " · " + (i.additional_text || ""),
        ),
      ]
        .filter(Boolean)
        .join("\n\n"),
    };
  }
  const doc = pobDocument(raw);
  const b = doc.querySelector("Build")!;
  return {
    title: filename.replace(/\.[^.]+$/, ""),
    details: [
      [
        "PoB simulation",
        b.getAttribute("className"),
        b.getAttribute("ascendClassName"),
        b.getAttribute("level"),
      ]
        .filter(Boolean)
        .join(" · "),
      ...Array.from(doc.querySelectorAll("Skill")).map((i) =>
        Array.from(i.querySelectorAll("Gem"), pobGemName).join(" + "),
      ),
      doc.querySelector("Notes")?.textContent,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}
export function inflate(raw: string, limit: number) {
  let xml = "";
  const bytes = Uint8Array.from(
    atob(raw.replace(/-/g, "+").replace(/_/g, "/")),
    (c) => c.charCodeAt(0),
  );
  let size = 0;
  const decoder = new TextDecoder();
  const stream = new Unzlib((chunk, final) => {
    size += chunk.length;
    if (size > limit) throw Error("Export is too large");
    xml += decoder.decode(chunk, { stream: !final });
  });
  for (let i = 0; i < bytes.length; i += 1024)
    stream.push(bytes.slice(i, i + 1024), i + 1024 >= bytes.length);
  return xml;
}
export function pobDocument(raw: string) {
  if (raw.length > 1500000) throw Error("Export is too large");
  const xml = raw.trim().startsWith("<")
    ? raw.trim()
    : inflate(raw.trim(), 5000000);
  if (/<!DOCTYPE/i.test(xml)) throw Error("Unsupported XML");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const b = doc.querySelector(
    "PathOfBuilding2 > Build, PathOfBuilding > Build",
  );
  if (!b || doc.querySelector("parsererror"))
    throw Error("Expected PoB XML or a PoB export code.");
  return doc;
}
export function download(filename: string, value: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([value], { type: "text/plain" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
