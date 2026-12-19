import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  Search,
  X,
  ChevronDown,
  Flag,
  ChevronRight,
  Clock3,
  Shield,
  type LucideIcon,
} from "lucide-react";
import { type State } from "./api";
import {
  account,
  character,
  type Entry,
  type Kind,
  type Plan,
  type Snap,
  orbs,
  stale,
  ago,
  date,
} from "./domain";

export const pages = [
  "Overview",
  "Characters",
  "Stash",
  "Build Lab",
  "Architect",
  "Campaign",
] as const;
export type Page = (typeof pages)[number];
export type Modal = {
  type:
    "sync" | "activity" | "currency" | "item" | "plan" | "goals" | "simulation";
  id?: string;
  name?: string;
  draft?: Plan;
  league?: string;
};
export type Show = (m: Modal | null) => void;
export type Context = ReturnType<typeof account> &
  State & {
    league: string;
    defaultLeague: string;
    show: Show;
    go: (page: Page, id?: string, treeAct?: number) => void;
    save: (
      kind: Kind,
      data: unknown,
      entry?: Entry,
      subject?: string,
    ) => Promise<void>;
    refresh: () => Promise<void>;
    busy: boolean;
    error: string;
  };
export const AppContext = createContext<Context>(null!);
export const useApp = () => useContext(AppContext);
export function Panel({
  icon: Icon,
  title,
  extra,
  children,
  className = "",
}: {
  icon: LucideIcon;
  title: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      <div className="sectionHead">
        <Icon />
        <h2>{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}
export function Dialog({
  title,
  children,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { show, error } = useApp();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : ""}
      aria-label={title}
      onCancel={() => show(null)}
      onClick={(e) => {
        if (e.target === ref.current) show(null);
      }}
    >
      <div className="dialogBody">
        <div className="sectionHead">
          <h2>{title}</h2>
          <button type="button" aria-label="Close" onClick={() => show(null)}>
            <X />
          </button>
        </div>
        {error && <div role="alert">{error}</div>}
        {children}
      </div>
    </dialog>
  );
}
export function Select({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: string[];
  onChange: (x: string) => void;
  label: string;
}) {
  return (
    <label className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
}
export function Filter({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Tabs({
  value,
  tabs,
  change,
}: {
  value: string;
  tabs: string[];
  change: (x: string) => void;
}) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button
          className={t === value ? "chosen" : ""}
          aria-pressed={t === value}
          key={t}
          onClick={() => change(t)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Sprite({
  name,
  portrait = false,
}: {
  name: string;
  portrait?: boolean;
}) {
  const i = (
    portrait
      ? [
          "Sorceress",
          "Warrior",
          "Ranger",
          "Witch",
          "Monk",
          "Mercenary",
          "Huntress",
          "Druid",
        ]
      : orbs
  ).indexOf(name);
  const j = i < 0 ? 8 : i;
  return (
    <span
      aria-hidden
      className={portrait ? "portrait" : "orb"}
      style={{
        backgroundPosition: (j % 3) * 50 + "% " + Math.floor(j / 3) * 50 + "%",
      }}
    />
  );
}
export function HeroRow({ e, inspect = true }: { e: Snap; inspect?: boolean }) {
  const c = character(e),
    { go } = useApp();
  const inner = (
    <>
      <Sprite portrait name={e.data.base} />
      <div className="identity">
        <strong>{c.name}</strong>
        <span>
          {e.data.ascendancy || c.class}
          {e.data.base !== c.class && " · " + e.data.base}
        </span>
      </div>
      <div className="level">
        <Shield />
        <b>{c.level}</b>
      </div>
      <span className="leagueName">
        <Flag />
        {c.league}
      </span>
      <span
        className={"age " + (stale(e.at) ? "stale" : "")}
        title={date(e.at)}
      >
        <Clock3 />
        {stale(e.at) ? "Stale · " : ""}
        {ago(e.at)}
      </span>
      {inspect && <ChevronRight />}
    </>
  );
  return inspect ? (
    <button className="heroRow" onClick={() => go("Characters", c.id)}>
      {inner}
    </button>
  ) : (
    <div className="heroRow">{inner}</div>
  );
}
export function Submit({ title = "Save changes" }: { title?: string }) {
  const { busy, show } = useApp();
  return (
    <footer>
      <button type="button" onClick={() => show(null)}>
        Cancel
      </button>
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : title}
      </button>
    </footer>
  );
}
export function LeagueInput({
  value,
  change,
  locked = false,
}: {
  value: string;
  change: (v: string) => void;
  locked?: boolean;
}) {
  const { leagues } = useApp();
  return (
    <label>
      League
      <input
        value={value}
        list="leagues"
        onChange={(e) => change(e.target.value)}
        required
        readOnly={locked}
      />
      <datalist id="leagues">
        {leagues.map((l) => (
          <option key={l}>{l}</option>
        ))}
      </datalist>
    </label>
  );
}
