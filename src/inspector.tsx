import { useState } from "react";
import {
  Swords,
  ArrowLeft,
  Shield,
  ScrollText,
  FlaskConical,
  Gem,
  Network,
  Clock3,
  BookOpen,
  Map as RouteMap,
  LayoutGrid,
  List,
  ChevronRight,
} from "lucide-react";
import {
  useApp,
  Dialog,
  Panel,
  HeroRow,
  Tabs,
  Submit,
  Empty,
  Filter,
} from "./ui";
import {
  character,
  gearName,
  slot,
  compare,
  date,
  type Gear,
  type Snap,
} from "./domain";
import { local, request } from "./api";
import { Loadout } from "./loadout-view";
import { PassiveMap } from "./passive-map";
import { usePassiveTracker } from "./use-passive-tracker";
import "./loadout.css";

const clean = (s: string) => s.replace(/\[([^\]|]*\|)?([^\]]+)\]/g, "$2");
function tipText(x: unknown): string {
  if (typeof x === "string") return clean(x);
  if (x && typeof x === "object" && "description" in x)
    return clean(String(x.description));
  return JSON.stringify(x);
}
function Tooltip({ item: i }: { item: Gear }) {
  const mods = Object.entries(i).filter(
    ([k, v]) => k.endsWith("Mods") && Array.isArray(v),
  );
  return (
    <article className="tooltip" data-rarity={i.rarity}>
      <h3>
        {gearName(i)}
        {i.name && <small>{i.typeLine}</small>}
      </h3>
      <small>
        {[
          i.rarity,
          i.ilvl ? "Item level " + i.ilvl : "",
          i.sockets?.length ? i.sockets.length + " sockets" : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {[i.properties, i.requirements].map((props, k) =>
        props?.length ? (
          <p key={k}>
            {k === 1 ? "Requires " : ""}
            {props
              .map(
                (p) =>
                  clean(p.name) +
                  " " +
                  p.values?.map((v) => clean(String(v[0]))).join(" "),
              )
              .join(" · ")}
          </p>
        ) : null,
      )}
      {mods.map(([k, v]) => (
        <p key={k}>
          <small>{k.replace("Mods", " modifiers")}</small>
          {(v as unknown[]).map(tipText).join("\n")}
        </p>
      ))}
      {i.secDescrText && <p>{clean(i.secDescrText)}</p>}
      {i.corrupted && <p className="red">Corrupted</p>}
      {i.socketedItems?.map((x, j) => (
        <details key={j}>
          <summary>{gearName(x)}</summary>
          <Tooltip item={x} />
        </details>
      ))}
      <details>
        <summary>All imported fields</summary>
        <pre>{JSON.stringify(i, null, 2)}</pre>
      </details>
    </article>
  );
}
function GearTab({
  snap,
  skills,
  visual,
}: {
  snap: Snap;
  skills: boolean;
  visual: boolean;
}) {
  const c = character(snap);
  const order = [
    "Weapon",
    "Helm",
    "Offhand",
    "Gloves",
    "BodyArmour",
    "Boots",
    "Ring",
    "Belt",
    "Ring2",
    "Amulet",
    "Weapon2",
    "Offhand2",
    "Flask",
  ];
  const rank = (i: Gear) => {
    const p = order.indexOf(i.inventoryId || "");
    return p < 0 ? 100 : p + (i.x ?? 0) / 10;
  };
  const list = skills
    ? c.skills
    : [...[...c.equipment].sort((a, b) => rank(a) - rank(b)), ...c.jewels];
  const [active, set] = useState(0);
  if (visual && list.length)
    return <Loadout c={c} skills={skills} Tip={Tooltip} />;
  return list.length ? (
    <div className="gear">
      <div className={skills ? "skills" : "slots"}>
        {list.map((i, j) => (
          <button
            key={j}
            data-rarity={i.rarity}
            className={active === j ? "selected" : ""}
            onFocus={() => set(j)}
            onMouseEnter={() => set(j)}
            onClick={() => set(j)}
          >
            <small>{skills ? "Skill " + (j + 1) : slot(i)}</small>
            <b>{gearName(i)}</b>
            <small>
              {i.socketedItems?.map(gearName).join(" · ") || i.baseType}
            </small>
          </button>
        ))}
      </div>
      <Tooltip key={active} item={list[active] || list[0]} />
    </div>
  ) : (
    <Empty>No entries in this snapshot.</Empty>
  );
}
function Passives({
  snap,
  visual,
  treeAct,
}: {
  snap: Snap;
  visual: boolean;
  treeAct?: number;
}) {
  const tracker = usePassiveTracker(snap);
  const list = (
    <PassiveList
      snap={tracker.projected}
      original={snap}
      changes={tracker.changes}
    />
  );
  return visual ? (
    <PassiveMap tracker={tracker} fallback={list} initialAct={treeAct} />
  ) : (
    list
  );
}
function PassiveList({
  snap,
  original,
  changes,
}: {
  snap: Snap;
  original: Snap;
  changes: number[];
}) {
  const [q, search] = useState("");
  const p = character(snap).passives;
  return (
    <div className="pad">
      {!!changes.length && (
        <small>
          Includes manual changes. Use Tree to adjust or reset them.
        </small>
      )}
      <Filter
        value={q}
        onChange={search}
        placeholder="Filter node names or IDs"
      />
      {Object.entries({ Allocated: p.hashes, ...p.specialisations }).map(
        ([label, ids]) => (
          <div key={label}>
            <h3>
              {label} · {ids.length}
            </h3>
            <div className="nodes">
              {ids.map((n) => {
                const node = p.skill_overrides?.[n];
                const name = node?.name || snap.data.nodes[n] || "Node";
                return (name + n).toLowerCase().includes(q.toLowerCase()) ? (
                  <span key={n} title={node?.stats?.join("\n")}>
                    {name}{" "}
                    <small>
                      #{n}
                      {changes.includes(n) ? " · Manual" : ""}
                    </small>
                  </span>
                ) : null;
              })}
            </div>
          </div>
        ),
      )}
      <details>
        <summary>Full passive data · original import</summary>
        <pre>{JSON.stringify(character(original).passives, null, 2)}</pre>
      </details>
    </div>
  );
}
function Comparison({ all }: { all: Snap[] }) {
  const [a, left] = useState(1),
    [b, right] = useState(0);
  if (all.length < 2)
    return (
      <Empty>
        Download this character again after a change to compare snapshots.
      </Empty>
    );
  const select = (
    index: number,
    change: (n: number) => void,
    label: string,
  ) => (
    <label>
      {label}
      <select value={index} onChange={(ev) => change(Number(ev.target.value))}>
        {all.map((e, i) => (
          <option key={e.id} value={i}>
            {date(e.at)} · Level {character(e).level}
          </option>
        ))}
      </select>
    </label>
  );
  const from = character(all[a]),
    to = character(all[b]);
  const lines = compare(from, to);
  return (
    <div className="pad">
      <div className="pair">
        {select(a, left, "From")}
        {select(b, right, "To")}
      </div>
      {lines.map((t) => (
        <p key={t}>{t}</p>
      ))}
      {!lines.length && <p>No summary differences.</p>}
      <div className="pair">
        {[from, to].map((c, i) => (
          <details key={i}>
            <summary>{i ? "After" : "Before"} · full snapshot</summary>
            <pre>{JSON.stringify(c, null, 2)}</pre>
          </details>
        ))}
      </div>
    </div>
  );
}
export function GoalsDialog({ id }: { id: string }) {
  const { notes, save } = useApp();
  const e = notes.find((x) => x.subject === id);
  return (
    <Dialog title="Character journal">
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          const data = new FormData(ev.currentTarget);
          save(
            "note",
            {
              ...e?.data,
              goals: String(data.get("goals"))
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean),
              notes: data.get("notes"),
            },
            e,
            id,
          );
        }}
      >
        <label>
          Goals & upgrades · one per line
          <textarea
            name="goals"
            rows={5}
            defaultValue={e?.data.goals.join("\n")}
          />
        </label>
        <label>
          Character notes
          <textarea rows={7} name="notes" defaultValue={e?.data.notes} />
        </label>
        <Submit />
      </form>
    </Dialog>
  );
}
export function Simulation() {
  const [result, set] = useState<{
      context: Record<string, string | number>;
      output: Record<string, number>;
    }>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <Dialog title="PoB simulation">
      <p>
        These calculations belong to the active PoB2 window. Check the build and
        configuration before comparing with an import.
      </p>
      <button
        className="outline"
        disabled={busy}
        onClick={async () => {
          wait(true);
          set(undefined);
          fail("");
          try {
            set(await request("simulation"));
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        {busy ? "Connecting…" : "Read current build"}
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="pad">
          <h3>{result.context.name}</h3>
          <p>
            {[
              result.context.class,
              result.context.ascendancy,
              result.context.level && "Level " + result.context.level,
              result.context.active_tree &&
                "Tree " + result.context.active_tree,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <dl>
            {Object.entries(result.output).map(
              ([field, n]) =>
                Number.isFinite(n) && (
                  <div key={field}>
                    <dt>{field.replace(/([a-z])([A-Z])/g, "$1 $2")}</dt>
                    <dd>
                      {n.toLocaleString()}
                      {field.endsWith("Resist") ? "%" : ""}
                    </dd>
                  </div>
                ),
            )}
          </dl>
          <details>
            <summary>Simulation context</summary>
            <pre>{JSON.stringify(result.context, null, 2)}</pre>
          </details>
        </div>
      )}
    </Dialog>
  );
}
export function Inspector({ id, treeAct }: { id: string; treeAct?: number }) {
  const { go, history, show, notes } = useApp();
  const all = history(id);
  const [tab, change] = useState(treeAct ? "Passives" : "Equipment"),
    [selected, select] = useState("");
  const [lists, setLists] = useState<Record<string, boolean>>({});
  const visual = !lists[tab];
  const e = all.find((x) => x.id === selected) || all[0];
  if (!e) return <Empty>Character unavailable.</Empty>;
  const c = character(e),
    note = notes.find((x) => x.subject === id)?.data;
  return (
    <div className="stack">
      <div className="toolbar">
        <button onClick={() => go("Characters")}>
          <ArrowLeft /> Roster
        </button>
        <button onClick={() => go("Campaign", id)}>
          <RouteMap />
          Campaign
        </button>
        {local && (
          <button onClick={() => show({ type: "simulation" })}>
            <FlaskConical /> PoB simulation
          </button>
        )}
        <button className="outline" onClick={() => show({ type: "goals", id })}>
          <ScrollText />
          Edit journal
        </button>
      </div>
      <div className="panel">
        <HeroRow e={e} inspect={false} />
        <div className="toolbar">
          <span>PoB2 import · {c.metadata?.version || "Unknown version"}</span>
          <select
            aria-label="Snapshot"
            value={e.id}
            onChange={(ev) =>
              select(ev.target.value === all[0].id ? "" : ev.target.value)
            }
          >
            {all.map((x) => (
              <option key={x.id} value={x.id}>
                {date(x.at)} · Level {character(x).level}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Tabs
        value={tab}
        change={change}
        tabs={["Equipment", "Skills", "Passives", "Compare", "Journal"]}
      />
      <Panel
        title={tab}
        extra={
          ["Equipment", "Skills", "Passives"].includes(tab) ? (
            <div className="inspect-switch">
              <button
                aria-pressed={visual}
                onClick={() => setLists({ ...lists, [tab]: false })}
              >
                <LayoutGrid />
                {tab === "Passives"
                  ? "Tree"
                  : tab === "Skills"
                    ? "Sockets"
                    : "Loadout"}
              </button>
              <button
                aria-pressed={!visual}
                onClick={() => setLists({ ...lists, [tab]: true })}
              >
                <List />
                List
              </button>
            </div>
          ) : undefined
        }
        icon={
          (
            {
              Equipment: Swords,
              Skills: Gem,
              Passives: Network,
              Compare: Clock3,
              Journal: BookOpen,
            } as Record<string, typeof Shield>
          )[tab]
        }
      >
        {tab === "Compare" ? (
          <Comparison all={all} />
        ) : tab === "Passives" ? (
          <Passives key={e.id} snap={e} visual={visual} treeAct={treeAct} />
        ) : tab === "Journal" ? (
          <div className="pad">
            {note?.goals.map((g, i) => (
              <p key={i}>{g}</p>
            ))}
            <pre>{note?.notes || "No notes yet."}</pre>
            <button onClick={() => show({ type: "goals", id })}>
              Edit journal <ChevronRight />
            </button>
          </div>
        ) : (
          <GearTab
            key={e.id + tab}
            snap={e}
            skills={tab === "Skills"}
            visual={visual}
          />
        )}
      </Panel>
    </div>
  );
}
