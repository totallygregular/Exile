import { useState } from "react";
import type { Trial, SkillPart } from "./architect";
import { baseline, scenario, maxTriggers, maxExtra, mode } from "./damage";
const f = (n: number, digits = 0) =>
  n.toLocaleString(undefined, { maximumFractionDigits: digits });

function ailments(s: SkillPart["stats"]) {
  const values: Record<string, number> = {
    poison: s.TotalPoisonDPS ?? s.PoisonDPS,
    ignite: s.TotalIgniteDPS ?? s.IgniteDPS,
    bleed: s.TotalBleedDPS ?? s.BleedDPS,
    ground: (s.CausticGroundDPS || 0) + (s.BurningGroundDPS || 0),
    decay: s.DecayDPS,
  };
  return Object.entries(values)
    .filter(([, v]) => v > 0)
    .map(([label, v]) => f(v, 1) + " " + label)
    .join(" · ");
}

function Slider({
  label,
  value,
  limit = 100,
  update,
  unit = "%",
}: {
  label: string;
  value: number;
  limit?: number;
  update: (v: number) => void;
  unit?: string;
}) {
  return (
    <label className="sim-slider">
      <span>
        {label}{" "}
        <b>
          {f(value, 2)}
          {unit}
        </b>
      </span>
      <input
        type="range"
        aria-label={label}
        min={0}
        step={limit / 100}
        max={limit}
        value={value}
        onChange={(e) => update(Number(e.target.value))}
      />
    </label>
  );
}

export function DamagePanel({ trial }: { trial: Trial }) {
  const [a, set] = useState(baseline);
  const parts = trial.parts,
    rates = trial.lab?.rates;
  if (!parts?.length || !rates) return null;
  const main = parts[a.profile];
  const s = main.stats;
  const result = scenario(parts, rates, a);
  return (
    <section
      className="sim-report sim-damage"
      aria-label="Pinnacle damage model"
    >
      <div className="tc-line">
        <strong>Pinnacle boss · {trial.main}</strong>
        <button type="button" onClick={() => set(baseline)}>
          Reset assumptions
        </button>
      </div>
      <small>
        PoB2 measured each part separately. The ranking uses the main profile.
        Adjust the estimates here to explore a single target.
      </small>
      {s.Speed > 0 && (
        <div className="sim-events">
          <span>{f(s.Speed, 2)} uses/s</span>
          {s.BoltCount > 0 && <span>{f(s.BoltCount)} bolts</span>}
          {s.ReloadTime > 0 && <span>{f(s.ReloadTime, 2)}s reload</span>}
          {s.ManaPerSecondCost != null && (
            <span>{f(s.ManaPerSecondCost, 1)} mana/s</span>
          )}
        </div>
      )}
      {parts.map((part, i) => {
        const stat = part.stats,
          kind = mode(part);
        if (
          kind === "secondary" &&
          !(stat.TotalDPS > 0 || stat.TotalDotDPS > 0)
        )
          return null;
        const change = (v: number) =>
          set({ ...a, connections: { ...a.connections, [i]: v } });
        return (
          <div key={i} className="sim-part">
            <div>
              <strong>{part.label}</strong> ·{" "}
              {part === main
                ? "Main profile"
                : kind === "trigger"
                  ? "Triggered hit"
                  : kind === "secondary"
                    ? "Secondary"
                    : "Alternative"}
              <p>
                {f(stat.TotalDPS || 0)} hit DPS · {f(stat.TotalDotDPS || 0, 1)}{" "}
                DoT DPS
                {stat.AverageDamage > 0 &&
                  " · " + f(stat.AverageDamage) + " average damage"}
              </p>
              {ailments(stat) && <small>Within DoT · {ailments(stat)}</small>}
            </div>
            {(kind === "alternative" || kind === "main") && part !== main && (
              <button
                type="button"
                onClick={() => set({ ...baseline, profile: i })}
              >
                Use {part.label} instead
              </button>
            )}
            {kind === "secondary" && (
              <Slider
                label={part.label + " connection rate"}
                value={a.connections[i] || 0}
                update={change}
              />
            )}
            {kind === "trigger" &&
              (stat.AverageDamage > 0 ? (
                <Slider
                  label={part.label + " triggers per second"}
                  value={a.connections[i] || 0}
                  update={change}
                  limit={maxTriggers(part)}
                  unit="/s"
                />
              ) : (
                <small>Trigger damage unavailable</small>
              ))}
          </div>
        );
      })}
      {maxExtra(main) > 0 && (
        <>
          <Slider
            label="Extra projectile hits per use"
            limit={maxExtra(main)}
            value={a.extras}
            unit=""
            update={(extras) => set({ ...a, extras })}
          />
          <small>
            Only add overlaps that can hit the same enemy. Each extra hit uses
            average damage at the main skill rate.
          </small>
        </>
      )}
      <div className="sim-knobs">
        <Slider
          label="Time attacking"
          value={a.active}
          update={(active) => set({ ...a, active })}
        />
        {parts.some((p) => p.stats.TotalDotDPS > 0) && (
          <Slider
            label="DoT uptime while attacking"
            value={a.dot}
            update={(dot) => set({ ...a, dot })}
          />
        )}
      </div>
      <div className="sim-round">
        <span>
          {result.mana == null ? "Active DPS estimate" : "15s DPS estimate"}
        </span>
        <strong aria-live="polite">{f(result.total)}</strong>
      </div>
      <div className="sim-contributions">
        {result.components.map((c) => (
          <div key={c.name}>
            <small>{c.name}</small>
            <span>
              <i
                style={{
                  width: result.total
                    ? (100 * c.damage) / result.total + "%"
                    : "0%",
                }}
              />
            </span>
            <b>{f(c.damage, 1)}</b>
          </div>
        ))}
      </div>
      <small>
        {result.mana == null
          ? "Mana sustain unknown. "
          : "Starting mana and recovery allow up to " +
            f(result.mana * 100, 1) +
            "% activity over 15s. "}
        Each secondary uses a share of its own hit DPS. Only the strongest
        active DoT counts. Triggers add average hit damage only. Extra costs,
        setup time, movement and other socket groups are excluded.
      </small>
    </section>
  );
}
