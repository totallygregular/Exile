import { useMemo, useRef, useState } from "react";
import { pobGemName } from "./gems";
import {
  Activity,
  Compass,
  Dna,
  ScanSearch,
  Route,
  Swords,
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  ChartScatter,
  ChevronDown,
  CircleHelp,
  Coins,
  Crosshair,
  DraftingCompass,
  FlaskConical,
  Gauge,
  HeartPulse,
  Pin,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  character,
  date,
  download,
  orbs,
  parseItem,
  pobDocument,
  stale,
  type Plan,
  type Snap,
} from "./domain";
import { useApp, Panel, Empty } from "./ui";
import {
  amount,
  defaults,
  goals,
  limits,
  library,
  priceKey,
  search,
  type Edits,
  type Filters,
  type Objective,
  type Result,
  type Source,
  type Trial,
} from "./architect";
import "./architect.css";
import { DnaPanel, FieldTests } from "./field-page";
import { Discovery, PatchDetective } from "./discovery-page";
import { UpgradeFinder, Respec } from "./change-page";
import { cleanBuild } from "./changes";
import { Generator } from "./generator-page";
import "./theory.css";

const tools = [
  ["Compare", ChartScatter],
  ["Generate", Sparkles],
  ["Discovery", Compass],
  ["Upgrade Finder", Swords],
  ["Respec Planner", Route],
  ["Field tests", Activity],
  ["Build DNA", Dna],
  ["Patch Detective", ScanSearch],
] as const;
type Tool = (typeof tools)[number][0];

const fmt = (x?: number | null) =>
  x == null ? "—" : x.toLocaleString("en-US", { maximumFractionDigits: 1 });
const icons = {
  Balanced: SlidersHorizontal,
  Damage: Crosshair,
  Fortress: Shield,
  Comfort: HeartPulse,
  Value: Coins,
  Experimental: FlaskConical,
};

export function Architect() {
  const { roster, league, go } = useApp();
  const [id, pick] = useState("");
  const available = roster.filter(
    (s) => !league || character(s).league === league,
  );
  const snap = available.find((s) => character(s).id === id) ?? available[0];
  if (!snap)
    return (
      <Panel title="Start with a character" icon={DraftingCompass}>
        <Empty>
          {roster.length
            ? "Choose a league with an imported character."
            : "Import a character through the Windows companion before comparing builds."}
          <button onClick={() => go("Characters")}>
            View characters <ArrowUpRight />
          </button>
        </Empty>
      </Panel>
    );
  return (
    <Workshop
      key={JSON.stringify([character(snap).id, character(snap).league])}
      snap={snap}
      available={available}
      pick={pick}
    />
  );
}

function Workshop({
  snap,
  available,
  pick,
}: {
  snap: Snap;
  available: Snap[];
  pick: (id: string) => void;
}) {
  const { plans } = useApp();
  const c = character(snap);
  const [files, setFiles] = useState<Source[]>([]);
  const [error, fail] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { trials, errors } = useMemo(
    () =>
      library([
        ...files,
        ...plans
          .filter(
            (p) =>
              p.data.league === c.league &&
              p.data.character === c.name &&
              p.data.attachment,
          )
          .map((p) => ({
            key: p.id,
            title: p.data.name,
            raw: p.data.attachment,
            plan: p.data,
          })),
      ]),
    [files, plans, c.league, c.name],
  );
  const eligible = useMemo(
    () =>
      trials.filter(
        (t) =>
          (!t.baseClass || !snap.data.base || t.baseClass === snap.data.base) &&
          (!t.ascendancy ||
            t.ascendancy === "None" ||
            t.ascendancy === snap.data.ascendancy),
      ),
    [trials, snap],
  );
  const [group, change] = useState("");
  const groupName = (t: Trial) =>
    [t.main, t.scenario, "Tree " + t.tree].join("  /  ");
  const groups = [...new Set(eligible.map(groupName))];
  const current = groups.includes(group) ? group : groups[0];
  async function load(incoming: File[]) {
    if (!incoming.length) return;
    fail("");
    try {
      if (
        files.length + incoming.length > 64 ||
        incoming.some((f) => f.size > 6000000) ||
        incoming.reduce((n, f) => n + f.size, 0) +
          files.reduce((n, f) => n + f.raw.length, 0) >
          12000000
      )
        throw Error("Use up to 64 files and 12 MB per visit.");
      const batch = await Promise.all(
        incoming.map(async (f) => ({
          key: crypto.randomUUID(),
          title: f.name,
          raw: (await f.text()).trim(),
        })),
      );
      setFiles((old) => [...batch, ...old]);
      change("");
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <div className="architect stack">
      <div className="panel arch-setup">
        <label>
          Character
          <select value={c.id} onChange={(e) => pick(e.target.value)}>
            {available.map((a) => (
              <option key={a.id} value={character(a).id}>
                {character(a).name} · {a.data.ascendancy || a.data.base}{" "}
                {character(a).level}
              </option>
            ))}
          </select>
        </label>
        <label>
          Skill & encounter
          <select
            aria-label="Skill and encounter"
            disabled={!groups.length}
            value={current || ""}
            onChange={(e) => change(e.target.value)}
          >
            {!groups.length && <option>Waiting for PoB results</option>}
            {groups.map((o) => (
              <option value={o} key={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
        <input
          ref={input}
          hidden
          multiple
          type="file"
          accept=".xarch,.xml,.txt"
          aria-label="Load PoB files"
          onChange={(e) => {
            void load(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
        <button className="outline" onClick={() => input.current?.click()}>
          <Upload /> Add simulations
        </button>
        <small className="arch-source">
          <span className={stale(snap.at) ? "gold" : ""}>
            {stale(snap.at) ? "Older import · " : "Imported "}
            {date(snap.at)} · {c.league}
          </span>
          <span>
            {eligible.length} PoB variants ·{" "}
            {eligible.length === trials.length
              ? "Character and simulation data stay separate."
              : trials.length -
                eligible.length +
                " incompatible class or ascendancy variants hidden."}
          </span>
          {!!files.length && (
            <button onClick={() => setFiles([])}>
              <X /> Clear local files
            </button>
          )}
        </small>
      </div>
      {(error || errors.length > 0) && (
        <div role="alert">
          {error ||
            "Could not use " +
              errors.join(", ") +
              ". Check the PoB2 main skill, saved DPS and file size. Use up to 512 results and 24 MB expanded."}
        </div>
      )}
      <Workbench
        snap={snap}
        trials={eligible.filter((t) => groupName(t) === current)}
        all={eligible}
        switchGroup={(t) => change(groupName(t))}
      />
    </div>
  );
}

function Workbench({
  snap,
  trials,
  all,
  switchGroup,
}: {
  snap: Snap;
  trials: Trial[];
  all: Trial[];
  switchGroup: (t: Trial) => void;
}) {
  const { balances, items, show, notes, go } = useApp();
  const c = character(snap);
  const runs = (
    notes.find((n) => n.subject === c.id)?.data.fieldRuns ?? []
  ).filter((r) => r.league === c.league);
  const [tab, open] = useState<Tool>("Compare");
  const [settings, set] = useState<Filters>(defaults);
  const [briefs, brief] = useState<Edits>({});
  const main = trials[0]?.main ?? "";
  const filters = {
    ...settings,
    concept: Object.hasOwn(briefs, main) ? briefs[main] : main,
  };
  const [prices, price] = useState<Edits>({});
  const [actions, edit] = useState<Edits>({});
  const [selected, select] = useState("");
  const [pin, setPin] = useState("");
  const [estimate, setEstimate] = useState({
    regular: "",
    asc: "",
    quotes: {} as Edits,
    verified: [] as string[],
    order: "gear",
  });
  const [more, expand] = useState(false);
  const { unit, goal, budget } = filters;
  function patch(d: Partial<Filters>) {
    if (d.concept !== undefined) brief({ ...briefs, [main]: d.concept });
    set((f) => ({ ...f, ...d }));
    select("");
    expand(false);
  }
  const balance = balances.find(
    (e) => e.data.league === c.league && e.data.name === unit,
  )?.data.amount;
  const { viable, results, rejected } = search(
    trials,
    c,
    filters,
    prices,
    actions,
  );
  // A recipe can measure the same named setup in several encounters.
  function match(rows: Result[], id: string) {
    const prior = all.find((t) => t.id === id);
    return (
      rows.find((r) => r.trial.id === id) ??
      rows.find(
        ({ trial: t }) =>
          t.main === prior?.main &&
          t.batch === prior?.batch &&
          t.name === prior.name &&
          t.tree === prior.tree,
      )
    );
  }
  const base = match(results, pin) ?? results[0];
  const active = match(viable, selected) ?? viable[0];
  const needs = [...new Set(trials.flatMap((t) => t.needs))];
  const links = trials
    .flatMap((t) => [...t.skills.map((g) => g[0]), ...t.skills[0].slice(1)])
    .filter((n) => n !== trials[0].main);
  const manual = trials.filter((t) => t.buttons == null);
  const unpriced = results.filter((r) => r.cost === null).length;
  function plan(r: Result) {
    const t = r.trial;
    const draft: Plan = {
      name: (t.main + " · " + t.name).slice(0, 180),
      league: c.league,
      character: c.name,
      stage: "Concept",
      budget: amount(budget) ?? 0,
      unit,
      filename: t.xml.startsWith("<") ? "Architect.xml" : "Architect.txt",
      attachment: t.xml,
      shopping: t.needs.flatMap((n) => {
        const cost = amount(prices[priceKey(unit, n)]);
        return cost == null
          ? []
          : [{ name: n.slice(0, 180), owned: cost === 0, cost, link: "" }];
      }),
      interactions: t.skills.map((g) => g.join(" + ")).join("\n"),
      guide: [
        t.name,
        t.scenario,
        goal + " · " + fmt(t.stats.TotalDPS) + " simulated main-skill DPS",
        "PoB " + t.engine + " · Tree " + t.tree,
        t.assumptions,
      ].join("\n"),
      research: [
        !budget ? "Budget unset. Enter a budget before saving." : "",
        ...t.needs
          .filter((n) => amount(prices[priceKey(unit, n)]) == null)
          .map((n) => "Price needed · " + n),
      ]
        .filter(Boolean)
        .join("\n"),
    };
    show({ type: "plan", draft });
  }
  function inspect(r: Result) {
    switchGroup(r.trial);
    if (tab === "Discovery" || tab === "Respec Planner")
      brief({ ...briefs, [r.trial.main]: r.trial.main });
    select(r.trial.id);
    open("Compare");
  }
  const explore =
    tab === "Discovery" || tab === "Respec Planner"
      ? search(all, c, { ...filters, concept: "" }, prices, actions).results
      : [];
  const blank = (
    <Panel title="Design your first comparison" icon={Sparkles}>
      <div className="pad stack">
        <h3>
          {c.name} · {c.skills.length} imported skills
        </h3>
        <div className="arch-tags">
          {c.skills.map((s, i) => (
            <span key={i}>{s.typeLine}</span>
          ))}
        </div>
        <p>
          Use Add simulations to compare PoB2 XML files, export codes in .txt
          files or a measured .xarch search. Select an active main skill and
          save each version in PoB2 first. A character import alone has no
          simulated damage.
        </p>
        <p>
          Files stay in this view until you leave. To reuse a search, attach it
          to a Build Lab plan for this character and league.
        </p>
        <button className="primary" onClick={() => open("Generate")}>
          <Sparkles />
          Generate from the catalogue
        </button>
        <button className="outline" onClick={() => go("Build Lab")}>
          <BookOpen /> Open Build Lab
        </button>
      </div>
    </Panel>
  );
  const comparing = trials.length > 0 && tab === "Compare";
  const comparison = comparing && (
    <div className="arch-work">
      <aside className="stack">
        <Panel
          title="Build brief"
          icon={DraftingCompass}
          extra={
            <button
              onClick={() => patch({ ...defaults, concept: trials[0].main })}
            >
              <RotateCcw /> Reset
            </button>
          }
        >
          <div className="arch-inset stack">
            <label>
              Required skills, supports or gear
              <input
                value={filters.concept}
                placeholder="Separate with +"
                onChange={(e) => patch({ concept: e.target.value })}
              />
            </label>
            <div className="arch-tags">
              {[...new Set(links)].slice(0, 12).map((n) => {
                const terms = filters.concept
                  .split(/[+,]/)
                  .map((x) => x.trim())
                  .filter(Boolean);
                return (
                  <button
                    key={n}
                    aria-pressed={terms.includes(n)}
                    onClick={() =>
                      patch({
                        concept: (terms.includes(n)
                          ? terms.filter((x) => x !== n)
                          : [...terms, n]
                        ).join(" + "),
                      })
                    }
                  >
                    {n}
                  </button>
                );
              })}
            </div>
            <div>
              <div className="arch-goals">
                {(Object.keys(goals) as Objective[]).map((k) => {
                  const Icon = icons[k];
                  return (
                    <button
                      key={k}
                      aria-pressed={goal === k}
                      onClick={() => patch({ goal: k })}
                    >
                      <Icon />
                      {k}
                    </button>
                  );
                })}
              </div>
              <small>{goals[goal]}</small>
            </div>
            <div>
              <div className="arch-pair">
                <label>
                  Spend limit
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="No cap"
                    value={budget}
                    onChange={(e) => patch({ budget: e.target.value })}
                  />
                </label>
                <label>
                  Currency
                  <select
                    value={unit}
                    onChange={(e) =>
                      patch({ unit: e.target.value, budget: "" })
                    }
                  >
                    {orbs.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
              </div>
              <small>
                {balance == null ? (
                  "Balance unknown in this league."
                ) : (
                  <button onClick={() => patch({ budget: String(balance) })}>
                    Use tracked balance · {fmt(balance)}
                  </button>
                )}
              </small>
              {balance != null && Number(budget) > balance && (
                <small className="gold">
                  This exceeds your tracked balance.
                </small>
              )}
            </div>
            <div className="arch-pair">
              {(Object.keys(limits) as (keyof typeof limits)[]).map((k) => (
                <label key={k}>
                  {limits[k]}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Any"
                    value={filters[k]}
                    onChange={(e) => patch({ [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <label className="arch-check">
              <input
                type="checkbox"
                checked={filters.sustain}
                onChange={(e) => patch({ sustain: e.target.checked })}
              />
              Sustain main skill on mana regen
            </label>
          </div>
        </Panel>
        <Panel title="Prices & setup" icon={Coins}>
          <div className="arch-inset stack">
            <small>
              Enter whole {unit} amounts for this view. Use zero for owned
              items. Unknown prices fail budget and value checks. No currency
              conversion.
            </small>
            {!needs.length && <small>No additional items specified.</small>}
            {needs.map((n) => {
              const k = priceKey(unit, n),
                match = items.filter(
                  (i) =>
                    i.data.league === c.league &&
                    parseItem(i.data.raw)?.name === n,
                );
              return (
                <div key={k}>
                  <label className="arch-price">
                    {n}
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="Unknown"
                      value={prices[k] ?? ""}
                      onChange={(e) => {
                        price({ ...prices, [k]: e.target.value });
                        select("");
                      }}
                    />
                  </label>
                  {match.map((m) => (
                    <small key={m.id}>
                      Stash name match · {m.data.state} {m.data.target} ·{" "}
                      {m.data.location || "No tab"} · verify rolls
                    </small>
                  ))}
                </div>
              );
            })}
            {manual.map((t) => (
              <label key={t.id} className="arch-price">
                Buttons · {t.name}
                <input
                  type="number"
                  min="1"
                  value={actions[t.id] ?? ""}
                  placeholder="Unknown"
                  onChange={(e) => {
                    edit({ ...actions, [t.id]: e.target.value });
                    select("");
                  }}
                />
              </label>
            ))}
          </div>
        </Panel>
      </aside>
      <div className="stack arch-results">
        <Panel
          title="Trade-offs"
          icon={ChartScatter}
          extra={
            <span className="arch-count" aria-live="polite">
              {viable.length} of {trials.length} fit
            </span>
          }
        >
          {active ? (
            <>
              <Frontier rows={viable} selected={active} choose={select} />
              <div className="arch-caption">
                <span>
                  ◆ Selected · ● Priced or owned · ○ Unpriced · Overlaps share a
                  point
                </span>
                {unpriced > 0 && <span>{unpriced} without prices</span>}
              </div>
            </>
          ) : (
            <Empty>
              <h3>No matching variants</h3>
              <span>
                Check the required mechanics, limits and missing prices. An
                unknown stat cannot pass a minimum.
              </span>
              <button
                className="outline"
                onClick={() => patch({ ...defaults, concept: trials[0].main })}
              >
                Reset constraints
              </button>
            </Empty>
          )}
          {!!rejected.size && (
            <details className="arch-rejected" open={!active}>
              <summary>
                Why {results.length - viable.length} were excluded
              </summary>
              <div className="arch-tags">
                {[...rejected].map(([k, n]) => (
                  <span key={k}>
                    {k} · {n}
                  </span>
                ))}
              </div>
              <small>A variant can fail more than one check.</small>
            </details>
          )}
        </Panel>
        {active && (
          <>
            <Panel
              icon={Gauge}
              title={active === viable[0] ? "Best match" : "Selected variant"}
              extra={
                <button onClick={() => setPin(active.trial.id)}>
                  <Pin /> Set baseline
                </button>
              }
            >
              <div className="arch-inset stack">
                <h3>{active.trial.name}</h3>
                <small>
                  Compared with {base.trial.name}{" "}
                  {base.blocked.length > 0 ? " · outside current limits" : ""} ·
                  Cost in {unit}
                </small>
                <Stats result={active} baseline={base} />
                <div className="toolbar">
                  <button className="primary" onClick={() => plan(active)}>
                    <BookOpen /> Review in Build Lab
                  </button>
                  <button
                    className="outline"
                    onClick={() =>
                      download(
                        active.trial.xml.startsWith("<")
                          ? "Architect.xml"
                          : "Architect.txt",
                        active.trial.xml,
                      )
                    }
                  >
                    <ArrowDownToLine /> PoB export
                  </button>
                </div>
                <Breakdown trial={active.trial} all={all} snap={snap} />
                <Generate key={active.trial.id} result={active} />
              </div>
            </Panel>
            <Panel
              icon={Sparkles}
              title="Ranked variants"
              extra={<small>{goal}</small>}
            >
              <div className="arch-rank">
                <div>
                  <span>Setup</span>
                  <span>DPS</span>
                  <span>Phys. hit</span>
                  <span>Buttons</span>
                  <span>Cost</span>
                </div>
                {viable.slice(0, more ? viable.length : 6).map((r) => (
                  <button
                    key={r.trial.id}
                    aria-pressed={active === r}
                    onClick={() => select(r.trial.id)}
                  >
                    <span>{r.trial.name}</span>
                    <span>{fmt(r.trial.stats.TotalDPS)}</span>
                    <span>{fmt(r.trial.stats.PhysicalMaximumHitTaken)}</span>
                    <span>{fmt(r.buttons)}</span>
                    <span>{fmt(r.cost)}</span>
                  </button>
                ))}
              </div>
              {viable.length > 6 && (
                <button className="arch-more" onClick={() => expand(!more)}>
                  {more ? "Show top six" : "Show all " + viable.length}
                  <ChevronDown />
                </button>
              )}
            </Panel>
          </>
        )}
        <details className="panel arch-method">
          <summary>
            <CircleHelp /> How Architect compares builds
          </summary>
          <p>
            Change a goal or limit to search the saved simulations again. Each
            result represents a complete PoB configuration. Architect never adds
            up item DPS estimates. Use the same encounter assumptions when
            importing separate files.
          </p>
          <p>
            Balanced assigns 35% each to main-skill DPS and physical maximum
            hit, 20% to comfort and 10% to affordability. Comfort weights
            inverse buttons at 55%, casts per second at 20% and positive spare
            mana at 25%. Experimental favours changes to allocated nodes and
            links (60%) plus damage (40%). Each input is scaled against the best
            eligible value. Unknown values earn no credit.
          </p>
          <p>
            Value ranks DPS divided by cost with a one-unit floor. Prices cover
            the specified changes only. Missing prices, respec costs and
            unverified ownership deserve a separate check. Filters use PoB's
            exported stats. Negative Spirit, insufficient attributes and an
            unaffordable first cast are flagged where reported.
          </p>
          <p>
            Compare the minimum elemental resistance, chaos resistance and max
            hit separately. Spare mana is regeneration minus the main skill’s
            mana cost per second. Other casts, triggers, movement and uptime can
            change actual results.
          </p>
        </details>
      </div>
    </div>
  );
  return (
    <>
      <div role="group" aria-label="Architect tools" className="tc-tabs">
        {tools.map(([label, Icon]) => (
          <button
            key={label}
            type="button"
            aria-pressed={tab === label}
            onClick={() => open(label)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {tab !== "Compare" && (
        <div className="tc stack">
          {["Discovery", "Respec Planner", "Upgrade Finder"].includes(tab) &&
            all.length > 0 && (
              <div className="tc-line">
                <small>
                  Compare limits · {budget || "No cap"} {unit}
                  {Object.entries(limits)
                    .filter(([k]) => filters[k as keyof typeof limits] !== "")
                    .map(
                      ([k, label]) =>
                        " · " + label + " " + filters[k as keyof typeof limits],
                    )}
                  {filters.sustain && " · Mana sustain"}
                </small>
                <button onClick={() => open("Compare")}>
                  <SlidersHorizontal />
                  Edit limits
                </button>
              </div>
            )}
          {tab === "Generate" && (
            <Generator
              snap={snap}
              trials={all}
              unit={unit}
              budget={budget}
              patch={patch}
              prices={prices}
              price={price}
            />
          )}
          {tab === "Discovery" && (
            <Discovery
              rows={explore}
              choose={inspect}
              runs={runs}
              snap={snap}
              unit={unit}
            />
          )}
          {tab === "Build DNA" && (
            <DnaPanel runs={runs} discover={() => open("Discovery")} />
          )}
          {tab === "Field tests" && (
            <FieldTests
              key={JSON.stringify([snap.id, active?.trial.id])}
              snap={snap}
              runs={runs}
              active={active}
            />
          )}
          {tab === "Patch Detective" && (
            <PatchDetective snap={snap} trials={all} />
          )}
          {tab === "Upgrade Finder" &&
            (base ? (
              <UpgradeFinder
                rows={results}
                base={base}
                setBase={setPin}
                filters={filters}
                prices={prices}
                edit={price}
                choose={inspect}
              />
            ) : (
              blank
            ))}
          {tab === "Respec Planner" &&
            (base ? (
              <Respec
                estimate={estimate}
                setEstimate={setEstimate}
                snap={snap}
                rows={explore}
                active={active}
                filters={filters}
                choose={inspect}
              />
            ) : (
              blank
            ))}
        </div>
      )}
      {tab === "Compare" && (comparison || blank)}
    </>
  );
}

function Stats({ result, baseline }: { result: Result; baseline: Result }) {
  const fields: [string, (r: Result) => number | undefined | null, boolean?][] =
    [
      ["Skill DPS", (r) => r.trial.stats.TotalDPS],
      ["Phys. max hit", (r) => r.trial.stats.PhysicalMaximumHitTaken],
      ["Mana left / s", (r) => r.trial.net],
      ["Buttons", (r) => r.buttons, true],
      ["Extra cost", (r) => r.cost, true],
      ["Life", (r) => r.trial.stats.Life],
      ["Energy shield", (r) => r.trial.stats.EnergyShield],
      ["Min. ele %", (r) => r.trial.elemental],
      ["Chaos %", (r) => r.trial.stats.ChaosResist],
      ["Spirit left", (r) => r.trial.stats.SpiritUnreserved],
    ];
  return (
    <div className="arch-stats">
      {fields.map(([title, get, less]) => {
        const x = get(result),
          b = get(baseline),
          d = x != null && b != null ? x - b : null;
        return (
          <div key={title}>
            <small>{title}</small>
            <strong>{fmt(x)}</strong>
            {d != null && Math.abs(d) > 0.049 && (
              <small className={d < 0 === !!less ? "arch-up" : "arch-down"}>
                {d > 0 ? "+" : ""}
                {fmt(d)}
              </small>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Breakdown({
  trial: t,
  all,
  snap,
}: {
  trial: Trial;
  all: Trial[];
  snap: Snap;
}) {
  const c = character(snap),
    owned = new Set(c.passives.hashes);
  const equipped = new Set(c.equipment.map((g) => g.name || g.typeLine));
  const differences = t.gear.filter((n) => !equipped.has(n));
  const added = t.nodes.filter((n) => !owned.has(n)),
    removed = [...owned].filter((n) => !t.nodes.includes(n));
  const versions = all.filter(
    (v) =>
      v.name === t.name &&
      v.batch === t.batch &&
      v.main === t.main &&
      v.tree === t.tree,
  );
  return (
    <div className="arch-breakdown">
      <p>
        <b>{t.main}</b> ·{" "}
        {t.skills[0].slice(1).join(" · ") || "No linked supports"}
      </p>
      <small>
        {t.engine} · {t.ascendancy} {t.level} · {t.source}
      </small>
      <small>{t.assumptions}</small>
      <details>
        <summary>Loadout, passive changes & encounter results</summary>
        {versions.map((v) => (
          <p key={v.id}>
            {v.scenario} · {fmt(v.stats.TotalDPS)} DPS ·{" "}
            {fmt(v.stats.AverageHit)} average hit
          </p>
        ))}
        <h3>Enabled groups</h3>
        {t.skills.map((g, i) => (
          <p key={i}>{g.join(" + ")}</p>
        ))}
        <h3>PoB equipment</h3>
        <p>{t.gear.join(" · ") || "Unavailable"}</p>
        {differences.length > 0 && (
          <p>
            Missing by name from the character import ·{" "}
            {differences.join(" · ")}
          </p>
        )}
        <small>
          Name matches alone cannot confirm the rolls or current ownership.
        </small>
        <p>
          Additional requirements · {t.needs.join(" · ") || "None specified"}
        </p>
        <h3>Tree {t.tree}</h3>
        {t.nodes.length && owned.size ? (
          <>
            <p>
              Allocate {added.length} ·{" "}
              {added.map((n) => snap.data.nodes[n] || n).join(", ")}
            </p>
            <p>
              Refund {removed.length} ·{" "}
              {removed.map((n) => snap.data.nodes[n] || n).join(", ")}
            </p>
            <small>
              Compared with imported passive IDs. Check specialisation,
              prerequisites and refund costs in PoB.
            </small>
          </>
        ) : (
          <small>Allocation data unavailable.</small>
        )}
      </details>
    </div>
  );
}

function Generate({ result }: { result: Result }) {
  const t = result.trial;
  const [flags, toggle] = useState<number[]>([]);
  const [trees, paths] = useState(false),
    [items, gear] = useState(false);
  const { doc, bytes, options, treeSets, itemSets } = useMemo(() => {
    const doc = cleanBuild(t.xml);
    const skills = doc.querySelector("Skills");
    const set =
      Array.from(doc.querySelectorAll("Skills > SkillSet")).find(
        (s) =>
          s.getAttribute("id") ===
          (skills?.getAttribute("activeSkillSet") || "1"),
      ) || skills;
    const n = Number(
      doc.querySelector("Build")?.getAttribute("mainSocketGroup") || 1,
    );
    const group = set?.querySelectorAll("Skill")[n - 1];
    const options = Array.from(group?.querySelectorAll("Gem") || [])
      .slice(1)
      .filter((g) => g.getAttribute("enabled") !== "false");
    return {
      doc,
      bytes: new TextEncoder().encode(
        JSON.stringify(new XMLSerializer().serializeToString(doc)),
      ).length,
      options,
      treeSets: Array.from(doc.querySelectorAll("Tree > Spec")),
      itemSets: Array.from(doc.querySelectorAll("Items > ItemSet")),
    };
  }, [t]);
  const count =
    (trees ? treeSets.length : 1) *
    (items ? itemSets.length : 1) *
    2 ** flags.length;
  const tooBig = count > 128 || count * bytes > 16000000;
  function generate() {
    const original = pobDocument(t.xml);
    for (const [section, attribute] of [
      ["Tree", "activeSpec"],
      ["Items", "activeItemSet"],
    ]) {
      const value = original.querySelector(section)?.getAttribute(attribute);
      if (value) doc.querySelector(section)?.setAttribute(attribute, value);
      else doc.querySelector(section)?.removeAttribute(attribute);
    }
    options.forEach((g) => g.setAttribute("enabled", "true"));
    const rows = [];
    for (const tree of trees ? treeSets.map((_, i) => String(i + 1)) : [null]) {
      if (tree) doc.querySelector("Tree")!.setAttribute("activeSpec", tree);
      for (const item of items
        ? itemSets.map((i) => i.getAttribute("id"))
        : [null]) {
        if (item)
          doc.querySelector("Items")!.setAttribute("activeItemSet", item);
        for (let i = 0; i < 2 ** flags.length; i++) {
          const off: string[] = [];
          flags.forEach((index, bit) => {
            const g = options[index],
              enabled = (i & (1 << bit)) === 0;
            g.setAttribute("enabled", String(enabled));
            if (!enabled) off.push(pobGemName(g) || "Support " + (index + 1));
          });
          const itemName = item ? "Item set " + item : "";
          const parts = [
            t.main,
            tree ? "Tree " + tree : "",
            itemName,
            off.length ? "Without " + off.join(", ") : "Original links",
          ];
          rows.push({
            name: parts.filter(Boolean).join(" · "),
            scenario: t.scenario,
            needs: item
              ? [itemName + " · total changes"]
              : t.needs.filter((n) => !off.includes(n)),
            buttons: result.buttons,
            xml: new XMLSerializer().serializeToString(doc),
          });
        }
      }
    }
    download(
      "Architect.xsearch",
      JSON.stringify({
        format: "exile-search/1",
        assumptions: (
          "Check each generated loadout against the source assumptions. " +
          t.assumptions
        ).slice(0, 6000),
        rows,
      }),
    );
  }
  return (
    <details
      className="arch-generator"
      onToggle={(ev) => {
        if (!ev.currentTarget.open) {
          toggle([]);
          paths(false);
          gear(false);
        }
      }}
    >
      <summary>Generate a new search from this setup</summary>
      <p>
        Tick links to test with and without each support. Keep required links
        unchecked. Add the saved trees or item sets to try every combination.
      </p>
      <div className="arch-tags">
        {options.map((g, i) => (
          <button
            key={i}
            aria-pressed={flags.includes(i)}
            onClick={() =>
              toggle(
                flags.includes(i)
                  ? flags.filter((j) => j !== i)
                  : [...flags, i],
              )
            }
          >
            {pobGemName(g) || "Support " + (i + 1)}
          </button>
        ))}
      </div>
      {treeSets.length > 1 && (
        <label className="arch-check">
          <input
            type="checkbox"
            checked={trees}
            onChange={(e) => paths(e.target.checked)}
          />
          All {treeSets.length} passive trees
        </label>
      )}
      {itemSets.length > 1 && (
        <label className="arch-check">
          <input
            type="checkbox"
            checked={items}
            onChange={(e) => gear(e.target.checked)}
          />
          All {itemSets.length} equipment sets
        </label>
      )}
      <button
        className="outline"
        disabled={tooBig || count === 1}
        onClick={generate}
      >
        <ArrowDownToLine /> Generate {count} variants
      </button>
      <small>
        {tooBig ? "Reduce the selection to stay within the search limit. " : ""}
        The private .xsearch file contains uncalculated builds. Run the Windows
        calculator in the Exile checkout, then open its .xarch file with Add
        simulations. Nothing is uploaded.
      </small>
      <code>
        uv run python scripts/architect.py Architect.xsearch --engine
        PATH_TO_POB2_ENGINE
      </code>
    </details>
  );
}

function Frontier({
  rows,
  selected,
  choose,
}: {
  rows: Result[];
  selected: Result;
  choose: (s: string) => void;
}) {
  const data = rows.filter(
    (r) => r.trial.stats.PhysicalMaximumHitTaken != null,
  );
  if (!data.length)
    return (
      <p className="arch-inset">
        Physical maximum hit is missing. See ranked variants below.
      </p>
    );
  const axis = (list: number[]) => {
    const lo = Math.min(...list),
      hi = Math.max(...list);
    return {
      lo,
      hi,
      pct: (v: number) => (hi === lo ? 50 : 5 + (90 * (v - lo)) / (hi - lo)),
    };
  };
  const x = axis(data.map((r) => r.trial.stats.PhysicalMaximumHitTaken!)),
    y = axis(data.map((r) => r.trial.stats.TotalDPS!));
  const unique = new Map<string, Result>();
  for (const r of [...data].reverse())
    unique.set(
      [r.trial.stats.PhysicalMaximumHitTaken, r.trial.stats.TotalDPS].join("/"),
      r,
    );
  return (
    <div className="arch-graph">
      <div className="arch-y">
        <span>{fmt(y.hi)}</span>
        <span>Skill DPS ↑</span>
        <span>{fmt(y.lo)}</span>
      </div>
      <div className="arch-plot">
        {[...unique.values()].map((r) => {
          const max = r.trial.stats.PhysicalMaximumHitTaken!,
            dps = r.trial.stats.TotalDPS!;
          const active =
            selected.trial.stats.TotalDPS === dps &&
            selected.trial.stats.PhysicalMaximumHitTaken === max;
          const hint =
            r.trial.name +
            " · " +
            fmt(dps) +
            " DPS · " +
            fmt(max) +
            " physical max hit";
          return (
            <button
              key={r.trial.id}
              className={active ? "picked" : r.cost == null ? "unknown" : ""}
              style={{ left: x.pct(max) + "%", bottom: y.pct(dps) + "%" }}
              title={hint}
              aria-label={hint}
              aria-pressed={active}
              onClick={() => choose(r.trial.id)}
            />
          );
        })}
      </div>
      <div className="arch-x">
        <span>{fmt(x.lo)}</span>
        <span>Physical max hit →</span>
        <span>{fmt(x.hi)}</span>
      </div>
    </div>
  );
}
