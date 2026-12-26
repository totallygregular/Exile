# Exile Architect

Open **Architect** at [poe.gregular.org](https://poe.gregular.org/) or in the Windows companion. Choose the league and character. The import date matters. Check the equipment and passive changes if you have updated the character since the simulation.

## Generate builds from a brief

Choose **Architect → Generate** with an imported character. No saved PoB setup is required. The generator takes the character's class, ascendancy, level and an estimate of allocated points. It leaves the actual character, stash and currency alone.

1. Pick **Automatic** and try `Movement + poison`, or select **Spark** and require `Rapid Casting`. Use a plus sign or comma between terms. The generator looks for each term across descriptions, equipment and passives. Movement, dash, spell, attack, projectile and melee terms constrain the main skill. Exclude unwanted names or mechanics in the second field. Text matches are leads. Check which effect actually enables an ailment, trigger or conversion.
2. Choose a priority, available sockets and point limits. **Build a unique gear set** fills supported armour and jewellery slots where possible. **Weapon and one unique** isolates the core interaction. To test a different skill on familiar equipment, use **Add simulations**, choose **Keep PoB armour and jewellery** and select that simulation. Its active armour and jewellery are copied without unique IDs. Weapons, skills, passives, encounter settings, notes and old numbers are discarded.
3. Choose an encounter or test both normal and pinnacle enemies. Select **Generate builds**. Inspect any draft's support conditions, equipped item text and passive order. Changing the brief clears drafts. A single **PoB XML** export uses the first encounter and contains no calculated statistics.
4. **Price this draft** shares whole change costs with Compare for this visit. A cap, including zero, excludes drafts with unknown or excessive total cost from both downloads. Blank leaves price unknown. Use zero only for confirmed free changes. Check gem levels, socket upgrades, exact rolls, reservations, refund costs and prices separately. Changing currency clears the cap and switches to separate prices.
5. **Download batch** saves all exportable drafts as one private `.xsearch`. Run the [updated Windows calculator](#generate-a-search) once for the batch. Bring the resulting `.xarch` back with **Add simulations**. Use **Compare** for the same main and encounter, or **Discovery** across skills. Check actual defences, damage, resource use, requirements and play feel before committing. Save a Build Lab draft only after review.

### What the search covers

The catalogue comes from [PoB2 revision faa9f4320f](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/faa9f4320f54276b69c5deafcae220f9be78c65c). It includes 589 active skill records, 661 support records and 507 unique records alongside 5,459 tree nodes. Counts include variants and reference-only entries. Item-granted skills, manually configured unique variants and non-damaging setups are available for lookup. Automatic generation focuses on level-eligible direct-hit attack and spell gems, fixed unique variants and a single active skill at zero quality. It omits flasks, charms, extra skill groups, alternate weapon sets, jewels, keystones and custom passive choices. Imported equipment is used only if explicitly selected.

A browser worker samples up to 16 promising main skills, tries alternative links, gear and routes, and returns up to 12 distinct drafts. It evaluates PoB skill-type expressions, added types, exclusion rules and support families. Modifier text and flat elemental resistance estimates help choose gear. Connected routes grow from the class and ascendancy starts within separate budgets. These are search heuristics. They cannot establish a best build, prove that a conditional effect is active or guarantee that an item is obtainable.

For generated batches the calculator checks PoB's selected main, active support effects, gem levels, item slots, tree and attribute choices. It skips changed loadouts and nonpositive main-hit results, reports skips by number and stops if nothing remains. It can redistribute existing +5 attribute choices toward shortfalls once and recalculates every adjusted draft. Remaining reported requirement failures are visible in Compare. Main-skill TotalDPS can miss secondary effects and sustained damage over time. Check the detailed PoB breakdown for these.

To rebuild the catalogue, use a clean checkout of the pinned upstream revision. Run `uv run python scripts/catalogue.py PATH_TO_POB2_SRC` from Exile, passing its upstream `src` directory. The importer verifies the combined input digest and parses public data as text. Keep the map and gem lookup on the same revision when updating the data. See the [data notice](public/passive-map-license.txt).

## Compare a build

1. Choose a skill and encounter. Architect reads simulations attached to Build Lab plans for the same league and character. **Add simulations** also accepts local PoB2 XML, export codes in text files and measured `.xarch` files. Save an enabled main skill with positive TotalDPS in PoB2 first. An account import by itself has no simulated DPS.
2. Enter required skill, support or item names separated by `+` or commas. Each term must match an enabled gem or equipped item name. Pick a goal and add hard limits. Start with **Comfort** and a two-button limit to look for a simpler rotation. Try **Fortress** with a minimum energy shield, then **Damage** to see the trade-off.
3. Enter whole extra costs in **Prices & setup**. For an ordinary PoB export, enter the total change cost and the number of active buttons. Use zero only for a verified owned change. A blank spend limit leaves unknown costs visible. Any limit, including zero, excludes unpriced changes. **Value** always needs prices. A missing balance is unknown. Stash matches are name hints only. Check rolls, reservations and refund costs separately.
4. Choose a point or a ranked row and click **Set baseline**. The comparison shows differences from the pinned setup, even if subsequent constraints exclude it. Matching names in the same archive allow comparing the same setup in a second encounter. Open **Loadout, passive changes & encounter results** for details. Overlapping points remain individually selectable in the ranking.
5. **PoB export** downloads a copy. Open it as a separate build. **Review in Build Lab** opens a new Concept draft. Review costs and assumptions before saving. To keep a whole search in the account, attach its `.xarch` file to a plan assigned to this character. Local files, prices and filters are temporary. Leaving this view or changing character clears the working comparison.

## Generate a search

Expand **Generate a new search from this setup** on a selected result. Choose optional supports to test both enabled and disabled. Leave essential supports unchecked. Include other saved trees and equipment sets if available. Download the combinations as a private `.xsearch` file. These builds still need calculation.

On Windows, use a **trusted local copy** of the PoB2 engine containing `HeadlessWrapper.lua`, its dependencies, `lua51.dll` and `changelog.txt`. Only process your own trusted inputs. From the Exile checkout, pass full paths for the search and engine.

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
