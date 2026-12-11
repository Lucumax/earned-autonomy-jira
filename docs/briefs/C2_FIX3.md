# C2_FIX3: Forge layer, close Codex R3 blockers (orchestrator brief, Wed Dec 9 2026 about 2:10 PM ET)

Input: docs/reviews/CODEX_FORGE_R3.md (final review round, 7 blockers). H21: no fourth Codex round without Walter's OK; the live probes and the orchestrator's own check are the next evidence. Rules of C2_FIX2.md apply unchanged (paths, no engine edits, failing test first in test/forge/codexR3.test.ts, cite docs, whole-repo vitest + typecheck, commit `forge: close Codex R3 findings` with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, local only).
NEW: both apps are now registered and deployed to development on walter-dev; do NOT run any forge command (the orchestrator redeploys). Keep `tsconfig.json` without noEmit.

Decisions (binding; when in doubt, choose the outcome that gives an agent less authority):
1. Storage self-test: the stale attempt writes a distinct sentinel value and must leave both records exactly as they were. Accept as a condition failure only an error code the KVS error-handling page documents for a failed condition/transaction (WebFetch https://developer.atlassian.com/platform/forge/storage-reference/kvs-errorhandling/ and the transaction API page); any other code is FAIL and is recorded verbatim. If no doc names one, the self-test reports AMBER with the observed code and the setup check stays red until the admin confirms that code on the admin page (stored with who/when).
2. Assignee: an agent's grant applies only while the current assignee IS that agent. A current null assignee never passes on a grant (handoff), whatever happened before.
3. Approve-to-close: when the panel cannot prove the close it issued is the one new entry (Jira returns 204 with no changelog ID; a concurrent native action is possible), no automatic credit: fall back to the explicit "Count this as an approval?" confirmation. Test the concurrent-native-close case.
4. Coverage: the bulk path counts as verified only by a REFUSAL of the scripted agent on the bulk probe ticket (a pass on it verifies nothing).
5. Pagination: `isLast: false` always means more pages, whatever `total` says.
6. A close with no exact changelog ID is logged as a bypass candidate, and reconcile also visits armed probe tickets and provisional unbound closes (resolving them), not only bound tickets.
7. Request type: read it only from the documented source (Service Management request API requestType id for the issue, or the configured request-type field id); any other shape is unreadable, so Hold.
8. Release: after deleting, run a second listing pass and report anything still found; record the eventual-consistency limit in FORGE_REPORT.md.
Reply in 150 to 250 words: commit, test counts, each item CLOSED or OPEN, anything inferred.
