"""Build the public Architect catalogue from a pinned PoB2 checkout as text."""

import argparse
import hashlib
import json
import re
from pathlib import Path

from gem_names import REVISION
from passive_map import block, entries, field, label

ROOT = Path(__file__).resolve().parents[1]
DIGEST = "22b0b61b61a0a8b435c42fd73cf2b72faa7d78c6b249d3b4e58b9e246ecc128b"


def sources(src):
    paths = [src / "Data/Gems.lua", src / "TreeData/1_0/tree.lua"]
    for folder in ("Skills", "Bases", "Uniques"):
        paths.extend((src / "Data" / folder).rglob("*.lua"))
    data = {}
    digest = hashlib.sha256()
    for path in sorted(paths):
        name = path.relative_to(src).as_posix()
        raw = path.read_bytes().replace(b"\r\n", b"\n")
        digest.update(name.encode() + b"\0" + hashlib.sha256(raw).digest())
        data[name] = raw.decode()
    if digest.hexdigest() != DIGEST:
        raise ValueError(
            f"Use PoB2 revision {REVISION}. Unexpected digest {digest.hexdigest()}"
        )
    return data


def records(data, prefix, key):
    for path, text in data.items():
        if path.startswith("Data/" + prefix + "/"):
            yield from re.findall(
                rf'^{key}\["([^"]+)"\] = \{{\n(.*?)^\}}', text, re.MULTILINE | re.DOTALL
            )


def string(text, key):
    m = re.search(rf'^\s*{key} = "(.*)",', text, re.MULTILINE)
    return m[1].replace('\\"', '"').replace("\\n", " ") if m else ""


def number(text, key):
    m = re.search(rf"\b{key} = (\d+)", text)
    return int(m[1]) if m else 0


def values(text, key, pattern):
    m = re.search(rf"^\s*{key} = \{{(.*?)\}}", text, re.MULTILINE | re.DOTALL)
    return re.findall(pattern, m[1]) if m else []


def gems(data):
    effects = dict(records(data, "Skills", "skills"))
    source = data["Data/Gems.lua"]
    for entry in re.findall(
        r'^\t\["[^"]+"\] = \{\n(.*?)^\t\},', source, re.MULTILINE | re.DOTALL
    ):
        effect = string(entry, "grantedEffectId")
        skill = effects.get(effect, "")
        kind = string(entry, "gemType")
        gem = {
            "name": string(entry, "name").removesuffix(": {0}"),
            "id": string(entry, "gameId").rsplit("/", 1)[-1],
            "path": string(entry, "gameId").split("/")[-2],
            "variant": string(entry, "variantId"),
            "effect": effect,
            "kind": kind,
            "tier": number(entry, "Tier"),
            "tags": string(entry, "tagString"),
            "description": string(skill, "description"),
        }
        for flag in (
            "fromItem",
            "cannotBeSupported",
            "ignoreMinionTypes",
            "isLineage",
            "isTrigger",
        ):
            if f"\n\t{flag} = true" in skill:
                gem[flag] = True
        if not skill:
            gem["missing"] = True
        if kind == "Support":
            for key in ("require", "exclude", "add"):
                gem[key] = values(skill, key + "SkillTypes", r"SkillType\.(\w+)")
            gem["family"] = values(skill, "gemFamily", r'"([^"]+)"') or [
                string(entry, "gemFamily") or gem["name"]
            ]
        else:
            gem["types"] = values(skill, "skillTypes", r"SkillType\.(\w+)")
            gem["minions"] = values(skill, "minionSkillTypes", r"SkillType\.(\w+)")
            gem["weapons"] = values(skill, "weaponTypes", r'\["([^"]+)"\] = true')
            gem["req"] = [number(entry, "req" + attr) for attr in ("Str", "Dex", "Int")]
            levels = dict(
                re.findall(
                    r"^\t\t\[(\d+)\] = \{ [^\n]*?levelRequirement = (\d+)",
                    skill,
                    re.MULTILINE,
                )
            )
            gem["levels"] = [
                int(levels.get(str(i), 101))
                for i in range(1, 1 + number(entry, "naturalMaxLevel"))
            ]
        yield gem


def current(text):
    # Keep only current rolls. Multiple choices still require a human selection.
    for key in ("Version", "Variant"):
        names = re.findall("^" + key + ": (.+)", text, re.MULTILINE)
        if (
            names
            and "Current" in names
            and all(x.startswith("Pre ") or x == "Current" for x in names)
        ):
            keep = str(names.index("Current") + 1)
            pattern = re.compile(r"\{" + key.lower() + r":([\d,]+)\}")
            text = "\n".join(
                pattern.sub("", line)
                for line in text.splitlines()
                if not line.startswith((key + ": ", "Selected " + key + ": "))
                and all(keep in ids.split(",") for ids in pattern.findall(line))
            )
    return re.sub(r"\{tags:[^}]*\}", "", text)


def uniques(data):
    bases = {}
    for _, body in records(data, "Bases", "itemBases"):
        req = re.search(r"^\treq = \{(.*?)\}", body, re.MULTILINE)
        bases[string(body, "name")] = (
            string(body, "type"),
            number(req[1], "level") if req else 0,
            [number(req[1], a) if req else 0 for a in ("str", "dex", "int")],
        )
    for path, text in data.items():
        if not path.startswith("Data/Uniques/"):
            continue
        if path.endswith("Special/Generated.lua"):
            for name, base in re.findall(
                r'local (?!baseModNames)\w+ = \{\n\t\t"([^"]+)",\n\t\t"([^"]+)",', text
            ):
                yield {
                    "name": name,
                    "base": base,
                    "kind": bases.get(base, ("",))[0],
                    "level": 0,
                    "mods": "Generated variants in PoB2. Choose rolls manually.",
                    "manual": True,
                }
            continue
        for body in re.findall(r"\[\[\n(.*?)\n\]\]", text, re.DOTALL):
            name, base, mods = current(body).split("\n", 2)
            if base.startswith("Source: "):
                base, mods = mods.split("\n", 1)
            kind, level, needs = bases.get(base, ("", 0, []))
            req = re.search(r"^Requires Level (\d+)", mods, re.MULTILINE)
            item = {
                "name": name,
                "base": base,
                "mods": mods,
                "kind": kind,
                "level": int(req[1]) if req else level,
                "req": needs,
            }
            if not kind or re.search(
                r"(?mi)^(?:variant|version|base variant|alt variant|unreleased|drop disabled):|\{(?:version|variant):",
                mods,
            ):
                item["manual"] = True
            yield item


def generate(data):
    tree = data["TreeData/1_0/tree.lua"]
    classes = {
        label(row, "name"): {
            "id": int(field(row, "integerId")),
            "asc": {
                label(a, "name", 5): label(a, "internalId", 5)
                for _, a in entries(block(row, "ascendancies", 3), 4)
            },
        }
        for _, row in entries(block(tree, "classes"))
    }
    choices = [
        i
        for i, row in entries(block(tree, "nodes"))
        if "isMultipleChoice" in row or "isQuestReward=true" in row
    ]
    catalogue = {
        "revision": REVISION,
        "classes": classes,
        "choices": choices,
        "gems": list(gems(data)),
        "uniques": list(uniques(data)),
    }
    if (
        len(catalogue["gems"]) != 1250
        or len(classes) != 10
        or len(catalogue["uniques"]) < 400
    ):
        raise ValueError("Incomplete catalogue")
    return catalogue


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("src", type=Path, help=f"PoB2 src folder at {REVISION}")
    result = generate(sources(parser.parse_args().src))
    target = ROOT / "public" / "architect-1_0.json"
    target.write_text(
        json.dumps(result, separators=(",", ":")) + "\n", encoding="ascii"
    )
    print(len(result["gems"]), "gems and", len(result["uniques"]), "uniques")
