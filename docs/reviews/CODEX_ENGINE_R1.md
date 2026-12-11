# Codex review R1 of the engine (Wed Dec 9 2026, read-only, snapshot 04b3156)

Read-only review with targeted Node probes. The golden-path counters matched §7. I did not run the full suite.

1. **BLOCKER** `src/engine/decision.ts:85,101` · §5.3 rows 4–5. Pass HELP-300’s valid binding with an unbound HELP-999 of the same type and Kestrel gets `TRUSTED_CLOSE`. The genuine binding also passes with an empty `currentDeployments` map. Require the binding to match the target issue and an explicitly current deployment.

2. **BLOCKER** `src/engine/events.ts:113` · §5.3 rows 5–6, §5.7 Standard. With the A12 fixture key, HELP-2’s Jira ID `10002` hashes to 50 and requires review. Omit `issueId` and the key hashes to 70, allowing a Trusted close. Require the stable Jira ID before binding Standard tickets.

3. **BLOCKER** `src/engine/state.ts:254` · §5.3 row 2, §5.4 condition 2. Put Maya on both the reviewer list and automation allowlist. Three Approves followed by row-2 closes produce a grant. Gate credit on a verified person close and explicitly exclude row 2.

4. **BLOCKER** `src/engine/state.ts:191,257` · §5.4 condition 2 and no-credit cases. Maya’s panel Approve fails to close a ticket. She later uses Approve with changes and closes it. The fold awards credit using the earlier Approve. Link credit to the specific panel action that caused the close.

5. **BLOCKER** `src/engine/signals.ts:55,62` · §5.6 counted reopen. Kestrel closes HELP-41, the request type changes, and Leo reopens it the same day. Kestrel stays Trusted. The reopen is also ignored if a resolution edit already caused a loss and Kestrel earned a new grant before Leo reopened. Evaluate reopens against the recorded close and deduplicate by changelog event.

6. **BLOCKER** `src/engine/signals.ts:72` · §5.6 resolution change. A person edits Kestrel’s resolution in a separate changelog entry with the same timestamp as the close. The grant survives. Identify resolution changes made by the close using the changelog ID.

7. **BLOCKER** `src/engine/state.ts:226–255` · §5.2 and §5.6 Hold. A bound close arrives with `closer: null`. Another ticket in that cell still gets `TRUSTED_CLOSE`. Emit Hold for the unresolved close and clear it when reconcile resolves the author.

8. **BLOCKER** `src/engine/state.ts:73,119` · §5.1 agent identity, §5.6 counted reopen, §12 A2. A discovered app can author `ROSTER_ADD` for Leo because the check only consults the initial roster. Leo’s reopen is then treated as an app reopen, preserving Kestrel’s grant. Accept roster writes only from verified system discovery or an authorized human admin.

9. **BLOCKER** `src/engine/ledger.ts:95,110` · §5.11 Demo scope and reset. Record ten Demo approvals using the default source, wait 15 days, and grant with no source. The grant is tagged `LIVE`, survives `resetDemo`, and replays as Trusted under Standard. Stamp Demo provenance at ingestion and require grants to match the active preset.

10. **BLOCKER** `src/engine/decision.ts:53–65` · §5.3 rows 0 and 8. With `recordMissing: true`, Kestrel only on the cached roster, and a lookup returning `atlassian`, the validator returns `PERSON`. Honor cached roster membership in the missing-record path.

11. **BLOCKER** `src/engine/reconcile.ts:10` · §5.9 35-day reread. A requester reopen and subsequent re-close go undelivered, then Kestrel’s own reopen arrives. It clears `closedAt`, so reconcile skips the ticket and misses the requester’s reopen. Build targets from recent close evidence, including tickets now open.

12. **MAJOR** `src/engine/decision.ts:77` · §5.3 rows 3 and 8. Maya’s close is refused with healthy storage when her account type is missing from cache. Resolve the cache miss before deciding and distinguish it from a failed outage lookup.

13. **MAJOR** `src/engine/presets.ts:16`, `src/engine/demo/goldenPath.ts:265` · §5.7 Demo, §7 groups C–D and step 4. Remap the sample project to `SUP` and its six fixtures lose their spot checks. The step label still says 32 even if the count changes. Supply fixture IDs from the seed and render the computed count.

14. **MAJOR** `test/engine/golden.test.ts:155` · §12 A7. Ten fresh runs pass even if `resetDemo` is broken. Reset the previous run’s ledger, reseed, and assert every step.

15. **BLOCKER** `src/engine/events.ts:183–208`, `test/engine/properties.test.ts:397–399` · §5.9 and §12 A2. Give three closes and their Approves tied timestamps, with each close sorting first. Redeliver the Approves with smaller envelope IDs and the same changelog IDs. The duplicates turn zero credits into a grant. Order by stable logical event identity and generate duplicates that sort on either side.

FIX FIRST — 12 blockers
