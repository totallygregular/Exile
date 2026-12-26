import json
import xml.etree.ElementTree as ET
from copy import deepcopy

import httpx
import pytest

from exile import economy
from scripts import architect


def test_market_is_public_bounded_and_exact(monkeypatch):
    requests = []

    def get(client, url):
        requests.append(url)
        if url == economy.API:
            return [{"Value": "League one", "BaseCurrencyApiId": "exalted"}]
        return [
            {"Text": "Exalted Orb", "CurrentPrice": 1},
            {"Text": "Divine Orb", "CurrentPrice": 22},
            {"Text": "Same Base", "CurrentPrice": 12},
            {"Text": "Same Base", "CurrentPrice": 2},
            {"Text": "Test", "CurrentPrice": 0},
            {"Text": "Other", "CurrentPrice": float("inf")},
        ]

    monkeypatch.setattr(economy, "get_list", get)
    monkeypatch.delenv("ALL_PROXY", raising=False)
    monkeypatch.delenv("all_proxy", raising=False)
    with pytest.raises(ValueError):
        economy.download("private/path")
    assert requests == [economy.API]
    assert economy.download("League one") == {"exalted orb": 1, "divine orb": 22}
    assert requests[-1] == economy.API + "/League%20one/Items"


def test_expiring_cache_never_crosses_leagues(tmp_path, monkeypatch):
    monkeypatch.setattr(economy.store, "HOME", tmp_path)
    clock = 1_700_000_000
    monkeypatch.setattr(economy.time, "time", lambda: clock)
    monkeypatch.setattr(
        economy, "download", lambda league: {"exalted orb": 1, "divine orb": 200}
    )
    state, data = economy.snapshot("A")
    assert state == "fresh"

    def offline(_):
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(economy, "download", offline)
    assert economy.snapshot("A") == ("cached", data)
    clock += economy.REFRESH
    assert economy.snapshot("A") == ("fallback", data)
    assert economy.snapshot("B") == ("unavailable", {})
    clock += economy.EXPIRY
    assert economy.snapshot("A") == ("unavailable", {})
    assert economy.snapshot("") == ("off", {})


def test_frozen_prices_and_caps(monkeypatch):
    monkeypatch.setattr(
        economy,
        "snapshot",
        lambda league: (
            "fresh",
            {
                "prices": {
                    "divine orb": 100,
                    "hat cap": 20,
                    "uncut skill gem (level 19)": 1,
                },
                "fetched": 501,
            },
        ),
    )
    needs = [
        {"name": "Hat", "kind": "unique", "token": "Hat Cap"},
        {"name": "Gem", "kind": "gem", "token": "Uncut Skill Gem (Level 19)"},
        {"name": "Boots", "kind": "rare"},
        {"name": "Owned", "kind": "rare", "manual": 0},
    ]

    def price(cap, **changes):
        options = {
            "unit": "Divine Orb",
            "focus": "Balanced",
            "league": "A",
            "rounds": 1,
            "rareAllowance": 20,
            "cap": cap,
        }
        options.update(changes)
        batch = {
            "options": options,
            "offers": [
                {"name": "A", "main": "Skill", "focus": "Damage", "needs": needs}
            ],
            "recipe": json.dumps({"rows": [{"name": "A"}]}),
        }
        economy.price_batch(batch)
        return json.loads(batch["recipe"])

    detail = price(1)["lab"]["quotes"]["A"]
    assert detail["total"] == pytest.approx(0.41)
    assert [l["source"] for l in detail["lines"]] == [
        "market",
        "uncut",
        "allowance",
        "manual",
    ]
    assert not price(0)["rows"]
    assert not price(1, rareAllowance=0)["rows"]
    assert not price(1, unit="Gold")["rows"]
    needs.append({"name": "Mystery", "kind": "unique", "token": "Hat"})
    assert not price(9999)["rows"]
    assert "total" not in price(None)["lab"]["quotes"]["A"]
    for item in needs:
        item["manual"] = 0
    assert price(0)["rows"]


def test_feedback_selects_leaders_crosses_trees_and_keeps_baselines(monkeypatch):
    inputs = []
    lab = {"rounds": 2, "report": {"focus": "Damage"}, "quotes": {}, "flexTree": []}
    for n in range(16):
        name = str(n)
        lab["quotes"][name] = {
            "main": str(n % 8),
            "focus": "Balanced" if n < 8 else "Speed",
        }
        lab["flexTree"].append(name)
        for scenario in ("Normal enemy", "Pinnacle boss"):
            inputs.append(
                (
                    {"name": name, "scenario": scenario, "buttons": 1},
                    ET.fromstring(
                        f'<PathOfBuilding2><Build/><Items/><Skills/><Tree><Spec nodes="{name}"/></Tree></PathOfBuilding2>'
                    ),
                )
            )

    def measure(batch, *_):
        rows = []
        for row, root in batch:
            build = root.find("Build")
            ET.SubElement(
                build, "PlayerStat", stat="TotalDPS", value=str(int(row["name"]) + 1)
            )
            if row["name"] == "5":
                ET.SubElement(build, "PlayerStat", stat="ReqStr", value="999")
            rows.append({**row, "xml": ET.tostring(root, encoding="unicode")})
        return rows

    monkeypatch.setattr(architect, "run_batch", measure)
    strict = {**deepcopy(lab), "goals": {"dps": 80000, "basis": "combined"}}
    near = architect.optimise(deepcopy(inputs), strict, None, None)
    assert len(near) == 24
    assert all("winner" not in step for step in strict["report"]["history"])
    assert all(
        "score" not in row["lab"] and row["lab"]["misses"] == ["Boss DPS"]
        for row in near
    )
    assert any(row["lab"].get("parent") for row in near)
    rows = architect.optimise(inputs, lab, None, None)
    assert len(rows) == 24
    assert [step["tested"] for step in lab["report"]["history"]] == [6, 3, 3]
    assert lab["report"]["history"][0]["winner"] == "4"
    new = next(r for r in rows if r["name"] == "12")
    assert new["lab"]["parent"] == "4" and new["lab"]["inherited"]
    assert ET.fromstring(new["xml"]).find("Tree/Spec").get("nodes") == "4"
    assert all(r["lab"].get("parent") != "5" for r in rows)
    assert lab["report"]["history"][-1]["score"] >= 13


def test_reevaluating_second_group_requires_its_effects_and_preserves_first():
    root = ET.fromstring(
        '<PathOfBuilding2><Build mainSocketGroup="2"/><Tree><Spec/></Tree><Skills><SkillSet><Skill><Gem skillId="First"/></Skill><Skill><Gem skillId="Second"/><Gem skillId="Link"/></Skill></SkillSet></Skills></PathOfBuilding2>'
    )
    saved = deepcopy(root)
    architect.validate_generated(root, saved, ["Second", "Link"])
    with pytest.raises(ValueError):
        architect.validate_generated(root, saved, ["Second"])
    saved.find("Skills/SkillSet/Skill/Gem").set("skillId", "Other")
    with pytest.raises(ValueError):
        architect.validate_generated(root, saved, ["Second", "Link"])


def test_ammunition_requires_the_corresponding_shot_and_every_link():
    load = "HighVelocityRoundsAmmoPlayer"
    fire = "HighVelocityRoundsPlayer"
    root = ET.fromstring(
        f'<PathOfBuilding2><Build/><Tree><Spec/></Tree><Skills><SkillSet><Skill><Gem skillId="{load}"/><Gem skillId="Link"/></Skill></SkillSet></Skills></PathOfBuilding2>'
    )
    architect.validate_generated(root, deepcopy(root), [fire, "Link"])
    for effects in [
        [load, "Link"],
        ["ExplosiveShotPlayer", "Link"],
        [fire],
        ["DefaultAttack", fire, "Link"],
    ]:
        with pytest.raises(ValueError):
            architect.validate_generated(root, deepcopy(root), effects)


def test_average_is_not_dps_and_sustain_uses_the_ammo_reload_cost_rate():
    stats = {
        "TotalDPS": 100,
        "TotalDotDPS": 20,
        "CombinedDPS": 40,
        "AverageOnly": 1,
        "Speed": 4,
        "ManaCost": 50,
        "ManaPerSecondCost": 20,
        "ManaUnreserved": 75,
        "ManaRegenRecovery": 5,
    }
    assert architect.damage_metrics(stats) == {
        "hit": 100,
        "combined": 120,
        "sustained": 60,
    }
    del stats["AverageOnly"]
    assert architect.damage_metrics(stats)["combined"] == 40
    assert "sustained" not in architect.damage_metrics({**stats, "LifeCost": 1})
    del stats["ManaRegenRecovery"]
    assert "sustained" not in architect.damage_metrics(stats)


def test_all_targets_require_matching_measured_stats_and_real_caps():
    goals = {"basis": "sustained", "dps": 80000, "ehp": 4000, "capped": True}
    stats = {
        "TotalDPS": 75000,
        "CombinedDPS": 80000,
        "TotalEHP": 4000,
        "ManaCost": 0,
        "Speed": 1,
    }
    for element in ("Fire", "Cold", "Lightning"):
        stats[element + "Resist"] = 75
        stats["Missing" + element + "Resist"] = 0
    assert architect.assess(stats, goals)[1:] == ([], 1)
    del stats["MissingColdResist"]
    _, misses, coverage = architect.assess(
        {**stats, "TotalEHP": 3999, "MissingFireResist": 3, "LightningResist": 74},
        {**goals, "basis": "hit"},
    )
    assert misses == [
        "Boss DPS",
        "Effective HP",
        "Fire resistance",
        "Cold resistance",
        "Lightning resistance",
    ]
    assert coverage < 1


@pytest.mark.parametrize("name", ["ArtilleryBallista", "SiegeBallista"])
def test_ballista_requires_its_projectile_profile_and_links(name):
    place, bolt = name + "Player", name + "ProjectilePlayer"
    root = ET.fromstring(
        f'<PathOfBuilding2><Build/><Tree><Spec/></Tree><Skills><SkillSet><Skill mainActiveSkill="2"><Gem skillId="{place}"/><Gem skillId="Link"/></Skill></SkillSet></Skills></PathOfBuilding2>'
    )
    architect.validate_generated(root, deepcopy(root), [bolt, "Link"])
    for effects in ([place, "Link"], [bolt], ["DefaultAttack", bolt, "Link"]):
        with pytest.raises(ValueError):
            architect.validate_generated(root, deepcopy(root), effects)
    root.find("Skills/SkillSet/Skill").set("mainActiveSkill", "1")
    with pytest.raises(ValueError):
        architect.validate_generated(root, deepcopy(root), [bolt, "Link"])
