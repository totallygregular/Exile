import { InteractionCard } from "./interaction-card";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Gauge, RefreshCw, Timer } from "lucide-react";
import { archive, enqueue, endJob, history, pending, type Job } from "./jobs";
import { trialPlan, library, type Trial } from "./architect";
import { type Character, download } from "./domain";
import { type JobSpec } from "./job-spec";
import {
  comparisons,
  criteria,
  rank,
  cadence,
  type Metric,
  type Comparison,
} from "./benchmark";
import { Panel, useApp } from "./ui";
import { DamagePanel } from "./damage-panel";
import "./simulations.css";

const fmt = (value?: number, digits = 0) =>
  value == null
    ? "—"
    : value.toLocaleString(undefined, { maximumFractionDigits: digits });
const date = (v: string) =>
  new Date(v).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const summary = (s: JobSpec) =>
  [s.main, s.include].filter(Boolean).join(" · ") || "Automatic";
export function useQueue(id: string, league: string) {
  const [items, set] = useState<Job[]>([]);
  const [selected, choose] = useState("");
  const [error, fail] = useState("");
  const [offline, issue] = useState("");
  const [busy, wait] = useState(false);
  const [loading, read] = useState(true);
  const latest = useRef(0);
  const panel = useRef<HTMLDivElement>(null);
  const refresh = useCallback(async () => {
    const serial = ++latest.current;
    try {
      const rows = await history(id, league);
      if (serial === latest.current) {
        set(rows);
        issue("");
      }
    } catch (e) {
      if (serial === latest.current) issue((e as Error).message);
    } finally {
      if (serial === latest.current) read(false);
    }
  }, [id, league]);
  const running = items.some(pending);
  useEffect(() => {
    void refresh();
    return () => {
      latest.current++;
    };
  }, [refresh]);
  useEffect(() => {
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const timer = window.setInterval(poll, running ? 5000 : 30000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh, running]);
  async function change(op: () => Promise<string>) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      const next = await op();
      choose(next);
      await refresh();
      if (next) panel.current?.scrollIntoView({ block: "nearest" });
    } catch (e) {
      fail((e as Error).message);
      void refresh();
    } finally {
      wait(false);
    }
  }
  function submit(build: () => JobSpec) {
    return change(() => enqueue(id, league, build()));
  }
  function finish(job: Job, action: "cancel" | "remove") {
    return change(async () => {
      if (!(await endJob(job.id, action)))
        throw Error("This run has already changed. Review its latest status.");
      return action === "cancel" ? job.id : "";
    });
  }
  return {
    items,
    active: items.find((j) => j.id === selected) ?? items[0],
    busy,
    error,
    offline,
    loading,
    choose,
    refresh,
    panel,
    submit,
    finish,
  };
}

export function SimulationPanel({
  queue: q,
  character,
}: {
  character: Character;
  queue: ReturnType<typeof useQueue>;
}) {
  const { demo, show } = useApp();
  const j = q.active;
  return (
    <div ref={q.panel} className="sim-panel">
      <Panel
        title="Level 85 simulations"
        icon={Gauge}
        extra={
          <button
            type="button"
            aria-label="Refresh simulations"
            onClick={() => void q.refresh()}
          >
            <RefreshCw />
          </button>
        }
      >
        <div className="arch-inset stack">
          {q.offline && <div role="alert">{q.offline}</div>}
          {q.error && <div role="alert">{q.error}</div>}
          {!j ? (
            <div className="sim-intro">
              <strong>
                {q.loading ? "Checking for runs…" : "Compare up to 12 builds"}
              </strong>
              <p>
                Set a brief and choose Simulate at 85. Compare hits against a
                normal enemy and a pinnacle boss, check defences and see how
                long mana might last.
              </p>
            </div>
          ) : (
            <>
              <div className="sim-select">
                <label>
                  Recent simulations
                  <select
                    value={j.id}
                    onChange={(e) => q.choose(e.target.value)}
                  >
                    {q.items.map((o) => (
                      <option key={o.id} value={o.id}>
                        {date(o.created_at)} · {o.status} · {summary(o.spec)}
                      </option>
                    ))}
                  </select>
                </label>
                <span className={"sim-state " + j.status} role="status">
                  {j.status}
                </span>
              </div>
              <div>
                <strong>
                  {j.spec.asc || j.spec.base} · {summary(j.spec)}
                </strong>
                <p>
                  {j.spec.focus} · {j.spec.links} supports · {j.spec.points}{" "}
                  passives · {j.spec.ascPoints} ascendancy ·{" "}
                  {
                    {
                      Kit: "Unique kit",
                      Core: "Core gear",
                      Rare: "Starter rares",
                      "Rare+": "Upgraded rares",
                    }[j.spec.loadout]
                  }
                  {j.spec.secondary &&
                    " · " +
                      (j.spec.secondary === "auto"
                        ? "Automatic pairing"
                        : j.spec.secondary)}
                  {j.spec.exclude && " · Excluding " + j.spec.exclude}
                  {j.spec.budget !== "" &&
                    " · Cap " + j.spec.budget + " " + j.spec.unit}
                </p>
              </div>
              {pending(j) && (
                <div className="tc-card stack" aria-live="polite">
                  <strong>
                    <Timer />{" "}
                    {j.status === "queued"
                      ? "Waiting for the Windows companion"
                      : "PoB2 is calculating both encounters"}
                  </strong>
                  <p>
                    {demo
                      ? "Demo requests stay in this temporary queue. The demo cannot run PoB2."
                      : j.status === "queued"
                        ? "You can close this page. Your brief stays queued until the linked PC is awake with simulations enabled."
                        : "Results appear automatically. If interrupted, the companion can reclaim this run after ten minutes."}
                  </p>
                  <button
                    disabled={q.busy}
                    onClick={() => void q.finish(j, "cancel")}
                  >
                    Cancel simulation
                  </button>
                </div>
              )}
              {j.failure && <div role="alert">{j.failure}</div>}
              {j.status === "complete" && (
                <Results
                  key={j.id}
                  job={j}
                  review={(t) =>
                    show({
                      type: "plan",
                      draft: trialPlan(character, t, {
                        ...j.spec,
                        goal: "Level 85 · " + j.spec.focus,
                      }),
                    })
                  }
                />
              )}
              {!pending(j) && (
                <div className="tc-line">
                  <button
                    className="ghost"
                    disabled={q.busy}
                    onClick={() => void q.submit(() => j.spec)}
                  >
                    Run same brief again
                  </button>
                  <button
                    className="ghost"
                    disabled={q.busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remove this run and its results from simulation history?",
                        )
                      )
                        void q.finish(j, "remove");
                    }}
                  >
                    Remove run
                  </button>
                </div>
              )}
            </>
          )}
          <details>
            <summary>How automatic simulations work</summary>
            <p>
              In your updated Exile folder on Windows, run{" "}
              <code>uv run python -m exile enable-simulations</code> once.
              Choose your trusted PoB2 engine folder and start the updated
              companion. The linked PC processes one brief at a time. Unlinked
              installations keep a separate local queue. This view shows the
              last 30 runs for this character and league.
            </p>
            <p>
              Requests contain your character ID, league, preferences and
              estimates. The companion builds the PoB files locally. A cancelled
              calculation may finish on the PC, but its result is discarded.
            </p>
          </details>
        </div>
      </Panel>
    </div>
  );
}
type Review = (trial: Trial) => void;
function Results({ job, review }: { job: Job; review: Review }) {
  const [raw, set] = useState("");
  const [error, fail] = useState(false);
  const [reload, retry] = useState(0);
  useEffect(() => {
    let ignore = false;
    fail(false);
    archive(job.id)
      .then((v) => {
        if (!ignore) {
          if (v) set(v);
          else fail(true);
        }
      })
      .catch(() => {
        if (!ignore) fail(true);
      });
    return () => {
      ignore = true;
    };
  }, [job.id, reload]);
  const data = useMemo(
    () => (raw ? library([{ key: job.id, title: "Level 85", raw }]) : null),
    [job.id, raw],
  );
  if (error || data?.errors.length)
    return (
      <div role="alert">
        Could not read these results.{" "}
        <button
          onClick={() => {
            set("");
            retry(reload + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!data) return <p role="status">Reading measured builds…</p>;
  return <Board trials={data.trials} job={job} raw={raw} review={review} />;
}
function Board({
  trials,
  job,
  raw,
  review,
}: {
  review: Review;
  trials: Trial[];
  job: Job;
  raw: string;
}) {
  const detail = useRef<HTMLDivElement>(null),
    ranking = useRef<HTMLDivElement>(null);
  const report = trials[0]?.lab?.report;
  const [sort, order] = useState<Metric>(report ? "score" : "bossHit");
  const [period, timing] = useState(4);
  const dual = trials.some((t) => t.buttons === 2 && t.lab);
  const [pick, select] = useState("");
  const [pin, baseline] = useState("");
  const all = useMemo(
    () => comparisons(trials, job.spec, period),
    [trials, job.spec, period],
  );
  const goals = job.spec.lab?.goals;
  const basis = goals?.basis ?? "hit";
  const metric = (
    {
      hit: "boss hit DPS",
      combined: "boss combined DPS",
      sustained: "15s sustained boss DPS",
    } as const
  )[basis];
  const targets =
    goals &&
    [
      goals.dps && fmt(goals.dps) + " " + metric,
      goals.ehp && fmt(goals.ehp) + " effective HP",
      goals.capped && "capped elemental resistances",
    ]
      .filter(Boolean)
      .join(" · ");
  const rows = rank(all, sort, basis);
  const featured = rows.filter(
    (r, i) =>
      r.sample.lab?.quote.link &&
      rows.findIndex(
        (x) =>
          x.sample.lab?.quote.link?.id === r.sample.lab?.quote.link?.id &&
          x.sample.main === r.sample.main,
      ) === i,
  );
  const valid = rows.filter((r) => !r.flags.length);
  const ranked = valid.filter((r) => r[sort] != null);
  const selected = rows.find((r) => r.name === pick) ?? rows[0];
  const ref = valid.find((r) => r.name === pin);
  const skipped = Math.max(0, 2 * (job.tried ?? 0) - trials.length);
  return (
    <>
      <div className="sim-summary">
        <strong>{ranked.length} ranked</strong>
        <span>
          {job.tried} builds tested · {trials.length} encounter results ·{" "}
          {skipped} skipped
        </span>
      </div>
      {targets && (
        <div className="sim-report">
          <strong className={valid.length ? "sim-good" : "sim-warn"}>
            {valid.length
              ? valid.length + " met all targets"
              : "No build met all targets"}
          </strong>
          <span>{targets}</span>
          {!valid.length && (
            <small>
              No winner. Inspect the results below to see which targets or setup
              checks failed.
            </small>
          )}
        </div>
      )}
      {!!featured.length && (
        <div className="sim-report">
          <strong>Discovered interactions</strong>
          <small>
            Open a measured example for each pairing. All targets and setup
            checks still apply.
          </small>
          {featured.map((r) => (
            <button
              type="button"
              key={r.name}
              onClick={() => {
                select(r.name);
                detail.current?.scrollIntoView({ block: "start" });
              }}
            >
              {r.sample.lab?.quote.link?.passive} →{" "}
              {r.sample.lab?.quote.link?.item} · {r.sample.main}
            </button>
          ))}
        </div>
      )}
      {report && (
        <div className="sim-report">
          <strong>{report.focus} · optimisation</strong>
          {report.history.map((step, i) => (
            <div key={i} className="sim-round">
              <small>
                {i ? "Round " + i : "First pass"} · {step.tested} tested
              </small>
              <span>{step.winner ?? "No valid leader"}</span>
              <strong>{fmt(step.score, 2)}</strong>
            </div>
          ))}
          <small>
            Best so far by{" "}
            {
              (
                {
                  Balanced:
                    "geometric mean of " +
                    metric +
                    " and weakest physical or elemental max hit",
                  Damage: metric,
                  Speed: "main skill uses per second",
                  Defence: "weakest physical or elemental max hit",
                } as Record<string, string>
              )[report.focus]
            }
            . Each round uses previous scores to choose which builds to test
            next.
          </small>
          <div
            className={
              ["fallback", "unavailable"].includes(report.state)
                ? "sim-warn"
                : "sim-good"
            }
          >
            {report.state === "off"
              ? "Market prices off"
              : "PoE2Scout · " +
                report.league +
                " · " +
                {
                  cached: "cached",
                  fresh: "refreshed",
                  unavailable: "unavailable",
                  fallback: "older snapshot",
                }[report.state]}
            {report.fetched &&
              " · " + date(new Date(report.fetched * 1000).toISOString())}
          </div>
          {report.state !== "off" && report.unit !== "Exalted Orb" && (
            <small>
              {report.rate
                ? "1 " +
                  report.unit +
                  " ≈ " +
                  fmt(report.rate, 4) +
                  " Exalted Orbs"
                : "No conversion available for " + report.unit}
            </small>
          )}
        </div>
      )}
      {dual && (
        <label>
          Second skill interval
          <select
            value={period}
            onChange={(e) => timing(Number(e.target.value))}
          >
            {[2, 4, 6, 8].map((n) => (
              <option key={n} value={n}>
                Every {n}s · fill gaps on cooldown builds
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Rank builds by
        <select
          value={sort}
          onChange={(e) => {
            order(e.target.value as Metric);
            select("");
          }}
        >
          {Object.entries(criteria)
            .filter(([id]) =>
              id === "score" ? !!report : id === "rotationHit" ? dual : true,
            )
            .map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
        </select>
      </label>
      <div
        ref={ranking}
        className="sim-list"
        role="group"
        aria-label="Measured builds"
      >
        {rows.map((r, i) => {
          const extra = !(
            ["normalHit", "bossHit", "physical"] as Metric[]
          ).includes(sort);
          return (
            <button
              key={r.name}
              aria-pressed={selected === r}
              onClick={() => {
                select(r.name);
                detail.current?.scrollIntoView({ block: "start" });
              }}
            >
              <span className="sim-name">
                <small>
                  {r.flags.length ? "!" : r[sort] == null ? "—" : i + 1}
                </small>{" "}
                {r.name} {ref === r && " · Baseline"}
              </span>
              <span>
                <small>Normal hit DPS</small>
                {fmt(r.normalHit)}
              </span>
              <span>
                <small>Boss hit DPS</small>
                {fmt(r.bossHit)}
              </span>
              <span>
                <small>Phys max hit</small>
                {fmt(r.physical)}
              </span>
              {r.sample.lab?.quote.link?.ballista && (
                <small className="sim-wide">
                  Single Ballista profile · total turret damage unknown
                </small>
              )}
              {goals && (
                <span className="sim-wide">
                  {r.sample.lab?.quote.weapon &&
                    r.sample.lab.quote.weapon + " · "}
                  {fmt(r.boss?.lab?.rates?.[basis])} {metric} · {fmt(r.ehp)} EHP
                </span>
              )}
              {extra && r[sort] != null && (
                <span className="sim-wide">
                  {criteria[sort]} · {fmt(r[sort], sort === "price" ? 4 : 2)}
                  {sort === "price" && " " + job.spec.unit}
                </span>
              )}
              {r.flags.length > 0 && (
                <span className="sim-wide sim-warn">
                  Unranked · {r.flags.join(" · ")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {selected && (
        <div className="stack sim-anchor" ref={detail}>
          <Detail
            row={selected}
            reference={ref}
            pin={baseline}
            unit={job.spec.unit}
          />
          <div className="tc-line">
            <button
              onClick={() =>
                ranking.current?.scrollIntoView({ block: "start" })
              }
            >
              Back to ranking
            </button>
            {!selected.flags.length && (
              <button
                className="primary"
                onClick={() => review(selected.sample)}
              >
                Review in Build Lab
              </button>
            )}
          </div>
        </div>
      )}
      <details>
        <summary>Method and price snapshot</summary>
        <p>
          {trials[0]?.engine} · {date(job.updated_at)} · Catalogue{" "}
          {job.spec.revision.slice(0, 10)}
        </p>
        <p>
          Normal and boss refer to enemy presets. Hit DPS uses the selected
          part’s PoB2 TotalDPS. Combined DPS uses PoB2’s CombinedDPS for that
          profile. When PoB2 reports an average per use, new runs use hit DPS
          plus damage over time. Sustained DPS scales that combined rate by
          starting mana and recovery over 15 seconds. Overlaps, uptime,
          positioning, setup skills and conditional effects can change the
          outcome. Defences use the pinnacle configuration. A dash means no
          measurement. Skipped encounters failed validation or produced no
          positive hit DPS.
        </p>
        <p>
          {report
            ? "Each build retains the prices used at simulation time. Matched uniques use exact item and base names. Ordinary gems use the price of an uncut gem of the required level. Rare costs are editable allowances."
            : "Prices were entered with this brief on " +
              date(job.created_at) +
              "."}{" "}
          Missing prices stay unknown. These totals exclude unlisted expenses
          such as refunds.
        </p>
        {Object.entries(job.spec.prices).map(([key, value]) => {
          let item;
          try {
            item = JSON.parse(key)?.[1];
          } catch {
            return null;
          }
          return typeof item === "string" ? (
            <p key={key}>
              {item} · {value} {job.spec.unit}
            </p>
          ) : null;
        })}
      </details>
      <button onClick={() => download("Architect-85.xarch", raw)}>
        <ArrowDownToLine /> Save all results
      </button>
    </>
  );
}
function Detail({
  row: r,
  reference,
  unit,
  pin,
}: {
  row: Comparison;
  reference?: Comparison;
  unit: string;
  pin: (name: string) => void;
}) {
  const t = r.sample;
  const { interval, seconds } = cadence(t);
  const delta = reference && reference !== r ? reference : undefined;
  const metrics: [string, (a: Comparison) => number | undefined][] = [
    ["Normal hit DPS", (a) => a.normalHit],
    ["Boss hit DPS", (a) => a.bossHit],
    ...(t.buttons === 2
      ? [
          ["Rotation DPS · est.", (a: Comparison) => a.rotationHit] as [
            string,
            (a: Comparison) => number | undefined,
          ],
        ]
      : []),
    ["Free mana", (a) => a.boss?.stats.ManaUnreserved],
    ["Boss DoT DPS", (a) => a.boss?.stats.TotalDotDPS],
    ["Boss combined DPS", (a) => a.bossCombined],
    ["15s sustained · est.", (a) => a.sustained],
    ["Effective HP", (a) => a.ehp],
    ["Life", (a) => a.boss?.stats.Life],
    ["Energy shield", (a) => a.boss?.stats.EnergyShield],
    ["Armour", (a) => a.boss?.stats.Armour],
    ["Evasion", (a) => a.boss?.stats.Evasion],
    ["Physical max hit", (a) => a.physical],
    ["Lowest ele. max hit", (a) => a.elemental],
    ["Chaos max hit", (a) => a.chaos],
    ["Mana net / s", (a) => a.boss?.net],
  ];
  return (
    <div className="tc-card stack sim-detail">
      <div className="tc-line">
        <h3>{r.name}</h3>
        {!r.flags.length && (
          <button onClick={() => pin(reference === r ? "" : r.name)}>
            {reference === r ? "Clear baseline" : "Pin baseline"}
          </button>
        )}
      </div>
      {t.lab && (
        <small>
          {t.lab.quote.weapon && t.lab.quote.weapon + " · "}
          {t.lab.round ? "Refinement " + t.lab.round : "First pass"}
          {t.lab.parent &&
            (t.lab.inherited ? " · tree from " : " · followed ") + t.lab.parent}
        </small>
      )}
      {t.lab?.quote.link && (
        <InteractionCard idea={t.lab.quote.link} trial={r.boss} />
      )}
      {delta && <p>Changes versus {delta.name}</p>}
      <div className="sim-grid">
        {metrics.map(([title, get]) => {
          const value = get(r),
            other = delta && get(delta),
            d = value != null && other != null ? value - other : undefined;
          return (
            <div key={title}>
              <small>{title}</small>
              <strong>{fmt(value)}</strong>
              {d != null && (
                <small className={d < 0 ? "sim-warn" : "sim-good"}>
                  {d > 0 ? "+" : ""}
                  {fmt(d, 1)}
                </small>
              )}
            </div>
          );
        })}
      </div>
      <div>
        <strong>Resistances · fire / cold / lightning / chaos</strong>
        <p>
          {["Fire", "Cold", "Lightning", "Chaos"]
            .map((v) =>
              t.stats[v + "Resist"] == null
                ? "—"
                : fmt(t.stats[v + "Resist"]) + "%",
            )
            .join(" / ")}
        </p>
        {t.elemental != null && t.elemental < 75 && (
          <small className="sim-warn">
            An elemental resistance is below 75%.
          </small>
        )}
      </div>
      {r.boss && <DamagePanel key={r.boss.id} trial={r.boss} />}
      {t.buttons === 2 && (
        <div className="sim-report">
          <strong>Boss rotation · 15 seconds</strong>
          {r.rhythm ? (
            <>
              <p>
                {r.rhythm.filler
                  ? "Prioritise " +
                    t.main +
                    " and fill gaps with " +
                    t.skills[1]?.[0]
                  : "Open with " +
                    t.skills[1]?.[0] +
                    ", then use " +
                    t.main +
                    " between repeats."}
              </p>
              <div className="sim-events">
                {r.rhythm.events.slice(0, 8).map(({ at, index }, i) => (
                  <span key={i} className={index ? "alt" : ""}>
                    <small>{fmt(at, 2)}s</small> {t.skills[index]?.[0]}
                  </span>
                ))}
              </div>
              <p>
                {r.rhythm.counts
                  .map((count, i) => count + " × " + t.skills[i]?.[0])
                  .join(" · ")}{" "}
                · {fmt(r.rhythm.waiting, 1)}s waiting between uses
              </p>
              <strong>
                {fmt(r.rotationHit)} estimated hit DPS · {fmt(r.rhythm.solo)}{" "}
                main only
              </strong>
              <details>
                <summary>All actions and assumptions</summary>
                <p>
                  PoB2 measures each skill separately. This estimate divides hit
                  DPS by uses per second and counts completed actions. Both
                  skills share action time and mana, starting full with
                  regeneration only. Cooldowns start on use. Conditional hits,
                  charges, DoT stacking, movement and synergies need in-game
                  checks.
                </p>
                {r.rhythm.events.map(({ at, index }, i) => (
                  <div key={i}>
                    {fmt(at, 2)}s · {t.skills[index]?.[0]}
                  </div>
                ))}
              </details>
            </>
          ) : (
            <p className="sim-warn">
              No reliable two-skill estimate. Check the second skill, links,
              resource costs and timing in PoB2.
            </p>
          )}
        </div>
      )}
      {t.parts?.some(
        (p) => p.stats.ActiveTotemLimit > 0 && p.kind === "linked",
      ) ? (
        <small>
          The firing rate belongs to a single Ballista. Placement, overlap and
          target coverage determine total damage.
        </small>
      ) : (
        <div>
          <strong>Single-skill rhythm</strong>
          <p>
            {t.main}
            {interval
              ? " · roughly one use every " +
                fmt(interval, 2) +
                " s at PoB’s rate"
              : " · rate unavailable"}
            {t.stats.Cooldown
              ? " · " + fmt(t.stats.Cooldown, 2) + " s cooldown"
              : ""}
          </p>
          <p>
            {t.net == null
              ? "Mana rate unavailable."
              : t.net < 0
                ? "Mana deficit at full rate." +
                  (seconds
                    ? " Roughly " +
                      fmt(seconds, 1) +
                      " s from full on regeneration alone."
                    : "")
                : "Regeneration covers the reported mana cost per second."}{" "}
            This assumes continuous use, with no leech, flasks, extra skills or
            dodging.
          </p>
        </div>
      )}
      <div>
        <strong>
          {r.price == null
            ? "Cost unknown"
            : "Estimated cost · " + fmt(r.price, 4) + " " + unit}
        </strong>
        {t.lab && (
          <details>
            <summary>Price breakdown · {unit}</summary>
            {t.lab.quote.lines.map((line) => (
              <div className="sim-price" key={line.name}>
                <div>
                  {line.name}
                  <small>
                    {
                      {
                        manual: "Manual",
                        allowance: "Rare allowance",
                        market: "PoE2Scout",
                        unknown: "Unknown",
                        uncut: "Uncut proxy",
                      }[line.source]
                    }
                    {line.match && " · " + line.match}
                  </small>
                </div>
                <span>{fmt(line.price, 5)}</span>
              </div>
            ))}
            <small>
              Prices are rounded for display. Any missing price leaves the total
              unknown.
            </small>
          </details>
        )}
        {t.skills.map((group, i) => (
          <p key={i}>{group.join(" → ")}</p>
        ))}
        <details>
          <summary>Equipment and rolls · {t.gear.length} items</summary>
          {t.modifiers?.map((g, i) => (
            <p key={i}>
              <strong>{g.name}</strong> · {g.text}
            </p>
          ))}
        </details>
      </div>
      <button onClick={() => download("Architect-85.xml", t.xml)}>
        <ArrowDownToLine /> Save {r.boss ? "boss" : "normal"} PoB XML
      </button>
    </div>
  );
}
