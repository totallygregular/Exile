import { useMemo, useState } from "react";
import { ArrowUpRight, Compass, ScanSearch } from "lucide-react";
import { type Result, type Trial, keywords } from "./architect";
import { character, download, type FieldRun, type Snap } from "./domain";
import { useApp, Panel } from "./ui";
import { useAtlas } from "./passive-map";
import { affinity, profile, traitsOf } from "./field";
import {
  combinationJob,
  detect,
  evidence,
  matchesBrief,
  watchList,
} from "./discovery";
import { plain } from "./tree-model";
import { normal } from "./stash-model";

export function Discovery({
  rows,
  choose,
  runs,
  snap,
  unit,
}: {
  unit: string;
  rows: Result[];
  choose: (r: Result) => void;
  runs: FieldRun[];
  snap: Snap;
}) {
  const atlas = useAtlas(true);
  const [query, find] = useState(""),
    [exclude, omit] = useState(""),
    [trait, pick] = useState("");
  const [limit, show] = useState(12);
  const dna = profile(runs);
  const pool = rows.map((r) => {
    const t = r.trial,
      traits =
        runs.find(
          (f) =>
            f.setup === t.name &&
            f.skill === t.main &&
            f.encounter === t.scenario &&
            f.dps === t.stats.TotalDPS &&
            f.hit === (t.stats.PhysicalMaximumHitTaken ?? null),
        )?.traits ?? traitsOf(t, r.buttons);
    return {
      r,
      t,
      traits,
      ...affinity(dna, traits),
      evidence: evidence(t, atlas),
    };
  });
  const available = pool
    .flatMap((p) => {
      if (p.r.blocked.length || (trait && !p.traits.includes(trait))) return [];
      const reasons = matchesBrief(p.evidence, query, exclude);
      return reasons ? [{ ...p, reasons }] : [];
    })
    .sort(
      (a, b) =>
        (b.score ?? 50) - (a.score ?? 50) ||
        b.matches.length - a.matches.length ||
        a.t.main.localeCompare(b.t.main),
    );
  const terms = keywords(query).map(normal);
  const leads = terms.length
    ? atlas?.nodes
        .flatMap((n) => {
          if (
            !["notable", "keystone", "motif"].includes(n.kind) ||
            (n.asc && n.asc !== snap.data.ascendancy)
          )
            return [];
          const v = n.variants?.[snap.data.base] ?? n;
          const label = [v.name, ...(v.stats ?? [])].map(plain).join(" · ");
          const hits = terms.filter((term) => normal(label).includes(term));
          return hits.length ? [{ id: n.id, label, hits }] : [];
        })
        .sort((a, b) => b.hits.length - a.hits.length)
        .slice(0, 8)
    : [];
  return (
    <Panel
      title="Build Discovery"
      icon={Compass}
      extra={<small>{available.length} matches</small>}
    >
      <div className="arch-inset stack">
        <div className="tc-grid">
          <label>
            Find interactions
            <input
              value={query}
              placeholder="Skill + item + mechanic"
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <label>
            Exclude terms
            <input
              value={exclude}
              placeholder="Separate with commas"
              onChange={(e) => omit(e.target.value)}
            />
          </label>
          <label>
            Style hint
            <select value={trait} onChange={(e) => pick(e.target.value)}>
              <option value="">Any playstyle</option>
              {[...new Set(pool.flatMap((p) => p.traits))].sort().map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <small>
          Search across compatible skills and encounters for{" "}
          {snap.data.ascendancy || snap.data.base}. Each term must appear in a
          gem, class, equipped item, modifier or allocated passive. Compare
          limits still apply. Results are ordered by Build DNA, with no
          cross-skill DPS ranking.
        </small>
        <div className="arch-tags">
          {[
            ...new Set([
              snap.data.ascendancy,
              ...character(snap).skills.map((g) => g.typeLine),
              ...rows.map((r) => r.trial.main),
            ]),
          ]
            .filter((n): n is string => !!n)
            .slice(0, 12)
            .map((n) => (
              <button key={n} onClick={() => find(n)}>
                {n}
              </button>
            ))}
        </div>
        {!!rows.length && (
          <CombinationSearch
            key={JSON.stringify([query, exclude])}
            rows={rows}
            query={query}
            exclude={exclude}
          />
        )}
        {!available.length && (
          <p>
            No measured matches. Add simulations or adjust your terms and
            limits. Search a mechanic to see candidate passives from the bundled
            tree.
          </p>
        )}
        <div className="tc-grid">
          {available
            .slice(0, limit)
            .map(({ r, t, reasons, traits, score, matches }) => (
              <div className="tc-card" key={t.id}>
                <div className="tc-line">
                  <h3>{t.main}</h3>
                  <strong>
                    {score == null ? "Unrated" : "DNA · " + score + "/100"}
                  </strong>
                </div>
                <b>
                  {t.name} · {t.scenario}
                </b>
                <span>
                  {t.stats.TotalDPS?.toLocaleString()} PoB DPS ·{" "}
                  {r.cost == null ? "Unpriced" : r.cost + " " + unit}
                </span>
                <small>{t.skills[0].join(" → ")}</small>
                <div className="arch-tags">
                  {traits.map((n) => (
                    <span key={n}>{n}</span>
                  ))}
                </div>
                {matches.length > 0 && (
                  <small>
                    Shared traits ·{" "}
                    {matches
                      .map((m) => m.trait + " " + m.mean.toFixed(1) + "/5")
                      .join(" · ")}
                  </small>
                )}
                {reasons.map((e, i) => (
                  <small key={i}>
                    {e.kind} · {e.label}
                    {e.label !== e.text ? " · " + e.text : ""}
                  </small>
                ))}
                <div>
                  <button onClick={() => choose(r)}>
                    Inspect in Compare <ArrowUpRight />
                  </button>
                </div>
              </div>
            ))}
        </div>
        {available.length > limit && (
          <button onClick={() => show(limit + 24)}>Show more matches</button>
        )}
        {!!leads?.length && (
          <div>
            <h3>Passive ideas · 1.0</h3>
            <small>
              Text matches to investigate in PoB. They may be out of reach or
              have conditions your setup cannot meet.
            </small>
            {leads.map((n) => (
              <div className="tc-record" key={n.id}>
                #{n.id} · {n.label}
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

export function PatchDetective({
  snap,
  trials,
}: {
  snap: Snap;
  trials: Trial[];
}) {
  const { plans } = useApp();
  const atlas = useAtlas(true);
  const [notes, write] = useState(""),
    [custom, edit] = useState(""),
    [limit, more] = useState(30);
  const [checked, setChecked] = useState(false);
  const [source, filter] = useState("");
  const { entries, skipped } = useMemo(
    () =>
      watchList(
        snap,
        plans.map((e) => e.data),
        trials,
        atlas,
      ),
    [snap, plans, trials, atlas],
  );
  const result = useMemo(
    () =>
      checked
        ? detect(notes, [
            ...entries,
            ...keywords(custom).map((label) => ({
              label,
              kind: "Keyword",
              source: "Watch list",
            })),
          ])
        : undefined,
    [entries, notes, custom, checked],
  );
  const matches = result?.filter((m) =>
    m.hits.some((h) => h.source.startsWith(source)),
  );
  return (
    <Panel icon={ScanSearch} title="Patch Detective">
      <div className="arch-inset stack">
        <p>
          Check named changes against {character(snap).name}, saved plans from{" "}
          {character(snap).league} and loaded simulations. Pasted notes stay in
          this view.
        </p>
        <label>
          Patch notes
          <textarea
            maxLength={250000}
            rows={7}
            value={notes}
            placeholder="Paste the English patch notes here"
            onChange={(e) => {
              write(e.target.value);
              setChecked(false);
            }}
          />
        </label>
        <label>
          Other mechanics to watch
          <input
            maxLength={1200}
            placeholder="Ignite, cooldown recovery, ground effects"
            value={custom}
            onChange={(e) => {
              edit(e.target.value);
              setChecked(false);
            }}
          />
        </label>
        <div className="tc-line">
          <button
            className="primary"
            disabled={!notes.trim()}
            onClick={() => {
              setChecked(true);
              filter("");
              more(30);
            }}
          >
            Check impact
          </button>
          <small>{notes.length.toLocaleString()} / 250,000 characters</small>
        </div>
        {skipped.length > 0 && (
          <small className="gold">
            Could not inspect all attachments · {skipped.join(", ")}
          </small>
        )}
        <small>
          Exact words and phrases flag potential changes. Review the surrounding
          context for indirect effects. A mention alone cannot establish a buff
          or nerf.
        </small>
        {matches && (
          <>
            <div className="tc-line">
              <h3 role="status">{matches.length} matching lines</h3>
              <select
                aria-label="Impact source"
                value={source}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">All sources</option>
                {["Equipped", "Plan", "Simulation", "Watch list"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            {matches.slice(0, limit).map((m) => (
              <article className="tc-card" key={m.number}>
                <small>Line {m.number}</small>
                <b>{m.line}</b>
                {[
                  ...new Set(
                    m.hits
                      .filter((h) => h.source.startsWith(source))
                      .map((h) => h.source + " · " + h.kind + " · " + h.label),
                  ),
                ].map((n) => (
                  <small className="gold" key={n}>
                    {n}
                  </small>
                ))}
              </article>
            ))}
            {matches.length > limit && (
              <button onClick={() => more(limit + 30)}>
                Show more changes
              </button>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}

function CombinationSearch({
  rows,
  query,
  exclude,
}: {
  rows: Result[];
  query: string;
  exclude: string;
}) {
  const [id, pick] = useState(""),
    [result, report] = useState<ReturnType<typeof combinationJob>>();
  const atlas = useAtlas(true);
  const t = (rows.find((v) => v.trial.id === id) ?? rows[0]).trial;
  return (
    <details className="tc-card">
      <summary>Generate combinations for this search</summary>
      <p>
        Combine saved skill sets, trees and equipment sets from one PoB. The two
        text fields above filter the candidates. Style, costs and defensive
        limits are checked after calculation.
      </p>
      <label>
        Source setup
        <select
          value={t.id}
          onChange={(e) => {
            pick(e.target.value);
            report(undefined);
          }}
        >
          {rows.map(({ trial }) => (
            <option value={trial.id} key={trial.id}>
              {trial.name} · {trial.scenario}
            </option>
          ))}
        </select>
      </label>
      <div>
        <button
          className="outline"
          onClick={() => report(combinationJob(t, query, exclude, atlas))}
        >
          Find combinations
        </button>
      </div>
      {result && <p role="status">{result.message}</p>}
      {result?.data && (
        <>
          <div>
            <button
              className="primary"
              onClick={() => download("Discovery.xsearch", result.data!)}
            >
              Download search
            </button>
          </div>
          <code>
            uv run python scripts/architect.py Discovery.xsearch --engine
            PATH_TO_POB2_ENGINE
          </code>
          <small>
            Use the same damaging main group position in every skill set. Run
            the command on Windows and load Discovery.xarch with Add
            simulations.
          </small>
        </>
      )}
    </details>
  );
}
