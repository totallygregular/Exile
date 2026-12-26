# Exile Architect

Open **Architect** at [poe.gregular.org](https://poe.gregular.org/) or in the Windows companion. Choose the league and character. The import date matters. Check the equipment and passive changes if you have updated the character since the simulation.

## Automatic level 85 simulations

Open **Architect → Generate**, choose a main skill or leave it on Automatic, and enter a brief such as `Movement + poison`. Press **Simulate at 85**. This submits one request. You can close the tab or turn off the phone. On return, choose the same league and character and open **Recent simulations**. You can queue a brief while the companion is offline. The website needs a connection to submit it.

### Discover build interactions

Try `Witch and Crossbow` under **Required mechanics or names**, or select **Witch** and **Any ascendancy** and press **Crossbow**. Leave the main skill on Automatic, use generated gear and leave the second skill off. The character you opened still owns the results. Changing the theorycraft class has no effect on the character.

**Build-around ideas** connects reachable ascendancy passives to compatible unique weapons that scale with a resource or condition. Expand the item conditions to see the supporting modifiers. A weapon brief automatically includes matching interactions alongside other options within the trial budget. **Focus on this interaction** restricts every draft and refinement to one pairing. If the pairing no longer fits, clear the focus or change the brief. The worker rechecks the pairing against the pinned catalogue, equipped gear and passive route. **Discovered interactions** opens examples from the measured results, including near misses.

For example, Infernalist’s Beidat’s Will reserves 33% of Life and adds 1 Spirit per 25 maximum Life. Ancestral Arbalest adds physical damage per 10 Spirit and grants Ancestral Bond. Placing a Ballista can summon several at once. Both the totem cap and the Spirit available for reservations matter. Architect tries eligible Spirit rolls on rare gear and checks Artillery Ballista and Siege Ballista separately.

In one generated level 85 Artillery setup, PoB2 reported 184 Spirit, a limit of four and a cost of 38 per Ballista. Four would reserve 152 and leave 32. The estimate restores the first simulated Ballista’s reservation before calculating the budget. Other reservations still count. The damage shown is a projectile profile for one Ballista. Multiple hits, overlap, uptime and in-game deployment need separate verification.

Discovery covers selected modifier patterns in the pinned data, including Spirit, Life costs and curses. It can miss interactions. A matching modifier does not establish that a conditional effect is active or that the build will meet a damage target. Update the [Windows worker](#enable-once-on-windows) before submitting these briefs.

### Weapon requirements and damage targets

Choose a build class and ascendancy, leave the main skill on Automatic and try `Crossbow`. Weapon family terms in the required and excluded fields check the skill’s compatible weapons and the equipped base. Use `+` between requirements, for example `Crossbow + Lightning`. The ammunition gem stays in the build. The worker verifies its specific firing effect, every expected support and the original weapon. Earlier results without weapon evidence need a fresh run.

**Level 85 targets** starts with no minimums. Choose the damage metric, enter a minimum pinnacle DPS and effective HP, or use the 80k / 4k preset. Capped elemental resistances require at least 75% and no remaining gap to the character’s cap on fire, cold and lightning. Effective HP uses PoB2’s boss damage mix. Check individual maximum hits as well. If no valid build clears every target, the table shows the failed checks. Near misses can guide refinement without winning.

| Metric | What it measures |
| --- | --- |
| Normal or boss hit DPS | PoB2 TotalDPS of the selected main part against the named enemy. A hit rate is distinct from average damage per use. |
| Boss combined DPS | The main profile’s CombinedDPS, including effects PoB2 models there. If PoB2 reports an average per activation, Exile uses hit DPS plus total DoT DPS. |
| 15s sustained | Combined DPS scaled by the fraction of 15 seconds of mana costs covered by starting mana and regeneration, capped at 100%. Uses the reported cost rate for ammunition. Missing recovery or unsupported life costs can leave this unknown. |
| Rotation hit DPS | Completed hits from two separately measured skills sharing time and mana. |

**Pinnacle boss** in the selected result lists up to eight measured profiles of the main gem. Use the sliders to estimate projectile overlap, secondary connections, trigger frequency and uptime. Additional effects start at zero. Conditional variants such as armour break replace the main profile. An extra projectile adds one average hit per use, a secondary uses a fraction of its own DPS, and a trigger adds average hit damage per activation. The strongest contributing DoT profile counts once. Activity and main mana supply limit the total. Ailments are already included in total DoT. These assumptions stay in the panel and cannot qualify a build for a target. Check overlap, charge or ammo swaps, cooldowns, trigger conditions, extra costs and actual uptime in game.

### Gear, prices and refinement

**Starter rares** and **Upgraded rares** use item level 82 bases with up to four or five explicit modifiers respectively. The pool checks the pinned PoB2 spawn weights, affix level, group exclusions, three-prefix and three-suffix limits. It samples moderate rolls. Required uniques and fallback uniques can still appear. Check **Equipment and rolls** for the actual inputs. You may need to craft or substitute similar gear.

**Automatic prices** uses [PoE2Scout](https://poe2scout.com/) on the companion. It fetches the public league list and the selected public league's item table. Your brief, character, manual prices and equipment stay out of these requests. Exile caches the last snapshot locally in `architect-market.json`, refreshing on the next simulation after six hours. After a fetch failure, a matching snapshot up to seven days old is marked as older. Otherwise the market is unavailable. Turning prices off skips both cache and network.

- Uniques match by name and base, lineage supports by name and ordinary gems by equivalent uncut gem level. Prices and exchange rates come from the same snapshot. Missing and ambiguous matches remain unknown. Prices exclude socket upgrades, quality, crafting, refunds and other incidental costs.
- **Exalts per rare** starts at 20 as an editable planning allowance per piece. It makes no claim that the exact item is listed. Set it to 0 to leave rares unknown. Other currencies need a conversion rate. You can use **Generate builds** and **Price this draft** to override individual costs in whole units, including zero for confirmed free items.
- A spend limit excludes incomplete quotes and over-budget setups before simulations. Leave it blank to see unpriced builds. **Price breakdown** shows each source. The comparison keeps its original snapshot. A repeat reuses manual values and checks whether a refresh is due.

**Optimisation** tests up to 12 builds in total. With refinements enabled the PC can prepare up to 48 alternatives across eight main skills before selecting trials. The first pass explores different mains. The next pass prioritises the highest valid scores and tries new gear and supports with the leader’s tree when the brief permits. A second refinement explores additional routes. Each setup is tested against both enemies. Where possible, the calculator adjusts existing attribute choices and measures again. This is a bounded search with no guarantee that a later round improves the result.

Damage uses the selected pinnacle metric. New runs default to combined DPS. Older briefs without a metric use hit DPS. Speed ranks main uses per second. Defence uses the lowest physical, fire, cold or lightning maximum hit. Balanced uses the geometric mean of damage and defence. Compare chaos separately. Change the ranking or pin a baseline to see the trade-offs.

**Second skill** accepts an automatic pairing or a specific hit skill of the same attack or spell type using the same weapon. The worker reselects that group in PoB2 for a separate boss measurement. The 15-second estimate shares action time, mana and regeneration across both skills. Crossbow shots use a mean rate and mana cost across reloads. It prioritises a cooldown main with a filler, or opens with the second skill and tries to repeat it on the selected interval. Compare completed hits with the same window using the main alone. Check the timeline, required stances, charge generation, channel duration, hit overlap, conditional effects and DoT uptime in game. The estimate uses PoB2 hit DPS divided by uses per second. It cannot model every interaction.

### Enable once on Windows

Update the PC worker for these options. If simulations are already enabled, stop the old worker, pull the changes and restart the updated companion. A window on standby means another worker has the lock. Restart that companion to load the new code.

Use the linked PC and a trusted PoB2 installation. If you already built the app and a companion is running on 7321, leave it running. From the Exile folder run the following commands one at a time.

```powershell
git pull --ff-only
uv run --frozen python -m exile enable-simulations --worker
```

Choose the folder that contains `Launch.lua`, `lua51.dll` and `changelog.txt`. Exile provides the two matching [headless helpers](scripts/pob2/LICENSE.md) in memory when either is missing. Leave the PoB2 installation as it is.

Look for **PoB2 test passed** and **Connected to the linked simulation queue**. The second command checks the engine and processes queued jobs in this window independently of the web server. **Local queue only** means the current profile is unlinked. **Standby** means a worker already holds the profile lock. Only one updated worker can process simulations at a time. Keep the window open until the updated companion takes over on its next startup. Ctrl+C stops the foreground worker. The saved configuration persists.

For a full install or rebuild, exit the previous companion first. For a foreground server, press Ctrl+C in its window. For the background launcher, use its Stop action. Run these commands individually from the Exile checkout and stop if any fails.

```powershell
git pull --ff-only
uv sync --frozen --python 3.13
npm.cmd ci
npm.cmd run build
uv run --frozen python -m exile enable-simulations
uv run --frozen python -m exile serve
```

Use Node 22.18 or later. The folder picker needs the PoB2 engine directory containing `Launch.lua`, `lua51.dll`, `changelog.txt` and the matching dependencies. You can also pass its full path as a quoted argument after `enable-simulations`. Use an engine you trust. This runs its local Lua and native code. Avoid selecting your saved builds directory or the GUI bridge. The setup runs a synthetic Spark test before saving just the folder name in `%LOCALAPPDATA%\Exile\simulation-engine.txt`. If setup fails, check the chosen folder, version and Node installation. An optional `EXILE_POB_ENGINE` environment variable overrides the saved folder.

Leave the updated companion running or use the usual startup shortcut instead of the foreground server. Do not run both on port 7321. The game and PoB2 window can stay closed. To disable calculations, remove the saved path and any override, then restart the companion. This leaves account sync intact.

### Reading the comparison

- Every automatic run uses level 85. Default budgets are 108 ordinary and 8 ascendancy points for an ascended character. Adjust both for your quest and trial progress. These are hypothetical builds with generated gear. Imported level and reused gear remain available for manual exports.
- The worker selects up to 12 builds from the local catalogue and tests each against a normal enemy and pinnacle boss. The brief uses structured fields and keyword matching. It cannot submit files, scripts, a custom engine or an arbitrary PoB recipe to your PC.
- Rank by damage, maximum hit taken or known cost. **Pin baseline** shows changes against the selected build. Each result lists defences, supports, items and reported problems. Missing encounter pairs, changed setups and reported attribute, Spirit and first-cast mana failures are unranked. Some unsupported or zero-hit setups may be skipped entirely. A nonzero result does not guarantee that a skill can be used against a particular target.
- Normal enemy DPS measures hits. Mapping speed depends on play and layout. Boss DoT and combined DPS are shown separately when PoB2 provides them. The single-skill rhythm uses the longer of the reported cooldown and inverse skill rate. The mana estimate divides unreserved mana by net drain and ignores recovery other than regeneration. Multi-skill rotation timing, sustained uptime and conditional mechanics still need testing.
- **Review in Build Lab** opens a Concept for a ranked build. Review it before saving. **Save all results** downloads a private archive for further use. The history selector shows the latest 30 requests per character and league. Remove runs individually when finished. Simulation history is separate from account history and its backups.

### If a run stays queued

Check that the PC is awake, the updated companion is running, the local Spark test passed and the linked account has synced. Unlinked installations use a separate local `architect.sqlite3` queue. They cannot process phone requests. Demo mode never starts an engine. The linked companion checks about every 15 seconds and handles one job at a time. There is a limit of ten active jobs per account. A running job interrupted for ten minutes can be reclaimed up to two more times. Cancelling a run discards late results, even if a calculation is finishing locally. An interrupted or incompatible job can be retried after correcting setup.


## Generate builds from a brief

Choose **Architect → Generate** with an imported character. No saved PoB setup is required. The character’s class and ascendancy are editable defaults. Level 85 is the default. Select the imported level for a manual run using estimated allocated points. It leaves the actual character, stash and currency alone.

1. Pick **Automatic** and try `Movement + poison`, or select **Spark** and require `Rapid Casting`. Use a plus sign or comma between terms. The generator looks for each term across descriptions, equipment and passives. Movement, dash, spell, attack, projectile and melee terms constrain the main skill. Exclude unwanted names or mechanics in the second field. Text matches are leads. Check which effect actually enables an ailment, trigger or conversion.
2. Choose a priority, available sockets and point limits. **Build a unique gear set** fills supported armour and jewellery slots where possible. **Weapon and one unique** isolates the core interaction. To test a different skill on familiar equipment, use **Add simulations**, choose **Keep PoB armour and jewellery** and select that simulation. Its active armour and jewellery are copied without unique IDs. Weapons, skills, passives, encounter settings, notes and old numbers are discarded.
3. Choose an encounter or test both normal and pinnacle enemies. Select **Generate builds**. Inspect any draft's support conditions, equipped item text and passive order. Changing the brief clears drafts. A single **PoB XML** export uses the first encounter and contains no calculated statistics.
4. **Price this draft** shares whole change costs with Compare for this visit. A cap, including zero, excludes drafts with unknown or excessive total cost from both downloads. Blank leaves price unknown. Use zero only for confirmed free changes. Check gem levels, socket upgrades, exact rolls, reservations, refund costs and prices separately. Changing currency clears the cap and switches to separate prices.
5. **Download batch** saves all exportable drafts as one private `.xsearch`. Run the [updated Windows calculator](#generate-a-search) once for the batch. Bring the resulting `.xarch` back with **Add simulations**. Use **Compare** for the same main and encounter, or **Discovery** across skills. Check actual defences, damage, resource use, requirements and play feel before committing. Save a Build Lab draft only after review.

### What the search covers

The catalogue comes from [PoB2 revision faa9f4320f](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/faa9f4320f54276b69c5deafcae220f9be78c65c). It includes 589 active skill records, 661 support records and 507 unique records alongside 5,459 tree nodes. Counts include variants and reference-only entries. Item-granted skills, manually configured unique variants and non-damaging setups are available for lookup. Automatic generation focuses on level-eligible direct-hit attack and spell gems, rare templates, fixed unique variants and up to two active skills with zero gem quality. It omits flasks, charms, additional skill groups, alternate weapon sets, jewels, keystones and custom passive choices. Imported equipment is used only if explicitly selected.

A browser worker samples up to 16 promising main skills, tries alternative links, gear and routes, and returns up to 12 distinct drafts. It evaluates PoB skill-type expressions, added types, exclusion rules and support families. Modifier text and flat elemental resistance estimates help choose gear. Connected routes grow from the class and ascendancy starts within separate budgets. These are search heuristics. They cannot establish a best build, prove that a conditional effect is active or guarantee that an item is obtainable.

For generated batches the calculator checks PoB's selected main, active support effects, gem levels, item slots, tree and attribute choices. It skips changed loadouts and nonpositive main-hit results, reports skips by number and stops if nothing remains. It can redistribute existing +5 attribute choices toward shortfalls once and recalculates every adjusted draft. Remaining reported requirement failures are visible in Compare. Main-skill TotalDPS can miss secondary effects and sustained damage over time. Check the detailed PoB breakdown for these.

To rebuild the catalogue, use a clean checkout of the pinned upstream revision. Run `uv run python scripts/catalogue.py PATH_TO_POB2_SRC`, `uv run python scripts/ammunition.py PATH_TO_POB2_SRC` and `uv run python scripts/rare_pool.py PATH_TO_POB2_SRC` from Exile, passing its upstream `src` directory. The importer verifies the combined input digest and parses public data as text. Keep the map and gem lookup on the same revision when updating the data. See the [data notice](public/passive-map-license.txt).

## Compare a build

1. Choose a skill and encounter. Architect reads simulations attached to Build Lab plans for the same league and character. **Add simulations** also accepts local PoB2 XML, export codes in text files and measured `.xarch` files. Save an enabled main skill with positive TotalDPS in PoB2 first. An account import by itself has no simulated DPS.
2. Enter required skill, support or item names separated by `+` or commas. Each term must match an enabled gem or equipped item name. Pick a goal and add hard limits. Start with **Comfort** and a two-button limit to look for a simpler rotation. Try **Fortress** with a minimum energy shield, then **Damage** to see the trade-off.
3. Enter whole extra costs in **Prices & setup**. For an ordinary PoB export, enter the total change cost and the number of active buttons. Use zero only for a verified owned change. A blank spend limit leaves unknown costs visible. Any limit, including zero, excludes unpriced changes. **Value** always needs prices. A missing balance is unknown. Stash matches are name hints only. Check rolls, reservations and refund costs separately.
4. Choose a point or a ranked row and click **Set baseline**. The comparison shows differences from the pinned setup, even if subsequent constraints exclude it. Matching names in the same archive allow comparing the same setup in a second encounter. Open **Loadout, passive changes & encounter results** for details. Overlapping points remain individually selectable in the ranking.
5. **PoB export** downloads a copy. Open it as a separate build. **Review in Build Lab** opens a new Concept draft. Review costs and assumptions before saving. To keep a whole search in the account, attach its `.xarch` file to a plan assigned to this character. Local files, unsubmitted prices and filters are temporary. Leaving this view or changing character clears the working comparison.

## Generate a search

Expand **Generate a new search from this setup** on a selected result. Choose optional supports to test both enabled and disabled. Leave essential supports unchecked. Include other saved trees and equipment sets if available. Download the combinations as a private `.xsearch` file. These builds still need calculation.

On Windows, use a **trusted local copy** of the PoB2 engine containing `Launch.lua`, `lua51.dll`, `changelog.txt` and its dependencies. Only process your own trusted inputs. From the Exile checkout, pass full paths for the search and engine.

```powershell
uv run python scripts/architect.py "PATH_TO_SEARCH.xsearch" --engine "PATH_TO_ENGINE"
```

The calculator writes a new `.xarch` file next to the search. Choose a new file name if that destination already exists. Load the result with **Add simulations**. The calculator uses temporary build copies, strips import and notes sections, discards old statistics and checks the calculated level, class, ascendancy and main group. It leaves saved builds and the active PoB window alone. The hosted app never executes Lua. Keep searches, archives, exports and recipes private. Saving an attachment syncs it to the linked owner account.

Browser searches allow up to 128 combinations. A comparison can load up to 512 variants with a 24 MB expanded archive limit and a 1.5 million character limit per attachment. Split large searches. Test conditional effects and uptime in the game. A change in targeting, area or positioning can matter even when PoB displays identical DPS.

## Interpret the numbers

Only compare like configurations. The main skill, encounter label and tree version define the view. Separate exported builds can have different enemy levels, charge settings, gear, buffs or patches. Verify them before drawing conclusions. The graph uses PoB's main skill TotalDPS and physical maximum hit taken. Regeneration minus main skill mana expenditure ignores other casts and recovery effects. Button counts are supplied assumptions. Missing values fail explicit limits. The lowest elemental resistance and chaos resistance are checked separately. The app filters reported attribute, Spirit and first-cast mana failures and higher character levels. It cannot prove every equipment requirement, passive connection or rotation is achievable.

**How Architect compares builds** gives the scoring weights. Relative scores change as the eligible set changes. The search covers the supplied combinations. It does not enumerate the entire game or retrieve market prices.

## Advanced local recipes

For repeatable multi-encounter searches, the calculator also accepts a trusted local JSON recipe. Supply `assumptions`, a list of `bases` and an optional list of `axes`. Each base has a PoB2 XML `file`, `scenario`, `name` and manual `buttons` count. Each axis is a list of options. The calculator takes one option from each axis per base. Use a short unique name for each configuration and reuse it only for the corresponding setup in another encounter.

An option can add `buttons`, name additional purchases in `needs`, apply a `set` map of ElementTree paths to XML attributes, or `copy` a list of elements from a donor XML using `file`, `from` and `to`. Paths must each identify one element. Item replacements keep the destination ID. Resolve file paths relative to the recipe. The recipe can read local files and the engine contains executable code. Review both locally before running them. Never commit private recipes.

## Architect tools

Choose a character in Architect. **Generate**, **Field tests** and **Patch Detective** work immediately. For measured comparisons, add a PoB2 export with saved DPS or attach it to a Build Lab plan for that character and league. Prices, selections and loaded files last for this visit. Only explicit saves change account history.

### Discovery

Use **Find interactions** to combine names and mechanics with a plus sign or comma. For example, try `Spark + ignite`. Exile looks for all terms across active gems, class, ascendancy, equipped item text and allocated passives. **Exclude terms** removes matches. Compare's numeric limits and goal requirements still apply. The passive ideas below the results are text matches from the 1.0 tree. Check actual interactions and path cost in PoB.

**Generate combinations for this search** tries the saved skill sets, item sets and trees within a single export. Use the same damaging main socket group position across skill sets. Check up to 512 candidate combinations and narrow the terms to export up to 128 matching trials. Skills, prices, playstyle and requirements need verification after calculation. Download the search, calculate it with the [Windows calculator](#generate-a-search) and add the resulting archive. The calculator rejects a batch if any variant lacks positive main-skill DPS. Split problematic setups or adjust the source sets and retry.

### Upgrade Finder

Start with the equipment you actually have. Add alternate items to additional item sets in the same PoB file. **Generate swap trials** exports a baseline and replacements, each changing one occupied slot. Calculate the file and open its archive. Choose its baseline, then enter prices from that baseline in the selected currency. Enter zero only for verified ownership. The browser does not retrieve live prices or execute trades.

Upgrade Finder ranks positive gains per unit spent for DPS or physical maximum hit, with free gains first. Missing prices, changed skills, tree, jewel rolls, controls, level or more than one changed slot disqualify a comparison. Separate exports with different formatting or settings can fail this conservative check. Confirm the active weapon set, compatibility, sockets and rolls before using the result.

### Respec Planner

Choose a target across compatible measured builds. The starting point is the latest character import. Enter current in-game gold prices for regular and ascendancy refunds. Leave unknown prices blank. Review the IDs and verify requirements. The suggested order preserves graph connectivity on supported trees, with a count of spare points needed for that order. Specialised weapon sets, unknown paths and unsupported trees need manual review. Overrides, quest allowances and item-granted connectivity can affect the actual transition.

Check each replacement or mark **Reuse** for a confirmed copy. Stash and equipped matches by name are hints only. Review reservations and quantities. Gem reuse uses names and quantities, so check levels and quality. Prices apply to matching slots and rolls across targets. The cheapest eligible target uses the entered item and missing gem prices instead of the total change prices from Compare. Select the priority for spending or refund gold. Gold and orbs remain separate. Crafting, selling old gear and levelling costs are excluded.

### Field tests and Build DNA

Save a map or boss time in seconds, deaths, enjoyment and tags against the character import or selected simulation. A course label should distinguish tiers, bosses and important modifiers. Matching labels, imports, setup names, skills, encounters and simulation values group together. Medians omit missing times. Save separate labels for materially different setups.

The character journal holds up to 200 runs. Each save checks the current revision, preserves other journal fields and syncs through the existing account path. Removing a run excludes it from current results and preferences. Earlier revisions remain in account history and backups. Use the updated Windows companion and web client together to preserve these fields. A private backup is advisable before updating.

Build DNA learns from the selected character and league. The displayed mean is the actual rating. Each tag gets two neutral observations for ranking. Discovery converts the mean adjusted rating of shared tags to a 0–100 fit. Unrated setups sort at neutral. Automatic tags are name and button-count hints. Manual tags from the latest matching measured setup take precedence. Correct them as you log runs.

### Patch Detective

Paste English notes, optionally add mechanics to the watch list, and select **Check impact**. Results show original lines and matching equipment, skills, passives, loaded simulations and saved plans from this league. It supports native guides, active PoB sets and Architect archives. Inspection stops after 512 plan variants and reports incomplete coverage. Exact phrase matches can miss renamed mechanics and indirect changes. Review the surrounding patch text before rebuilding. Pasted notes stay in this panel and are discarded when you leave it.
