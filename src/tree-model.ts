import type { Character, Snapshot } from "./domain";

export type Point = { x: number; y: number };
export type Camera = Point & { zoom: number };
export type NodeKind =
  | "small"
  | "attribute"
  | "notable"
  | "socket"
  | "keystone"
  | "motif"
  | "ascendancy"
  | "start";
type Label = { name: string; stats?: string[] };
export type TreeNode = Point &
  Label & {
    id: number;
    kind: NodeKind;
    asc?: string;
    classes?: string[];
    requires?: string;
    variants?: Record<string, Label>;
  };
export type Atlas = {
  version: string;
  nodes: TreeNode[];
  edges: [number, number, number][];
};
export type RoutePoint = { hash?: number; point: number; name: string };
export type VisibleNode = TreeNode & {
  allocated: boolean;
  manual: boolean;
  start: boolean;
  sets: string[];
  guide?: RoutePoint;
};
export type Branch = { a: VisibleNode; b: VisibleNode; radius: number };
export type Tree = ReturnType<typeof treeFor>;
export const plain = (s: string) =>
  s.replace(/\[([^\]|]*\|)?([^\]]+)\]/g, "$2");
export type TreeSource = Pick<Snapshot, "base" | "ascendancy" | "nodes"> &
  Pick<Character, "passives">;
export function treeFor(
  atlas: Atlas,
  source: TreeSource,
  route: RoutePoint[],
  changed: number[] = [],
) {
  const p = source.passives;
  const manual = new Set(changed);
  const allocated = new Set(p.hashes);
  const sets = new Map<number, string[]>();
  for (const [set, ids] of Object.entries(p.specialisations || {})) {
    for (const id of ids) {
      allocated.add(id);
      sets.set(id, [...(sets.get(id) ?? []), set]);
    }
  }
  const guide = new Map(
    route.flatMap((r) => (r.hash == null ? [] : [[r.hash, r] as const])),
  );
  const byId = new Map<number, VisibleNode>();
  for (const n of atlas.nodes) {
    if (n.requires && n.requires !== source.ascendancy && !allocated.has(n.id))
      continue;
    const variation = n.variants?.[source.base];
    const override = p.skill_overrides?.[n.id];
    const start =
      n.classes?.includes(source.base) ||
      (n.kind === "ascendancy" && n.asc === source.ascendancy);
    byId.set(n.id, {
      ...n,
      start: !!start,
      allocated: allocated.has(n.id),
      manual: manual.has(n.id),
      name: override?.name || variation?.name || source.nodes[n.id] || n.name,
      stats: (override?.stats || variation?.stats || n.stats || []).map(plain),
      guide: guide.get(n.id),
      sets: sets.get(n.id) ?? [],
    });
  }
  const nodes = [...byId.values()];
  const branches: Branch[] = [];
  for (const [from, to, radius] of atlas.edges) {
    const a = byId.get(from),
      b = byId.get(to);
    if (a && b) branches.push({ a, b, radius });
  }
  const missing = [...allocated].filter((id) => !byId.has(id));
  const owned = nodes.filter((n) => n.allocated);
  const path = nodes.filter((n) => !n.asc && (n.allocated || n.start));
  const asc = nodes.filter((n) => n.asc && n.asc === source.ascendancy);
  const planned = nodes
    .filter((n) => n.guide)
    .sort((a, b) => a.guide!.point - b.guide!.point);
  // A partial annotation must not skip an earlier unknown step.
  const firstMissing = route.find(
    (p) => p.hash == null || !allocated.has(p.hash),
  );
  const next =
    firstMissing?.hash == null ? undefined : byId.get(firstMissing.hash);
  const matched = route.filter(
    (p) => p.hash != null && allocated.has(p.hash),
  ).length;
  return {
    nodes,
    byId,
    branches,
    owned,
    path,
    asc,
    missing,
    planned,
    next,
    matched,
    total: route.length,
  };
}
export function matches(nodes: VisibleNode[], query: string) {
  const s = query.trim().replace(/^#/, "").toLowerCase();
  if (!s) return [];
  return nodes
    .filter(
      (n) =>
        n.kind !== "motif" &&
        (String(n.id) === s ||
          n.name.toLowerCase().includes(s) ||
          n.stats?.some((t) => t.toLowerCase().includes(s))),
    )
    .sort(
      (a, b) =>
        Number(b.allocated) - Number(a.allocated) ||
        Number(!!b.guide) - Number(!!a.guide) ||
        a.name.localeCompare(b.name),
    );
}
export const clamp = (z: number, min: number, max: number) =>
  Math.min(max, Math.max(min, z));
export function fit(points: Point[], width: number, height: number): Camera {
  if (!points.length) return { x: 0, y: 0, zoom: 0.024 };
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x1 = Math.min(...xs),
    x2 = Math.max(...xs),
    y1 = Math.min(...ys),
    y2 = Math.max(...ys);
  const zoom = Math.min(
    (width - 74) / (x2 - x1 + 360),
    (height - 102) / (y2 - y1 + 360),
  );
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2, zoom: clamp(zoom, 0.004, 0.34) };
}
// The pointer's world coordinates stay fixed when the scale changes.
export function zoomAt(view: Camera, anchor: Point, ratio: number): Camera {
  const zoom = clamp(view.zoom * ratio, 0.004, 0.95);
  const delta = 1 / view.zoom - 1 / zoom;
  return { x: view.x + anchor.x * delta, y: view.y + anchor.y * delta, zoom };
}
export function nodeSize(n: VisibleNode, z: number) {
  const r = clamp(z * 39, 1.35, 19);
  return (
    r *
    {
      small: 1,
      attribute: 1,
      notable: 1.52,
      socket: 1.56,
      keystone: 2.05,
      motif: 1.85,
      start: 2.35,
      ascendancy: 2.25,
    }[n.kind]
  );
}
export function hit(tree: Tree, view: Camera, offset: Point, touch = false) {
  const x = view.x + offset.x / view.zoom,
    y = view.y + offset.y / view.zoom;
  let best = Infinity,
    hit: VisibleNode | undefined;
  for (const n of tree.nodes) {
    if (n.kind === "motif") continue;
    const dist = Math.hypot(n.x - x, n.y - y) * view.zoom;
    if (
      dist < Math.max(touch ? 16 : 7, nodeSize(n, view.zoom) + 2) &&
      dist < best
    ) {
      best = dist;
      hit = n;
    }
  }
  return hit;
}
