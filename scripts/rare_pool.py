"""Extract a small gradeable affix pool from the Architect PoB2 revision."""

import hashlib
import json
import re
import sys
from pathlib import Path

from catalogue import sources
from gem_names import REVISION

BASES = [
    "Chieftain Cuirass",
    "Smuggler Coat",
    "Mystic Raiment",
    "Fierce Greathelm",
    "Leatherbound Hood",
    "Jade Tiara",
    "Titan Mitts",
    "Hardened Bracers",
    "Embroidered Gloves",
    "Monument Greaves",
    "Leatherplate Boots",
    "Studded Sandals",
    "Ruby Ring",
    "Sapphire Ring",
    "Stellar Amulet",
    "Rawhide Belt",
    "Mortuary Sword",
    "Hungering Longsword",
    "Hexed Blade",
    "Sinister Quarterstaff",
    "Flanged Mace",
    "Giant Maul",
    "Militant Bow",
    "Stout Crossbow",
    "Dueling Wand",
    "Voltaic Staff",
    "Orichalcum Spear",
]
FAMILIES = [
    "FireResist",
    "LightningResist",
    "ColdResist",
    "ChaosResist",
    "AllResistances",
    "Strength",
    "Dexterity",
    "Intelligence",
    "IncreasedLife",
    "IncreasedSpirit",
    "IncreasedMana",
    "ManaRegeneration",
    "LocalIncreasedEnergyShieldPercent",
    "LocalIncreasedEnergyShield",
    "LocalIncreasedEvasionRatingPercent",
    "LocalIncreasedEvasionRating",
    "LocalIncreasedPhysicalDamageReductionRatingPercent",
    "LocalIncreasedPhysicalDamageReductionRating",
    "MovementVelocity",
    "IncreasedAttackSpeed",
    "SpellDamageRing",
    "SpellDamage",
    "CastSpeedJewellery",
    "GlobalProjectileSkillGemLevel",
    "WeaponElementalDamage",
    "WeaponElementalDamageOnTwohandWeapon",
    "AddedColdDamage",
    "LocalAddedColdDamage",
    "LocalAddedColdDamageTwoHand",
    "ColdDamagePercent",
    "SpellDamageGainedAsCold",
    "SpellDamageGainedAsColdTwoHand",
    "AddedFireDamage",
    "LocalAddedFireDamage",
    "LocalAddedFireDamageTwoHand",
    "FireDamagePercent",
    "SpellDamageGainedAsFire",
    "SpellDamageGainedAsFireTwoHand",
    "AddedLightningDamage",
    "LocalAddedLightningDamage",
    "LocalAddedLightningDamageTwoHand",
    "LightningDamagePercent",
    "SpellDamageGainedAsLightning",
    "SpellDamageGainedAsLightningTwoHand",
    "AddedPhysicalDamage",
    "LocalIncreasedPhysicalDamagePercent",
    "LocalAddedPhysicalDamage",
    "LocalAddedPhysicalDamageTwoHand",
    "MoreSpellDamageOnTwoHandWeapon",
    "IncreasedManaTwoHandWeapon",
    "ManaRegenerationTwoHand",
    "SpellCriticalStrikeChanceTwoHand",
    "GlobalSpellGemsLevelTwoHandWeaponPrefix",
    "GlobalMeleeSkillGemLevelTwoHandWeapon",
    "GlobalProjectileSkillGemLevelTwoHandWeapon",
    "LocalIncreasedAttackSpeed",
    "LocalIncreasedCriticalStrikeChance",
    "GlobalMeleeSkillGemLevelWeapon",
    "GlobalProjectileSkillGemLevelWeapon",
    "IncreasedCastSpeed",
    "MoreSpellDamageOnWeapon",
    "GlobalSpellGemsLevelWeaponPrefix",
    "SpellCriticalStrikeChance",
]
MOD_DIGEST = "e460199241b2f05f31b91ca889bb9a929a69a81f0dbfd66ce121dabbf16a62fe"


def extract(src):
    files = sources(src)
    raw = (src / "Data/ModItem.lua").read_bytes().replace(b"\r\n", b"\n")
    if hashlib.sha256(raw).hexdigest() != MOD_DIGEST:
        raise ValueError("Unexpected affix pool. Review upstream changes first.")
    mods = []
    for line in raw.decode().splitlines():
        m = re.search(
            r'^\s*\["(.*?)"\].*?type = "(.*?)", affix = ".*?", (.*?)statOrder.*?level = (\d+), group = "(.*?)", weightKey = \{(.*?)\}, weightVal = \{(.*?)\}',
            line,
        )
        if not m:
            continue
        key, typ, stat, level, group, keys, weights = m.groups()
        family = re.sub(r"\d+_*$", "", key)
        if family not in FAMILIES or int(level) > 82 or typ not in ("Prefix", "Suffix"):
            continue
        lines = re.findall(r'"([^"]+)"', stat)
        if len(lines) != 1:
            continue
        pairs = list(
            zip(
                re.findall(r'"([^"]+)"', keys),
                map(float, re.findall(r"-?[0-9.]+", weights)),
                strict=True,
            )
        )
        mods.append(
            (
                pairs,
                family,
                {"side": typ, "group": group, "level": int(level), "text": lines[0]},
            )
        )
    out = []
    for filename, text in sorted(files.items()):
        if not filename.startswith("Data/Bases/"):
            continue
        for s in text.split("itemBases[")[1:]:
            name = re.search(r'name = "(.*?)"', s)
            if not name or name[1] not in BASES or "hidden = true" in s:
                continue
            tags = set(
                re.findall(r"(\w+) = true", re.search(r"tags = \{([^}]*)", s)[1])
            )
            available = {}
            for pairs, family, mod in mods:
                if next((weight for tag, weight in pairs if tag in tags), 0) > 0:
                    available.setdefault(family, []).append(mod)
            # Keep two moderate item-level targets per family. Never select
            # a top tier just because the character can equip it.
            rolls = {}
            for family, choices in available.items():
                limits = (48, 64) if family != "MovementVelocity" else (46, 62)
                picks = [
                    max(
                        (m for m in choices if m["level"] <= limit),
                        key=lambda m: m["level"],
                        default=None,
                    )
                    for limit in limits
                ]
                if all(picks):
                    rolls[family] = [
                        picks[0]["side"],
                        picks[0]["group"],
                        *[m["text"] for m in picks],
                    ]
            implicit = re.search(r'implicit = "(.*?)"', s)
            sub = re.search(r'subType = "(.*?)"', s)
            level = re.search(r"req = \{ level = (\d+)", s)
            out.append(
                {
                    "base": name[1],
                    "kind": re.search(r'type = "(.*?)"', s)[1],
                    "level": int(level[1]) if level else 1,
                    "defence": sub[1] if sub else "",
                    "implicit": implicit[1].split("\\n") if implicit else [],
                    "rolls": rolls,
                }
            )
    if sorted(BASES) != sorted(r["base"] for r in out):
        raise ValueError("Review bases", set(BASES) - {r["base"] for r in out})
    return {"revision": REVISION, "bases": out}


if __name__ == "__main__":
    result = extract(Path(sys.argv[1]))
    Path(__file__).resolve().parents[1].joinpath("src/rare-pool.json").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf8",
    )
