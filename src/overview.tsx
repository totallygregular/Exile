import { useState } from "react";
import {
  UsersRound,
  Coins,
  History,
  ChevronRight,
  ChevronsUp,
  Swords,
  Target,
  BookOpen,
  Archive,
  ScrollText,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  HeroRow,
  useApp,
  Filter,
  Select,
  Panel,
  Empty,
  Sprite,
  Dialog,
} from "./ui";
import { character, compare, ago, orbs, parseItem, type Snap } from "./domain";

function Highlights({ entry }: { entry: Snap }) {
  const { go, show } = useApp();
  const c = character(entry);
  return (
    <div className="highlights">
      <div>
        {[
          [c.equipment.length, "Equipped"],
          [c.skills.length, "Skills"],
          [c.passives.hashes.length, "Passive nodes"],
          [c.jewels.length, "Jewels"],
        ].map(([n, t]) => (
          <span key={t}>
            <strong>{n}</strong>
            <small>{t}</small>
          </span>
        ))}
      </div>
      <div>
        <button className="outline" onClick={() => go("Characters", c.id)}>
          <Swords />
          Inspect gear
        </button>
        <button onClick={() => show({ type: "goals", id: c.id })}>
          <ScrollText />
          Journal
        </button>
      </div>
    </div>
  );
}

export function Roster({ short = false }) {
  const { roster, league, go, show } = useApp();
  const [q, search] = useState(""),
    [order, sort] = useState("Last sync");
  const chars = roster.filter(
    (e) =>
      (!league || league === character(e).league) &&
      [character(e).name, e.data.base, e.data.ascendancy, character(e).league]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  if (order === "Level")
    chars.sort((a, b) => character(b).level - character(a).level);
  if (order === "Name")
    chars.sort((a, b) => character(a).name.localeCompare(character(b).name));
  return (
    <Panel
      title={
        <>
          Characters <small>{chars.length}</small>
        </>
      }
      icon={UsersRound}
      extra={
        short && (
          <button onClick={() => go("Characters")}>
            View all <ChevronRight />
          </button>
        )
      }
      className="roster"
    >
      {!short && (
        <div className="toolbar">
          <Filter
            value={q}
            onChange={search}
            placeholder="Search characters or classes"
          />
          <Select
            value={order}
            options={["Last sync", "Level", "Name"]}
            onChange={sort}
            label="Sort characters"
          />
        </div>
      )}
      {chars.slice(0, short ? 3 : undefined).map((e) => (
        <HeroRow e={e} key={e.id} />
      ))}
      {short && chars.length === 1 && <Highlights entry={chars[0]} />}
      {!chars.length && (
        <Empty>
          {roster.length ? (
            "No characters match your filters."
          ) : (
            <>
              Download a character in Path of Building 2.
              <button
                className="outline"
                onClick={() => show({ type: "sync" })}
              >
                <RefreshCw />
                Sync status
              </button>
            </>
          )}
        </Empty>
      )}
    </Panel>
  );
}

export function Currency({ short = false }) {
  const { go, show, balances, league } = useApp();
  const entries = balances.filter((e) => !league || e.data.league === league);
  const visible = short
    ? [...new Set([...entries.map((e) => e.data.name), ...orbs])]
        .sort(
          (a, b) =>
            (entries.some((e) => e.data.name === b) ? 1 : 0) -
              (entries.some((e) => e.data.name === a) ? 1 : 0) ||
            ((orbs.indexOf(a) + 9) % 9) - ((orbs.indexOf(b) + 9) % 9),
        )
        .slice(0, 6)
    : [];
  return (
    <Panel
      title="Currency"
      icon={Coins}
      className="currency"
      extra={
        short ? (
          <button onClick={() => go("Stash", "currency")}>
            Manage <ChevronRight />
          </button>
        ) : (
          <button onClick={() => show({ type: "currency" })}>
            <Plus /> Balance
          </button>
        )
      }
    >
      <div className="money">
        {short
          ? visible.map((n) => {
              const matches = entries.filter((e) => e.data.name === n);
              return (
                <button
                  key={n}
                  onClick={() =>
                    matches.length > 1
                      ? go("Stash", "currency")
                      : show({
                          type: "currency",
                          id: matches[0]?.subject,
                          name: n,
                        })
                  }
                >
                  <Sprite name={n} />
                  <span>{n}</span>
                  <strong>
                    {matches.length
                      ? matches
                          .reduce((sum, e) => sum + e.data.amount, 0)
                          .toLocaleString()
                      : "—"}
                  </strong>
                </button>
              );
            })
          : entries.map((e) => (
              <button
                key={e.id}
                onClick={() => show({ type: "currency", id: e.subject })}
              >
                <Sprite name={e.data.name} />
                <span>
                  {e.data.name}
                  <small>{e.data.league}</small>
                </span>
                <strong>{e.data.amount.toLocaleString()}</strong>
              </button>
            ))}
      </div>
      {!short && !entries.length && (
        <Empty>Add your first manual balance.</Empty>
      )}
    </Panel>
  );
}
function Activity({ full = false }) {
  const { sorted, history, league, roster, go, show } = useApp();
  // Checklist ticks are already visible in Campaign. Keep journal edits in the feed.
  const journal = new Map(
    sorted
      .filter((e) => e.kind === "note")
      .map((e) => [e.subject + "/" + e.version, e.data]),
  );
  const rows = sorted
    .flatMap((e) => {
      if (e.kind === "note" && e.data.campaign) {
        const old = journal.get(e.subject + "/" + (e.version - 1));
        if (
          (old?.notes ?? "") === e.data.notes &&
          JSON.stringify(old?.goals ?? []) === JSON.stringify(e.data.goals)
        )
          return [];
      }
      const base = { at: e.at, id: e.id, source: e.source };
      if (e.kind === "snapshot") {
        const c = character(e),
          all = history(c.id),
          prev = all[all.indexOf(e) + 1];
        const changes = prev
          ? compare(character(prev), c)
          : ["Character imported · Level " + c.level];
        return (changes.length ? changes : ["Snapshot saved"]).map((text) => ({
          ...base,
          text,
          name: c.name,
          league: c.league,
          Icon: text.startsWith("Level") ? ChevronsUp : Swords,
          open: () => go("Characters", c.id),
        }));
      }
      const name =
        e.kind === "note"
          ? roster.find((s) => character(s).id === e.subject)
          : undefined;
      return [
        {
          ...base,
          name: name
            ? character(name).name
            : e.kind === "item"
              ? parseItem(e.data.raw)?.name || "Item"
              : e.kind === "note"
                ? "Notes"
                : e.data.name,
          league: name
            ? character(name).league
            : e.kind === "note"
              ? ""
              : e.data.league,
          text:
            e.kind === "note"
              ? "Character notes updated"
              : e.kind === "currency"
                ? e.data.reason + " · " + e.data.amount
                : e.kind === "item"
                  ? e.data.state + " · Stash"
                  : "Build plan " + (e.version === 1 ? "created" : "updated"),
          Icon:
            e.kind === "note"
              ? ScrollText
              : e.kind === "currency"
                ? Coins
                : e.kind === "item"
                  ? Archive
                  : BookOpen,
          open: () =>
            show({ type: e.kind === "note" ? "goals" : e.kind, id: e.subject }),
        },
      ];
    })
    .filter((r) => !league || r.league === league);
  return (
    <div className="activity">
      {rows.slice(0, full ? undefined : 5).map(({ Icon, ...r }, i) => (
        <button key={r.id + i} onClick={r.open}>
          <Icon />
          <span>
            <b>{r.name}</b> {r.text}
          </span>
          <small title={new Date(r.at).toLocaleString()}>
            {full ? r.source + " · " : ""}
            {ago(r.at)}
          </small>
        </button>
      ))}
      {!rows.length && <Empty>No activity in this league.</Empty>}
    </div>
  );
}
export function ActivityDialog() {
  return (
    <Dialog title="Account history" wide>
      <Activity full />
    </Dialog>
  );
}
function Goals() {
  const { league, roster, plans, notes, show, go } = useApp();
  const active = plans.filter(
    (p) => (!league || p.data.league === league) && p.data.stage === "Active",
  );
  const personal = roster
    .filter((e) => !league || character(e).league === league)
    .flatMap(
      (e) =>
        notes
          .find((n) => n.subject === character(e).id)
          ?.data.goals.map((g) => ({ c: character(e), g })) || [],
    );
  return (
    <Panel
      title="Build Goals"
      icon={Target}
      extra={
        <button onClick={() => go("Build Lab")}>
          Build Lab <ChevronRight />
        </button>
      }
    >
      {active.map(({ data: p, subject }) => (
        <button
          key={subject}
          className="goal"
          onClick={() => show({ type: "plan", id: subject })}
        >
          <BookOpen />
          <span>
            <b>{p.name}</b>
            <small>
              {p.character || p.league} ·{" "}
              {p.shopping.filter((i) => i.owned).length} / {p.shopping.length}{" "}
              items owned
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
      {personal.map(({ c, g }, i) => (
        <button
          className="goal"
          key={i}
          onClick={() => show({ type: "goals", id: c.id })}
        >
          <Target />
          <span>
            {g}
            <small>{c.name}</small>
          </span>
          <ChevronRight />
        </button>
      ))}
      {!active.length && !personal.length && (
        <Empty>
          Track upgrades and required items.
          <button className="outline" onClick={() => show({ type: "plan" })}>
            <Plus /> New build plan
          </button>
        </Empty>
      )}
    </Panel>
  );
}
export function Overview() {
  const { show } = useApp();
  return (
    <div className="dashboard">
      <Roster short />
      <Currency short />
      <Panel
        title="Recent Activity"
        icon={History}
        extra={
          <button onClick={() => show({ type: "activity" })}>
            View all <ChevronRight />
          </button>
        }
      >
        <Activity />
      </Panel>
      <Goals />
    </div>
  );
}
