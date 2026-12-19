// Stable keys are stored in character journals. Keep them when moving a stop.
export type Priority = "story" | "permanent" | "optional";
export type Step = {
  id: string;
  area: string;
  objective: string;
  kind: Priority;
  reward: string;
};
type Stop = [
  key: string,
  area: string,
  objective: string,
  kind?: Priority,
  reward?: string,
];
function act(number: number, title: string, tip: string, stops: Stop[]) {
  return {
    number,
    title,
    tip,
    steps: stops.map(
      ([key, area, objective, kind = "story", reward = ""]): Step => ({
        id: number + "-" + key,
        area,
        objective,
        kind,
        reward,
      }),
    ),
  };
}
const points = "+2 weapon set points";
const perm = "permanent",
  opt = "optional";
export const acts = [
  act(
    1,
    "Ogham",
    "Take waypoints as you go. Use the reward items in your inventory.",
    [
      [
        "beach",
        "The Riverbank",
        "Kill the Bloated Miller and enter Clearfell Encampment.",
      ],
      [
        "beira",
        "Clearfell",
        "Kill Beira of the Rotten Pack. Use the wolf head.",
        perm,
        "+10% cold resistance",
      ],
      [
        "mud",
        "The Mud Burrow",
        "Kill the Devourer and report to Renly.",
        opt,
        "Lv 1 uncut support gem",
      ],
      [
        "tree",
        "The Grelwood",
        "Find the Tree of Souls. Grab the Grim Tangle waypoint before the Red Vale detour.",
      ],
      [
        "hut",
        "The Grelwood",
        "Loot the witch’s hut and defeat Areagne.",
        opt,
        "Lv 1 uncut support gem",
      ],
      [
        "rust",
        "The Red Vale",
        "Clear three obelisks and kill the Rust King. Take all three girdles to Renly.",
      ],
      [
        "spikes",
        "The Grelwood",
        "Use Renly’s spikes at the tree. Talk to Una and head for the Grim Tangle.",
      ],
      ["tangle", "The Grim Tangle", "Follow the passage to the cemetery."],
      [
        "druid",
        "The Grim Tangle",
        "Kill the Rotten Druid.",
        opt,
        "Lv 1 uncut support gem",
      ],
      [
        "cemetery",
        "Cemetery of the Eternals",
        "Take the waypoint and find both tomb entrances.",
      ],
      [
        "asinia",
        "Tomb of the Consort",
        "Kill Asinia and collect her key piece.",
      ],
      [
        "draven",
        "Mausoleum of the Praetor",
        "Kill Draven and collect his key piece.",
      ],
      [
        "ring",
        "Cemetery of the Eternals",
        "Open the Memorial Gate. Kill Lachlann and bring his ring to Una.",
      ],
      [
        "crow",
        "Hunting Grounds",
        "Find the gated arena and kill the Crowbell. Read the book.",
        perm,
        points,
      ],
      [
        "mist",
        "Freythorn",
        "Finish the rituals and kill the King in the Mists. Use the Gembloom Skull.",
        perm,
        "+30 Spirit",
      ],
      [
        "lute",
        "Ogham Farmlands",
        "Search Una’s house behind the blocked road. Return her lute and read the book.",
        perm,
        points,
      ],
      [
        "tools",
        "Ogham Village",
        "Find the tools at the smithy and return them to Renly.",
        perm,
        "Salvage bench",
      ],
      [
        "executioner",
        "Ogham Village",
        "Defeat the Executioner and free Leitis.",
      ],
      [
        "walls",
        "The Manor Ramparts",
        "Cross the ramparts and enter the manor.",
      ],
      [
        "candle",
        "Ogham Manor",
        "Kill Candlemass on the first floor. Use the essence.",
        perm,
        "+20 maximum life",
      ],
      [
        "geonor",
        "Ogham Manor",
        "Kill Count Geonor. Return to town and join the caravan.",
      ],
    ],
  ),
  act(
    2,
    "Vastiri",
    "Use the caravan map between branches. Get both clan relics before visiting the Titans.",
    [
      [
        "rath",
        "Vastiri Outskirts",
        "Kill Rathbreaker and board the Ardura Caravan.",
      ],
      [
        "camp",
        "Vastiri Outskirts",
        "Loot the devastated camp.",
        opt,
        "Lv 2 uncut support gem",
      ],
      ["quarry", "Mawdun Quarry", "Follow the bridges into the mine."],
      [
        "mine",
        "Mawdun Mine",
        "Defeat Rudja and free Risu. Return to the caravan.",
      ],
      [
        "blocked",
        "The Halani Gates",
        "Check the sealed gates with Asala. Use the caravan map for Traitor’s Passage.",
      ],
      [
        "balbala",
        "Traitor’s Passage",
        "Break the seals and defeat Balbala. Take her Barya.",
        perm,
        "Sekhemas trial access",
      ],
      [
        "gates",
        "The Halani Gates",
        "Summon Asala, open the gates and fight Jamanra. Pursue him to the sandstorm.",
      ],
      [
        "trial",
        "Trial of the Sekhemas",
        "Use the Barya and complete the trial when ready.",
        perm,
        "First ascendancy",
      ],
      ["badlands", "Mastodon Badlands", "Find the entrance to the Bone Pits."],
      [
        "sun",
        "The Bone Pits",
        "Kill enemies until the Sun Clan Relic drops. Keep it.",
        perm,
        "Ancient Vows · first half",
      ],
      [
        "ivory",
        "The Bone Pits",
        "Kill Iktab and Ekbab. Collect the Mastodon Tusks.",
      ],
      [
        "kabala",
        "Keth",
        "Find the pit and kill Kabala, Constrictor Queen. Use the book.",
        perm,
        points,
      ],
      [
        "clan",
        "Keth",
        "Find the Kabala Clan Relic from enemies before leaving this branch.",
        perm,
        "Ancient Vows · second half",
      ],
      ["city", "The Lost City", "Continue to the Buried Shrines."],
      [
        "azarian",
        "Buried Shrines",
        "Kill Azarian. Collect the Essence of Water from the shrine.",
      ],
      [
        "relics",
        "Valley of the Titans",
        "Place both relics at the waypoint altar. Choose a benefit.",
        perm,
        "+1 charm slot · 30% charges gained or duration",
      ],
      [
        "seals",
        "Valley of the Titans",
        "Activate all three seals and enter the grotto.",
      ],
      [
        "titan",
        "The Titan Grotto",
        "Defeat Zalmarath. Take the Flame Ruby back to the caravan.",
      ],
      [
        "horn",
        "The Ardura Caravan",
        "Give the components to Zarka. Travel to the storm and sound the horn.",
      ],
      [
        "letter",
        "Deshar",
        "Find the Final Letter on a body. Give it to Shambrin and read the book.",
        perm,
        points,
      ],
      ["path", "Path of Mourning", "Cross the bridges to the Spires."],
      [
        "sisters",
        "The Spires of Deshar",
        "Touch the Sisters of Garukhan shrine.",
        perm,
        "+10% lightning resistance",
      ],
      [
        "tor",
        "The Spires of Deshar",
        "Defeat Tor Gul and return to the caravan.",
      ],
      [
        "jamanra",
        "Dreadnought",
        "Board the convoy. Defeat Jamanra, the Abomination, and speak to Asala.",
      ],
    ],
  ),
  act(
    3,
    "The Vaal",
    "Take the Azak Bog detour from the Waterways. Check for the heart before leaving the past.",
    [
      [
        "marsh",
        "Sandswept Marsh",
        "Reach the Ziggurat Encampment and speak to Alva.",
      ],
      [
        "camp",
        "Sandswept Marsh",
        "Search the Orok campsite.",
        opt,
        "Lesser Jeweller’s Orb",
      ],
      [
        "ape",
        "Jungle Ruins",
        "Kill Mighty Silverfist and read the book.",
        perm,
        points,
      ],
      [
        "venom",
        "The Venom Crypts",
        "Take the venom to Servi. Check the choice before committing.",
        perm,
        "25% stun threshold, 30% ailment threshold or 25% mana regen",
      ],
      [
        "barrens",
        "Infested Barrens",
        "Find the blocked waterway and continue to the wetlands.",
      ],
      [
        "chimera",
        "Chimeral Wetlands",
        "Kill Xyclucian. Take the ultimatum and find the Machinarium.",
      ],
      [
        "chaos",
        "Temple of Chaos",
        "Use the Inscribed Ultimatum and finish the trial when ready.",
        perm,
        "Ascendancy points",
      ],
      [
        "blackjaw",
        "Jiquani’s Machinarium",
        "Use a small soul core to reach Blackjaw. Kill him and use the Flame Core.",
        perm,
        "+10% fire resistance",
      ],
      [
        "machinery",
        "Jiquani’s Machinarium",
        "Power the doors with small cores and continue into the Sanctum.",
      ],
      [
        "cores",
        "Jiquani’s Sanctum",
        "Power both generators. Defeat Zicoatl and take the Large Soul Core.",
      ],
      [
        "gate",
        "Infested Barrens",
        "Use the Large Soul Core to open the Waterways.",
      ],
      [
        "water",
        "The Matlan Waterways",
        "Work the levers and drain the city. Take the waypoint near the Bog route.",
      ],
      [
        "bog",
        "The Azak Bog",
        "Kill Ignagduk, the Bog Witch. Consume the Gemrot Skull.",
        perm,
        "+30 Spirit",
      ],
      [
        "city",
        "The Drowned City",
        "Enter from the encampment and locate the Apex of Filth.",
      ],
      [
        "forge",
        "The Molten Vault",
        "Kill Mektul and bring the hammer to Oswald.",
        perm,
        "Reforging bench",
      ],
      [
        "queen",
        "Apex of Filth",
        "Defeat the Queen of Filth. Bring the Temple Door Idol back to town.",
      ],
      [
        "sun",
        "Temple of Kopec",
        "Open the temple, climb the floors and defeat Ketzuli. Activate the gateway with Alva.",
      ],
      [
        "viper",
        "Utzaal",
        "Travel into the past. Kill Viper Napuatzi and continue to Aggorat.",
      ],
      [
        "heart",
        "Utzaal / Aggorat",
        "Collect a Sacrificial Heart from enemies in the past.",
        perm,
        "Blood Sacrifice prerequisite",
      ],
      [
        "altar",
        "Aggorat",
        "Take the ritual dagger and sacrifice the heart at the altar.",
        perm,
        points,
      ],
      [
        "doryani",
        "The Black Chambers",
        "Fight Doryani and follow the story back to the present.",
      ],
    ],
  ),
  act(
    4,
    "The Karui islands",
    "Sail from Kingsmarch in any order. Follow the current quest markers for Matiki and the three weapon pieces if they move.",
    [
      [
        "ship",
        "Kingsmarch",
        "Talk to your crew and board the ship. Check the search objectives with Makoru.",
      ],
      [
        "kin",
        "Isle of Kin",
        "Find the Volcanic Warrens for Matiki’s rescue.",
        perm,
        "Path to the Eye",
      ],
      [
        "beast",
        "Isle of Kin",
        "Kill the Blind Beast. Check the quest turn-in for a Sulphite Potion and use it if available.",
        perm,
        "Verify lightning resistance in game",
      ],
      [
        "fossil",
        "Isle of Kin",
        "Loot the fossil deposit at the delving site.",
        opt,
        "Lesser Jeweller’s Orb",
      ],
      [
        "matiki",
        "Volcanic Warrens",
        "Kill Krutog, free Matiki and meet him on the ship.",
        perm,
        "Eye of Hinekora access",
      ],
      [
        "bay",
        "Kedge Bay",
        "Follow the shore to Journey’s End.",
        perm,
        "Dark Mists prerequisite",
      ],
      [
        "captain",
        "Journey’s End",
        "Summon Tujen. Kill Captain Hartlin and trade Verisium to Dannig for spikes.",
        perm,
        "Free Freya",
      ],
      [
        "freya",
        "Journey’s End",
        "Use the spikes on the totems, kill Omniphobia and claim Tujen’s tome.",
        perm,
        points,
      ],
      [
        "justice",
        "Abandoned Prison",
        "Find the Goddess of Justice in the chapel and choose a flask effect.",
        perm,
        "30% increased life or mana flask recovery",
      ],
      [
        "prison",
        "Solitary Confinement",
        "Kill the Prisoner and recover the quest piece.",
      ],
      [
        "fin",
        "Whakapanu Island",
        "Kill the Great White One. Take its fin to Kaimana for Tribal Medicine.",
        perm,
        "Kaom’s or Rakiata’s defensive lesson",
      ],
      [
        "pearl",
        "Singing Caverns",
        "Open the Beckoning Clam and exchange its pearl.",
        opt,
        "Resistance amulet",
      ],
      [
        "singer",
        "Singing Caverns",
        "Defeat Diamora and retrieve the quest piece.",
      ],
      [
        "shrike",
        "Shrike Island",
        "Kill the Scourge of the Skies and collect the remaining quest piece.",
      ],
      [
        "rest",
        "Eye of Hinekora",
        "Find Navali’s Rest in the Silent Hall and pay respects.",
        perm,
        "5% increased maximum mana",
      ],
      [
        "tawhoa",
        "Halls of the Dead",
        "Complete Tawhoa’s test and take one tattoo.",
        perm,
        "+5 Dex or +5% lightning resistance",
      ],
      [
        "tasalio",
        "Halls of the Dead",
        "Complete Tasalio’s test and take one tattoo.",
        perm,
        "+5 Int or +5% cold resistance",
      ],
      [
        "ngamahu",
        "Halls of the Dead",
        "Complete Ngamahu’s test and take one tattoo.",
        perm,
        "+5 Str or +5% fire resistance",
      ],
      [
        "yama",
        "Trial of the Ancestors",
        "Defeat Yama the White. Finish the trial with Navali and use Hinekora’s tattoo.",
        perm,
        points,
      ],
      [
        "treasure",
        "Plunder’s Point",
        "Assemble the torn map if you collected the pieces.",
        opt,
        "Treasure",
      ],
      [
        "arastas",
        "Arastas",
        "Return to the crew with the weapon pieces, then reach Arastas and fight Torvian.",
      ],
      [
        "bells",
        "Arastas",
        "Ring both golden bells if nearby.",
        opt,
        "Currency",
      ],
      [
        "excavation",
        "The Excavation",
        "Defeat Benedictus and return to the ship.",
      ],
      [
        "ngakanu",
        "Ngakanu",
        "Follow the quest to the Heart of the Tribe. Check the shark fin hand-in.",
      ],
      [
        "tavakai",
        "Heart of the Tribe",
        "Defeat Tavakai, then sail for Oriath.",
      ],
    ],
  ),
  act(
    5,
    "Oriath",
    "Take the arena, crypt and Den of Pleasure detours before the final push.",
    [
      [
        "harbour",
        "Oriath Harbour",
        "Free Cedrus at the city walls and defeat Odyg.",
      ],
      [
        "hideaway",
        "The Hideaway",
        "Speak to the Hooded One, Cedrus and Elwynian. Pick up Restoring the Supply.",
      ],
      [
        "slums",
        "Slums of Theopolis",
        "Cross the slums and enter the Cisterns.",
      ],
      [
        "wheel",
        "The Cisterns",
        "Clear the roach nests from the waterwheel. Return to Elwynian and use the vial.",
        perm,
        "5% increased maximum life",
      ],
      [
        "vermin",
        "The Cisterns",
        "Defeat the Vermin Lord and continue to the Plaza.",
      ],
      [
        "summon",
        "Plaza of Patrons",
        "Summon Cedrus for Dear Veronica and find the arena.",
        perm,
        "Arena quest",
      ],
      [
        "thrax",
        "The Grand Arena",
        "Kill Thrax, recover Veronica and return her to the Hideaway. Use the book.",
        perm,
        points,
      ],
      [
        "temple",
        "Eternal Pantheon",
        "Return via the Plaza. Meet Cedrus and the Hooded One at the temple and speak with Innocence.",
      ],
      [
        "tombs",
        "The Hallowed Tombs",
        "Find the Blighted Crypt exit before heading into the gardens.",
      ],
      [
        "blight",
        "Blighted Crypt",
        "Summon Elwynian. Break the Heart, kill Blighted Revulsion and use the Gemcrust Skull.",
        perm,
        "+40 Spirit",
      ],
      [
        "garden",
        "Gardens of Cecilia",
        "Follow the route to the Fallen Estates.",
      ],
      [
        "estate",
        "Fallen Estates",
        "Call Cedrus and Elwynian at the estate gate.",
      ],
      [
        "armando",
        "Den of Pleasure",
        "Enter from the estates or Undercroft. Kill Armando and collect the book.",
        perm,
        points,
      ],
      [
        "siro",
        "Estate of the High Templar",
        "Put four busts on the dining hall plinths and defeat Siro.",
      ],
      ["prison", "The Undercroft", "Find the way to the Cradle of the Nine."],
      [
        "rafe",
        "The Undercroft",
        "Speak to Rafe and complete The Rat Eater. Revisit his cache in the Cisterns.",
        opt,
        "Rafe’s stash",
      ],
      [
        "ceremony",
        "Cradle of the Nine",
        "Watch the Choosing, speak to Essie and kill Paulius.",
      ],
      ["nero", "The Procession Hall", "Defeat Nero and head to the terraces."],
      ["sea", "Noble Terraces", "Defeat Magnus and open the Sea Gate."],
      [
        "lumerius",
        "Square of the Saviour",
        "Defeat Lumerius and follow the Hooded One.",
      ],
    ],
  ),
  act(
    6,
    "The Beast",
    "Use the Expanse as your hub. Open each cocoon after its fight and finish the dialogue.",
    [
      [
        "edge",
        "All That Remains",
        "Speak to the Hooded One to start The Edge of Oblivion.",
      ],
      [
        "hub",
        "Corrupted Expanse",
        "Meet the Hooded One and find the three dreams.",
      ],
      ["asala", "Asala’s Dream", "Defeat Asala, free her and speak to her."],
      [
        "kaladi",
        "Asala’s Dream",
        "Free Kaladi at the Serene Interloper if found.",
        opt,
        "Extra encounter",
      ],
      [
        "doryani",
        "Doryani’s Dream",
        "Defeat Doryani and release him from his cocoon.",
      ],
      [
        "tavakai",
        "Tavakai’s Dream",
        "Defeat Tavakai, open his cocoon and talk to him.",
      ],
      [
        "last",
        "Corrupted Expanse",
        "Speak to the Hooded One to open Oriana’s Dream.",
      ],
      [
        "oriana",
        "Oriana’s Dream",
        "Meet Oriana in the church and defeat her fractured form.",
      ],
      [
        "oriana-points",
        "Oriana’s Dream",
        "Check the first pair of points from the final story sequence. Follow The Edge of Oblivion if outstanding.",
        perm,
        points,
      ],
      [
        "domain",
        "Domain of the Beast",
        "Push through to the Nexus of Nightmare.",
      ],
      [
        "nexus",
        "Nexus of Nightmare",
        "Defeat the Beast. Speak to Doryani and travel to the refuge.",
      ],
      [
        "refuge",
        "The Ziggurat Refuge",
        "Finish the story hand-in and check Doryani’s Legacy of the Precursors reward.",
        perm,
        points,
      ],
      [
        "maps",
        "The Ziggurat Refuge",
        "Check for 24 campaign weapon set points and 100 Spirit from skulls. Review your endgame build.",
      ],
    ],
  ),
];
export const steps = acts.flatMap((a) => a.steps);
export function resumeAct(done: Set<string>) {
  return (
    acts.find((a) =>
      a.steps.some((s) => s.kind !== "optional" && !done.has(s.id)),
    )?.number ?? 1
  );
}
export function countSteps(rows: Step[], done: Set<string>) {
  const total = rows.filter((r) => r.kind !== "optional");
  const completed = total.filter((r) => done.has(r.id)).length;
  return {
    completed,
    total: total.length,
    bonuses: total.filter((r) => r.kind === "permanent" && !done.has(r.id))
      .length,
  };
}
export function changeSteps(
  before: string[],
  targets: string[],
  checked: boolean,
) {
  const done = new Set(before);
  for (const id of targets)
    if (checked) done.add(id);
    else done.delete(id);
  return [...done];
}
