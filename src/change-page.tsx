import { useState } from "react";
import { ArrowDownToLine, ArrowUpRight, Route, Swords } from "lucide-react";
import { character, download, gearName, parseItem, type Snap } from "./domain";
import {
  amount,
  priceKey,
  type Result,
  type Edits,
  type Filters,
} from "./architect";
import { useAtlas } from "./passive-map";
import { useApp, Panel } from "./ui";
import {
  loadout,
  passiveDelta,
  refundCost,
  routeSteps,
  slotKey,
  swapJob,
  upgrades,
} from "./changes";
import { normal } from "./stash-model";

const fmt = (x: number | undefined | null) =>
  x == null
    ? "Unknown"
    : x.toLocaleString("en-US", { maximumFractionDigits: 1 });
type Selection = {
  rows: Result[];
  choose: (t: Result) => void;
  filters: Filters;
};
function QuickPrice({
  rows,
  unit,
  prices,
  edit,
}: {
  rows: Result[];
  unit: string;
  prices: Edits;
  edit: (updates: Edits) => void;
}) {
  const needs = [...new Set(rows.flatMap((r) => r.trial.needs))];
  if (!needs.length) return null;
  return (
    <details>
      <summary>Price the changes · {unit}</summary>
      <small>
        Use zero only for verified ownership. Enter whole amounts for the swap
        from this baseline.
      </small>
      <div className="tc-grid">
        {needs.map((n) => {
          const key = priceKey(unit, n);
          return (
            <label key={key}>
              {n}
              <input
                type="number"
                min="0"
                step="1"
                value={prices[key] ?? ""}
                placeholder="Unknown"
                onChange={(e) => edit({ ...prices, [key]: e.target.value })}
              />
            </label>
          );
        })}
      </div>
    </details>
  );
}
export function UpgradeFinder({
  base,
  rows,
  choose,
  filters,
  prices,
  edit,
  setBase,
}: {
  base: Result;
  prices: Edits;
  edit: (updates: Edits) => void;
  setBase: (key: string) => void;
} & Selection) {
  const [mode, setMode] = useState<"damage" | "defence">("damage");
  const job = swapJob(base);
  const ranked = upgrades(base, rows, mode);
  const metric = mode === "damage" ? "DPS" : "physical max hit";
  return (
    <Panel icon={Swords} title="Upgrade Finder">
      <div className="arch-inset stack">
        <div className="tc-grid">
          <label>
            Starting setup
            <select
              value={base.trial.id}
              onChange={(e) => setBase(e.target.value)}
            >
              {rows.map((r) => (
                <option key={r.trial.id} value={r.trial.id}>
                  {r.trial.name} · {fmt(r.trial.stats.TotalDPS)} DPS
                </option>
              ))}
            </select>
          </label>
          <label>
            Rank by
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as typeof mode)}
            >
              <option value="damage">DPS gained per {filters.unit}</option>
              <option value="defence">
                Physical max hit gained per {filters.unit}
              </option>
            </select>
          </label>
        </div>
        <small>
          Only positive, priced improvements from one occupied slot count. Other
          gear, skill links, passives, encounter, level and configuration must
          match. Your Compare limits apply. Check the baseline and required
          costs before buying.
        </small>
        <QuickPrice
          rows={rows}
          unit={filters.unit}
          prices={prices}
          edit={edit}
        />
        <div className="tc-line">
          <h3>{ranked.length} qualifying swaps</h3>
          <small>
            Budget · {filters.budget || "Uncapped"} {filters.unit}
          </small>
        </div>
        {ranked.map(({ r, prev, next, gain, efficiency, cost }) => {
          const before = base.trial.stats,
            after = r.trial.stats;
          const delta = (key: string) =>
            before[key] == null || after[key] == null
              ? "—"
              : (after[key]! - before[key]! > 0 ? "+" : "") +
                fmt(after[key]! - before[key]!);
          return (
            <div key={r.trial.id} className="tc-card">
              <div className="tc-line">
                <h3>
                  {next.slot} · {next.name}
                </h3>
                <strong>
                  +{fmt(gain)} {metric}
                </strong>
              </div>
              <span>
                Replaces {prev.name} · {fmt(cost)} {filters.unit} ·{" "}
                {cost ? fmt(efficiency) + " gain per unit" : "No spend"}
              </span>
              <small>
                {delta("TotalDPS")} DPS · {delta("PhysicalMaximumHitTaken")}{" "}
                physical max hit · {delta("EnergyShield")} ES
              </small>
              <details>
                <summary>Inspect both items</summary>
                <div className="tc-grid">
                  <pre>{prev.raw}</pre>
                  <pre>{next.raw}</pre>
                </div>
              </details>
              <div>
                <button onClick={() => choose(r)}>
                  Compare {r.trial.name}
                  <ArrowUpRight />
                </button>
              </div>
            </div>
          );
        })}
        {!ranked.length && (
          <p>
            No measured single-slot gain meets the current checks. Price each
            change above or generate a controlled search below.
          </p>
        )}
        <div className="tc-card">
          <h3>Test one slot at a time</h3>
          <p>
            Take each alternative from your saved PoB item sets and test it
            alone on {base.trial.name}. Verify weapon compatibility and the
            active weapon set in PoB.
          </p>
          {job.data ? (
            <>
              <div>
                <button
                  className="outline"
                  onClick={() => download("Swaps.xsearch", job.data)}
                >
                  <ArrowDownToLine />
                  Generate swap trials
                </button>
              </div>
              <code>
                uv run python scripts/architect.py Swaps.xsearch --engine
                PATH_TO_POB2_ENGINE
              </code>
              <small>
                Run locally on Windows and open Swaps.xarch in Add simulations.
                Choose its Baseline row. No new DPS is estimated in this
                browser.
              </small>
            </>
          ) : (
            <small>{job.error}</small>
          )}
        </div>
      </div>
    </Panel>
  );
}

type Estimate = {
  regular: string;
  asc: string;
  quotes: Edits;
  verified: string[];
  order: string;
};
export function Respec({
  estimate,
  setEstimate,
  snap,
  rows,
  active,
  filters,
  choose,
}: {
  snap: Snap;
  active?: Result;
  estimate: Estimate;
  setEstimate: (state: Estimate) => void;
} & Selection) {
  const { items } = useApp(),
    c = character(snap);
  const atlas = useAtlas(true);
  const [id, target] = useState("");
  const { regular: normalFee, asc: ascFee, quotes, verified, order } = estimate;
  const setNormal = (regular: string) => setEstimate({ ...estimate, regular }),
    setAsc = (asc: string) => setEstimate({ ...estimate, asc }),
    quote = (quotes: Edits) => setEstimate({ ...estimate, quotes }),
    verify = (verified: string[]) => setEstimate({ ...estimate, verified }),
    orderBy = (order: string) => setEstimate({ ...estimate, order });
  const equipped = [...c.equipment, ...c.jewels];
  const stored = items
    .filter((i) => i.data.league === c.league)
    .map((i) => ({ ...i.data, name: parseItem(i.data.raw)?.name }));
  const inventory = c.skills.flatMap((g) => [
    gearName(g),
    ...(g.socketedItems ?? []).map(gearName),
  ]);
  const plans = rows.map((r) => {
    const t = r.trial,
      l = loadout(t);
    const delta = passiveDelta(c, t, l.special, atlas);
    const gold = refundCost(delta, normalFee, ascFee);
    const gems = [...inventory];
    const missingGems = t.skills.flat().filter((n) => {
      const i = gems.indexOf(n);
      if (i < 0) return true;
      gems.splice(i, 1);
      return false;
    });
    const checklist = [...l.gear, ...l.jewels].map((g) => {
      const key = JSON.stringify([g.slot, g.raw]);
      const same = equipped.filter(
        (i) => normal(gearName(i)) === normal(g.name),
      );
      const stash = stored.filter(
        (i) => i.name && normal(i.name) === normal(g.name),
      );
      const prior = equipped.find(
        (i) => slotKey(i.inventoryId ?? "") === slotKey(g.slot),
      );
      return {
        ...g,
        key,
        prior: prior && gearName(prior),
        hint: [
          ...same.map((i) => "Equipped · " + i.inventoryId),
          ...stash.map((i) =>
            [i.state, i.target, i.location].filter(Boolean).join(" · "),
          ),
        ].join(" / "),
      };
    });
    const lines = [
      ...checklist,
      ...missingGems.map((name, i) => ({
        name,
        slot: "Gem",
        key: JSON.stringify(["gem", i, name]),
        hint: "",
        prior: undefined,
        raw: "",
      })),
    ];
    const fees = lines.map((g) =>
      verified.includes(g.key)
        ? 0
        : amount(quotes[priceKey(filters.unit, g.key)]),
    );
    const spend =
      l.valid && fees.every((n) => n != null)
        ? fees.reduce<number>((s, n) => s + n!, 0)
        : null;
    const over =
      filters.budget !== "" &&
      (spend === null ||
        amount(filters.budget) === null ||
        (filters.unit === "Gold"
          ? gold == null || spend + gold > Number(filters.budget)
          : spend > Number(filters.budget)));
    return { r, delta, gold, lines, spend, over };
  });
  const focus =
    plans.find((p) => p.r.trial.id === id) ??
    plans.find((p) => p.r.trial.id === active?.trial.id) ??
    plans[0];
  const known = plans.filter(
    (p) =>
      p.gold != null &&
      p.spend != null &&
      !p.over &&
      !p.r.blocked.some((b) => !["Missing price", "Over budget"].includes(b)),
  );
  known.sort((a, b) =>
    filters.unit === "Gold"
      ? a.spend! + a.gold! - (b.spend! + b.gold!)
      : order === "gear"
        ? a.spend! - b.spend! || a.gold! - b.gold!
        : a.gold! - b.gold! || a.spend! - b.spend!,
  );
  const { r, delta, gold, lines, spend, over } = focus;
  const route =
    atlas && delta
      ? routeSteps(
          atlas,
          snap.data.base,
          snap.data.ascendancy,
          c.passives.hashes,
          r.trial.nodes,
          [
            ...Object.values(c.passives.specialisations ?? {}),
            ...Object.values(loadout(r.trial).special),
          ].some((a) => a.length > 0),
        )
      : null;
  return (
    <Panel icon={Route} title="Respec Planner">
      <div className="arch-inset stack">
        <p>
          Start at {c.name}’s imported tree and equipment. Shared passive IDs
          stay allocated. Confirm every item and missing gem or price its
          replacement.
        </p>
        <div className="tc-grid">
          <label>
            Target setup
            <select value={r.trial.id} onChange={(e) => target(e.target.value)}>
              {rows.map((v) => (
                <option value={v.trial.id} key={v.trial.id}>
                  {v.trial.name} · {v.trial.main} · {v.trial.scenario}
                </option>
              ))}
            </select>
          </label>
          <label>
            Gold per regular refund
            <input
              type="number"
              min="0"
              placeholder="Check in game"
              value={normalFee}
              onChange={(e) => setNormal(e.target.value)}
            />
          </label>
          <label>
            Gold per ascendancy refund
            <input
              type="number"
              min="0"
              placeholder="Check in game"
              value={ascFee}
              onChange={(e) => setAsc(e.target.value)}
            />
          </label>
        </div>
        <div className="tc-grid">
          <div className="tc-card">
            <small>Passive refunds</small>
            <strong>{fmt(gold)} gold</strong>
            <span>
              {delta
                ? delta.keep +
                  " kept · " +
                  delta.remove.length +
                  " refunds · " +
                  delta.add.length +
                  " to allocate"
                : "No compatible tree data"}
            </span>
          </div>
          <div className="tc-card">
            <small>Equipment and missing gems</small>
            <strong>
              {fmt(spend)} {filters.unit}
            </strong>
            <span>
              {over
                ? "Budget not verified"
                : filters.budget
                  ? "Within budget"
                  : "No spend limit"}
            </span>
          </div>
        </div>
        {route && (
          <details>
            <summary>Suggested passive order</summary>
            {route.warning ? (
              <p>{route.warning}</p>
            ) : (
              <>
                <p>
                  Start with {route.needed?.[0]} free regular and{" "}
                  {route.needed?.[1]} free ascendancy points for this order.
                  Confirm requirements and choices in PoB before spending.
                </p>
                {route.output?.length ? (
                  <ol>
                    {route.output.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                ) : (
                  <small>No passive moves required.</small>
                )}
              </>
            )}
          </details>
        )}
        {delta && (
          <details>
            <summary>Review changes by passive ID</summary>
            <p>
              Refund · {delta.remove.map((n) => n.label).join(", ") || "None"}
            </p>
            <p>
              Allocate · {delta.add.map((n) => n.label).join(", ") || "None"}
            </p>
            <small>
              {delta.asc} ascendancy refunds.{" "}
              {delta.unknown && "Some refunds lack a known node type. "}Check
              connectivity, specialisations, attributes and spare points before
              refunding. Costs use the minimum number of changed point IDs.
            </small>
          </details>
        )}
        <h3>Reuse or buy · {filters.unit}</h3>
        <small>
          Matches are hints. Check rolls, requirements, socketed items,
          reservations and gem levels. Mark reuse only for a verified copy.
          Shared slots and identical rolls carry over between targets. Costs
          here replace the total change prices in Compare.
        </small>
        {lines.map((g) => {
          const key = priceKey(filters.unit, g.key),
            reuse = verified.includes(g.key);
          return (
            <div className="tc-purchase" key={g.key}>
              <div>
                <b>
                  {g.slot} · {g.name}
                </b>
                {g.prior && <small>Now · {g.prior}</small>}
                {g.hint && <small className="gold">{g.hint}</small>}
                {g.raw && (
                  <details>
                    <summary>View rolls</summary>
                    <pre>{g.raw}</pre>
                  </details>
                )}
              </div>
              <label className="arch-check">
                <input
                  type="checkbox"
                  aria-label={"Reuse " + g.slot + " " + g.name}
                  checked={reuse}
                  onChange={() =>
                    verify(
                      reuse
                        ? verified.filter((k) => k !== g.key)
                        : [...verified, g.key],
                    )
                  }
                />
                Reuse
              </label>
              <input
                type="number"
                min="0"
                disabled={reuse}
                aria-label={"Price " + g.slot + " " + g.name}
                placeholder="Unknown"
                value={reuse ? "0" : (quotes[key] ?? "")}
                onChange={(e) => quote({ ...quotes, [key]: e.target.value })}
              />
            </div>
          );
        })}
        {!lines.length && (
          <small>Load a target with equipped items to estimate cost.</small>
        )}
        <div className="tc-card">
          <label>
            Cheapest priced target
            <select value={order} onChange={(e) => orderBy(e.target.value)}>
              <option value="gear">Lowest gear and gem spend, then gold</option>
              <option value="gold">Lowest gold, then gear and gems</option>
            </select>
          </label>
          {known.length ? (
            <>
              <h3>
                {known[0].r.trial.name} · {fmt(known[0].spend)} {filters.unit} +{" "}
                {fmt(known[0].gold)} gold
              </h3>
              <div>
                <button onClick={() => target(known[0].r.trial.id)}>
                  Show cheapest target
                </button>
              </div>
            </>
          ) : (
            <p>No complete cost within the current limits.</p>
          )}
          <small>
            {known.length} of {rows.length} current comparisons fully priced and
            eligible. No currency conversion, resale credit, crafting or
            levelling costs. Quotes last for this visit.
          </small>
        </div>
        {!r.blocked.length && (
          <div>
            <button onClick={() => choose(r)}>
              Compare target <ArrowUpRight />
            </button>
          </div>
        )}
      </div>
    </Panel>
  );
}
