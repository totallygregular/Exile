import {
  clamp,
  nodeSize,
  type Camera,
  type Tree,
  type VisibleNode,
} from "./tree-model";

const gold = "#f2ba61",
  mint = "#60e7cf",
  ivory = "#fff1ba",
  blue = "#88c6ff";
const glyphs = [
  "M0 -8 L7 0 0 8 -7 0 Z M0 -4V4",
  "M-1 -8 Q8 -2 5 5 Q0 10 -5 5 Q-8 2 -4 -4 L-2 1 Z",
  "M-7 0H7 M-4 -6L4 6 M4 -6L-4 6 M-3 -5H3L6 0 3 5H-3L-6 0Z",
  "M2 -8L-6 1H0L-2 8 6 -1H0Z",
  "M0 -7L6 -5V0Q6 5 0 8Q-6 5 -6 0V-5Z M0 -4V4",
  "M-7 0Q0 -8 7 0Q0 8 -7 0 M-2 0 A2 2 0 1 0 2 0A2 2 0 1 0 -2 0",
  "M-6 6 L6 -6 M2 -6H6V-2 M-6 -6L6 6 M-6 -2V-6H-2",
  "M0 -7Q10 4 3 7Q0 9 -3 7Q-10 4 0 -7 M-3 2 Q-3 5 0 5",
  "M-7 6 L-1 -6 3 1 M-1 6 L5 -6 7 6",
  "M0 -8L2 -2 8 0 2 2 0 8 -2 2 -8 0 -2 -2Z",
];
let symbols: Path2D[] = [];
function affinity(name: string): [number, string] {
  if (/fire|burn|flame|ignit|heat|strength/i.test(name)) return [1, "#ec815e"];
  if (/cold|chill|frost|freez|ice/i.test(name)) return [2, "#84d4f4"];
  if (/lightning|shock|thunder|electri/i.test(name)) return [3, "#f5d384"];
  if (/armour|block|shield|resist|defen|protect/i.test(name))
    return [4, "#99bdfa"];
  if (/critical|accuracy|vision|sight/i.test(name)) return [5, "#dcad6b"];
  if (/attack|sword|weapon|melee|strike|physical|damage/i.test(name))
    return [6, "#ce8d6c"];
  if (/blood|life|bleed|leech/i.test(name)) return [7, "#e07269"];
  if (/mana|intellig|spell|arcane|cast|magic/i.test(name))
    return [7, "#84aeef"];
  if (/dexterity|poison|bow|evasion|speed|recover|projectile/i.test(name))
    return [8, "#83cd9c"];
  if (/chaos|minion|curse|duration/i.test(name)) return [9, "#b398db"];
  return [0, "#ceb887"];
}

export function draw(
  canvas: HTMLCanvasElement,
  tree: Tree,
  view: Camera,
  selection: number | undefined,
  query: Set<number>,
  guide: boolean,
) {
  const c = canvas.getContext("2d");
  if (!c) return;
  if (!symbols.length) symbols = glyphs.map((s) => new Path2D(s));
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    z = view.zoom;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (
    canvas.width !== Math.round(w * ratio) ||
    canvas.height !== Math.round(h * ratio)
  ) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, w, h);
  const ox = w / 2 - view.x * z,
    oy = h / 2 - view.y * z;
  const arc = (x: number, y: number, r: number) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
  };
  // Fine concentric rings and spokes give the pale connectors a stable frame of reference.
  c.strokeStyle = "#c7974f15";
  c.lineWidth = 1;
  for (const r of [1430, 1490, 2440, 4200, 6550, 9300, 9900, 10000]) {
    arc(ox, oy, r * z);
    c.stroke();
  }
  c.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    c.moveTo(ox + Math.cos(a) * 1430 * z, oy + Math.sin(a) * 1430 * z);
    c.lineTo(ox + Math.cos(a) * 10000 * z, oy + Math.sin(a) * 10000 * z);
  }
  c.stroke();
  const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
  const active = (n: VisibleNode) => n.allocated || n.start;
  for (const { a, b, radius } of tree.branches) {
    const x = a.x * z + ox,
      y = a.y * z + oy,
      u = b.x * z + ox,
      v = b.y * z + oy;
    if (
      Math.max(x, u) < -100 ||
      Math.min(x, u) > w + 100 ||
      Math.max(y, v) < -100 ||
      Math.min(y, v) > h + 100
    )
      continue;
    const lit = active(a) && active(b);
    const planned = guide && (a.guide || a.start) && (b.guide || b.start);
    const path =
      paths[lit ? (a.sets.length || b.sets.length ? 3 : 1) : planned ? 2 : 0];
    path.moveTo(x, y);
    const r = Math.abs(radius) * z,
      dx = u - x,
      dy = v - y,
      d = Math.hypot(dx, dy);
    if (r && d < 2 * r && d > 0) {
      const f = (Math.sign(radius) * Math.sqrt(r * r - (d * d) / 4)) / d;
      const cx = (x + u) / 2 + f * dy,
        cy = (y + v) / 2 - f * dx;
      path.arc(
        cx,
        cy,
        r,
        Math.atan2(y - cy, x - cx),
        Math.atan2(v - cy, u - cx),
        radius > 0,
      );
    } else path.lineTo(u, v);
  }
  const thickness = clamp(z * 16, 1.4, 5);
  c.lineJoin = "round";
  c.lineWidth = clamp(z * 10, 0.8, 3);
  c.strokeStyle = z < 0.04 ? "#59473594" : "#61523fbc";
  c.stroke(paths[0]);
  for (const i of [2, 3, 1]) {
    const col = i === 2 ? mint : i === 3 ? blue : gold;
    c.lineWidth = thickness * 3;
    c.strokeStyle = col + "24";
    c.stroke(paths[i]);
    c.lineWidth = thickness;
    c.strokeStyle = col;
    c.setLineDash(i === 2 ? [4, 3] : []);
    c.stroke(paths[i]);
    c.setLineDash([]);
  }
  const labels: {
    text: string;
    x: number;
    y: number;
    col: string;
    priority: number;
  }[] = [];
  for (const n of tree.nodes) {
    const x = n.x * z + ox,
      y = n.y * z + oy;
    if (x < -60 || x > w + 60 || y < -60 || y > h + 60) continue;
    const r = nodeSize(n, z);
    const inGuide = guide && !!n.guide && !n.allocated;
    const selected = selection === n.id,
      found = query.has(n.id);
    const lit = active(n),
      major = n.kind === "notable" || n.kind === "keystone",
      start = n.kind === "start" || n.kind === "ascendancy";
    const col = lit
      ? n.sets.length
        ? blue
        : gold
      : inGuide
        ? mint
        : major || start
          ? "#977245"
          : "#665844";
    if (
      z < 0.034 &&
      !(lit || selected || found || inGuide || start || n.manual)
    ) {
      if (n.kind !== "motif") {
        arc(x, y, major || n.kind === "socket" ? 1.8 : 1);
        c.fillStyle = col;
        c.fill();
      }
      continue;
    }
    const [glyph, tone] = affinity(n.name);
    if (n.kind === "motif") {
      if (r >= 5) {
        c.save();
        c.translate(x, y);
        c.scale(r / 6, r / 6);
        c.strokeStyle = tone + "46";
        c.lineWidth = 0.85;
        c.stroke(symbols[glyph]);
        c.restore();
      }
      continue;
    }
    if (lit || found || selected) {
      arc(x, y, r + 3);
      c.fillStyle = selected || found ? "#fffbc34d" : col + "30";
      c.fill();
    }
    if (major || start || n.kind === "socket") {
      arc(x, y, r + 1.7);
      c.lineWidth = start ? 1.6 : 0.85;
      c.strokeStyle = lit ? ivory : col + "ba";
      c.stroke();
    }
    arc(x, y, r);
    c.fillStyle = lit ? "#50351a" : inGuide ? "#10322e" : "#11151a";
    c.fill();
    c.lineWidth = clamp(r * 0.16, lit ? 1.4 : 0.85, 3);
    c.strokeStyle = col;
    c.stroke();
    if (r > 5 || lit) {
      const inner = r * 0.72;
      arc(x, y, inner);
      c.fillStyle = lit && r < 6 ? ivory : lit ? tone + "aa" : tone + "2e";
      c.fill();
      if (r >= 5.5) {
        c.save();
        c.translate(x, y);
        c.scale(inner / 9, inner / 9);
        c.strokeStyle = lit ? ivory : inGuide ? mint : tone;
        c.lineWidth = lit ? 2.15 : 1.7;
        c.stroke(symbols[n.kind === "socket" ? 0 : start ? 9 : glyph]);
        c.restore();
      }
    }
    if (n.manual) {
      arc(x, y, r + 2.7);
      c.strokeStyle = n.allocated ? "#faf0b9" : "#f99785";
      c.lineWidth = 1.65;
      c.stroke();
      if (!n.allocated) {
        c.beginPath();
        c.moveTo(x - r * 0.65, y + r * 0.65);
        c.lineTo(x + r * 0.65, y - r * 0.65);
        c.stroke();
      }
    }
    if (found || selected || (guide && n.id === tree.next?.id)) {
      arc(x, y, r + 5);
      c.strokeStyle = selected ? "#fff9dc" : found ? "#ffad76" : mint;
      c.lineWidth = 2;
      c.stroke();
    }
    if (
      (start && z > 0.033) ||
      (major && lit && z > 0.068) ||
      (major && z > 0.215) ||
      selected ||
      (guide && n.id === tree.next?.id)
    ) {
      const next = guide && n.id === tree.next?.id;
      labels.push({
        text: next ? "Next · " + (n.guide?.name || n.name) : n.name,
        x,
        y: next && y > r + 30 ? y - r - 16 : y + r + 15,
        col: next ? mint : lit ? ivory : "#dbc9ab",
        priority: selected ? 4 : next ? 3 : start ? 2 : lit ? 1 : 0,
      });
    }
  }
  c.font = "550 13px 'Source Sans 3 Variable',sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  const drawn: { x: number; y: number; width: number }[] = [];
  for (const item of labels.sort((a, b) => b.priority - a.priority)) {
    const width = Math.min(w - 8, c.measureText(item.text).width + 12);
    const x = clamp(item.x, width / 2 + 3, w - width / 2 - 3),
      y = item.y;
    if (
      y < 10 ||
      y > h - 9 ||
      drawn.some(
        (d) =>
          Math.abs(d.y - y) < 21 &&
          Math.abs(d.x - x) < (d.width + width) / 2 + 3,
      )
    )
      continue;
    c.fillStyle = "#080a0dde";
    c.fillRect(x - width / 2, y - 9, width, 18);
    c.fillStyle = item.col;
    c.fillText(item.text, x, y, width - 6);
    drawn.push({ x, y, width });
  }
}
