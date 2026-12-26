import base64
import json
import xml.etree.ElementTree as ET
import zlib

import pytest

from scripts import architect

BUILD = """<PathOfBuilding2><Build level="90" mainSocketGroup="1">
<PlayerStat stat="TotalDPS" value="999"/><MinionStat stat="TotalDPS" value="888"/></Build>
<Notes>private</Notes><Import/><Items><Item id="5">Rarity: Rare
Example
Unique ID: private
Wand</Item></Items></PathOfBuilding2>"""


def test_combinations_and_donor_do_not_touch_inputs(tmp_path):
    base = tmp_path / "sample.xml"
    base.write_text(BUILD)
    (tmp_path / "donor.xml").write_text(
        BUILD.replace('id="5"', 'id="7"').replace("Example", "Swap")
    )
    recipe = {
        "bases": [{"name": "A", "file": base.name, "scenario": "Test", "buttons": 1}],
        "axes": [
            [{}, {"name": "B", "set": {"Build": {"level": 88}}, "buttons": 1}],
            [
                {},
                {
                    "name": "C",
                    "needs": ["Wand"],
                    "copy": [
                        {"file": "donor.xml", "from": "Items/Item", "to": "Items/Item"}
                    ],
                },
            ],
        ],
    }
    results = list(architect.generate(recipe, tmp_path))
    assert len(results) == 4
    meta, root = results[-1]
    assert meta == {
        "name": "A · B · C",
        "scenario": "Test",
        "needs": ["Wand"],
        "buttons": 2,
    }
    assert root.find("Build").get("level") == "88"
    item = root.find("Items/Item")
    assert item.get("id") == "5" and "Swap" in item.text
    for removed in [b"Import", b"private", b"PlayerStat", b"MinionStat", b"Unique ID"]:
        assert removed not in ET.tostring(root)
    assert base.read_text() == BUILD
    recipe["axes"] = [[{}] * 513]
    with pytest.raises(ValueError):
        list(architect.generate(recipe, tmp_path))


def test_browser_job_uses_fresh_stats_and_exclusive_destination(tmp_path, monkeypatch):
    recipe = {
        "format": "exile-search/1",
        "assumptions": "example",
        "rows": [
            {
                "name": "A",
                "scenario": "Test",
                "needs": [],
                "buttons": None,
                "xml": BUILD,
                "file": "ignored.xml",
            }
        ],
    }
    (tmp_path / "changelog.txt").write_text("Example")
    dest = tmp_path / "measured.xarch"

    def engine(_engine, folder, count):
        assert count == 1
        assert "PlayerStat" not in (folder / "1.xml").read_text()
        (folder / "1.out").write_text(BUILD.replace("999", "123"))

    monkeypatch.setattr(architect, "calculate", engine)
    architect.package(recipe, tmp_path, tmp_path, dest)
    encoded = dest.read_text()
    assert encoded.startswith("XARCH1:")
    data = json.loads(zlib.decompress(base64.b64decode(encoded[7:])))
    assert data["engine"] == "Example"
    row = data["rows"][0]
    assert "file" not in row
    assert (
        'value="123"' in row["xml"]
        and "private" not in row["xml"]
        and "999" not in row["xml"]
    )
    with pytest.raises(FileExistsError):
        architect.package(recipe, tmp_path, tmp_path, dest)
    assert dest.read_text() == encoded
    monkeypatch.setattr(
        architect,
        "calculate",
        lambda e, f, c: (f / "1.out").write_text(BUILD.replace("999", "0")),
    )
    with pytest.raises(ValueError, match="positive"):
        architect.package(recipe, tmp_path, tmp_path, tmp_path / "bad.xarch")
    assert not (tmp_path / "bad.xarch").exists()


def test_invalid_input(tmp_path):
    for data in [
        b"<!DOCTYPE a><PathOfBuilding2><Build/></PathOfBuilding2>",
        b"<Other/>",
        b"x" * 1500001,
    ]:
        with pytest.raises(ValueError):
            architect.parse_xml(data)
    with pytest.raises(ValueError):
        list(architect.generate({"format": "exile-search/1", "rows": []}, tmp_path))
    with pytest.raises(ValueError):
        architect.one(ET.fromstring(BUILD), "Missing")


DRAFT = """<PathOfBuilding2>
<Build level="85" mainSocketGroup="1" className="Sorceress" ascendClassName="Stormweaver"/>
<Tree><Spec treeVersion="1_0" nodes="1,2,3"><Overrides>
<AttributeOverride strNodes="" dexNodes="" intNodes="2,3"/>
</Overrides></Spec></Tree>
<Skills><SkillSet id="1"><Skill enabled="true">
<Gem skillId="Spell" level="17"/><Gem skillId="Fast" level="1"/>
</Skill></SkillSet></Skills>
<Items><ItemSet id="1"><Slot name="Weapon 1" itemId="1"/></ItemSet></Items>
</PathOfBuilding2>"""


def test_generated_batch_rechecks_spent_points_and_skips_invalid_trials(
    tmp_path, monkeypatch
):
    recipe = {
        "format": "exile-search/1",
        "generatedBy": "architect/1",
        "assumptions": "example",
        "rows": [
            {
                "name": str(i),
                "scenario": "Normal",
                "needs": ["Wand"],
                "buttons": 1,
                "xml": DRAFT,
            }
            for i in range(4)
        ],
    }
    calls = []

    def engine(_engine, folder, count):
        assert (folder / "generated").exists()
        calls.append(count)
        for i in range(1, count + 1):
            root = ET.parse(folder / f"{i}.xml")
            assert not root.findall("Build/PlayerStat")
            if len(calls) == 2:
                override = root.find("Tree/Spec/Overrides/AttributeOverride")
                assert override.get("strNodes") == "3"
                assert override.get("intNodes") == "2"
            stats = {
                "Str": 15 if len(calls) == 1 else 20,
                "ReqStr": 20,
                "Int": 150 if len(calls) == 1 else 145,
                "ReqInt": 145,
                "Dex": 10,
                "TotalDPS": 0 if i == 2 else len(calls) * 100,
            }
            for key, value in stats.items():
                ET.SubElement(
                    root.find("Build"), "PlayerStat", stat=key, value=str(value)
                )
            if i == 4:
                root.find("Tree/Spec").set("nodes", "1")
            root.write(folder / f"{i}.out")
            (folder / f"{i}.effects").write_text(
                "Spell\n" if i == 3 else "Spell\nFast\n"
            )

    (tmp_path / "changelog.txt").write_text("Fixture")
    monkeypatch.setattr(architect, "calculate", engine)
    dest = tmp_path / "generated.xarch"
    architect.package(recipe, tmp_path, tmp_path, dest)
    rows = json.loads(zlib.decompress(base64.b64decode(dest.read_text()[7:])))["rows"]
    assert calls == [4, 1]
    assert [r["name"] for r in rows] == ["0"]
    assert 'value="200"' in rows[0]["xml"] and 'value="100"' not in rows[0]["xml"]
    assert 'strNodes="3"' in rows[0]["xml"]
    assert recipe["rows"][0]["xml"] == DRAFT


@pytest.mark.parametrize(
    "field,replacement",
    [
        ('level="17"', 'level="1"'),
        ('enabled="true"', 'enabled="false"'),
        ('itemId="1"', 'itemId="0"'),
        ('intNodes="2,3"', 'intNodes="2"'),
    ],
)
def test_generated_identity_checks(field, replacement):
    with pytest.raises(ValueError):
        architect.validate_generated(
            ET.fromstring(DRAFT),
            ET.fromstring(DRAFT.replace(field, replacement)),
            ["Spell", "Fast"],
        )
