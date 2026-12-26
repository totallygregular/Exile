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


HEADLESS = ("HeadlessWrapper.lua", "_SimpleGraphic.def.lua")
BUNDLED = Path(__file__).resolve().parent / "pob2"


def headless_sources(engine):
    """Use a matching pair. The upstream Windows manifest omits both files."""
    root = engine if all((engine / name).is_file() for name in HEADLESS) else BUNDLED
    return tuple((root / name).read_bytes() for name in HEADLESS)


def calculate(engine, folder, count):
    # Only the local operator selects the engine. The queue regenerates recipes locally.
    if os.name != "nt":
        raise RuntimeError("Local PoB2 calculations require the Windows installation")
    if (engine / "first.run").is_file():
        raise RuntimeError("Open PoB2 once to complete installation first.")
    wrapper, graphics = headless_sources(engine)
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
                # Keep the trusted helpers in memory. No writes to the PoB2 installation.
                push = function("lua_pushlstring", ptr, ptr, string, ctypes.c_size_t)
                field = function("lua_setfield", None, ptr, integer, string)
                for key, data in (
                    (b"jobRoot", folder.as_posix().encode()),
                    (b"wrapperSource", wrapper),
                    (b"graphicsSource", graphics),
                ):
                    push(state, data, len(data))
                    field(state, -10002, key)
                src = b"""
arg = {}
package.path = "./?.lua;./lua/?.lua;./lua/?/init.lua;" .. package.path
package.cpath = "./?.dll;" .. package.cpath
-- LuaJIT may not skip PoB's #@ header. Only intercept these three names.
local originalDofile = dofile
function dofile(name)
    local source
    if name == "HeadlessWrapper.lua" then
        source = wrapperSource
    elseif name == "_SimpleGraphic.def.lua" then
        source = graphicsSource
    elseif name == "Launch.lua" then
        local f = assert(io.open(name, "rb"))
        source = f:read("*a")
        f:close()
    else
        return originalDofile(name)
    end
    if source:sub(1, 2) == "#@" then
        source = source:sub(assert(source:find("\\n", 1, true)) + 1)
    end
    return assert(loadstring(source, "@" .. name))()
end
dofile("HeadlessWrapper.lua")
dofile = originalDofile
wrapperSource, graphicsSource = nil, nil
assert(build, "PoB could not initialise the local engine")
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
    if %s then
        local main = build.calcsTab.mainEnv.player.mainSkill
        local effects = assert(io.open(file .. ".effects", "wb"))
        for _, effect in ipairs(main.effectList) do
            effects:write(effect.grantedEffect.id, "\\n")
        end
        effects:close()
        local cooldown = build.calcsTab.mainEnv.player.output.Cooldown
        if type(cooldown) == "number" and cooldown > 0 then
            local cd = assert(io.open(file .. ".cooldown", "wb"))
            cd:write(tostring(cooldown))
            cd:close()
        end
    end
end
""" % (count, b"true" if (folder / "generated").exists() else b"false")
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


def validate_generated(root, observed, effects):
    """Reject PoB fallbacks, disabled links, removed gear or a repaired tree."""
    expected = [g.get("skillId") for g in root.findall("Skills/SkillSet/Skill/Gem")]
    if (
        not expected
        or not effects
        or effects[0] != expected[0]
        or not set(expected) <= set(effects)
    ):
        raise ValueError("inactive main skill or support")
    before = one(root, "Tree/Spec")
    after = one(observed, "Tree/Spec")
    if before.get("treeVersion") != after.get("treeVersion") or set(
        before.get("nodes", "").split(",")
    ) != set(after.get("nodes", "").split(",")):
        raise ValueError("passive tree changed")

    def attributes(spec, key):
        attr = spec.find("Overrides/AttributeOverride")
        return (
            set(filter(None, attr.get(key, "").split(",")))
            if attr is not None
            else set()
        )

    for key in ("strNodes", "dexNodes", "intNodes"):
        if attributes(before, key) != attributes(after, key):
            raise ValueError("attribute choices changed")
    slots = {
        s.get("name"): s.get("itemId") for s in observed.findall("Items/ItemSet/Slot")
    }
    for slot in root.findall("Items/ItemSet/Slot"):
        if slots.get(slot.get("name")) != slot.get("itemId"):
            raise ValueError("lost equipment")
    gems = one(observed, "Skills/SkillSet").find("Skill")

    def identity(group):
        return [
            (g.get("skillId"), g.get("level"), g.get("enabled") != "false")
            for g in group.findall("Gem")
        ]

    if (
        gems is None
        or gems.get("enabled") == "false"
        or identity(gems) != identity(one(root, "Skills/SkillSet/Skill"))
    ):
        raise ValueError("gem group changed")


def rebalance(root, stats):
    """Reassign existing +5 attribute choices only. Re-measure every change."""
    node = root.find("Tree/Spec/Overrides/AttributeOverride")
    if node is None:
        return False
    attrs = ["Str", "Dex", "Int"]
    values = {
        s.get("stat"): float(s.get("value"))
        for s in stats
        if s.get("stat") in attrs + ["Req" + a for a in attrs]
    }
    if not all(a in values for a in attrs) or not all(
        map(math.isfinite, values.values())
    ):
        return False
    pools = {
        a: list(filter(None, node.get(a.lower() + "Nodes", "").split(",")))
        for a in attrs
    }
    spare = {a: values[a] - values.get("Req" + a, 0) for a in attrs}
    moved = False
    for target in sorted(attrs, key=spare.get):
        while spare[target] < 0:
            donors = [a for a in attrs if spare[a] >= 5 and pools[a]]
            if not donors:
                break
            donor = max(donors, key=spare.get)
            pools[target].append(pools[donor].pop())
            spare[target] += 5
            spare[donor] -= 5
            moved = True
    if moved:
        for a in attrs:
            node.set(a.lower() + "Nodes", ",".join(pools[a]))
    return moved


def measure(engine, folder, inputs, generated):
    if generated:
        (folder / "generated").touch()
    for i, (_, root) in enumerate(inputs, 1):
        ET.ElementTree(root).write(
            folder / f"{i}.xml", encoding="utf-8", xml_declaration=True
        )
    calculate(engine, folder, len(inputs))
    for i, (row, root) in enumerate(inputs, 1):
        calculated = read_xml(folder / f"{i}.out")
        original = one(root, "Build")
        observed = one(calculated, "Build")
        for key in ("level", "className", "ascendClassName", "mainSocketGroup"):
            if original.get(key) != observed.get(key):
                raise ValueError(f"PoB changed {key} in variant {i}")
        stats = calculated.findall("Build/PlayerStat")
        dps = next(
            (float(s.get("value", "0")) for s in stats if s.get("stat") == "TotalDPS"),
            0,
        )
        if not math.isfinite(dps) or dps <= 0:
            if generated:
                print(f"Skipped variant {i}. No positive main skill DPS.")
                continue
            raise ValueError(
                f"PoB did not return positive main skill DPS for variant {i}"
            )
        if generated:
            cd = folder / f"{i}.cooldown"
            if cd.is_file() and not any(n.get("stat") == "Cooldown" for n in stats):
                value = float(cd.read_text(encoding="ascii"))
                if math.isfinite(value) and value > 0:
                    stats.append(
                        ET.Element("PlayerStat", stat="Cooldown", value=str(value))
                    )
            effects = (folder / f"{i}.effects").read_text(encoding="utf8").splitlines()
            try:
                validate_generated(root, calculated, effects)
            except ValueError as reason:
                print(f"Skipped variant {i}. {reason}")
                continue
        yield row, root, stats


def package(recipe, engine, folder, destination):
    version = (engine / "changelog.txt").read_text(encoding="utf-8-sig").splitlines()[0]
    generated = (
        recipe.get("format") == "exile-search/1"
        and recipe.get("generatedBy") == "architect/1"
    )
    inputs = list(generate(recipe, folder))
    rows = []
    for attempt in range(2):
        retry = []
        if not inputs:
            break
        with tempfile.TemporaryDirectory(
            prefix="exile-", dir=destination.parent
        ) as tmp:
            for row, root, stats in measure(engine, Path(tmp), inputs, generated):
                if generated and attempt == 0 and rebalance(root, stats):
                    retry.append((row, root))
                    continue
                one(root, "Build").extend(stats)
                row["xml"] = ET.tostring(root, encoding="unicode")
                if len(row["xml"]) > 1_500_000:
                    raise ValueError("Variant exceeds the XML size limit")
                rows.append(row)
        if retry:
            print(
                f"Recalculating {len(retry)} variants after reallocating attribute nodes."
            )
        inputs = retry
    if not rows:
        raise ValueError(
            "No measurable variants remained. Check the skill, gear and PoB2 version."
        )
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
