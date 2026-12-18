import { character, type Character, type Entry, type Snap } from "./domain";
import type { VisibleNode } from "./tree-model";
const empty: number[] = [];

export function changesFor(snap: Snap, note?: Entry<"note">) {
  const track = note?.data.passiveTracker;
  return note?.subject === character(snap).id && track?.snapshot === snap.id
    ? track.toggled
    : empty;
}

export function canToggle(node: VisibleNode, ascendancy?: string) {
  return (
    !["motif", "start", "ascendancy"].includes(node.kind) &&
    (!node.asc || node.asc === ascendancy)
  );
}

export function toggled(changes: number[], id: number) {
  return changes.includes(id)
    ? changes.filter((n) => n !== id)
    : [...changes, id];
}

// Store only the symmetric difference. Toggling back restores even the original
// weapon sets, without inventing specialisations or altering the raw snapshot.
export function trackedCharacter(snap: Snap, changes: number[]): Character {
  const c = character(snap);
  if (!changes.length) return c;
  const p = c.passives;
  const flip = new Set(changes);
  const keep = (id: number) => !flip.has(id);
  const sets = Object.entries(p.specialisations ?? {});
  const imported = new Set([...p.hashes, ...sets.flatMap(([, ids]) => ids)]);
  return {
    ...c,
    passives: {
      ...p,
      hashes: [
        ...p.hashes.filter(keep),
        ...[...flip].filter((id) => !imported.has(id)),
      ],
      specialisations: Object.fromEntries(
        sets.map(([key, ids]) => [key, ids.filter(keep)]),
      ),
    },
  };
}
