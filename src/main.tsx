import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Compass,
  DraftingCompass,
  Map as RouteMap,
  Shield,
  Archive,
  FlaskConical,
  Settings,
  RefreshCw,
  Flag,
  Download,
  LogOut,
  Check,
  ChevronDown,
} from "lucide-react";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/cinzel/latin-500.css";
import "@fontsource-variable/source-sans-3/index.css";
import "./style.css";
import { cloud, local, secure, load, write, request, type State } from "./api";
import {
  AppContext,
  pages,
  useApp,
  Dialog,
  type Context,
  type Modal,
  type Page,
} from "./ui";
import { account, ago, date, download } from "./domain";
import { Overview, Roster, ActivityDialog } from "./overview";
import { Inspector, GoalsDialog, Simulation } from "./inspector";
import { Stash, ItemDialog, CurrencyDialog } from "./stash";
import { Lab, PlanDialog } from "./lab";
import { Architect } from "./architect-page";
import { Campaign } from "./campaign-page";

function Logo() {
  return (
    <span className="brand">
      <img src="/crest.svg" alt="" />
      <span>
        Exile<small>Wraeclast Companion</small>
      </span>
    </span>
  );
}
async function signOut() {
  // A lost connection must not leave the in-memory account visible.
  if (!navigator.onLine) return location.reload();
  const timer = setTimeout(() => location.reload(), 4000);
  try {
    if ((await cloud?.auth.signOut({ scope: "local" }))?.error)
      location.reload();
  } catch {
    location.reload();
  } finally {
    clearTimeout(timer);
  }
}
function SyncDialog() {
  const { status, refresh, sorted, conflicts, demo } = useApp();
  const [msg, set] = useState("");
  async function retry() {
    set("Checking…");
    try {
      if (local) await request("retry", {});
      await refresh();
      set("Checked at " + new Date().toLocaleTimeString());
    } catch (e) {
      set(String(e));
    }
  }
  return (
    <Dialog title="Sync & settings">
      <div className="stack">
        <h3>
          {demo
            ? "Temporary fixture account"
            : local
              ? "Local companion"
              : "Supabase account"}
        </h3>
        <span>{status.watcher}</span>
        {local && (
          <p>
            Use Import in Path of Building 2 to download a single character.
            Exile watches the response while the local server runs.
          </p>
        )}
        <dl>
          {Object.entries({
            "Last character download": date(
              status.lastImport ||
                sorted.find((e) => e.kind === "snapshot")?.at,
            ),
            Cloud: status.cloud,
            "Last cloud sync": date(status.synced),
            "Queued changes": status.pending,
            "Archived conflicts": status.conflicts,
          }).map(
            ([k, v]) =>
              v !== undefined && (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ),
          )}
        </dl>
        {!!conflicts?.length && (
          <p role="alert">
            Conflicting offline edits were archived. Export the account and
            reapply the desired values from conflicts.
          </p>
        )}
        <button className="primary" onClick={retry}>
          <RefreshCw />
          {local ? "Retry sync" : "Refresh account"}
        </button>
        {msg}
        <button
          className="outline"
          onClick={() =>
            download(
              "exile-private-" + Date.now() + ".json",
              JSON.stringify({ events: sorted, conflicts }, null, 2),
            )
          }
        >
          <Download /> Export private account
        </button>
        <small>
          Keep this file private. Restore with the Exile CLI. Snapshots older
          than 48 hours are marked stale.
        </small>
        {cloud && (
          <button onClick={signOut}>
            <LogOut />
            Sign out
          </button>
        )}
      </div>
    </Dialog>
  );
}
function Overlay({ m }: { m: Modal }) {
  switch (m.type) {
    case "sync":
      return <SyncDialog />;
    case "activity":
      return <ActivityDialog />;
    case "goals":
      return <GoalsDialog id={m.id!} />;
    case "simulation":
      return <Simulation />;
    case "item":
      return <ItemDialog id={m.id} />;
    case "currency":
      return <CurrencyDialog id={m.id} name={m.name} league={m.league} />;
    case "plan":
      return <PlanDialog id={m.id} draft={m.draft} />;
  }
}
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="gate">
      <div className="panel pad stack">
        <Logo />
        {children}
      </div>
    </div>
  );
}
function Login() {
  const [error, set] = useState("");
  const [busy, wait] = useState(false);
  return (
    <Frame>
      {!secure ? (
        <p>
          Sign-in requires HTTPS.{" "}
          <a href={"https://" + location.host + "/"}>Open the secure site</a>
        </p>
      ) : !cloud ? (
        <p>Private account access is not configured.</p>
      ) : (
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (busy) return;
            wait(true);
            set("");
            const d = new FormData(ev.currentTarget);
            try {
              const { error } = await cloud!.auth.signInWithPassword({
                email: String(d.get("email")),
                password: String(d.get("password")),
              });
              if (error) throw error;
            } catch {
              set("Could not sign in. Check your account and connection.");
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      )}
    </Frame>
  );
}
function App() {
  const [state, set] = useState<State>();
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [notice, notify] = useState("");
  const [modal, open] = useState<Modal | null>(null),
    [league, filter] = useState("");
  const [route, routeTo] = useState<{
    page: Page;
    id?: string;
    treeAct?: number;
  }>({
    page: "Overview",
  });
  const sequence = useRef(0),
    previous = useRef<State | undefined>(undefined);
  const data = useMemo(() => account(state?.events || []), [state?.events]);
  const refresh = useCallback(async () => {
    const ticket = ++sequence.current;
    const next = await load(previous.current);
    if (sequence.current === ticket) {
      previous.current = next;
      set(next);
    }
  }, []);
  useEffect(() => {
    if (modal) return;
    refresh().catch((e) => fail(e.message));
    const timer = window.setInterval(
      () => {
        if (!document.hidden && !modal)
          refresh().catch(() =>
            fail("Connection interrupted. Refresh to retry."),
          );
      },
      local ? 15000 : 120000,
    );
    return () => clearInterval(timer);
  }, [refresh, modal]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(""), 2800);
      return () => clearTimeout(t);
    }
  }, [notice]);
  if (!state)
    return (
      <Frame>
        {error || "Opening account…"}
        {error && (
          <>
            <button onClick={() => location.reload()}>Retry</button>
            {cloud && <button onClick={signOut}>Sign out</button>}
          </>
        )}
      </Frame>
    );
  const { page, id } = route;
  const inspectingBuild = page === "Build Lab" && !!id;
  const show = (m: Modal | null) => {
    // Page navigation with no dialog open must let the post-save refresh finish.
    if (m || modal) sequence.current++;
    fail("");
    open(m);
  };
  const go: Context["go"] = (page, id, treeAct) => {
    show(null);
    routeTo({ page, id, treeAct });
    window.scrollTo(0, 0);
  };
  const save: Context["save"] = async (kind, d, e, subject) => {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await write(kind, subject || e?.subject || "", d, e?.version || 0);
      show(null);
      notify("Changes saved");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  };
  const label = state.demo
    ? "Fixture mode"
    : state.status.cloud.startsWith("Sync paused")
      ? "Sync paused"
      : state.status.pending
        ? "Sync queued"
        : state.status.cloud === "Connected"
          ? "Cloud sync"
          : "Local sync";
  const last = state.status.lastImport || data.snapshots[0]?.at;
  const IconList = [
    Compass,
    Shield,
    Archive,
    FlaskConical,
    DraftingCompass,
    RouteMap,
  ];
  return (
    <AppContext.Provider
      value={{
        ...state,
        ...data,
        league,
        defaultLeague: league || data.leagues[0] || "Standard",
        show,
        go,
        save,
        refresh,
        busy,
        error,
      }}
    >
      <header>
        <div className="wrap bar">
          <button aria-label="Exile home" onClick={() => go("Overview")}>
            <Logo />
          </button>
          <nav>
            {pages.map((p, i) => {
              const Icon = IconList[i];
              return (
                <button
                  key={p}
                  aria-current={page === p ? "page" : undefined}
                  onClick={() => go(p)}
                >
                  <Icon />
                  {p}
                </button>
              );
            })}
          </nav>
          <div className="settings">
            <button
              aria-label="Sync status"
              onClick={() => show({ type: "sync" })}
            >
              <i
                className={
                  state.status.pending ||
                  label === "Sync paused" ||
                  /retrying|Waiting/.test(state.status.watcher)
                    ? "warn"
                    : ""
                }
              />
              {label}
            </button>
            <button
              aria-label="Settings"
              onClick={() => show({ type: "sync" })}
            >
              <Settings />
            </button>
          </div>
        </div>
      </header>
      <div
        className={
          "hero " +
          (page !== "Overview" ? "compact" : "") +
          (inspectingBuild ? " build-banner" : "")
        }
      >
        <div className="wrap">
          <div className="eyebrow">
            <span />
            Path of Exile 2
          </div>
          <h1>
            {page === "Overview"
              ? "Account Overview"
              : page === "Characters" && id
                ? "Character Inspector"
                : inspectingBuild
                  ? "Build Inspector"
                  : page === "Stash"
                    ? "Account Stash"
                    : page === "Architect"
                      ? "Exile Architect"
                      : page}
          </h1>
          {!inspectingBuild && (
            <div className="heroActions">
              {page === "Characters" && id ? null : (
                <label className="league">
                  <Flag />
                  <select
                    aria-label="League filter"
                    value={league}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">All leagues</option>
                    {data.leagues.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              <button title={date(last)} onClick={() => show({ type: "sync" })}>
                <RefreshCw />
                Last import {last ? ago(last).toLowerCase() : "unavailable"}
              </button>
            </div>
          )}
        </div>
      </div>
      <main className="wrap">
        {error && !modal && (
          <div role="alert">
            {error}{" "}
            <button
              onClick={() =>
                refresh()
                  .then(() => fail(""))
                  .catch((e) => fail(e.message))
              }
            >
              Retry
            </button>
          </div>
        )}
        {page === "Overview" ? (
          <Overview />
        ) : page === "Characters" ? (
          id ? (
            <Inspector id={id} treeAct={route.treeAct} />
          ) : (
            <Roster />
          )
        ) : page === "Stash" ? (
          <Stash key={id || "items"} initial={id} />
        ) : page === "Architect" ? (
          <Architect />
        ) : page === "Campaign" ? (
          <Campaign initial={id} />
        ) : (
          <Lab id={id} />
        )}
        <div className="end">
          <span />✧<span />
        </div>
      </main>
      {modal && <Overlay m={modal} />}
      {notice && (
        <div className="toast" role="status">
          <Check />
          {notice}
        </div>
      )}
    </AppContext.Provider>
  );
}
function Root() {
  const [owner, set] = useState(local ? "local" : "");
  useEffect(() => {
    const sub = cloud?.auth.onAuthStateChange((_, session) =>
      set(session?.user.id || ""),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  return owner ? <App key={owner} /> : <Login />;
}
createRoot(document.getElementById("root")!).render(<Root />);
