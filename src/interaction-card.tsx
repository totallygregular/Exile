import { deployment, spiritScaling, type Link } from "./interactions";
import type { Trial } from "./architect";
import { GitBranch } from "lucide-react";

const f = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 1 });
export function InteractionCard({
  idea,
  trial,
  locked,
  onToggle,
}: {
  idea: Link;
  trial?: Trial;
  locked?: boolean;
  onToggle?: () => void;
}) {
  const placement = trial?.parts?.find(
    (p) => p.stats.PlacementSpirit != null,
  )?.stats;
  const setup = placement && deployment(placement);
  const maxLife = placement?.Life;
  const scaling = placement && spiritScaling(idea, placement);
  return (
    <section className="build-link" aria-label={"Build around " + idea.item}>
      <div className="link-title">
        <GitBranch size={17} />
        <strong>
          {idea.asc} · {idea.item}
        </strong>
      </div>
      <div className="link-path">
        <div>
          <b>{idea.passive}</b>
          <small>{idea.source.join(" · ")}</small>
        </div>
        <div>
          <b>
            {idea.resource} → {idea.kind}
          </b>
          <small>{idea.payoff.join(" · ")}</small>
        </div>
        {idea.ballista && (
          <div>
            <b>{idea.skills.join(" or ")}</b>
            <small>
              One placement can deploy several Ballistas. Available Spirit and
              the totem limit both matter.
            </small>
          </div>
        )}
      </div>
      {idea.note && <small>{idea.note}</small>}
      {(idea.conditions.length > 0 || idea.rules.length > 0) && (
        <details>
          <summary>
            {idea.rule
              ? idea.rule + " and weapon modifiers"
              : "Weapon conditions"}
          </summary>
          {idea.conditions.map((l) => (
            <p key={l}>{l}</p>
          ))}
          {idea.rules.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </details>
      )}
      {trial &&
        idea.ballista &&
        (setup && placement ? (
          <div className="link-cap">
            <div className="tc-line">
              <strong>
                {setup.count} of {setup.limit} Ballistas affordable
              </strong>
              <small>PoB2 · one placement</small>
            </div>
            <div className="link-slots" aria-hidden="true">
              {Array.from({ length: Math.min(24, setup.limit) }, (_, i) => (
                <span key={i} className={i < setup.count ? "filled" : ""} />
              ))}
            </div>
            <p>
              {f(setup.available)} Spirit available · {f(setup.cost)} each ·{" "}
              {f(setup.remaining)} left
            </p>
            {setup.shortfall > 0 ? (
              <b>{f(setup.shortfall)} more Spirit for the next Ballista</b>
            ) : (
              <b>Totem limit reached</b>
            )}
            {scaling && (
              <p>
                {f(placement.Spirit)} total Spirit gives {f(scaling.increments)}{" "}
                weapon damage increments. {f(scaling.next)} more Spirit adds
                another.
              </p>
            )}
            {scaling?.base != null &&
              maxLife != null &&
              placement.LifeUnreserved != null && (
                <p>
                  {f(maxLife)} maximum Life gives {f(scaling.base)} base Spirit.{" "}
                  {f(placement.LifeUnreserved)} Life unreserved
                </p>
              )}
            <small>
              {placement.TotemDuration > 0 &&
                f(placement.TotemDuration) + "s totem duration. "}
              This estimate uses the simulated Spirit pool and the first totem’s
              reservation. Check quest rewards, other reservations and downtime
              in game.
            </small>
          </div>
        ) : (
          <small>PoB2 could not verify the reservation or totem limit.</small>
        ))}
      {onToggle && (
        <button
          type="button"
          aria-pressed={!!locked}
          className={locked ? "primary" : "outline"}
          onClick={onToggle}
        >
          {locked ? "Compare other builds too" : "Focus on this interaction"}
        </button>
      )}
    </section>
  );
}
