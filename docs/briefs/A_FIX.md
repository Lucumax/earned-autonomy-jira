# Brief A-fix: close Codex engine review R1 (Sonnet worker)

Written Wed Dec 9 2026 about 00:30 ET by the orchestrator. Repo: this folder, branch `build/overnight-2026-12-09`. Local only, no push.

Read `docs/reviews/CODEX_ENGINE_R1.md` (15 findings: 12 BLOCKER, 3 MAJOR, verdict FIX FIRST), `docs/reports/ENGINE_REPORT.md`, `docs/spec/SPEC.md` section 5, 7, 10, 12.

## You own
`src/engine/**`, `test/engine/**`, `docs/reports/ENGINE_REPORT.md`, `docs/reviews/ENGINE_FIX_LOG.md`. Three other workers are building ON the engine right now (replay/** uses it as the ladder policy; static/agents-ui/** renders golden-path snapshots; src/forge/** calls `closeDecision` and the state functions). So: keep every exported name and the golden-path snapshot shape stable. If a fix needs a signature change, add the new required input in a backward-visible way (a new required field is fine if TypeScript will flag every caller), and list each changed export in ENGINE_FIX_LOG.md under "API changes" so the orchestrator can tell the other workers.

## Rule for every finding (H21: reproduce before fixing)
For each finding: write the failing test from Codex's scenario first and see it fail; fix; see it pass. If a scenario does not reproduce, write the test anyway, keep it, and say "did not reproduce" with the reason. Then rerun the whole suite and the A2 property tests (1,000 runs each). Strengthen the A2 duplicate generator so duplicates sort on either side of the original (finding 15), and make the A7 ten-run test reset the previous run's ledger and reseed (finding 14).

Guidance per finding (Codex's fixes are a starting point; the spec wins):
1. `closeDecision` must check the binding is for THIS issue and that its deployment is explicitly current; missing deployment info refuses (never passes).
2. Standard binding requires the stable Jira issue ID; without it, the ticket is not bindable for a Trusted close (it goes to review). Never hash a fallback.
3. Row-2 (allowlist) closes never give credit, even if the closer is also a listed reviewer; credit needs a row-3 person close.
4. Credit is linked to the specific panel action that caused the close (the Approve immediately preceding the close in the same cycle, with no intervening Approve with changes, Send back or agent write).
5. A counted reopen is evaluated against the recorded close (binding, captured requester, cycle), not current issue fields; dedupe by changelog event; a reopen after a new grant still costs the grant if it falls within 30 days of the close it reopens.
6. Resolution changes are identified by changelog ID, not timestamp.
7. A bound close with an unresolved closer puts the cell in Hold until reconcile resolves the author.
8. Roster writes are accepted only from verified system discovery (an `app` account seen acting) or an admin action with admin identity; never from an agent; a person's account can never be added to the roster by discovery.
9. Demo provenance is stamped at ingestion; a grant must match the active preset and the sample project; Reset deletes all Demo grants and evidence; switching to Standard never revives Demo grants.
10. Row 8: if the closer is on the cached roster, refuse even if a lookup says `atlassian`.
11. Reconcile targets come from close evidence in the last 35 days, including tickets that are open now.
12. A cache miss on a person's account type triggers the lookup; only a failed lookup during a storage outage may refuse a person (row 8).
13. Demo spot-check fixture IDs come from the seed (by key), not from a hard-coded project prefix; the golden-path step labels render computed counts.

## Done when
`npm test` and `npm run typecheck` pass (run them; paste the summary into ENGINE_FIX_LOG.md), every finding has a line in ENGINE_FIX_LOG.md (reproduced yes or no, test name, fix file). Commit only your paths (if git reports an index.lock, wait and retry), message `engine: close Codex R1 findings (12 blockers, 3 majors)`, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Final reply 150 to 250 words: per finding fixed or not, the API changes, anything you disagree with and why.
