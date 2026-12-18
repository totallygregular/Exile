# Exile Architect

Open **Architect** at [poe.gregular.org](https://poe.gregular.org/) or in the Windows companion. Choose the league and character. The import date matters. Check the equipment and passive changes if you have updated the character since the simulation.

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
