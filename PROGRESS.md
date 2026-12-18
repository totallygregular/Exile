# Exile implementation checklist

The repository began empty. Keep private downloads, account databases and secrets outside this checkout.

- [x] Inspect native PoEAPI.lua writer, ImportTab.lua, private response shape, PoB bridge and .build samples.
- [x] Windows sync, local persistence, retry, backup and restore
- [x] Supabase migration, private owner access, offline queue and conflict handling
- [x] Local MCP tool suite and bridge integration
- [x] Account overview, roster and inspector
- [x] Manual league stash, currency ledger, build lab and file support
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
- [ ] Verify deployed HTTPS, anonymous sign-in screen and owner access.

The local regression suite includes a synthetic PoB bridge. Live calculations require the active PoB2 GUI bridge. Mobile and ultrawide checks use browser viewports. Windows startup is opt-in. ChatGPT requires a separate private MCP connection.
