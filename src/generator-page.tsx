import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  BookOpen,
  DraftingCompass,
  FlaskConical,
  Gauge,
  Sparkles,
} from "lucide-react";
import { priceKey, type Edits, type Filters, type Trial } from "./architect";
import { loadout } from "./changes";
import { character, download, orbs, type Snap } from "./domain";
import { InteractionCard } from "./interaction-card";
import { eligibleAscendancies } from "./interactions";
import { SimulationPanel, useQueue } from "./simulation-page";
import { makeSpec, type Goals } from "./job-spec";
import { Panel } from "./ui";
import { useAtlas } from "./passive-map";
import { plain, type Atlas } from "./tree-model";
import {
  buildXml,
  discover,
  namedProfile,
  encounters,
  generationJob,
  isSupport,
  mainSkills,
  choicesFor,
  weaponFilter,
  priceOf,
  wearable,
  type Brief,
  type Candidate,
  type Catalogue,
  type Enemy,
} from "./generator";

type Props = {
  snap: Snap;
  trials: Trial[];
  prices: Edits;
  price: (next: Edits) => void;
  unit: string;
  budget: string;
  patch: (d: Partial<Filters>) => void;
};
let cached: Catalogue | undefined;
export function Generator(props: Props) {
  const atlas = useAtlas(true);
  const [data, set] = useState<Catalogue | null | undefined>(cached);
  useEffect(() => {
    if (cached) return;
    const controller = new AbortController();
    fetch("/architect-1_0.json", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((v: Catalogue) => {
        if (
          !v.revision ||
          !v.gems.length ||
          !v.uniques.length ||
          !v.classes ||
          !v.choices
        )
          throw Error();
        set((cached = v));
      })
      .catch(() => {
        if (!controller.signal.aborted) set(null);
      });
    return () => controller.abort();
  }, []);
  if (!atlas || !data)
    return (
      <div className="tc-card" role="status">
        {atlas === null || data === null
          ? "Could not load the PoB2 catalogue. Reopen Generate to retry."
          : "Reading the PoB2 catalogue…"}
      </div>
    );
  return <Studio {...props} atlas={atlas} data={data} />;
}

function Studio({
  snap,
  trials,
  prices,
  price,
  unit,
  budget,
  patch,
  atlas,
  data,
}: Props & { atlas: Atlas; data: Catalogue }) {
  const c = character(snap),
    base = snap.data.base,
    asc = snap.data.ascendancy === "None" ? "" : snap.data.ascendancy || "";
  const starts = useMemo(() => {
    const imported = new Set(c.passives.hashes);
    const taken = atlas.nodes.filter(
      (n) =>
        imported.has(n.id) &&
        !["start", "ascendancy", "motif"].includes(n.kind),
    );
    return {
      points: Math.min(
        c.level + 23,
        Math.max(c.level - 1, taken.filter((n) => !n.asc).length),
      ),
      ascPoints: Math.min(8, taken.filter((n) => n.asc === asc).length),
    };
  }, [atlas, c, asc]);
  const queue = useQueue(c.id, c.league);
  const standard = { level: 85, points: 108, ascPoints: asc ? 8 : 0 };
  const [b, set] = useState<Brief>({
    base,
    asc,
    ...standard,
    links: 4,
    main: "",
    include: "",
    exclude: "",
    focus: "Balanced",
    loadout: "Rare",
    carry: [],
  });
  const [dps, minDps] = useState("");
  const [ehp, minEhp] = useState("");
  const [capped, cap] = useState(false);
  const [basis, measure] = useState<Goals["basis"]>("combined");
  const [rounds, refine] = useState(2);
  const [market, sync] = useState(true);
  const [allowance, estimate] = useState("20");
  const [seed, pick] = useState("");
  const [target, encounter] = useState<Enemy | "Both">("Both");
  const [results, show] = useState<Candidate[]>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [active, select] = useState(0);
  const [query, lookup] = useState("");
  const mains = useMemo(() => mainSkills(data, b.level), [data, b.level]);
  const weapons = weaponFilter(b);
  const allowedMains = weapons.restricted
    ? mains.filter((g) => choicesFor(g).some(weapons.accepts))
    : mains;
  const mismatch =
    !!b.main &&
    (!allowedMains.some((g) => g.variant === b.main) ||
      (!!b.secondary &&
        mains.some(
          (g) => g.variant === b.main && g.types.includes("TotemsAreBallistae"),
        )));
  const ideas = useMemo(() => discover(data, atlas, b), [data, atlas, b]);
  const pinned = ideas.find((l) => l.id === b.anchor);
  const blocked =
    mismatch ||
    !!(b.anchor && !pinned) ||
    (weapons.restricted && !allowedMains.length);
  const subclasses = eligibleAscendancies(
    data,
    { ...b, asc: "", ascPoints: 8 },
    atlas,
  );
  const supportCount = data.gems.filter(isSupport).length;
  const enemies: Enemy[] = target === "Both" ? ["None", "Pinnacle"] : [target];
  const priceFor = (v: Candidate) => priceOf(v, prices, unit, budget);
  const eligible = results?.filter((r) => priceFor(r).eligible) ?? [];
  const selected = results?.[active];
  const baseline = trials.find((t) => t.id === seed);
  function edit(d: Partial<Brief>) {
    const profile =
      d.include != null ? namedProfile(data, d.include) : undefined;
    const change =
      profile &&
      (profile.base !== b.base ||
        profile.asc !== b.asc ||
        (!profile.asc && !b.ascPoints));
    const reset =
      d.base != null ||
      d.asc != null ||
      d.include != null ||
      d.main != null ||
      d.secondary != null;
    set({
      ...b,
      ...(reset ? { anchor: undefined } : {}),
      ...d,
      ...(change ? { ...profile, ascPoints: 8 } : {}),
    });
    show(undefined);
    select(0);
    fail("");
  }
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  function run() {
    fail("");
    wait(true);
    select(0);
    show(undefined);
    function finish() {
      worker.current?.terminate();
      worker.current = null;
      wait(false);
    }
    try {
      const carry =
        b.loadout === "Reuse" && baseline
          ? loadout(baseline).gear.filter((p) => wearable.includes(p.slot))
          : [];
      if (b.loadout === "Reuse" && !carry.length)
        throw Error("Choose a PoB export with worn armour or jewellery.");
      const brief = { ...b, carry };
      set(brief);
      const job = new Worker(
        new URL("./generation-worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.current = job;
      job.onmessage = ({
        data: result,
      }: {
        data: { candidates?: Candidate[]; error?: string };
      }) => {
        if (result.error) fail(result.error);
        else show(result.candidates);
        finish();
      };
      job.onerror = () => {
        fail("The generator could not load. Refresh Exile and try again.");
        finish();
      };
      job.postMessage({ catalogue: data, atlas, brief });
    } catch (e) {
      fail((e as Error).message);
      finish();
    }
  }
  function save(one?: Candidate) {
    try {
      fail("");
      if (one)
        download(
          "Architect-" + (active + 1) + ".xml",
          buildXml(data, b, one, enemies[0]),
        );
      else
        download(
          "Architect.xsearch",
          generationJob(data, b, eligible, enemies),
        );
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const library = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits = [
      ...data.gems.map((g) => ({
        name: g.name,
        kind: g.kind,
        text: g.description,
        main: mains.some((m) => m.variant === g.variant) ? g.variant : "",
      })),
      ...data.uniques.map((g) => ({
        name: g.name,
        kind: g.base,
        text: g.mods,
        main: "",
      })),
      ...atlas.nodes
        .filter((n) => n.kind === "notable" || n.kind === "keystone")
        .map((n) => ({
          name: plain(n.name),
          kind: n.asc || n.kind,
          text: plain((n.stats ?? []).join(" · ")),
          main: "",
        })),
    ];
    return hits
      .filter((r) => r.name.toLowerCase().includes(q))
      .sort((a, d) => a.name.length - d.name.length)
      .slice(0, 10);
  }, [data, query, atlas, mains]);
  return (
    <div className="arch-work gen">
      <div className="stack">
        <Panel title="Build generator" icon={DraftingCompass}>
          <div className="arch-inset stack">
            <div>
              <strong>
                {b.asc || b.base} · Level {b.level}
              </strong>
              <p>
                Choose a class and a weapon to discover interactions. The
                selected character keeps the results and stays unchanged.
              </p>
            </div>
            <fieldset disabled={busy} className="stack">
              <div className="arch-pair">
                <label>
                  Build class
                  <select
                    value={b.base}
                    onChange={(e) =>
                      edit({
                        base: e.target.value,
                        asc: "",
                        ascPoints: 8,
                        include: "",
                        main: "",
                        secondary: "",
                      })
                    }
                  >
                    {Object.keys(data.classes)
                      .sort()
                      .map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                  </select>
                </label>
                <label>
                  Build ascendancy
                  <select
                    value={b.asc || (b.ascPoints ? "*" : "")}
                    onChange={(e) =>
                      edit({
                        asc: e.target.value === "*" ? "" : e.target.value,
                        ascPoints: e.target.value ? 8 : 0,
                      })
                    }
                  >
                    <option value="*">Any ascendancy</option>
                    {subclasses.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                    <option value="">Unascended</option>
                  </select>
                </label>
              </div>
              {c.level !== 85 && (
                <label>
                  Build level
                  <select
                    value={b.level}
                    onChange={(e) =>
                      edit({
                        ...(e.target.value === "85"
                          ? {
                              ...standard,
                              ascPoints: b.asc || b.ascPoints ? 8 : 0,
                            }
                          : {
                              ...starts,
                              ascPoints:
                                b.asc === asc ? starts.ascPoints : b.ascPoints,
                              level: c.level,
                            }),
                        main: "",
                        secondary: "",
                        ...(e.target.value !== "85" &&
                        b.loadout.startsWith("Rare")
                          ? { loadout: "Kit" as const }
                          : {}),
                      })
                    }
                  >
                    <option value={85}>85 · Standard comparison</option>
                    <option value={c.level}>
                      {c.level} · Imported level (manual)
                    </option>
                  </select>
                </label>
              )}
              <label>
                Main skill
                <select
                  value={b.main}
                  onChange={(e) =>
                    edit({
                      main: e.target.value,
                      ...(e.target.value === b.secondary
                        ? { secondary: "" }
                        : {}),
                    })
                  }
                >
                  <option value="">
                    Automatic · {allowedMains.length} possible skills
                  </option>
                  {mains
                    .filter(
                      (m) => m.variant === b.main || allowedMains.includes(m),
                    )
                    .map((m) => (
                      <option value={m.variant} key={m.effect}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Required mechanics or names
                <input
                  placeholder="Movement + poison"
                  maxLength={180}
                  value={b.include}
                  onChange={(e) => edit({ include: e.target.value })}
                />
              </label>
              {weapons.restricted && (
                <small className={mismatch ? "sim-warn" : "sim-good"}>
                  {mismatch
                    ? "Main skill conflicts with the weapon requirement. Choose Automatic or a compatible skill."
                    : "Weapon filter active · " +
                      allowedMains.length +
                      " compatible main skills. Descriptions alone cannot qualify."}
                </small>
              )}
              <div className="arch-tags">
                {[
                  "Crossbow",
                  "Movement + poison",
                  "Projectile + chain",
                  "Lightning + cold",
                ].map((t) => (
                  <button
                    key={t}
                    onClick={() => edit({ include: t, main: "" })}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <label>
                Exclude
                <input
                  placeholder="Separate terms with +"
                  maxLength={180}
                  value={b.exclude}
                  onChange={(e) => edit({ exclude: e.target.value })}
                />
              </label>
              {!!ideas.length && (
                <div className="stack">
                  <strong>Build-around ideas</strong>
                  <small>
                    {pinned
                      ? "Only builds using this pairing will be tested."
                      : weapons.required
                        ? "Architect tests these links alongside conventional builds, subject to your requirements and budget."
                        : "Focus on a pairing to test it, or add a weapon requirement."}
                  </small>
                  {(pinned ? [pinned] : ideas.slice(0, 3)).map((idea) => (
                    <InteractionCard
                      key={idea.id}
                      idea={idea}
                      locked={!!pinned}
                      onToggle={() =>
                        edit({ anchor: pinned ? undefined : idea.id })
                      }
                    />
                  ))}
                </div>
              )}
              {b.anchor && !pinned && (
                <div role="alert">
                  This pairing no longer fits the brief.{" "}
                  <button onClick={() => edit({ anchor: undefined })}>
                    Clear focus
                  </button>
                </div>
              )}
              {weapons.required && !ideas.length && !mismatch && (
                <small>
                  No verified pairing found in this catalogue for these
                  constraints. Compatible skills can still be tested.
                </small>
              )}
              <div className="arch-pair">
                <label>
                  Priority
                  <select
                    value={b.focus}
                    onChange={(e) =>
                      edit({ focus: e.target.value as Brief["focus"] })
                    }
                  >
                    {["Balanced", "Damage", "Speed", "Defence"].map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Support sockets
                  <select
                    value={b.links}
                    onChange={(e) => edit({ links: Number(e.target.value) })}
                  >
                    {[0, 1, 2, 3, 4, 5].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Equipment
                <select
                  value={b.loadout}
                  onChange={(e) =>
                    edit({ loadout: e.target.value as Brief["loadout"] })
                  }
                >
                  {b.level === 85 && (
                    <>
                      <option value="Rare">Starter rares · up to 4 mods</option>
                      <option value="Rare+">
                        Upgraded rares · up to 5 mods
                      </option>
                    </>
                  )}
                  <option value="Kit">Build a unique gear set</option>
                  <option value="Core">Weapon and one unique</option>
                  <option value="Reuse" disabled={!trials.length}>
                    Keep PoB armour and jewellery
                  </option>
                </select>
              </label>
              {b.loadout.startsWith("Rare") && (
                <small>
                  Item level 82 · moderate rolls on real bases. Required uniques
                  and unsupported slots can use uniques.
                </small>
              )}
              <label>
                Second skill
                <select
                  value={b.secondary ?? ""}
                  onChange={(e) => edit({ secondary: e.target.value })}
                >
                  <option value="">Main skill only</option>
                  <option value="auto">Automatic pairing</option>
                  {mains
                    .filter(
                      (m) =>
                        m.variant !== b.main &&
                        !m.types.includes("TotemsAreBallistae"),
                    )
                    .map((m) => (
                      <option value={m.variant} key={m.effect}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
              {b.secondary &&
                mains.some(
                  (g) =>
                    g.variant === b.main &&
                    g.types.includes("TotemsAreBallistae"),
                ) && (
                  <small className="sim-warn">
                    Choose Main skill only for Ballistas. Placement and firing
                    have separate timings.
                  </small>
                )}
              {!!b.secondary && (
                <small>
                  Uses the same weapon and attack or spell type. The companion
                  checks both groups for a 15-second boss rotation.
                </small>
              )}
              {b.loadout === "Reuse" && (
                <label>
                  Gear source
                  <select
                    value={seed}
                    onChange={(e) => {
                      pick(e.target.value);
                      edit({});
                    }}
                  >
                    <option value="">Choose a simulation</option>
                    {trials.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {t.main}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="arch-pair">
                <label>
                  Passives
                  <input
                    type="number"
                    min={0}
                    max={b.level + 23}
                    value={b.points}
                    onChange={(e) => edit({ points: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Ascendancy points
                  <input
                    disabled={!b.asc && !b.ascPoints}
                    type="number"
                    min={0}
                    max={8}
                    value={b.ascPoints}
                    onChange={(e) =>
                      edit({ ascPoints: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              <small>
                Check quest points and sockets. All skills use the first weapon
                set.
              </small>
              <label>
                Manual export encounter
                <select
                  value={target}
                  onChange={(e) => encounter(e.target.value as Enemy | "Both")}
                >
                  <option value="Both">Normal + pinnacle boss</option>
                  {Object.entries(encounters).map(([id, text]) => (
                    <option key={id} value={id}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <div className="arch-pair">
                <label>
                  Spend limit
                  <input
                    type="number"
                    min="0"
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
                Manual exports use your prices only. Caps exclude unknown costs.
              </small>
              {b.level === 85 && b.loadout !== "Reuse" ? (
                <>
                  <fieldset className="sim-targets stack">
                    <legend>Level 85 targets</legend>
                    <label>
                      Boss DPS metric
                      <select
                        value={basis}
                        onChange={(e) =>
                          measure(e.target.value as Goals["basis"])
                        }
                      >
                        <option value="combined">Main combined DPS</option>
                        <option value="hit">Hit DPS only</option>
                        <option value="sustained">
                          15s sustained · estimate
                        </option>
                      </select>
                    </label>
                    <div className="arch-pair">
                      <label>
                        Minimum boss DPS
                        <input
                          type="number"
                          placeholder="Any"
                          min={0}
                          max={1000000000}
                          value={dps}
                          onChange={(e) => minDps(e.target.value)}
                        />
                      </label>
                      <label>
                        Minimum effective HP
                        <input
                          type="number"
                          placeholder="Any"
                          min={0}
                          max={1000000000}
                          value={ehp}
                          onChange={(e) => minEhp(e.target.value)}
                        />
                      </label>
                    </div>
                    <label className="sim-market">
                      <input
                        type="checkbox"
                        checked={capped}
                        onChange={(e) => cap(e.target.checked)}
                      />
                      Require capped elemental resistances
                    </label>
                    <div className="tc-line">
                      <button
                        type="button"
                        onClick={() => {
                          minDps("80000");
                          minEhp("4000");
                          cap(true);
                        }}
                      >
                        80k DPS · 4k EHP · caps
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => {
                          minDps("");
                          minEhp("");
                          cap(false);
                        }}
                      >
                        Clear targets
                      </button>
                    </div>
                    <small>
                      Only builds meeting every target can win. Effective HP
                      uses PoB2’s boss damage mix.{" "}
                      {basis === "sustained"
                        ? "Sustained scales the main skill by available mana over 15 seconds. "
                        : ""}
                      Extra hits and triggers stay separate.
                    </small>
                  </fieldset>
                  <div className="arch-pair">
                    <label>
                      Optimisation
                      <select
                        value={rounds}
                        onChange={(e) => refine(Number(e.target.value))}
                      >
                        <option value={0}>One pass</option>
                        <option value={1}>1 refinement</option>
                        <option value={2}>2 refinements</option>
                      </select>
                    </label>
                    {b.loadout.startsWith("Rare") && (
                      <label>
                        Exalts per rare
                        <input
                          type="number"
                          min="0"
                          max="1000000"
                          step="1"
                          value={allowance}
                          onChange={(e) => estimate(e.target.value)}
                        />
                      </label>
                    )}
                  </div>
                  <label className="sim-market">
                    <input
                      type="checkbox"
                      checked={market}
                      onChange={(e) => sync(e.target.checked)}
                    />
                    Automatic prices · PoE2Scout
                  </label>
                  <small>
                    {market
                      ? "Your PC refreshes public " +
                        c.league +
                        " prices on demand every 6 hours. Manual prices override matches."
                      : "Manual prices only, plus any rare allowance in Exalted Orbs."}{" "}
                    {b.loadout.startsWith("Rare") &&
                      "The rare allowance is a guess per item. Set 0 to leave unpriced."}
                  </small>
                  <button
                    className="primary"
                    disabled={queue.busy || blocked}
                    onClick={() =>
                      void queue.submit(() =>
                        makeSpec(
                          data.revision,
                          b,
                          unit,
                          budget,
                          prices,
                          results,
                          {
                            rounds,
                            goals: {
                              dps: Number(dps),
                              ehp: Number(ehp),
                              capped,
                              basis,
                            },
                            league: market ? c.league : "",
                            rareAllowance: b.loadout.startsWith("Rare")
                              ? Number(allowance)
                              : 0,
                          },
                        ),
                      )
                    }
                  >
                    <Gauge />{" "}
                    {queue.busy ? "Updating queue…" : "Simulate at 85"}
                  </button>
                  <small>
                    Runs normal and pinnacle encounters on your linked PC. No
                    download needed. Generate first to enter price estimates.
                  </small>
                  {queue.error && (
                    <span className="sim-warn">{queue.error}</span>
                  )}
                </>
              ) : (
                <small>
                  Automatic runs use level 85 and generated gear. Manual exports
                  support custom gear and your imported level.
                </small>
              )}
              <button onClick={run} disabled={blocked}>
                <Sparkles />
                {busy ? "Generating…" : "Generate builds"}
              </button>
            </fieldset>
            {error && <div role="alert">{error}</div>}
          </div>
        </Panel>
      </div>
      <div className="stack">
        <SimulationPanel queue={queue} character={c} />
        <Panel
          icon={FlaskConical}
          title="Candidate builds"
          extra={<small>{results?.length ?? 0} drafts</small>}
        >
          <div className="arch-inset stack">
            {!selected ? (
              <div role="status" className="stack">
                {busy ? (
                  "Testing links and routing passives…"
                ) : results ? (
                  "No match in the sampled combinations. Remove a requirement, increase the point budget or try another skill."
                ) : (
                  <>
                    <h3>What should we try?</h3>
                    <p>
                      Pick a brief and select Generate builds. Architect tries
                      up to 12 drafts, varying the main skill, supports, weapon
                      and route. Pick a main skill to concentrate the search on
                      its alternatives.
                    </p>
                    <small>
                      Matches use skill descriptions and modifiers. PoB2
                      measures the results. Conditional effects still need
                      testing in game.
                    </small>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="tc-line">
                  <div>
                    <strong>
                      {eligible.length} of {results!.length} exportable
                    </strong>
                    <br />
                    <small>
                      Unmeasured · {eligible.length * enemies.length} encounter
                      trials
                    </small>
                  </div>
                  <button
                    className="primary"
                    disabled={!eligible.length}
                    onClick={() => save()}
                  >
                    <ArrowDownToLine />
                    Download batch
                  </button>
                </div>
                <div className="gen-list">
                  {results!.map((v, i) => {
                    const check = priceFor(v);
                    return (
                      <button
                        key={v.name}
                        aria-pressed={active === i}
                        onClick={() => select(i)}
                      >
                        <span>{v.name}</span>
                        <small>
                          {check.total === null
                            ? "Unpriced"
                            : check.total + " " + unit}
                          {!check.eligible ? " · blocked" : ""}
                        </small>
                      </button>
                    );
                  })}
                </div>
                <div className="tc-card">
                  <div className="tc-line">
                    <strong>
                      {selected.main.name} · Gem level {selected.gemLevel}
                    </strong>
                    <button
                      className="outline"
                      disabled={!priceFor(selected).eligible}
                      onClick={() => save(selected)}
                    >
                      <ArrowDownToLine />
                      PoB XML
                    </button>
                  </div>
                  <div>{selected.main.description}</div>
                  {selected.interaction && (
                    <InteractionCard idea={selected.interaction} />
                  )}
                  {selected.secondary && (
                    <p>
                      Second skill ·{" "}
                      {[selected.secondary.gem, ...selected.secondary.supports]
                        .map((g) => g.name)
                        .join(" → ")}
                    </p>
                  )}
                  {!!selected.matches.length && (
                    <small>Matched {selected.matches.join(" / ")}</small>
                  )}
                  <div className="arch-tags">
                    {selected.supports.map((s) => (
                      <span key={s.effect}>{s.name}</span>
                    ))}
                  </div>
                  <details>
                    <summary>Support effects and conditions</summary>
                    {selected.supports.map((s) => (
                      <p key={s.effect}>
                        <b>{s.name}</b> · {s.description}
                      </p>
                    ))}
                  </details>
                  <details>
                    <summary>
                      {selected.gear.length} items · {selected.gear[0]?.name}
                    </summary>
                    {selected.gear.map((g) => (
                      <details key={g.slot}>
                        <summary>
                          {g.slot} · {g.name}
                        </summary>
                        <pre>{g.raw}</pre>
                      </details>
                    ))}
                  </details>
                  <details>
                    <summary>
                      {selected.route.spent} passives · {selected.route.ascend}{" "}
                      ascendancy points
                    </summary>
                    <p>
                      {selected.route.notables.join(" · ") ||
                        "Travel nodes only"}
                    </p>
                    <small>Allocation order</small>
                    <p>{selected.route.ids.join(" → ")}</p>
                  </details>
                  <details key={selected.name} open={budget !== ""}>
                    <summary>Price this draft · {unit}</summary>
                    <p>
                      Enter whole change costs. Use zero for a confirmed free
                      change. Prices follow matching names across drafts. Verify
                      rolls and gem levels.
                    </p>
                    {selected.needs.map((name) => {
                      const key = priceKey(unit, name);
                      return (
                        <label key={key} className="gen-quote">
                          {name}
                          <input
                            type="number"
                            min={0}
                            step={1}
                            placeholder="Unknown"
                            value={prices[key] ?? ""}
                            onChange={(e) =>
                              price({ ...prices, [key]: e.target.value })
                            }
                          />
                        </label>
                      );
                    })}
                  </details>
                </div>
                <small>
                  XML contains the first encounter. The batch includes all
                  exportable drafts and selected encounters. PoB2 checks the
                  links and may reassign attribute nodes to meet requirements.
                </small>
                <details open>
                  <summary>Calculate the batch on Windows</summary>
                  <p>
                    Use the updated Exile checkout and a trusted local PoB2
                    engine. Adjust both paths, then run this once from the Exile
                    folder.
                  </p>
                  <code>
                    uv run python scripts/architect.py
                    "$HOME\Downloads\Architect.xsearch" --engine
                    "PATH_TO_ENGINE"
                  </code>
                  <p>
                    Choose Add simulations above, open the new .xarch file and
                    switch to Compare. Review actual damage, defences and
                    remaining requirements there.
                  </p>
                </details>
              </>
            )}
          </div>
        </Panel>
        <Panel icon={BookOpen} title="PoB2 catalogue">
          <div className="arch-inset stack">
            <div className="gen-counts">
              {[
                [data.gems.length - supportCount, "Skills"],
                [supportCount, "Supports"],
                [data.uniques.length, "Uniques"],
                [atlas.nodes.length, "Tree nodes"],
              ].map(([n, t]) => (
                <div key={t}>
                  <strong>{Number(n).toLocaleString("en-US")}</strong>
                  <small>{t}</small>
                </div>
              ))}
            </div>
            <label>
              Look up a skill, support, unique or notable
              <input
                type="search"
                value={query}
                onChange={(e) => lookup(e.target.value)}
                placeholder="Search by name"
              />
            </label>
            {query.trim() && !library.length && (
              <small>No matching names.</small>
            )}
            {library.map((r, i) => (
              <details key={i}>
                <summary>
                  {r.name} · {r.kind}
                </summary>
                <pre>{r.text}</pre>
                {r.main && (
                  <button
                    className="outline"
                    disabled={busy}
                    onClick={() => edit({ main: r.main })}
                  >
                    Set main skill
                  </button>
                )}
              </details>
            ))}
            <small>
              Tree 1.0 · PoB2 {data.revision.slice(0, 10)}. Includes item skills
              and manual variants for reference. Automatic searches use
              direct-hit attack and spell gems, compatible supports, rare
              templates and fixed unique variants. Only queued simulations fetch
              market snapshots.
            </small>
          </div>
        </Panel>
      </div>
    </div>
  );
}
