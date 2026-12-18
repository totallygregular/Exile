"""Local stdio tools. No arbitrary file, URL, SQL or PoB command input."""

from typing import Annotated, Any, Literal

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
from pydantic import Field

from . import store as s
from .bridge import calculations
from .importer import parse_item

mcp = FastMCP("exile-account")
Limit = Annotated[int, Field(ge=1, le=100)]
Version = Annotated[int, Field(ge=0)]


def char(e):
    return e["data"]["raw"]["character"]


def head(e):
    c = char(e)
    return dict(
        id=c["id"],
        snapshot=e["id"],
        at=e["at"],
        name=c["name"],
        league=c["league"],
        level=c["level"],
        base=e["data"]["base"],
        ascendancy=e["data"]["ascendancy"],
        classCode=c["class"],
    )


def history(character):
    return [
        e
        for e in reversed(s.events("snapshot"))
        if character in (char(e)["id"], char(e)["name"])
    ]


def pick(character, snapshot=None):
    for e in history(character):
        if not snapshot or snapshot == e["id"]:
            return e
    raise ValueError("Unknown character or snapshot")


def brief(i):
    return {
        k: i[k]
        for k in ("inventoryId", "x", "name", "typeLine", "rarity", "ilvl", "id")
        if k in i
    }


def row(e):
    return dict(id=e["subject"], version=e["version"], at=e["at"], **e["data"])


def receipt(e):
    return {
        "id": e["subject"],
        "version": e["version"],
        "event": e["id"],
        "saved": e["at"],
    }


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def list_characters(league: str = "") -> list[dict[str, Any]]:
    """Latest imported characters. Use id for subsequent queries."""
    chars = {char(e)["id"]: head(e) for e in s.events("snapshot")}
    return [c for c in chars.values() if not league or c["league"] == league]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_character(
    character: str, snapshot: str = "", detail: bool = False
) -> dict[str, Any]:
    """Summary or complete original API document."""
    e = pick(character, snapshot)
    return e["data"]["raw"] if detail else head(e)


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_character_equipment(
    character: str, snapshot: str = "", slot: str = "", detail: bool = False
) -> list[dict[str, Any]]:
    """Items and jewels. Detail includes modifiers, sockets and runes."""
    c = char(pick(character, snapshot))
    return [
        i if detail else brief(i)
        for i in c["equipment"] + c["jewels"]
        if not slot or slot == i.get("inventoryId")
    ]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_character_skills(
    character: str, snapshot: str = "", detail: bool = False
) -> list[dict[str, Any]]:
    skills = char(pick(character, snapshot))["skills"]
    return (
        skills
        if detail
        else [
            dict(
                skill=i.get("typeLine"),
                supports=[j.get("typeLine") for j in i.get("socketedItems", [])],
            )
            for i in skills
        ]
    )


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_character_passives(
    character: str, snapshot: str = "", detail: bool = False
) -> dict[str, Any]:
    e = pick(character, snapshot)
    p = char(e)["passives"]
    return (
        {"passives": p, "names": e["data"]["nodes"]}
        if detail
        else {"hashes": p["hashes"], "sets": p.get("specialisations")}
    )


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_character_history(
    character: str, limit: Limit = 10, offset: int = 0
) -> list[dict[str, Any]]:
    return [head(e) for e in history(character)[offset : offset + limit]]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def compare_snapshots(character: str, before: str, after: str) -> dict[str, Any]:
    """Use two snapshot ids from history."""
    a, b = (char(pick(character, k)) for k in (before, after))

    def gear(c):
        return {
            f"{i.get('inventoryId', 'Jewel')}:{i.get('x', 0)}": i
            for i in c["equipment"] + c["jewels"]
        }

    x, y = gear(a), gear(b)
    old, new = (set(c["passives"]["hashes"]) for c in (a, b))
    return dict(
        level=[a["level"], b["level"]],
        added=sorted(new - old),
        removed=sorted(old - new),
        skillsChanged=a["skills"] != b["skills"],
        specialisationsChanged=a["passives"].get("specialisations")
        != b["passives"].get("specialisations"),
        equipment={
            k: [brief(x.get(k, {})), brief(y.get(k, {}))]
            for k in x.keys() | y.keys()
            if x.get(k) != y.get(k)
        },
    )


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_currency(
    league: str = "", history: bool = False, limit: Limit = 50
) -> list[dict[str, Any]]:
    records = s.events("currency") if history else list(s.latest("currency").values())
    return [
        row(e) for e in reversed(records) if not league or e["data"]["league"] == league
    ][:limit]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def search_stash(
    query: str = "",
    league: str = "",
    state: str = "",
    rarity: str = "",
    limit: Limit = 25,
    offset: int = 0,
) -> list[dict[str, Any]]:
    results = []
    for e in s.latest("item").values():
        d = row(e)
        raw = d.pop("raw")
        item = parse_item(raw)
        if (
            (not league or league == d["league"])
            and (not state or state == d["state"])
            and (not rarity or rarity == item["rarity"])
            and query.casefold()
            in (raw + " " + d["location"] + " " + d["target"]).casefold()
        ):
            results.append(
                {**d, **{k: item[k] for k in ("name", "base", "rarity", "category")}}
            )
    return results[offset : offset + limit]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_item(item_id: str) -> dict[str, Any]:
    d = row(s.latest("item")[item_id])
    return {**d, **parse_item(d["raw"])}


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_build_goals(character: str = "") -> list[dict[str, Any]]:
    return [
        row(e)
        for key, e in s.latest("note").items()
        if not character or key == char(pick(character))["id"]
    ]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def list_build_plans(league: str = "") -> list[dict[str, Any]]:
    return [
        {
            k: d[k]
            for k in (
                "id",
                "version",
                "league",
                "name",
                "stage",
                "character",
                "budget",
                "unit",
            )
        }
        for e in s.latest("plan").values()
        if (d := row(e)) and (not league or league == d["league"])
    ]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_build_plan(plan_id: str, include_file: bool = False) -> dict[str, Any]:
    d = row(s.latest("plan")[plan_id])
    if not include_file:
        d.pop("attachment")
    return d


@mcp.tool()
def save_build_plan(
    plan: s.Plan, expected_version: Version, plan_id: str = ""
) -> dict[str, Any]:
    """Write a complete plan on explicit request. New plans use version 0 and no id."""
    if bool(plan_id) != bool(expected_version):
        raise ValueError("Supply id and current revision when updating")
    return receipt(s.save("plan", plan_id, plan.model_dump(), expected_version))


@mcp.tool()
def update_currency(
    league: str, name: str, amount: s.Amount, reason: str, expected_version: Version
) -> dict[str, Any]:
    """Set absolute balance. Use current version or 0 for a new balance."""
    return receipt(
        s.save(
            "currency",
            "",
            dict(league=league, name=name, amount=amount, reason=reason),
            expected_version,
        )
    )


@mcp.tool()
def add_stash_item(league: str, raw: str, location: str = "") -> dict[str, Any]:
    """Add one item using exact English clipboard text."""
    return receipt(s.save("item", "", dict(league=league, raw=raw, location=location)))


@mcp.tool()
def update_stash_item(
    item_id: str,
    expected_version: Version,
    location: str | None = None,
    raw: str | None = None,
    state: Literal["Available", "Reserved", "Equipped"] | None = None,
    target: str | None = None,
) -> dict[str, Any]:
    """Change only supplied fields. Available clears assignment."""
    d = s.latest("item")[item_id]["data"]
    d.update(
        {
            k: v
            for k, v in dict(
                raw=raw, location=location, state=state, target=target
            ).items()
            if v is not None
        }
    )
    if state == "Available":
        d["target"] = ""
    return receipt(s.save("item", item_id, d, expected_version))


@mcp.tool()
def reserve_item(
    item_id: str, target: str, expected_version: Version
) -> dict[str, Any]:
    return update_stash_item(item_id, expected_version, state="Reserved", target=target)


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_sync_status() -> dict[str, Any]:
    return s.status()


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_pob_simulation() -> dict[str, Any]:
    """Read active PoB2 window only. Never attribute these simulated stats to an import."""
    return calculations()


if __name__ == "__main__":
    mcp.run()
