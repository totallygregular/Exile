import { useMemo, useRef, useState } from "react";
import { character, type Snap } from "./domain";
import { useApp } from "./ui";
import { write } from "./api";
import { changesFor, trackedCharacter, toggled } from "./passive-progress";

export type Tracker = ReturnType<typeof usePassiveTracker>;
export function usePassiveTracker(snap: Snap) {
  const { notes, history, refresh } = useApp();
  const id = character(snap).id;
  const latest = history(id)[0]?.id === snap.id;
  const note = notes.find((n) => n.subject === id);
  const stored = changesFor(snap, latest ? note : undefined);
  const [draft, display] = useState<number[] | null>(null);
  const changes = latest ? (draft ?? stored) : [];
  const projected = useMemo(
    () =>
      changes.length
        ? {
            ...snap,
            data: {
              ...snap.data,
              raw: { character: trackedCharacter(snap, changes) },
            },
          }
        : snap,
    [snap, changes],
  );
  const pending = useRef<number[] | null>(null);
  const [error, fail] = useState("");
  const [last, remember] = useState<{
    before: number[];
    after: number[];
  } | null>(null);

  // Apply clicks immediately. Only one journal revision is in flight at a time.
  // Additional clicks replace the pending vector, never the surrounding journal.
  async function commit(after: number[], undo = false) {
    if (!latest) return;
    const running = pending.current !== null;
    remember(undo ? null : { before: pending.current ?? stored, after });
    pending.current = after;
    display(after);
    fail("");
    if (running) return;
    let version = note?.version ?? 0;
    try {
      for (;;) {
        const next: number[] = pending.current;
        await write(
          "note",
          id,
          {
            notes: "",
            goals: [],
            ...note?.data,
            passiveTracker: next.length
              ? { snapshot: snap.id, toggled: next }
              : null,
          },
          version,
        );
        version++;
        if (next !== pending.current) continue;
        await refresh();
        if (next === pending.current) break;
      }
    } catch (err) {
      remember(null);
      fail(
        "Could not confirm passive changes. " +
          (err instanceof Error
            ? err.message
            : "Refresh the account to check progress."),
      );
      await refresh().catch(() => {});
    } finally {
      pending.current = null;
      display(null);
    }
  }
  const undo =
    last && JSON.stringify(last.after) === JSON.stringify(changes)
      ? () => commit(last.before, true)
      : undefined;
  return {
    latest,
    changes,
    projected,
    error,
    saving: draft !== null,
    undo,
    reset: () => commit([]),
    toggle: (node: number) => commit(toggled(pending.current ?? stored, node)),
  };
}
