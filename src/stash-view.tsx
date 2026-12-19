import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Archive,
  Coins,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Folder,
  Shield,
  FlaskConical,
  Diamond,
  Gem,
  Swords,
  Lock,
  UserRound,
  Plus,
  Layers,
  BookOpen,
  PackageOpen,
} from "lucide-react";
import { useApp, Panel, Select, Filter, Empty, Sprite } from "./ui";
import { date } from "./domain";
import {
  catalogue,
  collection,
  pack,
  trays,
  stackLabel,
  normal,
  graphicUrl,
  locationTab,
  family,
  families,
  type Graphic,
  type Parsed,
  type Stored,
  type Catalogue,
  type Collectible,
} from "./stash-model";
import "./stash.css";

let cached: Catalogue | undefined;
let pending: Promise<Catalogue> | undefined;
function getIndex() {
  return (pending ??= fetch("/stash-index.json")
    .then(async (r) => {
      if (!r.ok) throw Error();
      return (cached = catalogue(await r.json()));
    })
    .finally(() => {
      pending = undefined;
    }));
}
export function Index({
  children,
  loading = "Opening stash…",
}: {
  children: (index: Catalogue) => ReactNode;
  loading?: string;
}) {
  const [index, set] = useState<Catalogue | undefined>(cached);
  const [error, fail] = useState(false);
  useEffect(() => {
    if (index) return;
    let active = true;
    getIndex()
      .then((d) => {
        if (active) set(d);
      })
      .catch(() => {
        if (active) {
          fail(true);
          set(catalogue([]));
        }
      });
    return () => {
      active = false;
    };
  }, [index]);
  if (!index)
    return (
      <div role="status" className="pad">
        {loading}
      </div>
    );
  return (
    <>
      {error && (
        <p className="pad">
          Artwork index unavailable. Showing recorded entries with symbols.
        </p>
      )}
      {children(index)}
    </>
  );
}
const symbols: Record<string, typeof Gem> = {
  Weapons: Swords,
  Armour: Shield,
  Accessories: Diamond,
  "Flasks & charms": FlaskConical,
  Jewels: Gem,
  Other: Archive,
  All: Layers,
};
function Icon({
  g,
  name,
  category,
}: {
  g?: Graphic;
  name: string;
  category: string;
}) {
  const url = graphicUrl(g);
  const [failed, set] = useState("");
  if (url && failed !== url)
    return (
      <img
        src={url}
        alt=""
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => set(url)}
      />
    );
  if (category === "Currency") return <Sprite name={name} />;
  const Shape = symbols[family(category)];
  return <Shape className="stash-fallback" />;
}
export function ItemPreview({ p }: { p: Parsed }) {
  return (
    <article className="tooltip" data-rarity={p.rarity}>
      <h3>
        {p.name}
        {p.name !== p.base && <small>{p.base}</small>}
      </h3>
      <small>
        {p.rarity} · {p.category}
      </small>
      {p.blocks.map((b, i) => (
        <p key={i} className={b === "Corrupted" ? "red" : ""}>
          {b}
        </p>
      ))}
    </article>
  );
}
function Card({ row }: { row: Stored }) {
  const { e, p } = row;
  return (
    <>
      <div className="stash-meta">
        <span>{e.data.league}</span>
        <strong>
          {e.data.state}
          {e.data.target ? " · " + e.data.target : ""}
        </strong>
      </div>
      <ItemPreview p={p} />
      <small className="stash-location">
        {e.data.location || "No location recorded"} · {date(e.at)}
      </small>
    </>
  );
}
function Badge({ row }: { row: Stored }) {
  const Mark =
    row.e.data.state === "Reserved"
      ? Lock
      : row.e.data.state === "Equipped"
        ? UserRound
        : null;
  return Mark ? (
    <span aria-label={row.e.data.state} className="stash-badge">
      <Mark />
    </span>
  ) : null;
}
function Pager({
  page,
  pages,
  change,
}: {
  page: number;
  pages: number;
  change: (n: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <div className="vault-pager">
      <button
        disabled={!page}
        onClick={() => change(page - 1)}
        aria-label="Previous stash page"
      >
        <ChevronLeft />
      </button>
      <span>
        {page + 1} / {pages}
      </span>
      <button
        disabled={page >= pages - 1}
        onClick={() => change(page + 1)}
        aria-label="Next stash page"
      >
        <ChevronRight />
      </button>
    </div>
  );
}
function focusHandlers(key: string, set: (key: string) => void) {
  return { onMouseEnter: () => set(key), onFocus: () => set(key) };
}
function Aside({ children, id }: { children: ReactNode; id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [id]);
  return (
    <div className="vault-aside" ref={ref}>
      {children}
    </div>
  );
}
export function ItemGrid({
  rows,
  index,
  list,
}: {
  rows: Stored[];
  index: Catalogue;
  list: Stored[];
}) {
  const empty = !list.length;
  const { show } = useApp();
  const [active, select] = useState("");
  const [chosen, tab] = useState("");
  const [requested, go] = useState(0);
  const [width, cols] = useState(() =>
    matchMedia("(max-width: 590px)").matches ? 8 : 12,
  );
  useEffect(() => {
    const q = matchMedia("(max-width: 590px)");
    const update = () => {
      cols(q.matches ? 8 : 12);
      go(0);
    };
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  const names = [...new Set(list.map((r) => locationTab(r.e.data.location)))];
  const current = names.includes(chosen) ? chosen : "";
  const placed = useMemo(
    () =>
      pack(
        current
          ? rows.filter((r) => locationTab(r.e.data.location) === current)
          : rows,
        index,
        width,
      ),
    [rows, current, index, width],
  );
  const pages = (placed.at(-1)?.page ?? 0) + 1;
  const page = Math.min(requested, pages - 1);
  const visible = placed.filter((x) => x.page === page);
  const selected = visible.find((x) => x.record.e.id === active) ?? visible[0];
  return (
    <div className="vault-body">
      <div>
        <div className="vault-tools">
          {names.length > 1 ? (
            <div className="stash-tabs">
              {["", ...names].map((n) => (
                <button
                  key={n}
                  aria-label={n ? "Location · " + n : "All locations"}
                  aria-pressed={n === current}
                  onClick={() => {
                    tab(n);
                    go(0);
                  }}
                >
                  <Folder />
                  {n || "All locations"}
                </button>
              ))}
            </div>
          ) : (
            <small>
              {names[0] || "Items"} · {placed.length} recorded
            </small>
          )}
          <Pager page={page} pages={pages} change={go} />
        </div>
        <div
          className="item-tray"
          style={{ "--columns": width } as React.CSSProperties}
        >
          {visible.map(({ record: r, graphic: g, x, y, w, h }) => (
            <button
              key={r.e.id}
              style={{
                gridColumn: x + " / span " + w,
                gridRow: y + " / span " + h,
              }}
              data-rarity={r.p.rarity}
              aria-pressed={r === selected?.record}
              aria-label={
                r.p.name + " · " + r.e.data.state + " · " + r.e.data.league
              }
              {...focusHandlers(r.e.id, select)}
              onClick={() => show({ type: "item", id: r.e.subject })}
            >
              <Icon g={g} name={r.p.name} category={r.p.category} />
              <Badge row={r} />
              {r.p.properties["Stack Size"] && (
                <b>{r.p.properties["Stack Size"].split("/")[0]}</b>
              )}
            </button>
          ))}
          {!visible.length && (
            <div className="empty-tray">
              <PackageOpen />
              <h3>{empty ? "Your stash is empty" : "No matching items"}</h3>
              <small>
                {empty
                  ? "Copy an item in PoE2 with Ctrl+C, then paste it here."
                  : "Try a different filter or search."}
              </small>
              {empty && (
                <button
                  className="outline"
                  onClick={() => show({ type: "item" })}
                >
                  <ClipboardPaste />
                  Paste first item
                </button>
              )}
            </div>
          )}
        </div>
        <small className="vault-hint">
          Auto-arranged for display · Saved locations stay unchanged
        </small>
      </div>
      <Aside id={selected?.record.e.id ?? ""}>
        {selected ? (
          <Card row={selected.record} />
        ) : (
          <div className="vault-guide">
            <Archive />
            <h3>Item details</h3>
            <p>
              Hover or focus an item to inspect it. Select it to edit its
              location or assign it to a build.
            </p>
            <span>
              <Lock /> Reserved
            </span>
            <span>
              <UserRound /> Equipped
            </span>
          </div>
        )}
      </Aside>
    </div>
  );
}
function EntryDetails({ entry }: { entry: Collectible }) {
  if (entry.record) return <Card row={entry.record} />;
  return (
    <div className="vault-reference">
      <div className="vault-display">
        <Icon g={entry.graphic} name={entry.name} category={entry.category} />
      </div>
      <h3>{entry.name}</h3>
      <div>{entry.base}</div>
      <small>{entry.category} · No entry</small>
      <p>
        Paste the item’s copied text to record your own modifiers and location.
      </p>
    </div>
  );
}
function Reference({
  entry,
  close,
}: {
  entry: Collectible;
  close: () => void;
}) {
  const { show } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label="Unique preview"
    >
      <div className="dialogBody">
        <div className="sectionHead">
          <BookOpen />
          <h2>Unique preview</h2>
          <button onClick={close}>Close</button>
        </div>
        <EntryDetails entry={entry} />
        <button
          className="primary"
          onClick={() => {
            close();
            show({ type: "item" });
          }}
        >
          <ClipboardPaste />
          Paste item
        </button>
      </div>
    </dialog>
  );
}
export function UniqueGallery({
  list,
  index,
}: {
  list: Stored[];
  index: Catalogue;
}) {
  const { show } = useApp();
  const [q, search] = useState(""),
    [group, choose] = useState("All"),
    [mode, filter] = useState("All entries"),
    [active, select] = useState("");
  const [requested, go] = useState(0);
  const [reference, open] = useState<Collectible>();
  const entries = useMemo(() => collection(index, list), [index, list]);
  const key = (r: Collectible) => r.record?.e.id ?? "index:" + r.name;
  const visible = entries.filter((r) => {
    const d = r.record?.e.data;
    return (
      (group === "All" || family(r.category) === group) &&
      (mode === "All entries" ||
        (mode === "No entry"
          ? !d
          : mode === "Recorded"
            ? !!d
            : d?.state === mode)) &&
      normal(
        [r.name, r.base, r.category, d?.location, d?.raw, d?.target].join(" "),
      ).includes(normal(q))
    );
  });
  const pages = Math.ceil(visible.length / 18);
  const page = Math.max(0, Math.min(requested, pages - 1));
  const current = visible.slice(page * 18, (page + 1) * 18);
  const selected = current.find((e) => key(e) === active) ?? current[0];
  const count = new Set(
    entries.filter((r) => r.record).map((r) => r.graphic?.name || r.name),
  ).size;
  return (
    <>
      <div className="toolbar">
        <Filter
          placeholder="Find a unique, base or modifier"
          value={q}
          onChange={(v) => {
            search(v);
            go(0);
          }}
        />
        <Select
          label="Collection status"
          value={mode}
          onChange={(v) => {
            filter(v);
            go(0);
          }}
          options={[
            "All entries",
            "Recorded",
            "No entry",
            "Available",
            "Equipped",
            "Reserved",
          ]}
        />
        <small>
          {count} distinct recorded · {index.uniques.size} indexed
        </small>
      </div>
      <div className="vault-body gallery-body">
        <div>
          <div className="stash-tabs">
            {families.map((f) => {
              const Shape = symbols[f];
              return (
                <button
                  key={f}
                  aria-pressed={f === group}
                  onClick={() => {
                    choose(f);
                    go(0);
                  }}
                >
                  <Shape />
                  {f}
                </button>
              );
            })}
          </div>
          <div className="vault-tools">
            <small>{visible.length} results · Dimmed items have no entry</small>
            <Pager page={page} pages={pages} change={go} />
          </div>
          <div className="collection-tray">
            {current.map((r) => (
              <button
                key={key(r)}
                className={r.record ? "recorded" : "unrecorded"}
                {...focusHandlers(key(r), select)}
                aria-pressed={selected === r}
                aria-label={
                  r.name + " · " + (r.record?.e.data.state ?? "No entry")
                }
                onClick={() =>
                  r.record
                    ? show({ type: "item", id: r.record.e.subject })
                    : open(r)
                }
              >
                <span className="unique-art">
                  <Icon g={r.graphic} name={r.name} category={r.category} />
                </span>
                {r.record && <Badge row={r.record} />}
                <span>{r.name}</span>
              </button>
            ))}
          </div>
          {!current.length && <Empty>No matching uniques.</Empty>}
        </div>
        {selected && (
          <Aside id={key(selected)}>
            <EntryDetails entry={selected} />
          </Aside>
        )}
      </div>
      {reference && (
        <Reference entry={reference} close={() => open(undefined)} />
      )}
    </>
  );
}

const short = (n: string) =>
  n
    .replace(/^(Lesser |Greater |Perfect )/, "")
    .replace(/^Orb of /, "")
    .replace(/ Orb$/, "")
    .replace("Jeweller's", "Jeweller’s");
export function CurrencyBoard({
  index,
  league,
  choose,
}: {
  index: Catalogue;
  league: string;
  choose: (l: string) => void;
}) {
  const { balances, show, leagues, league: global } = useApp();
  const [active, select] = useState("");
  const [q, search] = useState("");
  const groups = trays(balances, league);
  const all = groups.flatMap((g) => g.slots);
  const matches = (n: string) => normal(n).includes(normal(q));
  const targets = all.filter((r) => matches(r.name));
  const id = (r: (typeof all)[number]) => r.balance?.subject ?? "new:" + r.name;
  const current =
    targets.find((r) => id(r) === active) ??
    targets.find((r) => r.balance) ??
    targets[0];
  const edit = (s: (typeof all)[number]) =>
    show({ type: "currency", id: s.balance?.subject, name: s.name, league });
  const icon = (name: string) => (
    <Icon name={name} category="Currency" g={index.bases.get(normal(name))} />
  );
  const balance = current?.balance;
  return (
    <Panel
      icon={Coins}
      title="Currency"
      extra={
        !global && leagues.length > 1 ? (
          <Select
            label="Balance league"
            value={league}
            options={leagues}
            onChange={choose}
          />
        ) : (
          <small>{league}</small>
        )
      }
    >
      <div className="toolbar">
        <Filter placeholder="Find currency" value={q} onChange={search} />
        <small>
          {all.filter((r) => r.balance).length} recorded · A dash means no
          balance recorded
        </small>
      </div>
      <div className="vault-body coin-body">
        <div className="coin-board">
          {!targets.length && <Empty>No matching currency.</Empty>}
          {groups
            .filter((group) => group.slots.some((r) => matches(r.name)))
            .map((group) => (
              <section key={group.title}>
                <h3>{group.title}</h3>
                <div className="coin-tray">
                  {group.slots.map((r, i) => {
                    if (!matches(r.name)) return null;
                    const tier =
                      group.title === "Crafting"
                        ? ["I", "II", "III"][Math.floor(i / 6)]
                        : "";
                    const n = r.balance?.data.amount;
                    return (
                      <button
                        key={id(r)}
                        aria-label={
                          (r.balance?.data.name ?? r.name) +
                          " · " +
                          (n ?? "No balance")
                        }
                        aria-pressed={current === r}
                        className={r.balance ? "counted" : "uncounted"}
                        {...focusHandlers(id(r), select)}
                        onClick={() => edit(r)}
                      >
                        <span className="coin-box">
                          {icon(r.name)}
                          <strong>{n == null ? "—" : stackLabel(n)}</strong>
                          {tier && <i>{tier}</i>}
                        </span>
                        <span>
                          {tier && !normal(q) ? short(r.name) : r.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
        </div>
        <Aside id={current ? id(current) : ""}>
          {current ? (
            <div className="vault-reference coin-reference">
              <div className="vault-display">{icon(current.name)}</div>
              <h3>{balance?.data.name ?? current.name}</h3>
              <small>{league}</small>
              <strong>
                {balance
                  ? balance.data.amount.toLocaleString()
                  : "No balance recorded"}
              </strong>
              {balance && (
                <p>
                  {balance.data.reason}
                  <small>{date(balance.at)}</small>
                </p>
              )}
              <button className="outline" onClick={() => edit(current)}>
                {balance ? (
                  "Edit balance"
                ) : (
                  <>
                    <Plus />
                    Record balance
                  </>
                )}
              </button>
              <small>Crafting tiers · I Basic · II Greater · III Perfect</small>
            </div>
          ) : (
            <Empty>No matching currency.</Empty>
          )}
        </Aside>
      </div>
    </Panel>
  );
}
