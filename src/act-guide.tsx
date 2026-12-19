import { memo, useLayoutEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { acts, countSteps } from "./campaign";
import { CampaignStep } from "./campaign-step";
import type { Tracker } from "./use-passive-tracker";

// Panning and hovering the tree don't change the checklist.
export const ActGuide = memo(function ActGuide({
  tracker,
  act,
  selectAct,
}: {
  tracker: Tracker;
  act: number;
  selectAct: (n: number) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [hide, hideDone] = useState(false);
  const route = acts[act - 1];
  const done = new Set(tracker.campaign);
  const { completed, total } = countSteps(route.steps, done);
  const rows = route.steps.filter((s) => !hide || !done.has(s.id));
  const next = route.steps.find(
    (s) => s.kind !== "optional" && !done.has(s.id),
  );
  function jump() {
    const el = list.current;
    if (!el) return;
    const row = next && el.querySelector<HTMLElement>("#stop-" + next.id);
    el.scrollTop = row?.offsetTop ?? 0;
  }
  // Only scroll the checklist, and leave the player's place alone during edits.
  useLayoutEffect(jump, [act, hide]);
  return (
    <aside className="campaign act-guide" aria-label="Act progression">
      <div className="act-picker">
        <b>Act</b>
        {acts.map((a) => (
          <button
            key={a.number}
            title={a.title}
            aria-label={"Go to Act " + a.number}
            aria-pressed={act === a.number}
            onClick={() => selectAct(a.number)}
          >
            {a.number}
          </button>
        ))}
      </div>
      <div className="act-progress">
        <span title="Story and permanent steps">
          {completed} / {total}
        </span>
        {next ? (
          <button
            className="map-next"
            title={"Next story or permanent step · " + next.area}
            onClick={jump}
          >
            <MapPin />
            <span>{next.area}</span>
          </button>
        ) : (
          <strong>Act complete</strong>
        )}
        <button aria-pressed={hide} onClick={() => hideDone(!hide)}>
          Hide done
        </button>
      </div>
      <div className="act-list" ref={list} key={act}>
        {rows.map((step) => (
          <CampaignStep
            key={step.id}
            step={step}
            checked={done.has(step.id)}
            onCheck={tracker.check}
          />
        ))}
        {!rows.length && <div className="pad">All stops checked.</div>}
      </div>
    </aside>
  );
});
