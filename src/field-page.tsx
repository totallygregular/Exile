import { useState, useRef } from "react";
import { Activity, Dna, Timer, Trash2 } from "lucide-react";
import { write } from "./api";
import {
  character,
  date,
  gearName,
  runSchema,
  type Snap,
  type FieldRun,
} from "./domain";
import { Panel, useApp } from "./ui";
import type { Result } from "./architect";
import {
  benchmarks,
  inferTraits,
  profile,
  traitOptions,
  traitsOf,
} from "./field";
import { normal } from "./stash-model";

function clock(value: number | null) {
  if (value == null) return "—";
  return (
    Math.floor(value / 60) +
    ":" +
    String(Math.floor(value % 60)).padStart(2, "0") +
    (value % 1 ? ".5" : "")
  );
}

export function DnaPanel({
  runs,
  discover,
}: {
  runs: FieldRun[];
  discover: () => void;
}) {
  const dna = profile(runs);
  return (
    <Panel
      title="Build DNA"
      icon={Dna}
      extra={<small>{runs.length} rated runs</small>}
    >
      <div className="arch-inset stack">
        <p>
          See which playstyles you enjoy. Discovery uses this character’s
          ratings in this league to sort matching builds.
        </p>
        {!dna.length && (
          <p className="gold">
            Log a run in Field tests with at least one playstyle tag to start
            learning.
          </p>
        )}
        <div className="tc-grid">
          {dna.map((t) => (
            <div key={t.trait} className="tc-card">
              <div className="tc-line">
                <b>{t.trait}</b>
                <strong>{t.mean.toFixed(1)} / 5</strong>
              </div>
              <meter
                min="1"
                max="5"
                value={t.mean}
                aria-label={t.trait + " satisfaction"}
              />
              <small>
                {t.count} {t.count === 1 ? "run" : "runs"} ·{" "}
                {t.weight > 0
                  ? "Favoured"
                  : t.weight < 0
                    ? "Downranked"
                    : "Neutral"}
              </small>
            </div>
          ))}
        </div>
        <div>
          <button className="outline" onClick={discover}>
            Explore matching builds
          </button>
        </div>
        <small>
          Each tagged run contributes one rating. Two neutral votes temper small
          samples. A fit of 50 is neutral. No shared traits means no prediction.
          Your defensive and budget limits still apply.
        </small>
      </div>
    </Panel>
  );
}

export function FieldTests({
  snap,
  active,
  runs,
}: {
  snap: Snap;
  active?: Result;
  runs: FieldRun[];
}) {
  const c = character(snap),
    { notes, refresh } = useApp();
  const note = notes.find((e) => e.subject === c.id);
  const history = note?.data.fieldRuns ?? [];
  const [selected, choose] = useState(active ? "simulation" : "import");
  const t = selected === "simulation" ? active?.trial : undefined;
  const [pending, wait] = useState(false),
    [message, notify] = useState(""),
    [error, fail] = useState(""),
    [removing, remove] = useState("");
  const [filter, focus] = useState("");
  const guard = useRef(false);
  const visible = runs.filter((r) => !filter || normal(r.course) === filter);
  const selectedTraits = t
    ? traitsOf(t, active?.buttons)
    : inferTraits(
        c.skills.flatMap((g) => [
          gearName(g),
          ...(g.socketedItems ?? []).map(gearName),
        ]),
      );
  async function update(rows: FieldRun[], msg: string) {
    if (guard.current) return;
    guard.current = true;
    wait(true);
    fail("");
    notify("");
    let saved = false;
    try {
      await write(
        "note",
        c.id,
        { notes: "", goals: [], ...note?.data, fieldRuns: rows },
        note?.version ?? 0,
      );
      saved = true;
      await refresh();
      notify(msg);
      remove("");
    } catch (e) {
      fail(
        saved
          ? "Saved. Refresh the account before logging another run."
          : (e as Error).message + " Refresh before retrying.",
      );
    } finally {
      wait(false);
      guard.current = false;
    }
  }
  return (
    <div className="stack">
      <Panel
        title="Field tests"
        icon={Timer}
        extra={
          <small>
            {runs.length} runs · {c.league}
          </small>
        }
      >
        <form
          key={t?.id ?? snap.id}
          className="arch-inset stack"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const number = (name: string) =>
              data.get(name) ? Number(data.get(name)) : null;
            const parsed = runSchema.safeParse({
              id: crypto.randomUUID(),
              at: new Date().toISOString(),
              league: c.league,
              snapshot: snap.id,
              setup: data.get("setup"),
              skill: data.get("skill"),
              course: data.get("course"),
              encounter: t?.scenario ?? "Character import",
              dps: t?.stats.TotalDPS ?? null,
              hit: t?.stats.PhysicalMaximumHitTaken ?? null,
              mapSeconds: number("map"),
              bossSeconds: number("boss"),
              deaths: number("deaths"),
              enjoyment: number("enjoyment"),
              traits: data.getAll("trait"),
              comment: data.get("comment"),
            });
            if (!parsed.success) {
              notify("");
              fail(parsed.error.issues[0].message);
              return;
            }
            focus("");
            void update(
              [parsed.data, ...history],
              "Run saved to the character journal.",
            );
          }}
        >
          <div className="tc-grid">
            <label>
              Record against
              <select value={selected} onChange={(e) => choose(e.target.value)}>
                {active && (
                  <option value="simulation">
                    Selected simulation · {active.trial.name}
                  </option>
                )}
                <option value="import">Current import · {c.name}</option>
              </select>
            </label>
            <label>
              Setup label
              <input
                name="setup"
                maxLength={350}
                required
                defaultValue={t?.name ?? c.name}
                readOnly={!!t}
              />
            </label>
            <label>
              Main skill
              <input
                name="skill"
                required
                maxLength={350}
                readOnly={!!t}
                defaultValue={t?.main ?? c.skills[0]?.typeLine ?? ""}
              />
            </label>
            <label>
              Map or boss label
              <input
                name="course"
                maxLength={180}
                required
                placeholder="Tier, area and modifiers"
              />
            </label>
          </div>
          <small>
            {t
              ? t.scenario +
                " · " +
                t.stats.TotalDPS?.toLocaleString() +
                " simulated DPS. Confirm this matches the setup you played."
              : "No simulated stats linked. Check the main skill before saving."}
          </small>
          <div className="tc-grid">
            <label>
              Map seconds
              <input
                type="number"
                name="map"
                min="1"
                max="86400"
                placeholder="Optional if boss timed"
              />
            </label>
            <label>
              Boss seconds
              <input
                type="number"
                name="boss"
                min="1"
                max="86400"
                placeholder="Optional if map timed"
              />
            </label>
            <label>
              Deaths
              <input
                required
                type="number"
                name="deaths"
                min="0"
                max="999"
                defaultValue="0"
              />
            </label>
            <label>
              Enjoyment
              <select name="enjoyment" required defaultValue="">
                <option value="" disabled>
                  Rate this run
                </option>
                {[
                  "Hated it",
                  "Frustrating",
                  "Fine",
                  "Fun",
                  "Would play again",
                ].map((v, i) => (
                  <option value={i + 1} key={v}>
                    {i + 1} · {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <h3>Playstyle</h3>
            <small>
              Correct the suggestions before saving. These tags teach Build DNA.
            </small>
          </div>
          <div className="tc-checks">
            {traitOptions.map((tag) => (
              <label className="arch-check" key={tag}>
                <input
                  name="trait"
                  type="checkbox"
                  value={tag}
                  defaultChecked={selectedTraits.includes(tag)}
                />
                {tag}
              </label>
            ))}
          </div>
          <label>
            Run notes
            <input
              name="comment"
              maxLength={400}
              placeholder="What felt good or slowed you down?"
            />
          </label>
          <div className="tc-line">
            <button
              disabled={pending || history.length >= 200}
              className="primary"
            >
              <Activity />
              Save run
            </button>
            <small>
              {history.length >= 200
                ? "Journal full. Remove a run to free space."
                : "Saves times, stats and tags with this character. No PoB file is copied."}
            </small>
          </div>
          {message && (
            <p role="status" className="arch-count">
              {message}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
      </Panel>
      {runs.length > 0 && (
        <Panel icon={Activity} title="Measured results">
          <div className="arch-inset stack">
            <label>
              Course filter
              <select value={filter} onChange={(e) => focus(e.target.value)}>
                <option value="">All courses</option>
                {[...new Set(runs.map((r) => normal(r.course)))].map((n) => (
                  <option key={n} value={n}>
                    {runs.find((r) => normal(r.course) === n)?.course}
                  </option>
                ))}
              </select>
            </label>
            <small>
              Median times per setup, import and course. Untimed segments are
              omitted. Deaths are totals and enjoyment is the mean.
            </small>
            <div className="tc-grid">
              {benchmarks(visible).map(
                ({ key, first, count, map, boss, deaths, enjoyment }) => (
                  <div className="tc-card" key={key}>
                    <h3>
                      {first.setup} · {first.course}
                    </h3>
                    <small>
                      {first.skill} · {first.encounter} · {count} runs
                    </small>
                    <div>
                      Map <b>{clock(map)}</b> · Boss <b>{clock(boss)}</b>
                    </div>
                    <div>
                      {deaths} deaths · {enjoyment.toFixed(1)}/5 enjoyment
                    </div>
                    <small>
                      PoB · {first.dps?.toLocaleString() ?? "—"} DPS ·{" "}
                      {first.hit?.toLocaleString() ?? "—"} physical max hit
                    </small>
                  </div>
                ),
              )}
            </div>
            <details>
              <summary>Run history · {visible.length}</summary>
              {visible.map((r) => (
                <div key={r.id} className="tc-record">
                  <b>
                    {r.setup} · {r.course}
                  </b>{" "}
                  · {date(r.at)}
                  <div>
                    Map {clock(r.mapSeconds)} · Boss {clock(r.bossSeconds)} ·{" "}
                    {r.deaths} deaths · {r.enjoyment}/5
                  </div>
                  <small>{r.traits.join(" · ")}</small>
                  <p>{r.comment}</p>
                  {removing === r.id ? (
                    <div className="toolbar">
                      <button
                        disabled={pending}
                        onClick={() => {
                          focus("");
                          void update(
                            history.filter((row) => row.id !== r.id),
                            "Run removed from current results.",
                          );
                        }}
                      >
                        Confirm removal
                      </button>
                      <button onClick={() => remove("")}>Cancel</button>
                    </div>
                  ) : (
                    <button disabled={pending} onClick={() => remove(r.id)}>
                      <Trash2 />
                      Remove run
                    </button>
                  )}
                </div>
              ))}
            </details>
          </div>
        </Panel>
      )}
    </div>
  );
}
