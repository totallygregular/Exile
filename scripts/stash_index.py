"""Rebuild the public item index from pinned English metadata. No account input."""

import hashlib
import json
import re
from pathlib import Path
from urllib.request import urlopen

REVISION = "a025aebee21c7cda8076186806df482bba791204"
URL = f"https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/{REVISION}/renderer/public/data/en/items.ndjson"
DIGEST = "9dd37d4d8358d5e24f1ef544e58cd15d591470b825f700ba2eb89fdee3ea54c4"
PREFIX = "https://web.poecdn.com/gen/image/"


def generate(data):
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected upstream data")
    items = [json.loads(line) for line in data.splitlines()]
    groups = {
        t["name"]: t["craftable"]["category"]
        for t in items
        if t["namespace"] == "ITEM" and "category" in t.get("craftable", {})
    }
    index = {}
    for t in items:
        name = t.get("name", "")
        if not name or name == "INCOMPLETE" or "[DNT]" in name:
            continue
        base = t.get("unique", {}).get("base")
        category = groups.get(base or name, "Gem" if t["namespace"] == "GEM" else "Other")
        result = {"name": name, "category": category}
        if base:
            result["base"] = base
        icon = t.get("icon", "")
        if icon.startswith(PREFIX):
            path = icon.removeprefix(PREFIX)
            if re.fullmatch(r"[\w-]+/[0-9a-f]+/[\w.-]+\.png", path):
                result["path"] = path
        # Keep dimensions for bases without art. Prefer an illustrated entry,
        # then the original base over crafting variants of the same unique.
        for dim in ("w", "h"):
            if t.get(dim) in (2, 3, 4):
                result[dim] = t[dim]
        key = (bool(base), name)
        previous = index.get(key)
        if previous is None or ("path" in result and "path" not in previous):
            index[key] = result
    return list(index.values())


if __name__ == "__main__":
    with urlopen(URL, timeout=40) as response:
        result = generate(response.read())
    if len(result) < 3500 or sum("path" in t for t in result) < 2800:
        raise ValueError("Unexpected item index")
    out = Path(__file__).resolve().parents[1] / "public" / "stash-index.json"
    out.write_bytes(
        (json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    )
    print(len(result), "entries,", sum("base" in t for t in result), "unique names")
