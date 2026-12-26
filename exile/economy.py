"""One read-only PoE2Scout snapshot per search. No account data in requests."""

import json
import math
import tempfile
import time
from pathlib import Path
from urllib.parse import quote

import httpx

from . import store

API = "https://api.poe2scout.com/poe2/Leagues"
REFRESH = 6 * 3600
EXPIRY = 7 * 86400
HEADERS = {
    "User-Agent": "Exile-Architect/1.0 (+https://github.com/totallygregular/Exile)"
}


def key(text):
    return " ".join(text.casefold().replace("’", "'").split())


def get_list(client, url):
    with client.stream("GET", url) as response:
        response.raise_for_status()
        payload = bytearray()
        for block in response.iter_bytes():
            payload.extend(block)
            if len(payload) > 4_000_000:
                raise ValueError("Snapshot too large")
    rows = json.loads(payload)
    if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
        raise ValueError("Invalid snapshot")
    return rows


def positive(price):
    return type(price) in (int, float) and 0 < price < 1e12


def download(league):
    with httpx.Client(timeout=8, headers=HEADERS) as client:
        official = next(
            (
                r["Value"]
                for r in get_list(client, API)
                if r.get("Value") == league and r.get("BaseCurrencyApiId") == "exalted"
            ),
            None,
        )
        if not official:
            raise ValueError("League unavailable")
        items = get_list(client, API + "/" + quote(official, safe="") + "/Items")
    prices = {}
    for row in items:
        label = row.get("Text")
        if not isinstance(label, str) or not label:
            continue
        token = key(label)
        value = row.get("CurrentPrice")
        # Exclude ambiguous matches, including different versions of a unique.
        prices[token] = value if token not in prices and positive(value) else None
    if prices.get("exalted orb") != 1 or not positive(prices.get("divine orb")):
        raise ValueError("Missing exchange rates")
    return {k: v for k, v in prices.items() if v is not None}


def snapshot(league):
    if not league:
        return "off", {}
    path = store.HOME / "architect-market.json"
    now = int(time.time())
    previous = {}
    try:
        saved = json.loads(path.read_text(encoding="utf8"))
        if (
            isinstance(saved, dict)
            and saved.get("league") == league
            and positive(saved.get("fetched"))
            and 0 <= now - saved["fetched"] <= EXPIRY
            and isinstance(saved.get("prices"), dict)
            and saved["prices"].get("exalted orb") == 1
            and all(positive(v) for v in saved["prices"].values())
        ):
            previous = saved
            if now - saved["fetched"] < REFRESH:
                return "cached", previous
    except (OSError, ValueError):
        pass
    try:
        data = {"league": league, "fetched": now, "prices": download(league)}
    except (httpx.HTTPError, ValueError, OSError, ImportError):
        return ("fallback", previous) if previous else ("unavailable", {})
    try:
        path.parent.mkdir(exist_ok=True, parents=True)
        with tempfile.NamedTemporaryFile(
            "w", encoding="utf8", dir=path.parent, delete=False
        ) as f:
            json.dump(data, f)
        Path(f.name).replace(path)
    except OSError:
        pass
    return "fresh", data


def price_batch(batch):
    """Price the same local inputs PoB will receive. Reject incomplete quotes under a cap."""
    options = batch["options"]
    unit = options["unit"]
    state, market = snapshot(options["league"])
    prices = market.get("prices", {})
    rate = 1 if unit == "Exalted Orb" else prices.get(key(unit))
    report = {
        "state": state,
        "league": options["league"],
        "unit": unit,
        "focus": options["focus"],
    }
    if market:
        report["fetched"] = market["fetched"]
    if rate:
        report["rate"] = rate
    quotes = {}
    for offer in batch["offers"]:
        lines = []
        for need in offer["needs"]:
            name = need["name"]
            source = "unknown"
            price = None
            if "manual" in need:
                source, price = "manual", need["manual"]
            elif need["kind"] == "rare":
                if rate and options["rareAllowance"]:
                    source, price = "allowance", options["rareAllowance"] / rate
            elif rate and (value := prices.get(key(need["token"]))):
                source = "uncut" if need["token"].startswith("Uncut ") else "market"
                price = value / rate
            line = {"name": name, "source": source}
            if price is not None:
                line["price"] = price
            if source in ("uncut", "market"):
                line["match"] = need["token"]
            lines.append(line)
        detail = {"main": offer["main"], "focus": offer["focus"], "lines": lines}
        if offer.get("weapon"):
            detail["weapon"] = offer["weapon"]
        for field in ("ascendancy", "link"):
            if offer.get(field):
                detail[field] = offer[field]
        if all("price" in line for line in lines):
            detail["total"] = math.fsum(line["price"] for line in lines)
        if options["cap"] is None or detail.get("total", math.inf) <= options["cap"]:
            quotes[offer["name"]] = detail
    recipe = json.loads(batch["recipe"])
    recipe["rows"] = [row for row in recipe["rows"] if row["name"] in quotes]
    recipe["lab"] = {
        "quotes": quotes,
        "goals": options.get("goals", {}),
        "rounds": options["rounds"],
        "report": report,
        "flexTree": [o["name"] for o in batch["offers"] if o.get("flexTree")],
    }
    batch["recipe"] = json.dumps(recipe, ensure_ascii=False)
    batch["tried"] = min(12, len(quotes))
