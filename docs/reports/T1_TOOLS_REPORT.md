# T1 report: who-can-close and why-refused (branch bonus/2026-12-11)

**Built.** Two GET actions, `tool-who-fn` (`index.whoCanClose`) and `tool-why-fn` (`index.whyRefused`), behind one `rovo:agent` "Agent Manager" (prompt file `src/rovo/prompts/agent-manager.txt`) and one `rovo:mcp` (own commit). Write-free reads: `readRecord` fails closed on a stale or partial listing, a missing head, key, gate or settings. Caller-scoped checks: `asUser()` GETs only; anything but a clean 200 is "can't see". No deploy, push, install or CLI change.

**Files.** New: `src/forge/tools.ts`, `src/forge/readonly.ts`, `src/rovo/prompts/agent-manager.txt`, tests `toolsRead`, `toolsNoWrites`, `toolsScope`, `toolsManifest`, `toolsMcp`. Edited: `manifest.yml` (+54), `src/index.ts` (+8).

**Results (run).** `npm test`: 775 passed, 48 files (baseline 737/43; 38 new). `npm run typecheck`: clean. `forge lint`: without `rovo:mcp` "No issues found"; with it, 0 errors and 1 warning: `The "app.rovo" field is now required when using rovo:skill or rovo:mcp modules. Update your manifest before 5 Jan 2027 to avoid future deployment failures.` (MANIFEST_INVALID_RULE). Not added.

**Scope vs production-2.1.0.** `git diff production-2.1.0 -- src/engine src/forge/validator.ts` is empty; under `test/` only added files (the earlier spot-flag test plus mine). Scopes, storage, runtime, app id, remotes and egress unchanged; Kestrel untouched. Both manifest tests pass.

**A4 boundary to test.**
1. No write: `toolsNoWrites` (matrix over the real `forgeKv`/`forgeBrowse` handlers, counted writes 0, non-GET Jira 0, plus control that counts a real write; import allowlist).
2. Fresh data: `toolsRead` "stale, partial or unfinished", "listing the head cannot vouch for"; `toolsNoWrites` stale case.
3. Verified caller: `toolsRead` callerOf and "no verified account ID".
4. Browse: "no browse on the governed project", "no browse on the ticket" (read count 0).
5. References: B4 tests (HELP-1 dropped, direct ask denied, throwing check, account IDs).
6. Engine text: B1 equality with `explain()` and `texts`.
7. Spot checks: "boundary 7" test.

**Not run.** Live Rovo or MCP, B6 to B11. `asUser()` refusal for a non-browsing account (needs a second account). Prompt `resource:` syntax passes lint (path is read) but was never deployed. No Codex review.

**Open risks.**
- The project refusal reuses "You can't see that ticket." (B3 says "the one line").
- Trusted lines carry the engine's general spot-check rule sentence, as the panel does; no draw.
- Account IDs unknown to settings are caught only if Atlassian-shaped.
- MCP context shape is unverified; mismatched or missing IDs refuse.
- Stale retries add up to about 0.9 s.

**Commits.** 431b473 (code, B1 to B4), a8410c2 (agent, actions, prompt, B5), 3943cbc (rovo:mcp), plus this report.
