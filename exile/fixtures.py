"""Synthetic data for the isolated demo and tests only."""

from datetime import datetime, timedelta, timezone

from . import store as s
from .importer import snapshot


def ago(minutes):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutes)).isoformat()


def doc(
    name="Vaelith",
    code="Sorceress1",
    level=92,
    league="Dawn of Ash",
    weapon="Tempest Call",
):
    return {
        "character": {
            "name": name,
            "id": "test-" + name,
            "class": code,
            "league": league,
            "level": level,
            "equipment": [
                {
                    "inventoryId": "Weapon",
                    "name": weapon,
                    "typeLine": "Attuned Wand",
                    "rarity": "Rare",
                    "sockets": [{}],
                    "socketedItems": [{"typeLine": "Storm Rune"}],
                    "explicitMods": [
                        {"description": "+3 to Level of all [Lightning] Spell Skills"}
                    ],
                },
                {
                    "inventoryId": "Helm",
                    "name": "Veil of Winter",
                    "typeLine": "Silk Hood",
                    "rarity": "Unique",
                    "implicitMods": ["+20 to maximum Mana"],
                },
                {"inventoryId": "Weapon2", "typeLine": "Ash Staff"},
            ],
            "jewels": [
                {
                    "inventoryId": "PassiveJewels",
                    "typeLine": "Sapphire",
                    "name": "Cold Heart",
                }
            ],
            "passives": {"hashes": [4, 16], "specialisations": {"set1": [30]}},
            "skills": [
                {"typeLine": "Spark", "socketedItems": [{"typeLine": "Acceleration"}]}
            ],
        }
    }


def seed():
    league = "Dawn of Ash"
    for name, code, asc, level, l, age in [
        ("Vaelith", "Sorceress1", "Stormweaver", 91, league, 180),
        ("Kaelthorn", "Warrior1", "Titan", 86, league, 310),
        ("Sylvara", "Ranger1", "Deadeye", 74, "Standard", 3000),
        ("Kaelthorn", "Warrior1", "Titan", 87, league, 73),
        ("Vaelith", "Sorceress1", "Stormweaver", 92, league, 4),
    ]:
        key, data = snapshot(
            doc(name, code, level, l, "Ash Branch" if level == 91 else "Tempest Call")
        )
        data.update(ascendancy=asc, nodes={"4": "Shock Chance"})
        s.save("snapshot", key, data, source="pob", at=ago(age))
    for name, n in zip(
        [
            "Exalted Orb",
            "Divine Orb",
            "Chaos Orb",
            "Orb of Alchemy",
            "Regal Orb",
            "Vaal Orb",
        ],
        [342, 18, 127, 86, 54, 32],
    ):
        s.save(
            "currency",
            "",
            dict(name=name, league=league, amount=n, reason="Initial count"),
            at=ago(132),
        )
    s.save(
        "note",
        "test-Vaelith",
        dict(goals=["Cap elemental resistances", "Upgrade the off-hand focus"]),
        at=ago(170),
    )
    s.save(
        "plan",
        "",
        dict(
            name="Lightning Archmage",
            league=league,
            character="Vaelith",
            stage="Active",
            budget=160,
            shopping=[
                dict(name="Everlasting Gaze", cost=40, owned=True),
                dict(name="Mana focus", cost=50),
            ],
        ),
        at=ago(28),
    )
    s.save(
        "item",
        "",
        dict(
            league=league,
            location="Uniques · A4",
            raw="Item Class: Amulets\nRarity: Unique\nEverlasting Gaze\nAzure Amulet\n--------\nRequirements:\nLevel: 39\n--------\n+42 to maximum Mana",
        ),
        at=ago(46),
    )
    with s.connect() as db:
        s.put(db, "watcher", "Synthetic account")
        s.put(db, "imported", ago(4))
