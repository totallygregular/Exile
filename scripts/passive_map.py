"""Generate the inspector's versioned public map from a verified PoB2 release.

Run with Python 3.12+ from the checkout. No game, local installation, character or
account input is used. Read the upstream data as text, never run Lua.
"""

import hashlib
import json
import math
import re
from pathlib import Path
from urllib.request import urlopen

REVISION = "3d6df1a6600976d50131baa5698e606f31e51db5"  # v0.26.0
VERSION = "1_0"
SOURCE = f"https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/{REVISION}/src/TreeData/{VERSION}/tree.lua"
DIGEST = "95be1a7d40147d3c8fab7ebed05458d4340882ba8b81c246952d1b03e603b135"


def block(text, key, tabs=1):
    pad = "\t" * tabs
    return ("\n" + text).partition(f"\n{pad}{key}={{")[2].partition(f"\n{pad}}}")[0]


def entries(text, tabs=2):
    pad = "\t" * tabs
    for number, fields in re.findall(
        rf"^{pad}\[(\d+)\]=\{{\n(.*?)^{pad}\}}", text, re.MULTILINE | re.DOTALL
    ):
        yield int(number), fields


def field(text, key, tabs=3):
    match = re.search(rf"^\t{{{tabs}}}{key}=([^,\n]+)", text, re.MULTILINE)
    return match[1] if match else ""


def label(text, key, tabs=3):
    match = re.search(rf'^\t{{{tabs}}}{key}="(.*)"', text, re.MULTILINE)
    return match[1].replace('\\"', '"') if match else ""


def strings(text):
    return [
        s.replace('\\"', '"').replace("\\n", " ")
        for s in re.findall(r'\[\d+\]="(.*)"', text)
    ]


def numbers(text):
    return [float(s) for s in re.findall(r"\[\d+\]=([-\d.e+]+)", text)]


def generate(raw):
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Unexpected release data")
    text = raw.decode("utf8")
    constants = block(text, "constants")
    angles = [
        numbers(v) for _, v in entries(block(constants, "orbitAnglesByOrbit", 2), 3)
    ]
    radii = numbers(block(constants, "orbitRadii", 2))
    groups = {
        key: (float(field(row, "x")), float(field(row, "y")))
        for key, row in entries(block(text, "groups"))
    }
    nodes = {}
    links = {}
    flags = {
        "isAscendancyStart": "ascendancy",
        "isOnlyImage": "motif",
        "isKeystone": "keystone",
        "isNotable": "notable",
        "isJewelSocket": "socket",
        "isAttribute": "attribute",
    }
    for key, row in entries(block(text, "nodes")):
        x, y = groups[int(field(row, "group"))]
        orbit = int(field(row, "orbit"))
        angle = angles[orbit][int(field(row, "orbitIndex"))]
        classes = strings(block(row, "classesStart", 3))
        kind = next(
            (v for flag, v in flags.items() if field(row, flag) == "true"), "small"
        )
        node = {
            "id": key,
            "x": round(x + math.sin(angle) * radii[orbit], 1),
            "y": round(y - math.cos(angle) * radii[orbit], 1),
            "name": " / ".join(classes) if classes else label(row, "name"),
            "kind": "start" if classes else kind,
        }
        if classes:
            node["classes"] = classes
        if asc := label(row, "ascendancyName"):
            node["asc"] = asc
        if required := label(block(row, "unlockConstraint", 3), "ascendancy", 4):
            node["requires"] = required
        if stats := strings(block(row, "stats", 3)):
            node["stats"] = stats
        if field(row, "isSwitchable"):
            variants = {}
            blocks = re.findall(
                r"^\t{4}([A-Za-z]+)=\{\n(.*?)^\t{4}\}",
                block(row, "options", 3),
                re.MULTILINE | re.DOTALL,
            )
            for cls, data in blocks:
                if name := label(data, "name", 5):
                    variants[cls] = {
                        "name": name,
                        "stats": strings(block(data, "stats", 5)),
                    }
            if variants:
                node["variants"] = variants
        nodes[key] = node
        for _, link in entries(block(row, "connections", 3), 4):
            other = int(field(link, "id", 5))
            arc = int(field(link, "orbit", 5))
            radius = radii[abs(arc)] if abs(arc) < len(radii) else 0
            if other != key:
                links[tuple(sorted([key, other]))] = [
                    key,
                    other,
                    radius if arc > 0 else -radius,
                ]
    edges = [
        edge
        for edge in links.values()
        if all(i in nodes and nodes[i]["kind"] != "motif" for i in edge[:2])
        and nodes[edge[0]].get("asc") == nodes[edge[1]].get("asc")
    ]
    if (
        len(nodes) != 5422
        or len(edges) < 4500
        or not all(n["name"] for n in nodes.values() if n["kind"] != "motif")
    ):
        raise ValueError("Unexpected map layout")
    return {"version": VERSION, "nodes": list(nodes.values()), "edges": edges}


if __name__ == "__main__":
    with urlopen(SOURCE, timeout=45) as response:
        result = generate(response.read())
    out = Path(__file__).resolve().parents[1] / "public" / f"passives-{VERSION}.json"
    out.write_bytes(
        (json.dumps(result, separators=(",", ":"), ensure_ascii=False) + "\n").encode(
            "utf8"
        )
    )
    print(len(result["nodes"]), "nodes and", len(result["edges"]), "links")
