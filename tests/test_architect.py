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
