"""Run a local, trusted PoB2 search recipe and package the measured variants for Exile."""

import argparse
import base64
import ctypes
import itertools
import json
import math
import os
import re
import tempfile
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path


def parse_xml(data):
    if len(data) > 1_500_000 or b"<!DOCTYPE" in data.upper():
        raise ValueError("Unsupported XML")
    root = ET.fromstring(data)
    if root.tag != "PathOfBuilding2" or root.find("Build") is None:
        raise ValueError("Expected a PoB2 XML file")
    for tag in ("Import", "Notes", "NotesTab"):
        for child in root.findall(tag):
            root.remove(child)
    for item in root.findall("Items/Item"):
        item.text = re.sub(r"(?im)^Unique ID:.*\n?", "", item.text or "")
    return root


def read_xml(path):
    if path.stat().st_size > 1_500_000:
        raise ValueError("Unsupported XML size")
    return parse_xml(path.read_bytes())


def one(root, path):
    hits = root.findall(path)
    if len(hits) != 1:
        raise ValueError(f"Expected exactly one match for {path}")
    return hits[0]


def generate(recipe, folder):
    if recipe.get("format") == "exile-search/1":
        if not 1 <= len(recipe["rows"]) <= 128:
            raise ValueError("Invalid search size")
        for row in recipe["rows"]:
            meta = {key: row[key] for key in ("name", "scenario", "needs", "buttons")}
            root = parse_xml(row["xml"].encode())
            build = one(root, "Build")
            for stat in build.findall("PlayerStat") + build.findall("MinionStat"):
                build.remove(stat)
            yield meta, root
        return
    axes = recipe.get("axes", [])
    count = len(recipe["bases"]) * math.prod(map(len, axes))
    if not 1 <= count <= 512:
        raise ValueError("Choose 1 to 512 combinations per search")
    for base in recipe["bases"]:
        for choices in itertools.product(*axes):
            root = read_xml(folder / base["file"])
            parts = [base, *choices]
            for option in parts:
                for path, attrs in option.get("set", {}).items():
                    node = one(root, path)
                    for key, value in attrs.items():
                        node.set(key, str(value))
                for patch in option.get("copy", []):
                    source = read_xml(folder / patch["file"])
                    target = one(root, patch["to"])
                    replacement = one(source, patch["from"])
                    if replacement.tag != target.tag:
                        raise ValueError("Incompatible XML elements")
                    if target.tag == "Item":
                        replacement.set("id", target.attrib["id"])
                    parent = next(p for p in root.iter() if target in p)
                    parent.insert(list(parent).index(target), replacement)
                    parent.remove(target)
            build = one(root, "Build")
            for stat in build.findall("PlayerStat") + build.findall("MinionStat"):
                build.remove(stat)
            meta = {
                "name": " · ".join(p["name"] for p in parts if p.get("name")),
                "scenario": base["scenario"],
                "buttons": sum(p.get("buttons", 0) for p in parts),
                "needs": sorted({n for p in parts for n in p.get("needs", [])}),
            }
            yield meta, root


def calculate(engine, folder, count):
    # Only the local operator selects the engine. No browser or network entry point.
    if os.name != "nt":
        raise RuntimeError("Local PoB2 calculations require the Windows installation")
    previous = Path.cwd()
    os.chdir(engine)
    try:
        with os.add_dll_directory(str(engine)):
            lib = ctypes.CDLL(str(engine / "lua51.dll"))
            ptr, integer, string = ctypes.c_void_p, ctypes.c_int, ctypes.c_char_p

            def function(name, result, *args):
                f = getattr(lib, name)
                f.restype, f.argtypes = result, args
                return f

            state = function("luaL_newstate", ptr)()
            if not state:
                raise MemoryError()
            try:
                function("luaL_openlibs", None, ptr)(state)
                # The directory is passed as data, never as a Lua expression.
                path = folder.as_posix().encode()
                function("lua_pushlstring", None, ptr, string, ctypes.c_size_t)(
                    state, path, len(path)
                )
                function("lua_setfield", None, ptr, integer, string)(
                    state, -10002, b"jobRoot"
                )
                src = (
                    b"""
arg = {}
package.path = "./?.lua;./lua/?.lua;./lua/?/init.lua;" .. package.path
package.cpath = "./?.dll;" .. package.cpath
dofile("HeadlessWrapper.lua")
for i = 1, %d do
    if GlobalCache and GlobalCache.cachedData then wipeGlobalCache() end
    local file = jobRoot .. "/" .. i
    local f = assert(io.open(file .. ".xml", "rb"))
    local data = f:read("*a")
    f:close()
    loadBuildFromXML(data, "Architect")
    runCallback("OnFrame")
    assert(not __mainObject__.promptMsg, "PoB requires review at variant " .. i)
    local out = assert(io.open(file .. ".out", "wb"))
    out:write(build:SaveDB("string"))
    out:close()
end
"""
                    % count
                )
                if function("luaL_loadstring", integer, ptr, string)(
                    state, src
                ) or function("lua_pcall", integer, ptr, integer, integer, integer)(
                    state, 0, 0, 0
                ):
                    err = function("lua_tolstring", string, ptr, integer, ptr)
                    raise RuntimeError(
                        err(state, -1, None).decode(errors="replace")[:300]
                    )
            finally:
                function("lua_close", None, ptr)(state)
    finally:
        os.chdir(previous)


def package(recipe, engine, folder, destination):
    version = (engine / "changelog.txt").read_text(encoding="utf-8-sig").splitlines()[0]
    rows = []
    with tempfile.TemporaryDirectory(prefix="exile-", dir=destination.parent) as tmp:
        tmp = Path(tmp)
        for i, (meta, root) in enumerate(generate(recipe, folder), 1):
            ET.ElementTree(root).write(
                tmp / f"{i}.xml", encoding="utf-8", xml_declaration=True
            )
            rows.append(meta)
        calculate(engine, tmp, len(rows))
        for i, row in enumerate(rows, 1):
            root = read_xml(tmp / f"{i}.xml")
            calculated = read_xml(tmp / f"{i}.out")
            stats = calculated.findall("Build/PlayerStat")
            dps = next(
                (
                    float(s.get("value", "0"))
                    for s in stats
                    if s.get("stat") == "TotalDPS"
                ),
                0,
            )
            if not math.isfinite(dps) or dps <= 0:
                raise ValueError(
                    f"PoB did not return positive main skill DPS for variant {i}"
                )
            original = one(root, "Build")
            observed = one(calculated, "Build")
            for key in ("level", "className", "ascendClassName", "mainSocketGroup"):
                if original.get(key) != observed.get(key):
                    raise ValueError(f"PoB changed {key} in variant {i}")
            original.extend(stats)
            row["xml"] = ET.tostring(root, encoding="unicode")
            if len(row["xml"]) > 1_500_000:
                raise ValueError(f"Variant {i} exceeds the XML size limit")
    raw = json.dumps(
        {"engine": version, "assumptions": recipe["assumptions"], "rows": rows},
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode()
    encoded = "XARCH1:" + base64.b64encode(zlib.compress(raw, 9)).decode()
    if len(raw) > 24_000_000 or len(encoded) > 1_500_000:
        raise ValueError("Search too large for a plan attachment. Split the recipe.")
    with destination.open("x", encoding="ascii") as out:
        out.write(encoded)
    print(f"Calculated {len(rows)} variants. Archive size {len(encoded)} bytes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recipe", type=Path)
    parser.add_argument("destination", type=Path, nargs="?")
    parser.add_argument("--engine", type=Path, required=True)
    args = parser.parse_args()
    if args.recipe.stat().st_size > 24_000_000:
        parser.error("Search file exceeds 24 MB")
    recipe = json.loads(args.recipe.read_text(encoding="utf-8-sig"))
    if (
        args.recipe.suffix.lower() == ".xsearch"
        and recipe.get("format") != "exile-search/1"
    ):
        parser.error("Invalid browser search")
    destination = args.destination or args.recipe.with_suffix(".xarch")
    if destination.exists():
        parser.error("Choose a new destination")
    package(
        recipe,
        args.engine.resolve(),
        args.recipe.resolve().parent,
        destination.resolve(),
    )
