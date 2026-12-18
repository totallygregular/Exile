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
} from "lucide-react";
import { character, type Snap } from "./domain";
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
export function PassiveMap({
  snap,
  fallback,
}: {
  snap: Snap;
  fallback: ReactNode;
}) {
  const c = character(snap);
  const supported = /^1\.0(?:\.|$)/.test(c.metadata?.version ?? "");
  const { plans } = useApp();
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
      snap,
      plan && guide ? guideAt(plan, guide, c).passives : [],
    );
  }, [atlas, supported, snap, plan, c]);
  if (supported && atlas === undefined)
    return (
      <div className="pad" role="status">
        Loading passive tree…
      </div>
    );
  if (!tree?.owned.length)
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
  return <MapPane tree={tree} />;
}

const origin = { x: 0, y: 0 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
function MapPane({ tree }: { tree: Tree }) {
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
  const [pinned, pin] = useState<number>();
  const [hover, preview] = useState<number>();
  const node = tree.byId.get(hover ?? pinned ?? -1);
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
    if (tap.current && e.type === "pointerup") {
      const n = hit(
        visible,
        view,
        offset(e, e.currentTarget),
        e.pointerType !== "mouse",
      );
      pin(n?.id);
    }
    tap.current = null;
  }
  const sets = tree.owned.some((n) => n.sets.length);
  const next = tree.next;
  return (
    <div className="map-layout" ref={frame}>
      <div className="map-top">
        <div className="passive-controls">
          <button onClick={() => focus(path)}>Your path</button>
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
          {next && (
            <button
              className="map-next"
              onClick={() => {
                showGuide(true);
                focus([next], next);
              }}
            >
              Next point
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
      <div className="map-surface">
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label="Passive tree. Drag or use arrow keys to pan. Use plus and minus to zoom. Search above to inspect nodes."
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
            else if (e.key === "-") zoom(1 / 1.35);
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
          <span>Allocated</span>
          {sets && <span>Weapon set</span>}
          {guide && <span className="map-next">Guide</span>}
        </div>
      </div>
      <div className="map-foot">
        <div className="map-detail" aria-live="polite">
          {node ? (
            <>
              <strong>{node.name}</strong>{" "}
              <small>
                #{node.id} ·{" "}
                {node.sets.length
                  ? "Set " + node.sets.join(" / ")
                  : node.allocated
                    ? "Allocated"
                    : node.start
                      ? "Start"
                      : "Unallocated"}
                {guide && node.guide
                  ? " · Guide point " + node.guide.point
                  : ""}
              </small>
              {node.stats?.map((s, i) => (
                <div key={i}>{s}</div>
              ))}
            </>
          ) : (
            <>
              <strong>Inspect a passive</strong>
              <div>
                Hover or tap a node · Drag to pan · Scroll or pinch to zoom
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
        </div>
      </div>
    </div>
  );
}
