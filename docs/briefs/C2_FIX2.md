# C2_FIX2: Forge layer round 3 (final, H21) — orchestrator brief, Wed Dec 9 2026 about 11:50 ET

Input: docs/reviews/CODEX_FORGE_R2.md (Codex R2 on 6766f0d: FIX FIRST). Earlier: docs/briefs/C2_FIX.md and its addendum (still binding), docs/reviews/FORGE_FIX_LOG.md.
This is the last fix round before live probes. After it, only a Codex confirm runs; new design goes through Walter.

## Rules (unchanged)
- Paths: src/forge/**, src/admin/**, src/index.ts, kestrel/**, manifest.yml, test/forge/**, docs/reviews/FORGE_FIX_LOG.md, docs/reports/FORGE_REPORT.md, docs/PROBES.md. Never edit src/engine/** (an engine bug gets a failing test under test/forge/findings and that item stops).
- No forge login, register, deploy, install or tunnel. Never upgrade @forge/cli (stays 14.2.0) or Node.
- Every fix starts as a failing regression test in test/forge/codexR2.test.ts. Verify any Forge API you newly rely on against developer.atlassian.com with WebFetch and cite it.
- Run whole-repo `npx vitest run` and `npm run typecheck`; commit only your paths as `forge: close Codex R2 findings` with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Local only, never push.

## Orchestrator decisions (binding)
1. Commit condition (R1 #1): replace the event-count condition with a monotonic revision number on the ledger-head entity, bumped by every write including deletions. The storage self-test must (a) after a successful commit read back BOTH the plain key and the entity record; (b) for a stale condition, assert the rejection is the documented condition-failure error (by code), then read back both records unchanged; anything else is a FAIL, not a pass. Codex cites the Forge transaction API page: confirm what it says and record the citation in FORGE_REPORT.md.
2. Validator facts (R1 #2): one Jira read for request type and assignee. Three states: readable value, explicit null (an unassignment in this transition: treat as a handoff, the close does not pass on the agent's grant), unreadable (missing field, error, timeout: Hold). Never map unreadable to null.
3. Changelog (R1 #3): no nearest-entry fallback. Exact changelog entry or nothing: a missing entry gives no credit and queues the close for reconcile.
4. Approve-to-close (R1 #4): the panel binds the close it issued by the exact transition/changelog identity it gets back, never by reviewer plus time window. When the trigger arrives first, the confirmation is stamped at the time it is written (after the close), never back-dated; add the trigger-first and panel-first orderings as tests, each earning exactly one credit.
5. Reconcile (R1 #5): an empty page that is not marked final is an error. A failed read never leaves a cell more open than before: a cell whose facts could not be read Holds until a successful read.
6. Trigger (R1 #8): ordinary unbound human and automation closes are recorded (decision log and discovery), not skipped.
7. Admin (R1 #10): every admin write checks ADMINISTER server-side; being on the app's admin list is not enough.
8. Setup check (R1 #11): a path counts as verified only by a decision recorded ON that path with the expected outcome for its probe; a refusal on another path verifies nothing.
9. Release (R1 #13): release removes or tombstones every event for that account (discovery, binding, credit, grant), so re-registering starts from zero; and the setup check lists rule actors not on the allowlist before rules run. Note this in the spec-note proposal in FORGE_REPORT.md.
10. R1 #9 (A11, live A12) stays NOT RUN: needs login.

Reply to the orchestrator in 150 to 250 words: commit, test counts, each item CLOSED or OPEN, anything inferred rather than documented.
