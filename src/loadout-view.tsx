import { useEffect, useRef, useState, type ComponentType } from "react";
import {
  Shield,
  Sword,
  Shirt,
  Footprints,
  Hand,
  FlaskConical,
  Hexagon,
  Diamond,
  Gem,
  CircleDot,
  Pin,
  PinOff,
  X,
  Crown,
  Minus,
} from "lucide-react";
import { gearName, slot, type Character, type Gear } from "./domain";
import { artwork, bodySlots, layout, sockets } from "./loadout";

const fallback = {
  Weapon: Sword,
  Offhand: Shield,
  BodyArmour: Shirt,
  Gloves: Hand,
  Helm: Crown,
  Amulet: Diamond,
  Ring: CircleDot,
  Ring2: CircleDot,
  Belt: Minus,
  Boots: Footprints,
  Flask: FlaskConical,
};
function Art({
  item,
  place,
  caption = false,
}: {
  item?: Gear;
  place?: string;
  caption?: boolean;
}) {
  const [failed, fail] = useState(false);
  const src = artwork(item?.icon);
  if (src && !failed)
    return (
      <img
        referrerPolicy="no-referrer"
        draggable={false}
        alt=""
        src={src}
        onError={() => fail(true)}
      />
    );
  const Symbol =
    place && Object.hasOwn(fallback, place)
      ? fallback[place as keyof typeof fallback]
      : Gem;
  return (
    <>
      <Symbol className="placeholder" strokeWidth={1.3} />
      {caption && <b>{gearName(item)}</b>}
    </>
  );
}

export type LoadoutData = Pick<Character, "equipment" | "skills" | "jewels">;
type Selection = { g: Gear; label: string };
type Actions = {
  active: Gear;
  preview: (p: Selection) => void;
  select: (p: Selection) => void;
};
function handlers(g: Gear, label: string, a: Actions) {
  return {
    "aria-label": label + " · " + gearName(g),
    "aria-pressed": a.active === g,
    "data-rarity": g.rarity,
    onMouseEnter: () => a.preview({ g, label }),
    onFocus: () => a.preview({ g, label }),
    onClick: () => a.select({ g, label }),
  };
}
function PaperDoll({ c, a }: { c: LoadoutData; a: Actions }) {
  const { body, flasks, extra } = layout(c.equipment, c.jewels);
  function cell(pos: string, label: string, g?: Gear) {
    if (!g)
      return (
        <div
          key={pos}
          className={"item-cell vacant cell-" + pos}
          aria-label={label + " · Empty"}
        >
          <Art place={pos} />
          <small>{label}</small>
        </div>
      );
    const holes = sockets(g);
    return (
      <button
        key={pos}
        className={"item-cell cell-" + pos}
        {...handlers(g, label, a)}
      >
        <Art item={g} place={pos} caption />
        <small>{label}</small>
        {!!holes.length && (
          <span
            className="rune-dots"
            aria-label={
              holes.filter(Boolean).length +
              " of " +
              holes.length +
              " sockets filled"
            }
          >
            {holes.map((r, i) => (
              <span key={i} className={r ? "filled" : ""} />
            ))}
          </span>
        )}
      </button>
    );
  }
  return (
    <div className="slots doll">
      <div className="body-board">
        {bodySlots.map((k) => cell(k, slot({ inventoryId: k }), body.get(k)))}
      </div>
      <div className="belt-line">
        {[0, 2, 3, 4, 1].map((i) =>
          cell(
            "Flask" + i,
            slot({ inventoryId: "Flask", x: i }),
            flasks.get(i),
          ),
        )}
      </div>
      {!!extra.length && (
        <div className="extra-items">
          {extra.map((i, n) => (
            <button key={n} {...handlers(i, slot(i), a)}>
              <span>
                <Art item={i} place={i.inventoryId} />
              </span>
              <span>
                <small>{slot(i)}</small>
                <b>{gearName(i)}</b>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
function Gems({ gems, a }: { gems: Gear[]; a: Actions }) {
  return (
    <div className="skills socket-board">
      {[...gems]
        .sort((a, b) => (a.x ?? 100) - (b.x ?? 100))
        .map((main, n) => {
          const links = sockets(main);
          const lvl = main.properties?.find((p) => p.name === "Level")
            ?.values?.[0]?.[0];
          return (
            <div key={n} className="gem-row">
              <button className="main-stone" {...handlers(main, "Skill", a)}>
                <span className="stone">
                  <Art item={main} />
                </span>
                <span>
                  <b>{gearName(main)}</b>
                  <small>
                    {lvl ? "Level " + lvl + " · " : ""}
                    {links.filter(Boolean).length} / {links.length} linked
                  </small>
                </span>
              </button>
              <div className="links">
                {links.map((gem, k) =>
                  gem ? (
                    <button
                      key={k}
                      className="link"
                      {...handlers(
                        gem,
                        gearName(main) + " · Socket " + (k + 1),
                        a,
                      )}
                    >
                      <span className="stone">
                        <Art item={gem} />
                      </span>
                      <span>{gearName(gem)}</span>
                    </button>
                  ) : (
                    <div
                      className="link empty-link"
                      key={k}
                      title={"Empty socket " + (k + 1)}
                    >
                      <span className="stone">
                        <Hexagon />
                      </span>
                      <span>Empty</span>
                    </div>
                  ),
                )}
                {links.length ? (
                  <small className="socket-names" aria-hidden="true">
                    {links.map((g) => gearName(g)).join(" · ")}
                  </small>
                ) : (
                  <small className="no-sockets">No sockets reported</small>
                )}
              </div>
            </div>
          );
        })}
    </div>
  );
}
export function Loadout({
  c,
  skills,
  Tip,
}: {
  c: LoadoutData;
  skills: boolean;
  Tip: ComponentType<{ item: Gear }>;
}) {
  const initial = skills
    ? [...c.skills].sort((a, b) => (a.x ?? 100) - (b.x ?? 100))[0]
    : (c.equipment.find((i) => i.inventoryId === "Weapon") ??
      c.equipment[0] ??
      c.jewels[0]);
  const [hover, set] = useState<Selection>({
    g: initial,
    label: skills ? "Skill" : slot(initial),
  });
  const [pinned, pin] = useState(false);
  const [sheet, show] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sheet) modal.current?.showModal();
  }, [sheet]);
  useEffect(() => {
    if (card.current) card.current.scrollTop = 0;
  }, [hover.g]);
  const a: Actions = {
    active: hover.g,
    preview: (p) => {
      if (!pinned) set(p);
    },
    select: (p) => {
      set(p);
      if (matchMedia("(max-width: 900px), (hover: none)").matches) show(true);
    },
  };
  return (
    <div className={"visual-gear" + (skills ? " is-skills" : "")}>
      {skills ? <Gems gems={c.skills} a={a} /> : <PaperDoll c={c} a={a} />}
      <div className="inspection" ref={card}>
        <div className="inspect-caption">
          <span>{hover.label}</span>
          <button aria-pressed={pinned} onClick={() => pin(!pinned)}>
            {pinned ? <PinOff /> : <Pin />}
            {pinned ? "Unpin" : "Pin details"}
          </button>
        </div>
        <Tip
          key={hover.g.id || hover.label + gearName(hover.g)}
          item={hover.g}
        />
      </div>
      {sheet && (
        <dialog
          ref={modal}
          className="item-sheet"
          aria-label={gearName(hover.g)}
          onClose={() => show(false)}
          onClick={(e) => {
            if (e.target === modal.current) modal.current.close();
          }}
        >
          <div className="inspect-caption">
            <span>{hover.label}</span>
            <button onClick={() => modal.current?.close()} aria-label="Close">
              <X />
            </button>
          </div>
          <Tip item={hover.g} />
        </dialog>
      )}
    </div>
  );
}
