"""Derive crossbow ammunition and Ballista firing effects and support types from the pinned PoB2 gems."""

import json
import re
import sys
from pathlib import Path

from catalogue import records, sources, string, values


def ammunition(data):
    skills = dict(records(data, "Skills", "skills"))
    result = {}
    for entry in re.findall(
        r'^\t\["[^"]+"\] = \{\n(.*?)^\t\},',
        data["Data/Gems.lua"],
        re.MULTILINE | re.DOTALL,
    ):
        loading = string(entry, "grantedEffectId")
        placement = skills.get(loading, "")
        ballista = (
            "SkillType.TotemsAreBallistae" in placement and '"Crossbow"' in placement
        )
        if string(entry, "gemType") != "Attack" or not (
            ballista or "CrossbowAmmoSkill" in placement
        ):
            continue
        fire = string(entry, "additionalGrantedEffectId1")
        skill = skills[fire]
        if (
            (
                ballista
                and (
                    "grantedEffectDisplayOrder" in entry
                    or "SkillType.UsedByTotem" not in skill
                    or "SkillType.Hit" not in skill
                )
            )
            or (
                not ballista
                and not re.search(r"grantedEffectDisplayOrder = \{ 1, 0,? \}", entry)
            )
            or '"Crossbow"' not in skill
        ):
            raise ValueError(f"Check ammunition order for {loading}")
        result[loading] = {
            "fire": fire,
            **({"slot": 2} if ballista else {}),
            "types": values(skill, "skillTypes", r"SkillType\.(\w+)"),
        }
    if not result:
        raise ValueError("No ammunition")
    return result


if __name__ == "__main__":
    path = Path(__file__).resolve().parents[1] / "src/ammunition.json"
    path.write_text(
        json.dumps(ammunition(sources(Path(sys.argv[1]))), indent=2, sort_keys=True)
        + "\n",
        encoding="utf8",
    )
