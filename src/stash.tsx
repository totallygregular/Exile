import { useState } from "react";
import {
  Plus,
  Archive,
  History,
  ChevronRight,
  Diamond,
  LayoutGrid,
  List,
} from "lucide-react";
import {
  useApp,
  Dialog,
  LeagueInput,
  Submit,
  Panel,
  Filter,
  Select,
  Tabs,
  Empty,
  Sprite,
} from "./ui";
import { character, parseItem, date, type Item } from "./domain";
import { Currency } from "./overview";
import { standard } from "./stash-model";
import {
  CurrencyBoard,
  ItemGrid,
  ItemPreview,
  UniqueGallery,
  Index,
} from "./stash-view";

export function CurrencyDialog({
  id,
  name,
  league,
}: {
  id?: string;
  name?: string;
  league?: string;
}) {
  const { balances, save, defaultLeague, sorted } = useApp();
  const e = balances.find((e) => e.subject === id);
  const [d, set] = useState(
    e
      ? { ...e.data, reason: "" }
      : {
          league: league || defaultLeague,
          name: name || "",
          amount: 0,
          reason: "",
        },
  );
  const current = balances.find(
    (x) => x.data.name === d.name.trim() && x.data.league === d.league.trim(),
  );
  return (
    <Dialog title={e ? "Edit balance" : "New balance"}>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          save("currency", d, e);
        }}
      >
        <LeagueInput
          value={d.league}
          locked={!!e}
          change={(league) => set({ ...d, league })}
        />
        <label>
          Currency
          <input
            required
            readOnly={!!e}
            list="orbs"
            value={d.name}
            onChange={(ev) => set({ ...d, name: ev.target.value })}
          />
          <datalist id="orbs">
            {standard.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </datalist>
        </label>
        {current && !e && (
          <p role="alert">
            Already tracked. Open the existing balance to edit it.
          </p>
        )}
        <label>
          New balance
          <input
            required
            type="number"
            min="0"
            defaultValue={e ? d.amount : ""}
            onChange={(ev) => set({ ...d, amount: ev.target.valueAsNumber })}
          />
        </label>
        <label>
          Reason
          <input
            required
            placeholder="Trade, drop or recount"
            value={d.reason}
            onChange={(ev) => set({ ...d, reason: ev.target.value })}
          />
        </label>
        {e && (
          <details>
            <summary>Balance history</summary>
            {sorted.map(
              (x) =>
                x.kind === "currency" &&
                x.subject === id && (
                  <p key={x.id}>
                    {date(x.at)} · {x.data.reason} · {x.data.amount}
                  </p>
                ),
            )}
          </details>
        )}
        <Submit title="Save balance" />
      </form>
    </Dialog>
  );
}

export function ItemDialog({ id }: { id?: string }) {
  const { items, save, defaultLeague, roster, plans } = useApp();
  const e = items.find((x) => x.subject === id);
  const [d, set] = useState<Item>(
    e?.data || {
      raw: "",
      league: defaultLeague,
      location: "",
      state: "Available",
      target: "",
    },
  );
  const p = parseItem(d.raw);
  return (
    <Dialog title={e ? "Stash item" : "Add stash item"} wide>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          save("item", d, e);
        }}
      >
        <div className={e ? "pair editing-stash" : "pair"}>
          <div className="stack">
            <LeagueInput
              value={d.league}
              locked={!!e}
              change={(league) => set({ ...d, league })}
            />
            <label>
              Original item text
              <textarea
                required
                rows={8}
                placeholder="Hover an item in PoE2, press Ctrl+C, then paste here."
                value={d.raw}
                onChange={(ev) => set({ ...d, raw: ev.target.value })}
              />
            </label>
            <label>
              Stash tab & location
              <input
                placeholder="Uniques · A4"
                value={d.location}
                onChange={(ev) => set({ ...d, location: ev.target.value })}
              />
            </label>
            <label>
              Item state
              <select
                value={d.state}
                onChange={(ev) =>
                  set({
                    ...d,
                    state: ev.target.value as Item["state"],
                    target: ev.target.value === "Available" ? "" : d.target,
                  })
                }
              >
                {["Available", "Equipped", "Reserved"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {d.state !== "Available" && (
              <label>
                Character or build
                <input
                  list="targets"
                  required
                  value={d.target}
                  onChange={(ev) => set({ ...d, target: ev.target.value })}
                />
                <datalist id="targets">
                  {[
                    ...roster.map((e) => character(e)),
                    ...plans.map((e) => e.data),
                  ]
                    .filter((c) => c.league === d.league)
                    .map((c, i) => (
                      <option key={i}>{c.name}</option>
                    ))}
                </datalist>
              </label>
            )}
          </div>
          {p ? (
            <ItemPreview p={p} />
          ) : (
            <Empty>
              {d.raw
                ? "Include the Rarity line and the name in English."
                : "Item preview"}
            </Empty>
          )}
        </div>
        <Submit title={e ? "Save item" : "Add item"} />
      </form>
    </Dialog>
  );
}
export function Stash({ initial }: { initial?: string }) {
  const { league, items, show, sorted, defaultLeague, leagues } = useApp();
  const [tab, change] = useState(initial === "currency" ? "Currency" : "Items");
  const [lists, setLists] = useState<Record<string, boolean>>({});
  const visual = !lists[tab];
  const [moneyLeague, setMoneyLeague] = useState("");
  const scope =
    league || (leagues.includes(moneyLeague) ? moneyLeague : defaultLeague);
  const [q, search] = useState(""),
    [state, filter] = useState("All states"),
    [order, sort] = useState("Recent"),
    [category, choose] = useState("All types");
  const list = items
    .filter((e) => !league || e.data.league === league)
    .map((e) => ({ e, p: parseItem(e.data.raw)! }))
    .filter((r) => r.p);
  const rows = list.filter(
    ({ e, p }) =>
      (tab !== "Uniques" || p.rarity === "Unique") &&
      (state === "All states" || state === e.data.state) &&
      (category === "All types" ||
        category === p.category ||
        category === p.rarity) &&
      [e.data.raw, e.data.location, e.data.target]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  if (order !== "Recent")
    rows.sort((a, b) =>
      order === "Rarity"
        ? a.p.rarity.localeCompare(b.p.rarity)
        : a.p.name.localeCompare(b.p.name),
    );
  return (
    <div className="stack">
      <div className="toolbar">
        <Tabs
          value={tab}
          tabs={["Items", "Uniques", "Currency"]}
          change={(x) => {
            change(x);
            choose("All types");
          }}
        />
        <div className="inspect-switch">
          <button
            aria-pressed={visual}
            onClick={() => setLists({ ...lists, [tab]: false })}
          >
            <LayoutGrid />
            Stash tab
          </button>
          <button
            aria-pressed={!visual}
            onClick={() => setLists({ ...lists, [tab]: true })}
          >
            <List />
            List
          </button>
        </div>
        <button
          className="primary"
          onClick={() =>
            show(
              tab === "Currency"
                ? { type: "currency", league: visual ? scope : undefined }
                : { type: "item" },
            )
          }
        >
          <Plus />
          {tab === "Currency" ? "Add balance" : "Paste item"}
        </button>
      </div>
      {tab === "Currency" ? (
        <>
          {visual ? (
            <Index>
              {(index) => (
                <CurrencyBoard
                  index={index}
                  league={scope}
                  choose={setMoneyLeague}
                />
              )}
            </Index>
          ) : (
            <Currency />
          )}
          <Panel icon={History} title="Transactions">
            <div className="activity">
              {sorted.map(
                (e) =>
                  e.kind === "currency" &&
                  (visual
                    ? e.data.league === scope
                    : !league || e.data.league === league) && (
                    <button
                      key={e.id}
                      onClick={() => show({ type: "currency", id: e.subject })}
                    >
                      <Sprite name={e.data.name} />
                      <span>
                        {e.data.league} · {e.data.name} · {e.data.reason}
                        <small>
                          {date(e.at)} · {e.source}
                        </small>
                      </span>
                      <strong>{e.data.amount.toLocaleString()}</strong>
                    </button>
                  ),
              )}
            </div>
          </Panel>
        </>
      ) : (
        <Panel
          icon={Archive}
          title={
            tab === "Uniques" ? "Unique collection" : "Equipment, jewels & gems"
          }
        >
          {visual && tab === "Uniques" ? (
            <Index>
              {(index) => (
                <UniqueGallery key={league} index={index} list={list} />
              )}
            </Index>
          ) : (
            <>
              <div className="toolbar">
                <Filter
                  value={q}
                  onChange={search}
                  placeholder="Search items, modifiers or location"
                />
                <Select
                  label="Item type"
                  value={category}
                  onChange={choose}
                  options={[
                    "All types",
                    ...new Set(list.flatMap((x) => [x.p.rarity, x.p.category])),
                  ]}
                />
                <Select
                  value={state}
                  onChange={filter}
                  options={["All states", "Available", "Equipped", "Reserved"]}
                  label="State"
                />
                <Select
                  value={order}
                  onChange={sort}
                  label="Sort items"
                  options={["Recent", "Name", "Rarity"]}
                />
              </div>
              {visual ? (
                <Index>
                  {(index) => (
                    <ItemGrid
                      key={league}
                      index={index}
                      rows={rows}
                      list={list}
                    />
                  )}
                </Index>
              ) : (
                <>
                  {rows.map(({ e, p }) => (
                    <button
                      key={e.id}
                      className="goal"
                      data-rarity={p.rarity}
                      onClick={() => show({ type: "item", id: e.subject })}
                    >
                      <Diamond />
                      <span>
                        <b>{p.name}</b>
                        <small>
                          {p.base} · {p.category} · {e.data.league} ·{" "}
                          {e.data.location}
                        </small>
                      </span>
                      <span>
                        {e.data.state}
                        <small>{e.data.target}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                  {!rows.length && (
                    <Empty>
                      No matching items. Paste a copied item to add it here.
                    </Empty>
                  )}
                </>
              )}
            </>
          )}
        </Panel>
      )}
    </div>
  );
}
