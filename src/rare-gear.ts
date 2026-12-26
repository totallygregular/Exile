import catalogue from "./rare-pool.json" with { type: "json" };
import type { Active, Brief } from "./generator";
import type { Part } from "./changes";

type Base = {
  base: string;
  kind: string;
  level: number;
  defence: string;
  implicit: string[];
  rolls: Record<string, string[] | undefined>;
};
const bases: Base[] = catalogue.bases;
export const weaponKind = (raw: string) =>
  raw.startsWith("Rarity: RARE")
    ? bases.find((p) => p.base === raw.split("\n")[2])?.kind
    : undefined;
export const rareRevision = catalogue.revision;
const elements = ["LightningResist", "ColdResist", "FireResist"];
const attributes = ["Strength", "Dexterity", "Intelligence"];
const armour = ["Armour", "Evasion", "Energy Shield"];
const labels: Record<string, string> = {
  "Weapon 1": "Edge",
  Helmet: "Crown",
  "Body Armour": "Shell",
  Boots: "Stride",
  Gloves: "Grasp",
  Belt: "Cord",
  Amulet: "Pendant",
  "Ring 1": "Loop",
  "Ring 2": "Band",
};
function roll(line: string, fraction: number) {
  return line.replace(/\((\d+)-(\d+)\)/g, (_, lo, hi) =>
    String(Math.round(Number(lo) + (Number(hi) - Number(lo)) * fraction)),
  );
}
export function rareFor(
  slot: string,
  main: Active,
  b: Brief,
  step: number,
  kinds: string[],
  index: number,
  spirit = false,
): Part | undefined {
  const high = b.loadout === "Rare+";
  const order = [0, 1, 2].sort((a, c) => main.req[c] - main.req[a]);
  const stat =
    order.filter((i) => main.req[i] > 0)[
      step % Math.max(1, order.filter((i) => main.req[i] > 0).length)
    ] ?? order[0];
  const weapon = slot === "Weapon 1";
  const pool = bases.filter(
    (p) =>
      p.level <= b.level &&
      kinds.includes(p.kind) &&
      (!p.defence || p.defence === armour[stat]),
  );
  const p = pool[weapon ? step % pool.length : slot === "Ring 2" ? 1 : 0];
  if (!p) return;
  const speed = b.focus === "Speed",
    def = b.focus === "Defence",
    caster = main.kind === "Spell";
  const element = ["Fire", "Cold", "Lightning"].find((e) =>
    main.types.includes(e),
  );
  const scaling = element
    ? caster
      ? [
          "SpellDamageGainedAs" + element,
          "SpellDamageGainedAs" + element + "TwoHand",
        ]
      : [
          "LocalAdded" + element + "Damage",
          "LocalAdded" + element + "DamageTwoHand",
          "WeaponElementalDamageOnTwohandWeapon",
        ]
    : [];
  const offensive = caster
    ? ["SpellDamage", "SpellDamageRing", "CastSpeedJewellery"]
    : [
        ...(main.types.includes("Projectile")
          ? ["GlobalProjectileSkillGemLevel"]
          : []),
        ...(element
          ? ["Added" + element + "Damage", "WeaponElementalDamage"]
          : []),
        "AddedPhysicalDamage",
        "IncreasedAttackSpeed",
      ];
  if (element) offensive.push(element + "DamagePercent");

  const defense = [
    "LocalIncreasedPhysicalDamageReductionRating",
    "LocalIncreasedEvasionRating",
    "LocalIncreasedEnergyShield",
  ][stat];
  const resist = [0, 1, 2].map((i) => elements[(i + index + step) % 3]);
  if (slot.startsWith("Ring"))
    resist.sort(
      (a, b) =>
        Number(b === "LightningResist") - Number(a === "LightningResist"),
    );
  const extra =
    b.focus === "Damage"
      ? offensive
      : [attributes[stat], "ManaRegeneration", "ChaosResist"];
  const affixes = weapon
    ? [
        "MoreSpellDamageOnWeapon",
        "MoreSpellDamageOnTwoHandWeapon",
        "LocalIncreasedPhysicalDamagePercent",
        "GlobalSpellGemsLevelWeaponPrefix",
        "GlobalSpellGemsLevelTwoHandWeaponPrefix",
        "LocalAddedPhysicalDamage",
        "LocalAddedPhysicalDamageTwoHand",
        ...(b.focus === "Damage" || high ? scaling : []),
        "IncreasedCastSpeed",
        "LocalIncreasedAttackSpeed",
        ...(speed
          ? ["ManaRegeneration", "LocalIncreasedCriticalStrikeChance"]
          : []),
        ...(main.types.includes("Melee")
          ? [
              "GlobalMeleeSkillGemLevelWeapon",
              "GlobalMeleeSkillGemLevelTwoHandWeapon",
            ]
          : []),
        ...(main.types.includes("Projectile")
          ? [
              "GlobalProjectileSkillGemLevelWeapon",
              "GlobalProjectileSkillGemLevelTwoHandWeapon",
            ]
          : []),
        "SpellCriticalStrikeChance",
        "SpellCriticalStrikeChanceTwoHand",
        "ManaRegenerationTwoHand",
        "IncreasedManaTwoHandWeapon",
        "LocalIncreasedCriticalStrikeChance",
        "IncreasedMana",
        attributes[stat],
        "ManaRegeneration",
      ]
    : [
        "IncreasedLife",
        ...(spirit ? ["IncreasedSpirit"] : []),
        "MovementVelocity",
        ...(b.focus === "Damage" ? offensive.slice(0, 3) : []),
        "AllResistances",
        ...resist.slice(0, 2),
        ...(def ? [defense + "Percent", defense, "ChaosResist"] : offensive),
        ...extra,
        defense + "Percent",
        ...offensive,
        attributes[stat],
        "ManaRegeneration",
        "IncreasedMana",
        resist[2],
        defense,
      ];
  const groups = new Set<string>(),
    mods: string[] = [];
  const count: Record<string, number> = { Prefix: 0, Suffix: 0 };
  for (const key of affixes) {
    const entry = p.rolls[key];
    if (!entry) continue;
    const [side, group] = entry;
    if (groups.has(group) || count[side] >= 3) continue;
    groups.add(group);
    count[side]++;
    mods.push(roll(entry[high ? 3 : 2], high ? 0.6 : 0.4));
    if (mods.length === (high ? 5 : 4)) break;
  }
  if (mods.length < 3) return;
  const name =
    (high ? "Havoc " : "Gale ") +
    labels[slot] +
    " · " +
    p.base +
    " " +
    (step + 1) +
    " " +
    b.focus +
    " " +
    main.name;
  const implicit = p.implicit.map((line) => roll(line, 0.5));
  const raw = [
    "Rarity: RARE",
    name,
    p.base,
    "Item Level: 82",
    ...(p.defence || weapon ? ["Quality: 20"] : []),
    "Implicits: " + implicit.length,
    ...implicit,
    ...mods,
  ].join("\n");
  return { id: "", name, raw, slot };
}
