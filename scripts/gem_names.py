"""Generate Exile's two gem name lookups from pinned, public PoB2 data."""

import hashlib
import json
import re
from pathlib import Path
from urllib.request import urlopen

REVISION = "faa9f4320f54276b69c5deafcae220f9be78c65c"
SOURCE = f"https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/{REVISION}/src/Data/Gems.lua"
DIGEST = "89fc159cb2a8fb62b8bdfdeb5ba38e5a88b8a42a757de6baf1af73c558d6de89"


def generate(data):
    # Parse records, never execute Lua. Several game IDs can share a PoB key.
    blocks = re.findall(
        r'^\t\["([^"]+)"\] = \{\n(.*?)^\t\},', data, re.MULTILINE | re.DOTALL
    )
    if not blocks or len(blocks) != data.count("\n\t\tgameId = "):
        raise ValueError("Incomplete gem data")
    game, pob = {}, {}
    for key, block in blocks:
        fields = dict(
            re.findall(r'^\t\t(name|gameId) = "([^"]+)",', block, re.MULTILINE)
        )
        name = fields["name"].removesuffix(": {0}")
        for table, path in ((game, fields["gameId"]), (pob, key)):
            # Accept full paths and short IDs, including the Gem/ and Gems/ forms.
            code = path.rsplit("/", 1)[-1]
            if not code or not name or table.setdefault(code, name) != name:
                raise ValueError(f"Ambiguous gem ID {path}")
    return {"game": game, "pob": pob}


if __name__ == "__main__":
    with urlopen(SOURCE, timeout=30) as response:
        raw = response.read()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Unexpected PoB2 gem data")
    names = generate(raw.decode())
    target = Path(__file__).resolve().parents[1] / "src" / "gem-names.json"
    target.write_text(
        json.dumps(names, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print({key: len(table) for key, table in names.items()})
