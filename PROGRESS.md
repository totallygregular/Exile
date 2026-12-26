# Exile implementation checklist

The repository began empty. Keep private downloads, account databases and secrets outside this checkout.

- [x] Inspect native PoEAPI.lua writer, ImportTab.lua, private response shape, PoB bridge and .build samples.
- [x] Discover ascendancy and unique weapon interactions, compare across ascendancies and focus a brief on one pairing. Tested Spirit scaling, both Ballista projectile profiles and reservation estimates on synthetic level 85 PoB2 builds. In-game overlap and uptime remain unverified.
- [x] Weapon checks, ammunition validation, offence-aware routes and affixes, main skill profiles, conditional damage estimates and optional level 85 targets. Tested synthetic encounter pairs with the pinned PoB2 engine on Linux. Confirm the updated worker on Windows and verify conditional interactions in game.
- [x] Level 85 rare templates, automatic PoE2Scout snapshots with explicit price sources, feedback-guided PoB2 trials and two-skill boss timelines. Synthetic tests used the pinned PoB2 data and LuaJIT on Linux. Actual costs and conditional effects need player review.
- [x] Opt-in PoB2 simulation worker, dedicated owner queue, level 85 comparison, cost snapshots, skill cadence and Build Lab preview. Local synthetic PoB2 tests used a Linux LuaJIT harness. Run the bundled Windows setup test on the target PC.
- [x] Windows sync, local persistence, retry, backup and restore
- [x] Supabase migration, private owner access, offline queue and conflict handling
- [x] Local MCP tool suite and bridge integration
- [x] Account overview, roster and inspector
- [x] Visual loadout, linked supports and interactive 1.0 passive map with optional guide overlay, touch details and list views
- [x] Per-snapshot passive tracking, automatic guide advancement, undo and import reset, shared with Campaign
- [x] Act checklist alongside the passive tree, selected-act shortcut, full-screen and mobile layouts, and shared journal saves
- [x] Manual league stash, currency ledger, build lab and file support
- [x] Read-only Build Inspector for saved plans, guide levels, visual loadouts, planned passive routes, PoB results, Architect variants and shopping lists
- [x] Visual stash grid, unique catalogue and per-league currency slots with keyboard, touch and list access
- [x] Architect character and encounter selection, PoB2 variant generator and offline Windows calculator
- [x] Catalogue-driven build generation, connected passive routing, multi-encounter batches, local link validation and attribute recalculation
- [x] Interactive damage, survival, comfort and price comparisons, Build Lab drafts, private archive support and fixture tests
- [x] Architect discovery across saved alternatives, controlled item swaps, respec budgets and passive ordering
- [x] Field test journal and Build DNA ranking, patch note matching against character and saved plans
- [x] Synthetic tests for search downloads, upgrade controls, respec pricing and order, journal persistence, mobile views and patch evidence
- [x] Six-act campaign checklist, per-character journal progress, milestone guide and equipment, support and passive comparisons
- [x] Fixture checks for character isolation, revision conflicts, permanent rewards, optional steps, search and mobile guide
- [x] Installable frontend, original art, mobile and ultrawide refinement
- [x] Automated importer, MCP, PostgreSQL RLS and browser checks
- [x] CI, gated Pages workflow, runbook and agent instructions
- [x] Dedicated Supabase Free project in Sydney, SQL migration, one allowed owner, registration closed and live access policy checks.
- [x] Verified private import and first sync, owner sign-in and sign-out, and zero pending changes. Linked the local MCP client.
- [x] Published the reviewed source. [GitHub Actions checks](https://github.com/totallygregular/Exile/actions/runs/50269532329) and [first deployment](https://github.com/totallygregular/Exile/actions/runs/50269588192) passed.
- [x] Verified Pages domain binding before adding only the approved poe CNAME. Verified the existing 20 DNS entries remained in place and all four authoritative nameservers returned the new record. Set the dedicated Auth site URL to HTTPS.
- [x] [Deployed HTTPS login guard](https://github.com/totallygregular/Exile/actions/runs/50270462659). Verified the HTTP response exposed no credential fields or data requests before TLS issuance.
- [x] Restored a real SQLite backup and a hosted JSON export into isolated profiles. Compared every event with the original and removed temporary exports. Closed Windows backup handles explicitly and tested invalid restores.
- [x] Local checks passed for 7 Python tests including the private import and 20 stdio tools, 5 frontend unit tests, 5 Chromium flows, a simulated cloud build and isolated PostgreSQL access policies.
- [x] GitHub approved the certificate for [poe.gregular.org](https://poe.gregular.org/) and HTTPS enforcement is enabled. Verified the certificate on every resolved IPv4 address.
- [x] Matched the deployed script to the tested production bundle. Confirmed anonymous visitors received only the sign-in shell with no account requests, including an offline reload. Verified owner validation preceded private reads, inspected the synced character at mobile width, signed out and checked reload and cache isolation.
- [x] Replayed the registered Codex stdio command from an unrelated directory and matched the private PoB2 response. [Expanded CI checks](https://github.com/totallygregular/Exile/actions/runs/50271761010) passed.
- [x] Verified HTTP redirects to HTTPS. Checked the 27 published files against the reviewed cloud build. Previewed local PoE2 guides and PoB XML exports in an isolated browser with uploads disabled.

The local regression suite includes a synthetic PoB bridge. Live calculations require the active PoB2 GUI bridge. Mobile and ultrawide checks use browser viewports. Windows startup is opt-in. ChatGPT requires a separate private MCP connection.
