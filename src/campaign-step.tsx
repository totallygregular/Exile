import { CornerDownRight, Flag, Gem } from "lucide-react";
import type { Step } from "./campaign";
import "./campaign.css";

const labels = { story: "Story", permanent: "Permanent", optional: "Optional" };
export function CampaignStep({
  step: s,
  checked,
  disabled,
  onCheck,
}: {
  step: Step;
  checked: boolean;
  disabled?: boolean;
  onCheck: (id: string, checked: boolean) => void;
}) {
  return (
    <label
      id={"stop-" + s.id}
      className={"camp-row " + s.kind + (checked ? " checked" : "")}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onCheck(s.id, e.target.checked)}
      />
      <span className="camp-area">
        <b>{s.area}</b>
        <small>
          {s.kind === "permanent" ? (
            <Gem />
          ) : s.kind === "story" ? (
            <Flag />
          ) : (
            <CornerDownRight />
          )}
          {labels[s.kind]}
        </small>
      </span>
      <span className="camp-task">
        {s.objective}
        {s.reward && <span className="camp-reward">{s.reward}</span>}
      </span>
    </label>
  );
}
