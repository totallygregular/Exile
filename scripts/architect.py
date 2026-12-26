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

AMMUNITION = json.loads(
    (Path(__file__).resolve().parents[1] / "src/ammunition.json").read_text(
        encoding="utf8"
    )
)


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
%s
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
        local output = build.calcsTab.mainEnv.player.output
        local rate = output.CastRate or (output.MainHand and output.MainHand.CastRate)
        if type(rate) == "number" and rate > 0 then
            local fileRate = assert(io.open(file .. ".rate", "wb"))
            fileRate:write(tostring(rate))
            fileRate:close()
        end
        local cooldown = output.Cooldown
        if type(cooldown) == "number" and cooldown > 0 then
            local cd = assert(io.open(file .. ".cooldown", "wb"))
            cd:write(tostring(cooldown))
            cd:close()
        end
        inspectParts(file)
    end
end
""" % (
                    Path(__file__).resolve().with_name("components.lua").read_bytes(),
                    count,
                    b"true" if (folder / "generated").exists() else b"false",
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


def validate_generated(root, observed, effects):
    """Reject PoB fallbacks, disabled links, removed gear or a repaired tree."""
    groups = root.findall("Skills/SkillSet/Skill")
    selected = int(one(root, "Build").get("mainSocketGroup", "1")) - 1
    if not 0 <= selected < len(groups):
        raise ValueError("invalid selected skill")
    expected = [g.get("skillId") for g in groups[selected].findall("Gem")]
    if expected and expected[0] in AMMUNITION:
        mapping = AMMUNITION[expected[0]]
        if mapping.get("slot") and groups[selected].get("mainActiveSkill") != str(
            mapping["slot"]
        ):
            raise ValueError("Ballista projectile not selected")
        expected[0] = mapping["fire"]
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
    saved = one(observed, "Skills/SkillSet").findall("Skill")

    def identity(group):
        return [
            (g.get("skillId"), g.get("level"), g.get("enabled") != "false")
            for g in group.findall("Gem")
        ]

    if len(saved) < len(groups) or any(
        g.get("enabled") == "false" or identity(g) != identity(src)
        for g, src in zip(saved, groups)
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


def read_parts(path):
    parts = []
    if not path.is_file():
        return parts
    for raw in path.read_text(encoding="utf8").splitlines()[:8]:
        kind, effect, label, *fields = raw.split("\t")
        stats = {}
        for field in fields:
            key, value = field.split("=", 1)
            try:
                number = float(value)
            except ValueError:
                continue
            if math.isfinite(number):
                stats[key] = number
        parts.append(
            {"kind": kind, "effect": effect, "label": label or effect, "stats": stats}
        )
    return parts


def measure(engine, folder, inputs, generated):
    if generated:
        (folder / "generated").touch()
    for i, (meta, root) in enumerate(inputs, 1):
        if (
            generated
            and meta.get("scenario") == "Pinnacle boss"
            and one(root, "Build").get("mainSocketGroup", "1") == "1"
        ):
            (folder / f"{i}.detail").touch()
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
            rate = folder / f"{i}.rate"
            if rate.is_file():
                value = float(rate.read_text(encoding="ascii"))
                if math.isfinite(value) and value > 0:
                    stats.append(
                        ET.Element("PlayerStat", stat="ActionRate", value=str(value))
                    )
            effects = (folder / f"{i}.effects").read_text(encoding="utf8").splitlines()
            try:
                validate_generated(root, calculated, effects)
            except ValueError as reason:
                print(f"Skipped variant {i}. {reason}")
                continue
            parts = read_parts(folder / f"{i}.parts")
            if parts:
                if parts[0]["effect"] != effects[0]:
                    continue
                if original.get("mainSocketGroup", "1") == "1":
                    row["parts"] = parts
                recorded = {s.get("stat") for s in stats}
                stats.extend(
                    ET.Element("PlayerStat", stat=key, value=str(value))
                    for key, value in parts[0]["stats"].items()
                    if key not in recorded
                )
        yield row, root, stats


def run_batch(inputs, engine, destination, generated):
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
    return rows


def values(stats):
    return {
        s.get("stat"): float(s.get("value"))
        for s in stats
        if math.isfinite(float(s.get("value")))
    }


def damage_metrics(stats):
    # Some parts report CombinedDPS in damage per activation. Never rank that as a rate.
    hit = stats.get("TotalDPS", 0)
    combined = stats.get("CombinedDPS")
    if stats.get("AverageOnly") or combined is None:
        combined = hit + stats.get("TotalDotDPS", 0)
    result = {"hit": hit, "combined": combined}
    cost = stats.get("ManaPerSecondCost")
    if cost is None and "ManaCost" in stats and "Speed" in stats:
        cost = stats["ManaCost"] * stats["Speed"]
    pool, regen = stats.get("ManaUnreserved"), stats.get("ManaRegenRecovery")
    if stats.get("LifeCost", 0) > 0:
        return result
    if cost == 0:
        result["sustained"] = combined
    elif (
        cost
        and cost > 0
        and pool is not None
        and regen is not None
        and pool >= stats.get("ManaCost", 0)
    ):
        result["sustained"] = combined * min(
            1, max(0, (pool + 15 * regen) / (15 * cost))
        )
    return result


def assess(boss, goals):
    rates = damage_metrics(boss)
    dps = rates.get(goals.get("basis", "hit"))
    misses = []
    coverage = 1.0
    for label, value, target in (
        ("Boss DPS", dps, goals.get("dps", 0)),
        ("Effective HP", boss.get("TotalEHP"), goals.get("ehp", 0)),
    ):
        if target and (value is None or value < target):
            misses.append(label)
            coverage *= max(0, (value or 0) / target)
    if goals.get("capped"):
        for element in ("Fire", "Cold", "Lightning"):
            value = boss.get(element + "Resist")
            missing = boss.get("Missing" + element + "Resist")
            if value is None or value < 75 or missing != 0:
                misses.append(element + " resistance")
                coverage *= (
                    max(0, (value or 0) / max(75, (value or 0) + (missing or 0)))
                    if missing is not None
                    else 0
                )
    if dps is None and "Boss DPS" not in misses:
        misses.append("Boss DPS unavailable")
    return rates, misses, coverage


def objective(pair, focus, goals=None):
    """Only a usable, unchanged pair can guide the following round."""
    if len(pair) != 2 or {r["scenario"] for r in pair} != {
        "Normal enemy",
        "Pinnacle boss",
    }:
        return None
    setups = []
    for row in pair:
        xml = parse_xml(row["xml"].encode())
        v = values(xml.findall("Build/PlayerStat"))
        if (
            any(v.get(a, 0) < v.get("Req" + a, 0) for a in ("Str", "Dex", "Int"))
            or v.get("SpiritUnreserved", 0) < 0
            or v.get("ManaUnreserved", 0) < v.get("ManaCost", 0)
        ):
            return None
        setups.append([ET.tostring(one(xml, k)) for k in ("Tree", "Skills", "Items")])
        if row["scenario"] == "Pinnacle boss":
            boss = v
    if setups[0] != setups[1]:
        return None
    hit = damage_metrics(boss).get((goals or {}).get("basis", "hit"), 0)
    floor = min(
        boss.get(k + "MaximumHitTaken", 0)
        for k in ("Physical", "Lightning", "Cold", "Fire")
    )
    result = {
        "Damage": hit,
        "Defence": floor,
        "Speed": boss.get("Speed", 0),
        "Balanced": math.sqrt(max(0, hit * floor)),
    }[focus]
    return result if result > 0 and math.isfinite(result) else None


def optimise(inputs, lab, engine, destination):
    quotes, report = lab["quotes"], lab["report"]
    rounds = lab["rounds"]
    if rounds not in (0, 1, 2):
        raise ValueError("Invalid round count")
    pool = list(dict.fromkeys(row["name"] for row, _ in inputs))
    remaining = min(12, len(pool))
    scores = {}
    feasible = {}

    # Only mix trees within the same ascendancy and mechanic.
    def family(name):
        q = quotes[name]
        return q["main"], q.get("ascendancy"), q.get("link", {}).get("id")

    goals = lab.get("goals", {})
    history = []
    rows = []
    for turn in range(rounds + 1):
        if not remaining:
            break
        # Keep budget for follow-ups. Diversify the first sweep across main skills.
        count = math.ceil(remaining / (rounds + 1 - turn))
        if not turn and len(pool) > 12:
            count = (12, 8, 6)[rounds]
        leaders = sorted(
            scores, key=lambda name: (name in feasible, scores[name]), reverse=True
        )
        by_main = {}
        for name in leaders:
            by_main.setdefault(family(name), name)
        picked = {}
        visits = {}

        def preference(name, by_main=by_main, visits=visits):
            q = quotes[name]
            main = family(name)
            parent = by_main.get(main)
            return (
                visits.get(main, 0),
                parent not in feasible,
                -scores.get(parent, 0),
                bool(parent and q["focus"] == quotes[parent]["focus"]),
                q["focus"] != report["focus"],
            )

        for _ in range(count):
            name = min(pool, key=preference)
            pool.remove(name)
            main = family(name)
            picked[name] = by_main.get(main)
            visits[main] = visits.get(main, 0) + 1
        batch = [item for item in inputs if item[0]["name"] in picked]
        # Cross the leader's validated tree with the next locally priced gear and links.
        # Keep the original route when it supplies a required keyword. Leave alternate
        # rounds free to explore different routes.
        inherited = set()
        if turn == 1:
            for row, root in batch:
                name = row["name"]
                parent = picked[name]
                if not parent or name not in lab.get("flexTree", []):
                    continue
                leader = next(r for r in rows if r["name"] == parent)
                tree = one(parse_xml(leader["xml"].encode()), "Tree")
                previous = one(root, "Tree")
                root.insert(list(root).index(previous), tree)
                root.remove(previous)
                inherited.add(name)
        new = run_batch(batch, engine, destination, True)
        for name, parent in picked.items():
            pair = [row for row in new if row["name"] == name]
            score = objective(pair, report["focus"], goals)
            boss = next(
                (row for row in pair if row["scenario"] == "Pinnacle boss"), None
            )
            rates, misses, coverage = {}, [], 0
            if boss:
                stats = values(
                    parse_xml(boss["xml"].encode()).findall("Build/PlayerStat")
                )
                rates, misses, coverage = assess(stats, goals)
            if score is not None:
                # Under-target results may guide the next pass, never the leaderboard.
                scores[name] = score * coverage
                if not misses:
                    feasible[name] = score
            for row in pair:
                info = {"quote": quotes[name], "round": turn, "report": report}
                if parent:
                    info["parent"] = parent
                if name in inherited:
                    info["inherited"] = True
                if name in feasible:
                    info["score"] = score
                info["misses"] = misses
                if row is boss:
                    info["rates"] = rates
                row["lab"] = info
        rows.extend(new)
        remaining -= count
        step = {"tested": count}
        if feasible:
            winner = max(feasible, key=feasible.get)
            step.update(winner=winner, score=feasible[winner])
        history.append(step)
    report["history"] = history

    # Reuse the final tree (including any attribute repair) and reselect group two.
    other = []
    for row in rows:
        if row["scenario"] != "Pinnacle boss" or row["buttons"] != 2:
            continue
        root = parse_xml(row["xml"].encode())
        build = one(root, "Build")
        for stat in build.findall("PlayerStat"):
            build.remove(stat)
        build.set("mainSocketGroup", "2")
        other.append((row, root))
    if other:
        keys = {
            "TotalDPS",
            "ManaCost",
            "ManaUnreserved",
            "ManaRegenRecovery",
            "Speed",
            "ActionRate",
            "Cooldown",
            "LifeCost",
            "ManaPerSecondCost",
            "ReloadTime",
            "BoltCount",
            "EffectiveBoltCount",
            "TotalDotDPS",
            "CombinedDPS",
            "AverageOnly",
        }
        with tempfile.TemporaryDirectory(
            prefix="exile-", dir=destination.parent
        ) as tmp:
            for row, _, stats in measure(engine, Path(tmp), other, True):
                row["lab"]["secondary"] = {
                    k: v for k, v in values(stats).items() if k in keys
                }
    return rows


def package(recipe, engine, folder, destination):
    version = (engine / "changelog.txt").read_text(encoding="utf-8-sig").splitlines()[0]
    generated = (
        recipe.get("format") == "exile-search/1"
        and recipe.get("generatedBy") == "architect/1"
    )
    inputs = list(generate(recipe, folder))
    rows = (
        optimise(inputs, recipe["lab"], engine, destination)
        if generated and "lab" in recipe
        else run_batch(inputs, engine, destination, generated)
    )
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
