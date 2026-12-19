import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from "react";
import {
  Minus,
  Plus,
  Expand,
  Shrink,
  Search,
  ChevronRight,
  ChevronLeft,
  Undo2,
  RotateCcw,
  MousePointer2,
  PlusCircle,
  Route,
} from "lucide-react";
import { character } from "./domain";
import { canToggle } from "./passive-progress";
import type { Tracker } from "./use-passive-tracker";
import { useApp } from "./ui";
import { guideAt, readGuide } from "./levelling";
import {
  fit,
  hit,
  matches,
  treeFor,
  zoomAt,
  type Tree,
  type Atlas,
  type Point,
  type VisibleNode,
} from "./tree-model";
import { draw } from "./tree-drawing";
import { ActGuide } from "./act-guide";
import { resumeAct } from "./campaign";
import "./passive-map.css";

let cached: Atlas | undefined;
async function loadTree() {
  if (cached) return cached;
  const response = await fetch("/passives-1_0.json");
  if (!response.ok) throw Error();
  const data: Atlas = await response.json();
  if (
    data.version !== "1_0" ||
    !Array.isArray(data.nodes) ||
    !Array.isArray(data.edges)
  )
    throw Error();
  return (cached = data);
}
export function useAtlas(supported: boolean) {
  const [atlas, setAtlas] = useState<Atlas | null | undefined>(cached);
  useEffect(() => {
    if (!supported || atlas) return;
    let live = true;
    loadTree()
      .then((a) => {
        if (live) setAtlas(a);
      })
      .catch(() => {
        if (live) setAtlas(null);
      });
    return () => {
      live = false;
    };
  }, [supported, atlas]);
  return atlas;
}
export function PassiveMap({
  tracker,
  fallback,
  initialAct,
}: {
  tracker: Tracker;
  fallback: ReactNode;
  initialAct?: number;
}) {
  const { projected: snap, changes } = tracker;
  const c = character(snap);
  const supported = /^1\.0(?:\.|$)/.test(c.metadata?.version ?? "");
  const { plans } = useApp();
  const atlas = useAtlas(supported);
  const plan = plans.find(
    ({ data: p }) =>
      p.character === c.name &&
      p.league === c.league &&
      p.stage === "Active" &&
      p.filename.toLowerCase().endsWith(".build"),
  )?.data;
  const tree = useMemo(() => {
    if (!atlas || !supported) return;
    const guide = plan && readGuide(plan);
    return treeFor(
      atlas,
      { ...snap.data, passives: c.passives },
      plan && guide ? guideAt(plan, guide, c).passives : [],
      changes,
    );
  }, [atlas, supported, snap, plan, c, changes]);
  if (supported && atlas === undefined)
    return (
      <div className="pad" role="status">
        Loading passive tree…
      </div>
    );
  if (
    !tree ||
    (!tree.owned.length &&
      !changes.length &&
      (!tree.path.length || tree.missing.length))
  )
    return (
      <>
        <small className="map-note">
          {!supported
            ? "This import has no matching tree version."
            : !atlas
              ? "Tree data unavailable."
              : "No passive IDs could be mapped."}{" "}
          Showing the imported list.
        </small>
        {fallback}
      </>
    );
  return <MapPane tree={tree} tracker={tracker} initialAct={initialAct} />;
}

const origin = { x: 0, y: 0 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
export function MapPane({
  tree,
  tracker,
  initialAct,
  buildRoute,
}: {
  tree: Tree;
  tracker?: Tracker;
  initialAct?: number;
  buildRoute?: { hash?: number; name?: string; hint?: string }[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [expanded, expand] = useState(false);
  const [ascOnly, isolate] = useState(false);
  const visible = useMemo(() => {
    if (!ascOnly) return tree;
    const asc = tree.asc[0]?.asc;
    return {
      ...tree,
      nodes: tree.asc,
      branches: tree.branches.filter(
        ({ a, b }) => a.asc === asc && b.asc === asc,
      ),
    };
  }, [tree, ascOnly]);
  const [guide, showGuide] = useState(!!tree.planned.length);
  const [campaign, showCampaign] = useState(
    !!initialAct || !!tree.planned.length,
  );
  const [act, selectAct] = useState(
    () => initialAct ?? resumeAct(new Set(tracker?.campaign)),
  );
  useLayoutEffect(() => {
    if (initialAct) frame.current?.scrollIntoView({ block: "start" });
  }, [initialAct]);
  const [tracking, track] = useState(true);
  const editable = tracker?.latest && tracking;
  const follow = useRef<number | "restore" | null>(null);
  const [pinned, pin] = useState<number>();
  const [hover, preview] = useState<number>();
  const node = tree.byId.get(hover ?? pinned ?? -1);
  const step = node && buildRoute?.find((v) => v.hash === node.id);
  const [query, search] = useState("");
  const results = useMemo(() => matches(tree.nodes, query), [tree, query]);
  const highlights = useMemo(
    () => new Set(results.map((r) => r.id)),
    [results],
  );
  const which = results.findIndex((n) => n.id === pinned);
  const [size, resize] = useState({ w: 0, h: 0 });
  const [view, move] = useState(() => fit([], 0, 0));
  const path = tree.path.length ? tree.path : tree.owned;
  const auto = useRef<Point[] | null>(path);
  const pointers = useRef(new Map<number, Point>()).current;
  const tap = useRef<Point | null>(null);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      resize({ w, h });
      if (auto.current) move(fit(auto.current, w, h));
    });
    observer.observe(el);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      auto.current = null;
      const p = offset(e, el);
      move((v) => zoomAt(v, p, Math.exp(-Math.sign(e.deltaY) * 0.16)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    function fullscreen() {
      expand(document.fullscreenElement === frame.current);
    }
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  }, []);
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() =>
      draw(canvas.current!, visible, view, node?.id, highlights, guide),
    );
    return () => cancelAnimationFrame(id);
  }, [visible, size, view, node, highlights, guide]);
  function offset(
    e: { clientX: number; clientY: number },
    el: HTMLCanvasElement,
  ) {
    const r = el.getBoundingClientRect();
    return {
      x: e.clientX - r.left - r.width / 2,
      y: e.clientY - r.top - r.height / 2,
    };
  }
  function focus(points: Point[], n?: VisibleNode) {
    isolate(points === tree.asc);
    auto.current = points;
    move(fit(points, size.w, size.h));
    pin(n?.id);
    preview(undefined);
  }
  const next = tree.next;
  const permitted = (n: VisibleNode) =>
    canToggle(n, tracker?.projected.data.ascendancy);
  function toggle(n: VisibleNode, advance = guide) {
    if (!tracker?.latest || !permitted(n)) return;
    follow.current = advance && n.id === next?.id ? n.id : null;
    pin(n.id);
    preview(undefined);
    void tracker.toggle(n.id);
  }
  // Follow the guide only when taking the marked node. Exploring, removing
  // points or allocating out of order must leave the player's camera alone.
  useLayoutEffect(() => {
    const previous = follow.current;
    if (
      previous == null ||
      (previous !== "restore" && !tree.byId.get(previous)?.allocated)
    )
      return;
    follow.current = null;
    if (!next) return;
    auto.current = null;
    isolate(false);
    preview(undefined);
    pin(next.id);
    move((v) => ({ x: next.x, y: next.y, zoom: Math.max(0.14, v.zoom) }));
  }, [tree, next]);
  function jump(direction: number) {
    if (!results.length) return;
    const i =
      which < 0
        ? direction > 0
          ? 0
          : results.length - 1
        : (which + direction + results.length) % results.length;
    focus([results[i]], results[i]);
  }
  function zoom(ratio: number) {
    auto.current = null;
    move((v) => zoomAt(v, origin, ratio));
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = offset(e, e.currentTarget);
    pointers.set(e.pointerId, p);
    tap.current = pointers.size === 1 ? p : null;
    preview(undefined);
  }
  function drag(e: PointerEvent<HTMLCanvasElement>) {
    const p = offset(e, e.currentTarget),
      old = pointers.get(e.pointerId);
    if (!old) {
      if (!pointers.size && e.pointerType === "mouse")
        preview(hit(visible, view, p)?.id);
      return;
    }
    pointers.set(e.pointerId, p);
    if (tap.current && distance(p, tap.current) < 4) return;
    const other = Array.from(pointers).find(([id]) => id !== e.pointerId)?.[1];
    const a = other ? midpoint(old, other) : (tap.current ?? old);
    const b = other ? midpoint(p, other) : p;
    const ratio = other
      ? Math.max(1, distance(p, other)) / Math.max(1, distance(old, other))
      : 1;
    tap.current = null;
    auto.current = null;
    move((v) => {
      const z = zoomAt(v, a, ratio);
      return {
        x: z.x - (b.x - a.x) / z.zoom,
        y: z.y - (b.y - a.y) / z.zoom,
        zoom: z.zoom,
      };
    });
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.delete(e.pointerId)) return;
    if (
      tap.current &&
      e.type === "pointerup" &&
      distance(tap.current, offset(e, e.currentTarget)) < 4
    ) {
      const n = hit(
        visible,
        view,
        offset(e, e.currentTarget),
        e.pointerType !== "mouse",
      );
      pin(n?.id);
      if (n && editable) toggle(n);
    }
    tap.current = null;
  }
  const sets = tree.owned.some((n) => n.sets.length);
  return (
    <div className="map-layout" ref={frame}>
      <div className="map-top">
        <div className="passive-controls">
          <button onClick={() => focus(path)}>
            {tracker ? "Your path" : "Build path"}
          </button>
          <button onClick={() => focus(tree.nodes)}>Full tree</button>
          {!!tree.asc.length && (
            <button
              aria-pressed={ascOnly}
              onClick={() => focus(ascOnly ? path : tree.asc)}
            >
              Ascendancy
            </button>
          )}
          {!!tree.planned.length && (
            <button aria-pressed={guide} onClick={() => showGuide(!guide)}>
              Guide
            </button>
          )}
          {tracker?.latest && (
            <button
              aria-pressed={campaign}
              onClick={() => showCampaign(!campaign)}
            >
              <Route />
              Act guide
            </button>
          )}
          {tracker?.latest && (
            <button
              aria-pressed={tracking}
              title={
                tracking ? "Switch to inspect only" : "Enable click to allocate"
              }
              onClick={() => track(!tracking)}
            >
              <MousePointer2 />
              {tracking ? "Track clicks" : "Inspect only"}
            </button>
          )}
        </div>
        <div className="map-search">
          <Search />
          <input
            type="search"
            aria-label="Find passive by name, stat or ID"
            placeholder="Name, stat or ID"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              pin(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") jump(e.shiftKey ? -1 : 1);
            }}
          />
          {query.trim() && (
            <small role="status">
              {which >= 0 ? which + 1 + "/" : ""}
              {results.length}
            </small>
          )}
          {!!results.length && (
            <>
              <button aria-label="Previous match" onClick={() => jump(-1)}>
                <ChevronLeft />
              </button>
              <button aria-label="Next match" onClick={() => jump(1)}>
                <ChevronRight />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="map-tracking">
        <div className="map-route" aria-live="polite">
          {buildRoute && (
            <select
              aria-label="Jump to guide point"
              value={
                pinned != null && tree.byId.get(pinned)?.allocated ? pinned : ""
              }
              onChange={(e) => {
                const target = tree.byId.get(Number(e.target.value));
                if (target) focus([target], target);
              }}
            >
              <option value="" disabled>
                Jump to guide point
              </option>
              {buildRoute.map(({ hash, name }, i) => {
                const target = hash == null ? undefined : tree.byId.get(hash);
                return (
                  <option
                    key={i}
                    disabled={!target}
                    value={hash ?? "unknown-" + i}
                  >
                    {i + 1}.{" "}
                    {name && name !== String(hash)
                      ? name
                      : target?.name || name}
                  </option>
                );
              })}
            </select>
          )}
          {tree.total > 0 && (
            <strong>
              {tree.matched} / {tree.total}
            </strong>
          )}
          {next ? (
            <button
              className="map-next"
              aria-label="Next point"
              title="Centre the tree on this point"
              onClick={() => {
                showGuide(true);
                focus([next], next);
              }}
            >
              Next · {next.guide?.point}. {next.guide?.name || next.name}
            </button>
          ) : tree.total > 0 ? (
            <span>
              {tree.matched === tree.total
                ? "Guide complete"
                : "Next point has no map ID"}
            </span>
          ) : null}
          {next && permitted(next) && editable && (
            <button
              className="allocate-next"
              onClick={() => {
                showGuide(true);
                toggle(next, true);
              }}
            >
              <PlusCircle />
              Allocate next
            </button>
          )}
        </div>
        {tracker?.latest ? (
          <div className="map-actions">
            <small role="status">
              {tracker.saving
                ? "Saving…"
                : tracker.changes.length
                  ? tracker.changes.length +
                    " manual " +
                    (tracker.changes.length === 1 ? "change" : "changes")
                  : "As imported"}
            </small>
            <button
              disabled={!tracker.undo}
              onClick={() => {
                if (guide) follow.current = "restore";
                void tracker.undo?.();
              }}
            >
              <Undo2 />
              Undo
            </button>
            <button
              disabled={!tracker.changes.length}
              onClick={() => {
                if (guide) follow.current = "restore";
                void tracker.reset();
              }}
            >
              <RotateCcw />
              Reset to import
            </button>
          </div>
        ) : (
          <small>
            {tracker ? "Historical import" : "Build plan"} · View only
          </small>
        )}
      </div>
      {tracker?.error && (
        <div className="map-warning" role="alert">
          {tracker.error}
        </div>
      )}
      <div className="map-workspace">
        <div className="map-surface">
          <canvas
            ref={canvas}
            tabIndex={0}
            aria-label={
              "Passive tree. Drag or use arrow keys to pan. Use plus and minus to zoom. " +
              (editable
                ? "Click a node or press Enter on a selected node to toggle it."
                : "Select a node to inspect it.")
            }
            style={{
              cursor:
                node && hover != null && editable && permitted(node)
                  ? "pointer"
                  : undefined,
            }}
            onPointerDown={start}
            onPointerMove={drag}
            onPointerUp={finish}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
            onPointerLeave={() => preview(undefined)}
            onKeyDown={(e) => {
              const delta: Record<string, Point> = {
                ArrowLeft: { x: -70, y: 0 },
                ArrowRight: { x: 70, y: 0 },
                ArrowUp: { x: 0, y: -70 },
                ArrowDown: { x: 0, y: 70 },
              };
              const d = delta[e.key];
              if (d) {
                auto.current = null;
                move((v) => ({
                  ...v,
                  x: v.x + d.x / v.zoom,
                  y: v.y + d.y / v.zoom,
                }));
              } else if (e.key === "+" || e.key === "=") zoom(1.35);
              else if (
                e.key === "Enter" &&
                !e.repeat &&
                editable &&
                pinned != null
              ) {
                const target = tree.byId.get(pinned);
                if (target) toggle(target);
              } else if (e.key === "-") zoom(1 / 1.35);
              else if (e.key === "Home") focus(path);
              else return;
              e.preventDefault();
            }}
          />
          <div className="map-zoom">
            <button aria-label="Zoom in" onClick={() => zoom(1.35)}>
              <Plus />
            </button>
            <button aria-label="Zoom out" onClick={() => zoom(1 / 1.35)}>
              <Minus />
            </button>
            {document.fullscreenEnabled && (
              <button
                aria-label={expanded ? "Exit full screen" : "Full screen"}
                onClick={() => {
                  void (
                    expanded
                      ? document.exitFullscreen()
                      : frame.current!.requestFullscreen()
                  ).catch(() => {});
                }}
              >
                {expanded ? <Shrink /> : <Expand />}
              </button>
            )}
          </div>
          <div className="map-legend">
            <span>{tracker ? "Allocated" : "Planned"}</span>
            {sets && <span>Weapon set</span>}
            {guide && <span className="map-next">Guide</span>}
          </div>
        </div>
        {tracker?.latest && campaign && (
          <ActGuide tracker={tracker} act={act} selectAct={selectAct} />
        )}
      </div>
      <div className="map-foot">
        <div className="map-detail" aria-live="polite">
          {node ? (
            <>
              <strong>{node.name}</strong>{" "}
              <small>
                #{node.id} ·{" "}
                {node.kind === "start" || node.kind === "ascendancy"
                  ? "Start"
                  : node.sets.length
                    ? "Set " + node.sets.join(" / ")
                    : node.allocated
                      ? tracker
                        ? "Allocated"
                        : "Planned"
                      : tracker
                        ? "Unallocated"
                        : "Outside build"}
                {node.manual ? " · Manual" : ""}
                {guide && node.guide
                  ? " · Guide point " + node.guide.point
                  : ""}
              </small>
              {node.stats?.map((s, i) => (
                <div key={i}>{s}</div>
              ))}
              {step && buildRoute && (
                <div className="map-next">
                  Guide point {buildRoute.indexOf(step) + 1}
                  {step.name &&
                    step.name !== String(step.hash) &&
                    step.name !== node.name &&
                    " · " + step.name}
                  {step.hint && " · " + step.hint}
                </div>
              )}
              {guide && node.guide && node.guide.name !== node.name && (
                <div className="map-next">Guide choice · {node.guide.name}</div>
              )}
            </>
          ) : (
            <>
              <strong>Inspect a passive</strong>
              <div>
                {editable
                  ? "Click or tap to allocate or remove"
                  : "Hover or tap a node"}{" "}
                · Drag to pan · Scroll or pinch to zoom
              </div>
            </>
          )}
        </div>
        <div className="map-status">
          {tree.owned.length} / {tree.owned.length + tree.missing.length} IDs
          mapped
          <small>
            {tree.missing.length
              ? tree.missing.length + " unmatched in List"
              : "All IDs matched"}{" "}
            · Tree 1.0
          </small>
          {tracker?.latest && (
            <small>Manual changes last until the next import.</small>
          )}
        </div>
      </div>
    </div>
  );
}
