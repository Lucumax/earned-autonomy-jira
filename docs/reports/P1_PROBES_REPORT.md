# P1 probes report (2026-12-11, development only)

V = seen, I = inference. Evidence folder: `docs/evidence/bonus-2026-12/probes/`. Detail: `docs/PROBES.md`, section "Bonus-round probes, Dec 2026".

## Verdicts
- **7a GO**: 10 of 10 questions ran the action (`rovo_logs_raw.txt` (kept locally, not in the repository: they contain an account ID)). V. The prompt forced call-first, so this is obedience, not tool choice.
- **7b Rovo FALLBACK**: `context.accountId` and `principal.accountId` both equal the asker (V, one account). `asUser()` read works (200). `/permissions/check` via `asApp()` gives 403 for Forge apps (V), so the browse check must be `asUser()`. Refusal for a non-browsing account NOT RUN (one human account). No confirmation card seen for GET (V).
- **7b MCP NOT RUN**, needs 7e.
- **7c recorded**: no new scope; deploy 2.24.0 (minor, major stays 2); no `--upgrade` demanded (`7c_deploy.txt`). Surprise: CLI 14.2.0 lint rejects `app.rovo`, required from 5 Jan 2027.
- **7d GO**: walter-dev has no Ask Rovo button (V). With both modules, the gate refused a Kestrel close ("Needs review: Kestrel is not yet trusted for Hardware."), panel, Agents page and admin page loaded (`7d_*.jpg`).
- **7e NOT RUN**: admin switch and OAuth consent are Walter's (`7e_endpoint.txt`).
- **7f GO**: 474ac65 tree deployed to development as 2.25.0, no upgrade asked, same refusal text (`7f_rollback.txt`).
- **8 docs only**: no status label, needs a hosted A2A 1.0 server, acting account unclear (`8_agent_connector_docs.txt`). Heron stays out.

## Walter must do
1. 7e: Atlassian Administration, one-atlas-ezxx org, Apps, Sites, one-atlas-ezxx, Connected apps, "EA bonus probe", View app details, TOOLS, "Expose tools to MCP-compatible apps", Enable tools. Then run `npx @modelcontextprotocol/inspector`, Streamable HTTP, URL `https://mcp.atlassian.com/forge/abf794ad-eeb1-450d-b899-b64399b2d1db`, approve the OAuth consent, list tools, call `probe-echo` with issueKey HELP-59. Then tell me; `forge logs -e development` in `probe/rovo-probe` shows the acting account.
2. 7b refusal: ask the probe agent about a ticket from an account that cannot browse it.

## Not run and why
7e and MCP half of 7b (admin switch, consent). 7b refusal case (no second account; creating users not approved). The 10 questions were not run on a frozen fixture (that is B6).

## Installed now
- EA bonus probe (abf794ad...): development, one-atlas-ezxx, 2.3.0.
- Earned Autonomy: development, walter-dev, 2.25.0 (474ac65 tree). Production one-atlas-ezxx untouched, still major 2.
- Kestrel: untouched.
- Registered the probe in the walter-dev developer space.
- Probe branch commit: see below.
