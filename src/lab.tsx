import { useState } from "react";
import {
  BookOpen,
  Plus,
  X,
  ExternalLink,
  Download,
  ChevronRight,
} from "lucide-react";
import {
  useApp,
  Dialog,
  LeagueInput,
  Submit,
  Panel,
  Filter,
  Select,
  Empty,
} from "./ui";
import { character, download, buildInfo, trade, type Plan } from "./domain";
import { readSearch } from "./architect";
import { BuildInspector } from "./build-inspector";
import { cost } from "./build-view";

function infoFor(filename: string, raw: string) {
  if (!raw.startsWith("XARCH1:")) return buildInfo(filename, raw);
  const batch = readSearch(raw);
  return {
    title: filename.replace(/\.xarch$/i, ""),
    details: [
      batch.rows.length + " Architect variants",
      batch.engine,
      batch.assumptions,
    ].join("\n"),
  };
}
function describe(p: Plan) {
  if (!p.attachment) return "";
  try {
    return infoFor(p.filename, p.attachment).details;
  } catch {
    return "Unrecognized attachment";
  }
}
export function PlanDialog({ id, draft }: { id?: string; draft?: Plan }) {
  const { plans, defaultLeague, save, roster, items } = useApp();
  const e = plans.find((x) => x.subject === id);
  const [p, set] = useState<Plan>(
    e?.data ||
      draft || {
        name: "",
        stage: "Concept",
        league: defaultLeague,
        character: "",
        budget: 0,
        unit: "Exalted Orb",
        guide: "",
        interactions: "",
        shopping: [],
        research: "",
        attachment: "",
        filename: "",
      },
  );
  const [message, error] = useState(""),
    [code, update] = useState("");
  const [details, preview] = useState(() => describe(p));
  function attach(filename: string, raw: string) {
    try {
      const info = infoFor(filename, raw);
      set((old) => ({
        ...old,
        name: old.name || info.title,
        filename,
        attachment: raw,
      }));
      preview(info.details);
      error("");
      update("");
    } catch {
      error(
        "Use a .build guide, PoB XML, Architect .xarch or an export code up to 1.5 million characters.",
      );
    }
  }
  function edit(i: number, patch: Partial<Plan["shopping"][number]>) {
    set({
      ...p,
      shopping: p.shopping.map((x, j) => (j === i ? { ...x, ...patch } : x)),
    });
  }
  return (
    <Dialog title={e ? "Edit build plan" : "New build plan"} wide>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          save("plan", p, e);
        }}
      >
        <details open={!!p.attachment}>
          <summary>Import or view build file</summary>
          <label>
            PoE2 guide or Path of Building export{" "}
            <small>Also accepts Architect .xarch files</small>
            <input
              type="file"
              accept=".build,.xml,.txt,.xarch"
              onChange={async (ev) => {
                const file = ev.target.files?.[0];
                if (file)
                  attach(
                    file.name,
                    file.size > 6000000 ? "" : await file.text(),
                  );
              }}
            />
          </label>
          <div className="toolbar">
            <input
              placeholder="Paste PoB export code"
              value={code}
              onChange={(ev) => update(ev.target.value)}
            />
            <button
              type="button"
              className="outline"
              onClick={() => attach("PoB export.txt", code)}
            >
              Read code
            </button>
          </div>
          {message && <p role="alert">{message}</p>}
          {p.filename && (
            <>
              <button
                type="button"
                onClick={() => download(p.filename, p.attachment)}
              >
                <Download />
                {p.filename}
              </button>
              <pre>{details}</pre>
            </>
          )}
        </details>
        <div className="pair">
          <label>
            Plan name
            <input
              required
              value={p.name}
              onChange={(ev) => set({ ...p, name: ev.target.value })}
            />
          </label>
          <LeagueInput
            value={p.league}
            change={(league) => set({ ...p, league, character: "" })}
          />
        </div>
        <div className="pair">
          <label>
            Character
            <select
              value={p.character}
              onChange={(ev) => set({ ...p, character: ev.target.value })}
            >
              <option value="">Unassigned concept</option>
              {[
                ...new Set(
                  [
                    p.character,
                    ...roster
                      .map(character)
                      .filter((c) => c.league === p.league)
                      .map((c) => c.name),
                  ].filter(Boolean),
                ),
              ].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Stage
            <select
              value={p.stage}
              onChange={(ev) =>
                set({ ...p, stage: ev.target.value as Plan["stage"] })
              }
            >
              {["Concept", "Active", "Complete"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="pair">
          <label>
            Budget
            <input
              type="number"
              required
              min="0"
              defaultValue={p.budget}
              onChange={(ev) => set({ ...p, budget: ev.target.valueAsNumber })}
            />
          </label>
          <label>
            Currency
            <input
              required
              value={p.unit}
              onChange={(ev) => set({ ...p, unit: ev.target.value })}
            />
          </label>
        </div>
        <div className="toolbar">
          <h3>Shopping list</h3>
          <button
            type="button"
            className="outline"
            onClick={() =>
              set({
                ...p,
                shopping: [
                  ...p.shopping,
                  { name: "", cost: 0, link: "", owned: false },
                ],
              })
            }
          >
            <Plus />
            Required item
          </button>
        </div>
        <datalist id="owned">
          {items
            .filter((x) => x.data.league === p.league)
            .map((x) => (
              <option key={x.id}>
                {x.data.raw.split(/Rarity:.*\n/)[1]?.split(/\r?\n/)[0]}
              </option>
            ))}
        </datalist>
        {p.shopping.map((item, i) => (
          <div className="purchase" key={i}>
            <input
              required
              aria-label="Required item"
              list="owned"
              placeholder="Unique or upgrade"
              value={item.name}
              onChange={(ev) => edit(i, { name: ev.target.value })}
            />
            <input
              required
              aria-label="Estimated price"
              type="number"
              min="0"
              value={Number.isNaN(item.cost) ? "" : item.cost}
              onChange={(ev) => edit(i, { cost: ev.target.valueAsNumber })}
            />
            <input
              type="url"
              aria-label="Trade link"
              placeholder="https://www.pathofexile.com/trade2/…"
              value={item.link}
              onChange={(ev) => edit(i, { link: ev.target.value })}
            />
            {trade.test(item.link) && (
              <a
                href={item.link}
                rel="noopener noreferrer"
                target="_blank"
                aria-label="Open trade"
              >
                <ExternalLink />
              </a>
            )}
            <label>
              <input
                type="checkbox"
                checked={item.owned}
                onChange={(ev) => edit(i, { owned: ev.target.checked })}
              />{" "}
              Owned
            </label>
            <button
              type="button"
              aria-label="Remove item"
              onClick={() =>
                set({ ...p, shopping: p.shopping.filter((_, j) => j !== i) })
              }
            >
              <X />
            </button>
          </div>
        ))}
        <span className={cost(p) > p.budget ? "red" : "gold"}>
          Missing gear · {cost(p)} / {p.budget} {p.unit}
        </span>
        {(["interactions", "guide", "research"] as const).map((k, i) => (
          <label key={k}>
            {
              [
                "Skill interactions",
                "Build guide",
                "Research & mechanical uncertainties",
              ][i]
            }
            <textarea
              rows={3}
              value={p[k]}
              onChange={(ev) => set({ ...p, [k]: ev.target.value })}
            />
          </label>
        ))}
        <Submit title="Save plan" />
      </form>
    </Dialog>
  );
}
export function Lab({ id }: { id?: string }) {
  const { plans, show, league, go } = useApp();
  const [q, search] = useState(""),
    [stage, filter] = useState("All stages");
  const selected = plans.find((p) => p.subject === id);
  if (selected)
    return <BuildInspector key={selected.subject} entry={selected} />;
  const rows = plans.filter(
    ({ data: p }) =>
      (!league || league === p.league) &&
      (stage === "All stages" || p.stage === stage) &&
      [
        p.name,
        p.character,
        p.interactions,
        p.guide,
        p.research,
        ...p.shopping.map((i) => i.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <Panel
      icon={BookOpen}
      title="Build plans"
      extra={
        <button onClick={() => show({ type: "plan" })}>
          <Plus /> New plan
        </button>
      }
    >
      <div className="toolbar">
        <button onClick={() => go("Architect")}>
          Compare in Architect <ChevronRight />
        </button>
        <Filter
          value={q}
          onChange={search}
          placeholder="Search plans, gear or mechanics"
        />
        <Select
          value={stage}
          onChange={filter}
          options={["All stages", "Concept", "Active", "Complete"]}
          label="Plan stage"
        />
      </div>
      {rows.map(({ subject, data: p }) => (
        <button
          className="goal"
          key={subject}
          onClick={() => go("Build Lab", subject)}
        >
          <BookOpen />
          <span>
            <b>{p.name}</b>
            <small>
              {p.stage} · {p.character || "Unassigned"} · {p.league}
            </small>
          </span>
          <span>
            {p.shopping.filter((x) => !x.owned).length} missing
            <small>
              {cost(p)} / {p.budget} {p.unit}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
      {!rows.length && (
        <Empty>
          Keep experiments separate from imported characters.
          <button className="outline" onClick={() => show({ type: "plan" })}>
            <Plus />
            New build plan
          </button>
        </Empty>
      )}
    </Panel>
  );
}
