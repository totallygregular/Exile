import type { Gear } from "./domain";

// Only the static image references in a native character import can load here.
export function artwork(icon?: string) {
  if (
    !icon ||
    !/^https:\/\/web\.poecdn\.com\/(?:gen\/image|image)\/[a-zA-Z0-9_./%+-]+\.png$/i.test(
      icon,
    ) ||
    /(?:\/BlankGem\.png$|\/\.\.?\/|%2[ef]|%5c)/i.test(icon)
  )
    return;
  return icon;
}
export function sockets(item: Gear) {
  // Equipment may also include a granted skill in socketedItems with no socket.
  const socketed = (item.socketedItems ?? []).filter(
    (i) => !(i.frameType === 4 && i.socket == null && i.gemSkill),
  );
  const declared = Math.max(
    item.sockets?.length ?? 0,
    item.gemSockets?.length ?? 0,
  );
  const inferred = socketed.reduce(
    (n, g) =>
      g.socket != null &&
      Number.isInteger(g.socket) &&
      g.socket >= 0 &&
      g.socket < 6
        ? Math.max(n, g.socket + 1)
        : n,
    0,
  );
  const n = Math.max(declared || inferred, socketed.length);
  const slots = Array<Gear | undefined>(n).fill(undefined);
  const rest: Gear[] = [];
  for (const gem of socketed) {
    const i = gem.socket;
    if (i != null && Number.isInteger(i) && i >= 0 && i < n && !slots[i])
      slots[i] = gem;
    else rest.push(gem);
  }
  return slots.map((i) => i ?? rest.shift());
}
export const bodySlots = [
  "Weapon",
  "Helm",
  "Offhand",
  "BodyArmour",
  "Amulet",
  "Ring",
  "Ring2",
  "Gloves",
  "Belt",
  "Boots",
];
export function layout(equipment: Gear[], jewels: Gear[]) {
  const body = new Map<string, Gear>(),
    flasks = new Map<number, Gear>(),
    extra: Gear[] = [];
  for (const g of equipment) {
    const key = g.inventoryId ?? "",
      i = g.x ?? 0;
    if (bodySlots.includes(key) && !body.has(key)) body.set(key, g);
    else if (
      key === "Flask" &&
      Number.isInteger(i) &&
      i >= 0 &&
      i <= 4 &&
      !flasks.has(i)
    )
      flasks.set(i, g);
    else extra.push(g);
  }
  return { body, flasks, extra: [...extra, ...jewels] };
}
