import hashlib
import json
import os
import re
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

POB = Path(os.environ.get("APPDATA", Path.home())) / "Path of Building Community (PoE2)"
RESPONSE = POB / "poe_api_response.json"


def canonical(data):
    return json.dumps(
        data, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    )


@lru_cache(maxsize=4)
def tree(version):
    """Read matching tree as text, never execute Lua."""
    m = re.match(r"^(\d+)\.(\d+)", version)
    if not m:
        return {}, {}
    try:
        lua = (POB / "TreeData" / "_".join(m.groups()) / "tree.lua").read_text(
            encoding="utf-8"
        )
    except (OSError, UnicodeError):
        return {}, {}
    classes = dict(re.findall(r'internalId="([^"]+)",\s*name="([^"]+)"', lua))
    nodes = {}
    for k, body in re.findall(
        r"^\t\t\[(\d+)\]=\{(.*?)^\t\t\}",
        lua.partition("\n\tnodes={")[2],
        re.DOTALL | re.MULTILINE,
    ):
        name = re.search(r'^\t\t\tname="([^"]+)"', body, re.MULTILINE)
        if name:
            nodes[k] = name[1]
    return classes, nodes


def items(seq, depth=0):
    if not isinstance(seq, list) or depth > 6:
        raise ValueError("Invalid items")
    for i in seq:
        if not isinstance(i, dict) or not any(
            isinstance(i.get(k), str) and i[k] for k in ("name", "baseType", "typeLine")
        ):
            raise ValueError("Invalid item")
        for key in (
            "name",
            "typeLine",
            "baseType",
            "inventoryId",
            "rarity",
            "secDescrText",
        ):
            if i.get(key) is not None and not isinstance(i[key], str):
                raise ValueError("Invalid item text")
        for key in ("properties", "requirements"):
            props = i.get(key, [])
            if not isinstance(props, list) or any(
                not isinstance(p, dict)
                or not isinstance(p.get("name"), str)
                or not isinstance(p.get("values", []), list)
                or any(not isinstance(v, list) or not v for v in p.get("values", []))
                for p in props
            ):
                raise ValueError("Invalid property")
        for k, v in i.items():
            if k.endswith("Mods") and (
                not isinstance(v, list)
                or not all(isinstance(s, (str, dict)) for s in v)
            ):
                raise ValueError("Invalid modifiers")
        if "socketedItems" in i:
            items(i["socketedItems"], depth + 1)


def snapshot(doc):
    if not isinstance(doc, dict):
        raise ValueError("Expected API object")
    if "character" not in doc and isinstance(doc.get("characters"), list):
        return None
    c = doc.get("character")
    if not isinstance(c, dict) or not all(
        isinstance(c.get(k), str) and c[k].strip()
        for k in ("id", "name", "league", "class")
    ):
        raise ValueError("Incomplete character")
    if type(c.get("level")) != int or not 1 <= c["level"] <= 100:
        raise ValueError("Invalid level")
    if not isinstance(c.get("metadata", {}), dict) or not isinstance(
        c.get("metadata", {}).get("version", ""), str
    ):
        raise ValueError("Invalid game version")
    for k in ("equipment", "skills", "jewels"):
        items(c.get(k))
    p = c.get("passives")
    if not isinstance(p, dict) or not isinstance(p.get("hashes"), list):
        raise ValueError("Missing passive allocations")
    sets = p.get("specialisations") or {}
    if not isinstance(sets, dict) or any(
        not isinstance(ids, list) for ids in sets.values()
    ):
        raise ValueError("Invalid specialisations")
    ids = p["hashes"] + [n for group in sets.values() for n in group]
    if any(type(n) != int for n in ids):
        raise ValueError("Invalid node")
    overrides = p.get("skill_overrides") or {}
    if not isinstance(overrides, dict) or any(
        not isinstance(v, dict)
        or not isinstance(v.get("name", ""), str)
        or not isinstance(v.get("stats", []), list)
        for v in overrides.values()
    ):
        raise ValueError("Invalid node overrides")
    classes, nodes = tree(str((c.get("metadata") or {}).get("version", "")))
    base = re.sub(r"\d+[a-z]?$", "", c["class"])
    return hashlib.sha256(canonical(doc).encode()).hexdigest(), {
        "raw": doc,
        "base": base,
        "ascendancy": classes.get(c["class"]),
        "nodes": {str(n): nodes[str(n)] for n in ids if str(n) in nodes},
    }


def read_file(path):
    before = path.stat()
    if before.st_size > 8 * 1024 * 1024:
        raise ValueError("File too large")
    raw = path.read_bytes()
    after = path.stat()
    if (before.st_mtime_ns, before.st_size) != (after.st_mtime_ns, len(raw)) or len(
        raw
    ) != after.st_size:
        raise ValueError("File changing")
    return snapshot(json.loads(raw)), datetime.fromtimestamp(
        after.st_mtime, UTC
    ).isoformat()


def parse_item(text):
    parts = [
        s.strip()
        for s in re.split(r"(?m)^-{5,}[ \t]*$", text.replace("\r", ""))
        if s.strip()
    ]
    header = parts[0].splitlines() if parts else []
    fields = dict(line.split(": ", 1) for line in header if ": " in line)
    names = [s.strip() for s in header if ":" not in s and s.strip()]
    if not names or not fields.get("Rarity"):
        raise ValueError("Paste a complete English item with a Rarity line")
    props = {}
    mods = []
    for block in parts[1:]:
        for s in block.splitlines():
            if ": " in s and not s.startswith("{"):
                k, v = s.split(": ", 1)
                props[k] = v
            elif s not in ("Requirements:", "Corrupted", "Unidentified", "Mirrored"):
                mods.append(s)
    return dict(
        name=names[0],
        base=names[-1],
        category=fields.get("Item Class", "Other"),
        rarity=fields["Rarity"],
        corrupted="Corrupted" in parts,
        properties=props,
        modifiers=mods,
    )
