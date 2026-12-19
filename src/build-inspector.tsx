import { memo, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Circle,
  Download,
  ExternalLink,
  Gauge,
  Gem,
  Network,
  Pencil,
  ShoppingBag,
  Swords,
  UserRound,
} from "lucide-react";
import {
  character,
  date,
  download,
  gearName,
  trade,
  type Entry,
  type Plan,
} from "./domain";
import { Empty, Filter, Panel, Sprite, Tabs, useApp } from "./ui";
import { GearTab, useInspectMode } from "./inspector";
import { MapPane, useAtlas } from "./passive-map";
import { treeFor } from "./tree-model";
import { Index } from "./stash-view";
import { stages } from "./levelling";
import {
  archiveFor,
  atLevel,
  cost,
  inspectPlan,
  previewItems,
  type BuildView,
  type PlannedItem,
} from "./build-view";
import "./build-inspector.css";

const icons = {
  Equipment: Swords,
  Skills: Gem,
  Passives: Network,
  Stats: Gauge,
  Guide: BookOpen,
  Shopping: ShoppingBag,
};
type Tab = keyof typeof icons;

export function BuildInspector({ entry }: { entry: Entry<"plan"> }) {
  const { go, show, roster } = useApp();
  const p = entry.data;
  const linked = roster
    .map(character)
    .find((c) => c.league === p.league && c.name === p.character);
  const archive = useMemo(() => archiveFor(p.attachment), [p.attachment]);
  const [variant, pick] = useState(0);
  const activeVariant = archive?.rows[variant] ? variant : 0;
  const row = archive?.rows[activeVariant];
  const build = useMemo(() => inspectPlan(p, row), [p, row]);
  const [preview, setLevel] = useState<number>();
  const [chosen, choose] = useState("");
  const milestones = useMemo(() => stages(p.guide), [p.guide]);
  const levelling = build.source === "Levelling guide";
  const level = levelling ? (preview ?? linked?.level ?? 0) : 0;
  const current = milestones.findLast((s) => s.level <= level);
  const notes = [
    ["Build guide", p.guide],
    ["Skill interactions", p.interactions],
    ["Research & mechanical uncertainties", p.research],
    [levelling ? "Guide description" : "PoB notes", build.notes],
    ["Architect assumptions", archive?.assumptions],
  ].filter(([, text]) => text?.trim());
  const tabs: Tab[] = [];
  if (build.equipment.length) tabs.push("Equipment");
  if (build.skills.length) tabs.push("Skills");
  if (build.passives.length) tabs.push("Passives");
  if (build.stats && Object.keys(build.stats).length) tabs.push("Stats");
  if (notes.length || (!tabs.length && !p.shopping.length)) tabs.push("Guide");
  if (p.shopping.length || p.budget) tabs.push("Shopping");
  const tab =
    tabs.find((t) => t === chosen) ??
    tabs.find((t) =>
      t === "Equipment"
        ? build.equipment.some((item) => atLevel(item, level))
        : t === "Skills"
          ? build.skills.some((item) => atLevel(item, level))
          : true,
    ) ??
    tabs[0];
  const { visual, toggle } = useInspectMode(tab);
  const detail = [
    build.source,
    build.level && "Level " + build.level,
    build.base,
    build.ascendancy !== "None" && build.ascendancy,
    build.main,
    build.version && "Tree " + build.version,
  ]
    .filter(Boolean)
    .join(" · ");
  const missing = p.shopping.filter((i) => !i.owned).length;
  const filename = p.filename || "Build.txt";
  return (
    <div className="stack build-inspector">
      <div className="toolbar build-actions">
        <button onClick={() => go("Build Lab")}>
          <ArrowLeft /> Build plans
        </button>
        {linked && (
          <button onClick={() => go("Characters", linked.id)}>
            <UserRound /> View character
          </button>
        )}
        <button
          className="outline"
          onClick={() => show({ type: "plan", id: entry.subject })}
        >
          <Pencil /> Edit plan
        </button>
      </div>
      <div className="panel">
        <div className="build-heading">
          {build.base ? <Sprite portrait name={build.base} /> : <BookOpen />}
          <div className="identity">
            <small className="gold">
              {p.stage} · {p.character || "Unassigned"} · {p.league}
            </small>
            <strong>{p.name}</strong>
            <span>{detail}</span>
          </div>
          {tabs.includes("Shopping") && (
            <button className="build-budget" onClick={() => choose("Shopping")}>
              <ShoppingBag />
              <span>
                {missing} missing
                <small>
                  {cost(p).toLocaleString()} / {p.budget.toLocaleString()}{" "}
                  {p.unit}
                </small>
              </span>
              <ChevronRight />
            </button>
          )}
        </div>
        <div className="toolbar build-source">
          {archive ? (
            <label>
              Variant
              <select
                value={activeVariant}
                onChange={(e) => pick(Number(e.target.value))}
              >
                {archive.rows.map((r, i) => (
                  <option key={i} value={i}>
                    {r.name} · {r.scenario}
                  </option>
                ))}
              </select>
            </label>
          ) : levelling ? (
            <label>
              Guide level
              <select
                value={level}
                onChange={(e) => setLevel(Number(e.target.value))}
              >
                <option value="0">All levels</option>
                {Array.from({ length: 100 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    Level {n}
                    {linked?.level === n ? " · Imported" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <small>Plan saved {date(entry.at)}</small>
          )}
          {current && (
            <button className="build-advice" onClick={() => choose("Guide")}>
              <BookOpen /> {current.title}
            </button>
          )}
          {p.attachment && (
            <button
              className="build-download"
              title={"Download " + filename}
              aria-label={filename}
              onClick={() => download(filename, p.attachment)}
            >
              <Download /> <span>{filename}</span>
            </button>
          )}
        </div>
        {build.error && <p role="alert">{build.error}</p>}
      </div>
      {tabs.length > 1 && <Tabs tabs={tabs} value={tab} change={choose} />}
      <Panel
        title={tab === "Shopping" ? "Shopping list" : tab}
        icon={icons[tab]}
        extra={toggle}
      >
        {tab === "Shopping" ? (
          <Shopping p={p} />
        ) : tab === "Guide" ? (
          <div className="build-notes pad stack">
            {current && (
              <section className="build-milestone">
                <h3>
                  Level {current.level} · {current.title}
                </h3>
                <p>{current.text}</p>
              </section>
            )}
            {notes.map(([title, text]) =>
              current && title === "Build guide" ? (
                <details key={title}>
                  <summary>Full build guide</summary>
                  <p>{text}</p>
                </details>
              ) : (
                <section key={title}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </section>
              ),
            )}
            {!notes.length && (
              <Empty>
                Use Edit plan to add a guide, skill links, a shopping list or a
                build file.
              </Empty>
            )}
          </div>
        ) : tab === "Stats" ? (
          <Stats build={build} engine={archive?.engine} />
        ) : tab === "Passives" ? (
          <BuildPassives
            key={entry.id + ":" + variant}
            build={build}
            visual={visual}
          />
        ) : (
          <BuildGear
            key={[entry.id, variant, level, tab].join(":")}
            build={build}
            skills={tab === "Skills"}
            level={level}
            visual={visual}
            setLevel={setLevel}
          />
        )}
      </Panel>
    </div>
  );
}

function PlannedTip({ item }: { item: PlannedItem }) {
  const level = item.properties?.find((p) => p.name === "Level")
    ?.values[0]?.[0];
  return (
    <article className="tooltip" data-rarity={item.rarity}>
      <h3>
        {gearName(item)}
        {item.name && <small>{item.typeLine}</small>}
      </h3>
      <small>
        {[
          item.rarity,
          level && "Level " + level,
          item.range && "Levels " + item.range.join("–"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {item.secDescrText && <p>{item.secDescrText}</p>}
      {item.socketedItems?.map((s, i) => (
        <details key={i}>
          <summary>{gearName(s)}</summary>
          <PlannedTip item={s} />
        </details>
      ))}
    </article>
  );
}

const BuildGear = memo(function BuildGear({
  build,
  skills,
  level,
  visual,
  setLevel,
}: {
  build: BuildView;
  skills: boolean;
  level: number;
  visual: boolean;
  setLevel: (n: number) => void;
}) {
  const items = skills ? build.skills : build.equipment;
  if (!items.some((item) => atLevel(item, level)))
    return (
      <Empty>
        No {skills ? "skills" : "equipment"} listed at level {level}.
        <button onClick={() => setLevel(0)}>Show all levels</button>
      </Empty>
    );
  return (
    <Index loading="Opening loadout…">
      {(index) => {
        const list = previewItems(items, level, index);
        return (
          <GearTab
            c={{
              equipment: skills ? [] : list,
              skills: skills ? list : [],
              jewels: [],
            }}
            skills={skills}
            visual={visual}
            Tip={PlannedTip}
          />
        );
      }}
    </Index>
  );
});

function BuildPassives({
  build,
  visual,
}: {
  build: BuildView;
  visual: boolean;
}) {
  const [q, filter] = useState("");
  const guide = build.source === "Levelling guide";
  const supported = guide || /^1\.0(?:\.|$)/.test(build.version || "");
  const atlas = useAtlas(supported);
  const tree = useMemo(() => {
    if (!atlas || !supported) return;
    const hashes: number[] = [];
    const specialisations: Record<string, number[]> = {};
    for (const { hash, set } of build.passives) {
      if (hash == null) continue;
      if (set) (specialisations[set] ??= []).push(hash);
      else hashes.push(hash);
    }
    return treeFor(
      atlas,
      {
        base: build.base || "",
        ascendancy: build.ascendancy,
        nodes: {},
        passives: { hashes, specialisations },
      },
      [],
    );
  }, [atlas, supported, build]);
  if (supported && atlas === undefined)
    return (
      <div role="status" className="pad">
        Loading passive tree…
      </div>
    );
  const unmapped = build.passives.filter((v) => v.hash == null).length;
  if (visual && tree?.owned.length)
    return (
      <>
        {!!unmapped && (
          <small className="map-note">
            {unmapped} guide points have no tree ID. Open List for the full
            route.
          </small>
        )}
        <MapPane tree={tree} buildRoute={guide ? build.passives : undefined} />
      </>
    );
  return (
    <div className="pad stack">
      {visual && (
        <small>
          {!supported
            ? "No matching tree version."
            : !atlas
              ? "Tree data unavailable."
              : "No matching passive IDs."}{" "}
          Showing the saved list.
        </small>
      )}
      <Filter
        placeholder="Filter node names or IDs"
        value={q}
        onChange={filter}
      />
      <div className="build-points">
        {build.passives.map((v, i) => {
          const node = v.hash == null ? undefined : tree?.byId.get(v.hash);
          const label =
            v.name && v.name !== String(v.hash) ? v.name : node?.name || "Node";
          const detail = [
            v.set && "Weapon set " + v.set,
            v.hash != null && "#" + v.hash,
            v.hint,
          ]
            .filter(Boolean)
            .join(" · ");
          if (!(label + " " + detail).toLowerCase().includes(q.toLowerCase()))
            return null;
          return (
            <div key={i}>
              <b>
                {guide && i + 1 + ". "}
                {label}
              </b>
              <small>{detail}</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Stats({ build, engine }: { build: BuildView; engine?: string }) {
  const [q, filter] = useState("");
  return (
    <div className="pad stack">
      <small>
        {["Saved PoB simulation", engine, build.scenario, build.main]
          .filter(Boolean)
          .join(" · ")}
      </small>
      <Filter
        value={q}
        onChange={filter}
        placeholder="Filter simulated stats"
      />
      <dl className="build-stats">
        {Object.entries(build.stats ?? {}).map(([k, v]) => {
          const title = k.replace(/([a-z])([A-Z])/g, "$1 $2");
          return (
            (k + " " + title).toLowerCase().includes(q.toLowerCase()) && (
              <div key={k}>
                <dt>{title}</dt>
                <dd>
                  {v?.toLocaleString(undefined, { maximumFractionDigits: 3 })}
                  {k.endsWith("Resist") && "%"}
                </dd>
              </div>
            )
          );
        })}
      </dl>
    </div>
  );
}

function Shopping({ p }: { p: Plan }) {
  const total = cost(p);
  return (
    <div className="pad build-shopping">
      <p className={total > p.budget ? "red" : "gold"}>
        Missing gear · {total.toLocaleString()} / {p.budget.toLocaleString()}{" "}
        {p.unit}
      </p>
      {p.shopping.map((i, j) => (
        <div key={j}>
          {i.owned ? <Check className="gold" /> : <Circle />}
          <span>
            <b>{i.name}</b>
            <small>{i.owned ? "Owned" : "Missing"}</small>
          </span>
          <span>
            {i.cost.toLocaleString()} {p.unit}
          </span>
          {trade.test(i.link) && (
            <a
              href={i.link}
              rel="noopener noreferrer"
              target="_blank"
              aria-label={"Open trade for " + i.name}
            >
              <ExternalLink /> Trade
            </a>
          )}
        </div>
      ))}
      {!p.shopping.length && <Empty>No required items listed.</Empty>}
    </div>
  );
}
