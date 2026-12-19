import { useMemo, useRef, useState } from "react";
import { character, type Snap } from "./domain";
import { useApp } from "./ui";
import { write } from "./api";
import { changesFor, trackedCharacter, toggled } from "./passive-progress";
import { changeSteps } from "./campaign";

type Progress = { changes?: number[]; campaign?: string[] };
export type Tracker = ReturnType<typeof usePassiveTracker>;
export function usePassiveTracker(snap: Snap) {
  const { notes, history, refresh } = useApp();
  const id = character(snap).id;
  const latest = history(id)[0]?.id === snap.id;
  const note = notes.find((n) => n.subject === id);
  const stored = changesFor(snap, latest ? note : undefined);
  const [draft, display] = useState<Progress | null>(null);
  const changes = latest ? (draft?.changes ?? stored) : [];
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
  const pending = useRef<Progress | null>(null);
  const [error, fail] = useState("");
  const [last, remember] = useState<{
    before: number[];
    after: number[];
  } | null>(null);

  // Both panels edit the same journal revision. Merge each click into the
  // latest pending state, including while the previous write is refreshing.
  async function commit(after: Progress, undo = false) {
    if (!latest) return;
    const running = pending.current !== null;
    if (after.changes)
      remember(
        undo
          ? null
          : {
              before: pending.current?.changes ?? stored,
              after: after.changes,
            },
      );
    pending.current = { ...pending.current, ...after };
    display(pending.current);
    fail("");
    if (running) return;
    let version = note?.version ?? 0;
    try {
      for (;;) {
        const next: Progress = pending.current;
        await write(
          "note",
          id,
          {
            notes: "",
            goals: [],
            ...note?.data,
            campaign: next.campaign ?? note?.data.campaign,
            passiveTracker: !next.changes
              ? note?.data.passiveTracker
              : next.changes.length
                ? { snapshot: snap.id, toggled: next.changes }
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
        "Could not confirm progress. " +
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
      ? () => commit({ changes: last.before }, true)
      : undefined;
  return {
    latest,
    changes,
    projected,
    error,
    saving: draft !== null,
    undo,
    campaign: draft?.campaign ?? note?.data.campaign ?? [],
    check: (step: string, checked: boolean) =>
      commit({
        campaign: changeSteps(
          pending.current?.campaign ?? note?.data.campaign ?? [],
          [step],
          checked,
        ),
      }),
    reset: () => commit({ changes: [] }),
    toggle: (node: number) =>
      commit({ changes: toggled(pending.current?.changes ?? stored, node) }),
  };
}
