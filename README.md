# Exile · Wraeclast Companion

A personal Path of Exile 2 PWA with a Windows companion, a local MCP server and optional Supabase replication. PoB2 performs all character downloads. Exile only reads the resulting JSON. Currency and stash entries are manual. The Build Lab never changes a character, the game or PoB.

## Open Exile

Use [Exile Architect](ARCHITECT.md) to generate and compare PoB2 experiments for an imported character. Open **Architect** in the app or **Compare in Architect** in Build Lab.

Start in [Generate](ARCHITECT.md#generate-builds-from-a-brief) to design fresh links, rare or unique equipment and connected passive routes without an existing PoB export. With [automatic simulations enabled](ARCHITECT.md#automatic-level-85-simulations), choose **Simulate at 85** to queue a brief for the Windows companion and compare measured builds on any signed-in device. Try `Witch and Crossbow` to [discover build interactions](ARCHITECT.md#discover-build-interactions) and compare Spirit-based Ballistas with conventional attacks. Use [weapon requirements and damage targets](ARCHITECT.md#weapon-requirements-and-damage-targets) to compare valid setups, inspect individual skill parts and model boss uptime. Try [gear, prices and refinement](ARCHITECT.md#gear-prices-and-refinement) for automatic PoE2Scout snapshots, iterative optimisation and optional two-skill boss rotations. Update and restart the companion before submitting new jobs. Manual exports remain available.

Open [Architect tools](ARCHITECT.md#architect-tools) to search saved alternatives, price single-slot swaps, plan refunds, record field tests, learn playstyle preferences or check pasted patch notes. Update and restart the Windows companion before editing journals from multiple clients. New journal entries can contain field runs that older versions do not understand.

Use **Campaign** to track the six-act PoE2 1.0 route. Select a character and pick an act. Each act expands independently. The numbered shortcuts focus one act. The search covers areas, objectives and rewards. Use **Permanent only** for a reward sweep and **Hide done** while playing. The story catch-up button leaves gold and optional steps unchecked. Optional steps never block completion.

Campaign checkmarks belong to the character journal and sync with the account. They are manual. No quest completions are inferred from level or gear. The route includes side areas, returns to town and waypoints. Review the in-app source links and follow the game’s quest markers if an encounter moves. After upgrading an existing checkout, rebuild the web app and restart the Windows companion to pick up support for campaign progress.

For a levelling guide, attach a PoE2 `.build` to a character plan in **Build Lab** and set its stage to **Active**. The guide follows the latest imported level. Use **Guide** on narrow screens. Mark the plan **Complete** when you switch builds. The original attachment stays available in Build Lab.

Optional plan annotations work without changing the original file. In Build guide, start sections with headings like `Level 20 · Upgrade`. In Skill interactions, write each granted skill and its supports on one line separated by `→`. In Research, use lines such as `1 · Node name · From start · #123` to match the one-based route position to a numeric passive ID for the appropriate tree. A matching node ID cannot confirm the selected attribute. Item and skill name matches are reminders only.

- [Hosted app](https://poe.gregular.org/) requires the linked owner's Supabase login. Public registration is closed. On the linked Windows PC, run `uv run python -m exile view-login` from this checkout to view the login privately. The browser holds the session in memory. A reload requires signing in again.
- [Windows companion](http://127.0.0.1:7321/) runs the importer and handles offline edits. Keep it running for new PoB downloads and queued changes. The hosted app updates automatically while open, or immediately through **Settings → Refresh account**.
- On Android, open the HTTPS app in Chrome and use the browser menu to install it. Only the app shell is available offline on the hosted site.

## Start on Windows

If port 7321 is busy, check [the local companion](http://127.0.0.1:7321/). If Exile is running, [enable simulations alongside it](ARCHITECT.md#enable-once-on-windows) without starting a second server. The standard PoB2 installation does not need any extra Lua files.

Use PowerShell in the checkout. Install Node 22.18+ and uv, then run the following once.

```powershell
uv sync --frozen --python 3.13
npm.cmd ci
npm.cmd run build
.\scripts\Exile.ps1 Start
```

Open [the local companion](http://127.0.0.1:7321/). Use the browser’s install option for a standalone window. For a foreground server use `uv run python -m exile serve`. For a temporary synthetic account use `uv run python -m exile demo --port 7322` and visit [the demo](http://127.0.0.1:7322/). Demo data is discarded on exit. For development, run `npm run dev` alongside the companion. Leave both Vite variables unset for localhost.

| PowerShell command | Effect |
| --- | --- |
| `.\scripts\Exile.ps1 Status` | Check watcher, cloud and queue |
| `.\scripts\Exile.ps1 Retry` | Re-read the response and attempt sync immediately |
| `.\scripts\Exile.ps1 Stop` | Stop this checkout’s background watcher |
| `.\scripts\Exile.ps1 EnableStartup` | Opt into a current-user Startup shortcut |
| `.\scripts\Exile.ps1 DisableStartup` | Remove only the Exile shortcut |
| `.\scripts\Exile.ps1 RegisterMCP` | Register the absolute stdio launcher with Codex |
| `uv run python -m exile view-login` | Open a temporary local window for the linked app login |

Rebuild after frontend changes. Restart after Python or worker settings changes. Keep the checkout in place while startup or MCP uses its paths. Re-register after moving. Closing a browser tab leaves the watcher running. Keep the service bound to loopback. The local app trusts this PC’s users and processes. It checks Host and browser origin, requires a custom header and serves no cross-origin API. Do not expose it through a tunnel or port forward.

## Use your account

1. In PoB2 use its native importer to download an individual character. The watcher checks `%APPDATA%\Path of Building Community (PoE2)\poe_api_response.json` on startup and every second. PoEAPI.lua overwrites that file for different endpoints. Roster responses are skipped. Wait for a successful import before the next download because a response replaced between polls cannot be recovered. Use **Settings → Retry sync** for a manual read.
2. **Characters** supports league, class, ascendancy and name filters. Inspect equipment or skills by hovering, focusing or tapping. Expand sockets, runes and full imported fields for detail. Compare two snapshots of one character. Old data is marked stale after 48 hours. Timestamps come from file modification time. A canonical SHA-256 digest prevents duplicate snapshots. A repeated identical download does not create another history entry.
3. **Stash** accepts English Ctrl+C item text, optional tab locations and item assignments. An em dash means no balance recorded. All leagues sums tracked balances by currency. Filter by league for spending decisions. Change an absolute balance with a reason to append a transaction.
4. **Build Lab** stores experiments, goals, budgets and missing purchases. Link only official trade URLs. Import a JSON PoE2 `.build`, PoB XML or compressed export code. The preview summarizes readable sections and keeps the original text as a downloadable attachment. Review attached files for private information before saving. Limits are 1.5 million characters of source and 5 MB decompressed for codes. Mark plans **Active** to display them on Overview.
5. Character data and PoB simulations are separate. The optional **PoB simulation** control reads the active GUI through the existing `Documents\PoB2\upstream\client.py` bridge. Set `EXILE_POB_BRIDGE` if that checkout moves. Verify the active build before using numbers. Missing tree labels fall back to node IDs and class codes. No PoB OAuth tokens are read.

## Visual stash

Use **Stash tab** or **List** in Items, Uniques and Currency. Hover or keyboard-focus a slot for details. Tap or select a recorded item to see the full entry and editing controls. Only an explicit save changes your records. These are manual records. Character imports do not synchronise an in-game stash.

- **Items** packs equipment, jewels, gems and other copied items into a grid. The desktop layout uses 12 columns with 8 on small screens. Use locations like `Gear · A4` and `Gear · B1` to group entries under Gear. Inventory sizes come from the index where available. The grid arranges items for display and preserves the location text.
- **Uniques** shows recorded copies first, with separate entries for duplicate rolls. Browse the dimmed reference catalogue by family, name or base. **No entry** means there is no matching manual record in the selected leagues. The index can include legacy items and omit newer ones.
- **Currency** shows one league at a time. Roman numerals distinguish crafting tiers. Select an empty slot to start a balance or a recorded slot for details and history. A dash means unknown. A recorded zero stays visible. Large stacks use compact labels with exact values in the details. Custom currencies appear below the fixed groups.

The app caches a public item index built from [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2/tree/a025aebee21c7cda8076186806df482bba791204/renderer/public/data/en). See the [notice](public/stash-license.txt). Run `uv run python scripts/stash_index.py` to regenerate it from the verified public source. Name matching runs locally. The browser requests visible artwork from static game CDN links with the page referrer suppressed. Unavailable illustrations use symbols. No account data is bundled in the index.

## Character inspector

Open **Characters** and select an import. Use **List** in each tab to see the same items, skills or tracked passive allocations as text.

- **Equipment** places gear by slot, with flasks and charms below. Swaps and jewels have separate entries. Hover or focus an item, pin the details to keep them visible, or tap for a close-up on a phone.
- **Skills** lines up each skill with its reported sockets. Empty rings mark gaps. Select a support to read its own modifiers. Item and gem images load on demand from static `web.poecdn.com` links in the import, with the page referrer suppressed. Offline or missing artwork uses symbols.
- **Passives** opens on your allocated path. Hover for details. Drag to pan and scroll or pinch to zoom. Search by name, stat or ID and press Enter to jump between matches. With the map focused, arrow keys pan, plus and minus zoom and Home resets the view. Gold tracks allocations and class starts. Blue identifies weapon sets.

### Campaign and tree together

Choose an act in **Campaign** and select **Skill tree**. You can also use **Act guide** in **Characters → Passives → Tree** on the latest compatible import. The checklist opens automatically for an active guide with mapped passive points. It sits beside the tree, including in full screen, and below it on narrow screens.

Choose an act number, use **Hide done** to clear checked stops from view, or select the pinned area name to jump to the next story or permanent step. The checklist scrolls independently and uses the same character progress as Campaign. Passive **Undo**, **Reset to import** and new imports leave checkmarks intact.

### Tracking passive points between imports

On the latest snapshot, click or tap a passive to mark it allocated. Click again to remove it, including points in the import. Enter toggles the selected node when the map is focused. Switch **Track clicks** to **Inspect only** to explore without recording changes. **Undo** reverses the last action. **Reset to import** clears your changes. Historical snapshots are view-only.

An active guide with numbered tree IDs adds a dashed green route. Select the next point’s name to find it. Taking that point or using **Allocate next** advances the marker and centres the next recommendation. Earlier gaps take priority. The Campaign guide uses the same tracked points. This is a checklist and does not enforce path connectivity, available points or attribute requirements.

Clicks sync in the private character journal against one snapshot. They leave game data, import history, build files and calculations untouched. The next snapshot supersedes them. A newer identical download also resets synced marks without duplicating the snapshot. Retrying sync on the same file preserves progress. Rebuild the app and restart the Windows companion after updating its Python code.

The version 1.0 map uses original symbols and positions, connections and labels from [Path of Building Community PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/faa9f4320f54276b69c5deafcae220f9be78c65c). See the [notice](public/passive-map-license.txt). Unmatched IDs stay in the list. Imports without a compatible map open the list automatically. To regenerate the public map, run `uv run python scripts/passive_map.py`. It verifies the pinned source digest and reads no account files. The app caches the public map with the shell.

## Build inspector

Open a saved plan in **Build Lab**, **Overview** or **Campaign**. Use **Edit plan** to change it. **Build plans** returns to the list with your search and stage filter intact. **View character** opens the separate import when the character name and league match.

- **Equipment** and **Skills** use the character inspector's slots, linked supports and list views for the planned setup. A levelling guide starts at the linked character's level. Choose **Guide level** to preview a different level or all entries. Unassigned guides start at **All levels**.
- **Passives** shows planned points on the 1.0 map where IDs are available. Use **Jump to guide point** for numbered routes. The list preserves unmapped entries. Inspecting a plan never records allocations or campaign progress.
- PoB XML and codes use the saved active sets and enabled skills. **Stats** displays saved simulation results when present. Choose **Variant** for a different setup or encounter in an Architect archive. Exile does not recalculate the export.
- **Guide** collects notes, skill interactions and research. **Shopping** shows recorded ownership, costs and trade links. Only available sections appear. You can still read a manual plan or download an unrecognised attachment.

### Gem names

Exile resolves native guide IDs against the game's identifiers and PoB XML against PoB's own identifiers. The two can have different meanings even when spelled identically. The mapping is bundled locally, so saved attachments stay unchanged. Unknown IDs fall back to a readable label.

Run `uv run python scripts/gem_names.py` to rebuild the name index from the pinned public PoB2 source. To update the catalogue, review the upstream revision and digest in that script and run the guide tests. See the [data notice](public/passive-map-license.txt).

## AI assistant

Use [AGENTS.md](AGENTS.md) for the queries and write rules. Restart the MCP client or start a fresh Codex chat after registration. Check with `codex mcp get exile-account`. Remove with `codex mcp remove exile-account`. The server runs over stdio, reads the Windows user's SQLite database, and records writes even when cloud sync is offline. Leave the companion running for automatic import and replication.

For an eligible private ChatGPT app, use the [OpenAI Secure MCP Tunnel guide](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) with a private stdio profile. Use the exact command and arguments shown by `codex mcp get exile-account`. Configure the tunnel for the owner's private app only. Run `tunnel-client doctor --profile exile-account --explain` and `tunnel-client run --profile exile-account` after configuration. Check discovery and `get_sync_status` before enabling writes. This requires a separate ChatGPT connection. Keep tunnel credentials outside Git. Never publish the stdio process as an unauthenticated endpoint.

## Backup and recovery

Private data lives in `%LOCALAPPDATA%\Exile\account.sqlite3`. Override the folder with `EXILE_HOME` for isolated testing. Keep backups on protected storage outside Git. The database and JSON exports contain full responses, notes and attachments in plaintext. Credentials are separate.

```powershell
$backup = Join-Path $env:LOCALAPPDATA ("Exile-backup-" + (Get-Date -Format yyyyMMdd-HHmmss) + ".sqlite3")
uv run python -m exile backup $backup
```

**Settings → Export private account** also downloads JSON, including all revisions visible to this client. Refresh before exporting. Local exports include archived conflicts. For recovery, stop Exile and close MCP clients. Move the existing database to a safe backup location. Restore refuses to replace an existing database. Use either a SQLite backup or an unmodified Exile JSON export.

```powershell
uv run python -m exile restore $backup
.\scripts\Exile.ps1 Start
.\scripts\Exile.ps1 Status
```

Verify history locally before enabling cloud sync. SQLite restores preserve the account binding and sync cursor. For cloud loss or migration to a different dedicated project, recover a JSON export in a fresh profile, authorize the new owner, then link. JSON rows are queued again and reconcile by event ID. A cloud-only recovery can also start from an empty profile linked to the original account. Unsynced local changes require a local backup. Restore never resets the remote database.

## Test

Docker is required for the isolated policy test. Chromium checks use a temporary account on port 7349. The cloud bundle test uses mocked HTTP on port 7350. The private-file test skips when no matching local response exists.

```powershell
uv run python -m pytest -q
uv run python tests/rls.py
npm test
npm run build
npx playwright install chromium
npm run e2e
node scripts/test-cloud.mjs
```

See [cloud deployment](DEPLOYMENT.md) and [progress](PROGRESS.md) for release steps and verification limits.
