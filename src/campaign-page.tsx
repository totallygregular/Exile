import { useState, useRef, type ReactNode } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronsDownUp,
  CircleCheck,
  Download,
  Flag,
  Gem,
  MapPin,
  Milestone,
  Route,
  Search,
  X,
  CornerDownRight,
  ArrowRight,
} from "lucide-react";
import {
  type Entry,
  type Character,
  character,
  date,
  download,
  stale,
} from "./domain";
import { useApp, Panel, Empty } from "./ui";
import { write } from "./api";
import { acts, steps, changeSteps, countSteps } from "./campaign";
import { readGuide, guideAt, type Guide } from "./levelling";
import { changesFor, trackedCharacter } from "./passive-progress";
import "./campaign.css";

const labels = { story: "Story", permanent: "Permanent", optional: "Optional" };
const keyFor = (s: string) => "stop-" + s;
type PlanEntry = Entry<"plan">;
export function Campaign({ initial }: { initial?: string }) {
  const { league, roster, plans, go } = useApp();
  const [id, pick] = useState(initial);
  const available = roster.filter(
    (s) => !league || character(s).league === league,
  );
  const active = available.find((s) =>
    plans.some(
      (p) =>
        p.data.stage === "Active" &&
        p.data.character === character(s).name &&
        p.data.league === character(s).league &&
        p.data.filename.toLowerCase().endsWith(".build"),
    ),
  );
  const snap =
    available.find((s) => character(s).id === id) ?? active ?? available[0];
  if (!snap)
    return (
      <Panel title="Campaign" icon={Route}>
        <Empty>
          Select a league with an imported character.
          <button onClick={() => go("Characters")}>View roster</button>
        </Empty>
      </Panel>
    );
  return (
    <Tracker
      key={character(snap).id}
      snap={snap}
      picker={
        <label className="camp-character">
          Character
          <select
            value={character(snap).id}
            onChange={(e) => pick(e.target.value)}
          >
            {available.map((s) => (
              <option key={s.subject} value={character(s).id}>
                {character(s).name} · {s.data.ascendancy || s.data.base}{" "}
                {character(s).level}
              </option>
            ))}
          </select>
        </label>
      }
    />
  );
}

function Tracker({
  snap,
  picker,
}: {
  snap: Entry<"snapshot">;
  picker: ReactNode;
}) {
  const c = character(snap);
  const { notes, refresh } = useApp();
  const note = notes.find((e) => e.subject === c.id);
  const changes = changesFor(snap, note);
  const before = note?.data.campaign || [];
  const [pending, setPending] = useState<string[] | null>(null);
  const [error, fail] = useState("");
  const saving = useRef(false);
  const done = new Set(pending ?? before);
  const progress = countSteps(steps, done);
  const firstMissing = steps.find(
    (s) => s.kind !== "optional" && !done.has(s.id),
  );
  const [opened, open] = useState<number[]>([
    Number(firstMissing?.id.split("-")[0]) || 1,
  ]);
  const [hide, hideDone] = useState(false),
    [extras, optional] = useState(true),
    [only, permanent] = useState(false);
  const [query, find] = useState("");
  const [compact, density] = useState(true);
  const [guideVisible, showGuide] = useState(false);
  const [undo, remember] = useState<{
    after: string[];
    before: string[];
  } | null>(null);
  async function save(after: string[], bulk = false) {
    if (saving.current) return;
    saving.current = true;
    setPending(after);
    fail("");
    try {
      await write(
        "note",
        c.id,
        {
          ...note?.data,
          notes: note?.data.notes || "",
          goals: note?.data.goals || [],
          campaign: after,
        },
        note?.version || 0,
      );
      await refresh();
      remember(bulk ? { after, before } : null);
    } catch (e) {
      fail((e as Error).message + " Refresh before checking this step again.");
    } finally {
      setPending(null);
      saving.current = false;
    }
  }
  const matches = (s: (typeof steps)[number]) =>
    (!hide || !done.has(s.id)) &&
    (!only || s.kind === "permanent") &&
    (extras || s.kind !== "optional") &&
    [s.area, s.objective, s.reward]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  const remaining = steps.filter(
    (s) => !done.has(s.id) && s.kind !== "optional" && matches(s),
  );
  const next =
    remaining.find((s) => opened.includes(Number(s.id.split("-")[0]))) ??
    remaining[0];
  function jump() {
    if (!next) return;
    const n = Number(next.id.split("-")[0]);
    open((list) => [...new Set([...list, n])]);
    requestAnimationFrame(() => {
      const el = document.getElementById(keyFor(next.id));
      el?.scrollIntoView({ block: "center" });
      el?.querySelector("input")?.focus({ preventScroll: true });
    });
  }
  function reset() {
    find("");
    hideDone(false);
    optional(true);
    permanent(false);
  }
  const viewing = query.trim() !== "";
  return (
    <div
      className={
        "campaign" +
        (compact ? " compact-route" : "") +
        (guideVisible ? " show-guide" : "")
      }
    >
      <div className="panel camp-head">
        {picker}
        <div className="camp-progress">
          <div>
            <strong>
              {progress.completed} / {progress.total}
            </strong>{" "}
            story & permanent <span>{progress.bonuses} gold steps left</span>
          </div>
          <progress
            value={progress.completed}
            max={progress.total}
            aria-label="Campaign progress"
          />
        </div>
        <div className="camp-jump">
          <button className="primary" onClick={jump} disabled={!next}>
            <MapPin />
            {next
              ? "Next · " + next.area
              : progress.total === progress.completed
                ? "Route complete"
                : "No matching steps"}
          </button>
          <button
            className="outline"
            aria-expanded={guideVisible}
            onClick={() => showGuide(!guideVisible)}
          >
            <BookOpen />
            Guide
          </button>
        </div>
      </div>
      <div className="camp-layout">
        <div className="camp-main">
          <div className="camp-shortcuts">
            <b>Act</b>
            {acts.map((a) => (
              <button
                key={a.number}
                aria-label={"Go to Act " + a.number}
                aria-pressed={opened.includes(a.number) && !viewing}
                onClick={() => {
                  find("");
                  open([a.number]);
                  hideDone(false);
                  requestAnimationFrame(() =>
                    document
                      .getElementById("act-" + a.number)
                      ?.scrollIntoView({ block: "nearest" }),
                  );
                }}
              >
                {a.number}
              </button>
            ))}
            <button aria-pressed={compact} onClick={() => density(!compact)}>
              Compact
            </button>
          </div>
          <div className="camp-tools">
            <label className="camp-search">
              <Search />
              <input
                type="search"
                aria-label="Find a stop"
                value={query}
                onChange={(e) => find(e.target.value)}
                placeholder="Find a zone, boss or reward"
              />
            </label>
            <button aria-pressed={hide} onClick={() => hideDone(!hide)}>
              Hide done
            </button>
            <button aria-pressed={only} onClick={() => permanent(!only)}>
              Permanent only
            </button>
            <button
              aria-pressed={extras}
              disabled={only}
              onClick={() => optional(!extras)}
            >
              Optional
            </button>
            <button
              title="Collapse all acts"
              aria-label="Collapse all acts"
              onClick={() => {
                open([]);
                find("");
              }}
            >
              <ChevronsDownUp />
            </button>
          </div>
          <div className="camp-legend">
            <span className="story">
              <Flag />
              Story
            </span>
            <span className="permanent">
              <Gem />
              Permanent
            </span>
            <span className="optional">
              <CornerDownRight />
              Optional
            </span>
            <span className="camp-reward">Reward</span>
            <small role="status">
              {pending
                ? "Saving…"
                : error
                  ? "Check sync"
                  : note?.data.campaign
                    ? "Saved to character"
                    : "Manual checklist"}
            </small>
          </div>
          {error && (
            <p role="alert">
              {error}{" "}
              <button
                onClick={() =>
                  refresh()
                    .then(() => fail(""))
                    .catch(() => fail("Refresh failed. Check your connection."))
                }
              >
                Refresh
              </button>
            </p>
          )}
          {undo && JSON.stringify(before) === JSON.stringify(undo.after) && (
            <div className="camp-undo">
              Story steps checked. Bonuses kept separate.
              <button onClick={() => save(undo.before)}>Undo</button>
            </div>
          )}
          {!steps.some(matches) && (
            <div className="panel pad">
              No matching steps.{" "}
              <button onClick={reset}>
                <X />
                Clear filters
              </button>
            </div>
          )}
          {acts.map((act) => {
            const { number: n } = act,
              rows = act.steps.filter(matches);
            const counts = countSteps(act.steps, done);
            if (!rows.length && (viewing || hide)) return null;
            const expanded = opened.includes(n) || viewing;
            const story = act.steps.filter(
              (r) => r.kind === "story" && !done.has(r.id),
            );
            return (
              <section
                key={n}
                className={"panel camp-act" + (expanded ? " expanded" : "")}
              >
                <button
                  className="camp-title"
                  id={"act-" + n}
                  aria-expanded={expanded}
                  onClick={() => {
                    if (viewing) {
                      find("");
                      open([n]);
                      return;
                    }
                    open(
                      expanded ? opened.filter((x) => x !== n) : [...opened, n],
                    );
                  }}
                >
                  <b>Act {n}</b>
                  <span>{act.title}</span>
                  <small>
                    {counts.bonuses > 0 && (
                      <span title="Permanent steps remaining">
                        <Gem />
                        {counts.bonuses}
                      </span>
                    )}
                    {counts.completed === counts.total ? (
                      <CircleCheck />
                    ) : (
                      counts.completed + " / " + counts.total
                    )}
                  </small>
                  <ChevronDown />
                </button>
                {expanded && (
                  <div>
                    <div className="camp-tip">
                      <span>{act.tip}</span>
                      {!only && !viewing && story.length > 0 && (
                        <button
                          disabled={!!pending || !!error}
                          onClick={() =>
                            save(
                              changeSteps(
                                before,
                                story.map((r) => r.id),
                                true,
                              ),
                              true,
                            )
                          }
                        >
                          Mark Act {n} story done
                        </button>
                      )}
                    </div>
                    {rows.map((s) => (
                      <label
                        key={s.id}
                        id={keyFor(s.id)}
                        className={
                          "camp-row " +
                          s.kind +
                          (done.has(s.id) ? " checked" : "")
                        }
                      >
                        <input
                          type="checkbox"
                          checked={done.has(s.id)}
                          disabled={!!pending || !!error}
                          onChange={(e) =>
                            save(changeSteps(before, [s.id], e.target.checked))
                          }
                        />
                        <span className="camp-area">
                          <b>{s.area}</b>
                          <small>
                            {s.kind === "permanent" ? (
                              <Gem />
                            ) : s.kind === "story" ? (
                              <Flag />
                            ) : (
                              <CornerDownRight />
                            )}
                            {labels[s.kind]}
                          </small>
                        </span>
                        <span className="camp-task">
                          {s.objective}
                          {s.reward && (
                            <span className="camp-reward">{s.reward}</span>
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
          <details className="camp-about">
            <summary>Route notes & sources · PoE2 1.0</summary>
            <p>
              Take each available waypoint. Some stops are turn-ins or side
              areas. The order is a suggested route. Gold includes detours and
              prerequisites for permanent rewards, benches and trials. Only
              story and gold steps count toward completion. Mark steps after
              using reward items. Level and gear imports do not confirm quest
              progress.
            </p>
            <p>
              Check in-game markers for island objectives and the last two pairs
              of points. Guides differ on the Blind Beast reward and the exact
              trigger in Act 6. Endgame Expedition boons are outside this list.
            </p>
            <p>
              {acts.map((a) => (
                <a
                  key={a.number}
                  href={"https://poe2db.tw/us/Act_" + a.number}
                  target="_blank"
                  rel="noreferrer"
                >
                  Act {a.number}
                </a>
              ))}
            </p>
            <p>
              <a
                href="https://poe2db.tw/us/Quest"
                target="_blank"
                rel="noreferrer"
              >
                PoE2DB rewards
              </a>
              <a
                href="https://poecaddy.com/game-info/quest-rewards"
                target="_blank"
                rel="noreferrer"
              >
                PoECaddy
              </a>
              <a
                href="https://pathofexile2guide.com/campaign-walkthrough/"
                target="_blank"
                rel="noreferrer"
              >
                Act routes
              </a>
              <a
                href="https://mobalytics.gg/poe-2/profile/mordarim/guides/poe-0-5-campaign-checklist-stats-rewards-skillpoints-and-more"
                target="_blank"
                rel="noreferrer"
              >
                Mordarim
              </a>
              <a
                href="https://vgtimes.com/guides/177997-path-of-exile-2-1.0-acts-5-and-6-walkthrough-all-areas-bosses-and-quests.html"
                target="_blank"
                rel="noreferrer"
              >
                Acts 5 & 6
              </a>
            </p>
          </details>
        </div>
        <aside className="camp-side">
          <Companion
            c={trackedCharacter(snap, changes)}
            manual={changes.length}
          />
          <small className="camp-date">
            {stale(snap.at) ? "Older import · " : "Imported "}
            {date(snap.at)} · {c.league}
          </small>
        </aside>
      </div>
    </div>
  );
}

function Companion({ c, manual }: { c: Character; manual: number }) {
  const { plans, go } = useApp();
  const [id, pick] = useState("");
  const options = plans
    .filter(
      (p) =>
        p.data.character === c.name &&
        p.data.league === c.league &&
        p.data.stage !== "Complete",
    )
    .flatMap((p) => {
      const guide = readGuide(p.data);
      return guide ? [{ plan: p, guide }] : [];
    });
  const current =
    options.find((p) => p.plan.subject === id) ??
    options.find((p) => p.plan.data.stage === "Active") ??
    options[0];
  if (!current)
    return (
      <Panel title="Levelling guide" icon={BookOpen}>
        <div className="pad">
          <p>
            Attach a PoE2 .build file to a Build Lab plan for this character.
            Mark the plan Active to follow it here.
          </p>
          <button onClick={() => go("Build Lab")}>
            Open Build Lab <ArrowRight />
          </button>
        </div>
      </Panel>
    );
  return (
    <Panel title="Levelling guide" icon={BookOpen}>
      {options.length > 1 && (
        <label className="camp-pick">
          Guide
          <select
            value={current.plan.subject}
            onChange={(e) => pick(e.target.value)}
          >
            {options.map(({ plan: p }) => (
              <option key={p.subject} value={p.subject}>
                {p.data.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <GuideCard
        key={current.plan.subject}
        c={c}
        manual={manual}
        {...current}
      />
    </Panel>
  );
}
function GuideCard({
  c,
  manual,
  plan,
  guide,
}: {
  c: Character;
  manual: number;
  plan: PlanEntry;
  guide: Guide;
}) {
  const { show } = useApp();
  const p = plan.data;
  const a = guideAt(p, guide, c);
  const first = a.passives.find((v) => !v.owned);
  const unallocated = first?.owned === false ? first : undefined;
  const matched = a.passives.filter((v) => v.owned).length;
  const known = a.passives.some((v) => v.owned !== undefined);
  const [level, pickLevel] = useState<number>();
  const focus = a.levels.find((v) => v.level === level) ?? a.current;
  return (
    <div className="camp-guide">
      <small className="camp-state">
        {p.stage} · Level {c.level}
      </small>
      <h3>{p.name}</h3>
      {!!a.levels.length && (
        <div className="camp-levels">
          {a.levels.map((v) => (
            <button
              aria-label={"Level " + v.level + " advice"}
              key={v.level}
              aria-pressed={focus === v}
              onClick={() => pickLevel(v.level)}
            >
              {v.level}
              {v === a.current ? " · Now" : ""}
            </button>
          ))}
        </div>
      )}
      {focus ? (
        <>
          <b>{focus.title}</b>
          <p>{focus.text}</p>
        </>
      ) : (
        <p>
          {a.levels.length ? guide.description : p.guide || guide.description}
        </p>
      )}
      {a.next && (
        <button className="camp-next" onClick={() => pickLevel(a.next?.level)}>
          <Milestone />
          Level {a.next.level} · {a.next.title}
        </button>
      )}
      {manual > 0 && (
        <small>
          Includes {manual} manual passive {manual === 1 ? "change" : "changes"}{" "}
          since import.
        </small>
      )}
      {unallocated && (
        <div className="camp-next">
          <Route />
          First missing · {unallocated.point}. {unallocated.name}
        </div>
      )}
      <details>
        <summary>
          Skills & supports · {a.skills.filter((s) => s.equipped).length}/
          {a.skills.length} seen
        </summary>
        <small>
          Skill and item names come from your latest import. Check optional
          gems, rolls and requirements in game.
        </small>
        {a.skills.map((s, i) => (
          <div key={i}>
            <b className={s.equipped ? "camp-reward" : "gold"}>
              {s.name} · {s.equipped ? "Equipped" : "Check"}
            </b>
            <p>{s.hint}</p>
            {s.supports.map((v, j) => (
              <p key={j}>
                <b className={v.equipped ? "camp-reward" : "gold"}>
                  {v.name} · {v.equipped ? "Linked" : "Check"}
                </b>{" "}
                {v.hint}
              </p>
            ))}
          </div>
        ))}
        {p.interactions && <p>{p.interactions}</p>}
      </details>
      <details>
        <summary>Gear at level {c.level}</summary>
        {a.gear.map((g, i) => (
          <div key={i}>
            <b>{g.slot}</b>{" "}
            {g.name && (
              <span className={g.equipped ? "camp-reward" : "gold"}>
                {g.name} · {g.equipped ? "Seen" : "Check"}
              </span>
            )}
            <p>{g.hint}</p>
          </div>
        ))}
      </details>
      <details>
        <summary>
          Passives · {known ? matched + " / " : ""}
          {a.passives.length}
          {known ? " matched" : " in guide"}
        </summary>
        <small>
          Follow the guide order. A matched node ID does not verify attribute
          choices or connections. Check before allocating.
        </small>
        {a.passives.map((v) => (
          <div key={v.point}>
            <b
              className={
                v.owned ? "camp-reward" : v === unallocated ? "gold" : ""
              }
            >
              {v.point}. {v.name} {v.owned ? "✓" : ""}
            </b>
            <small>{v.hint}</small>
          </div>
        ))}
      </details>
      <div className="camp-actions">
        <button onClick={() => show({ type: "plan", id: plan.subject })}>
          <BookOpen />
          Build Lab plan
        </button>
        <button
          onClick={() => download(p.filename || "Guide.build", p.attachment)}
        >
          <Download />
          .build
        </button>
      </div>
    </div>
  );
}
