# Engine fix log: Codex review R1 (brief A-fix)

Written Wed Dec 9 2026 by the Sonnet build worker. Branch `build/overnight-2026-12-09`, local only. Source: `docs/reviews/CODEX_ENGINE_R1.md` (15 findings: 12 blockers, 3 majors). Rule followed for every finding: write the reviewer's scenario as a failing test first (H21), fix, see it pass, rerun everything.

All regression tests are in `test/engine/codexR1.test.ts` (37 tests, one `describe` per finding, named `R1-<n>`), except 14 (`golden.test.ts`) and the generator part of 15 (`properties.test.ts`).

## Per finding

| # | Reproduced before the fix | Test (describe, in codexR1.test.ts unless noted) | Fix |
|---|---|---|---|
| 1 | Yes. HELP-300's binding released unbound HELP-999 (`TRUSTED_CLOSE`); an empty `currentDeployments` map passed. | `R1-1` (3 tests) | `src/engine/decision.ts`: a binding for another issue is treated as no binding (row 4, `NOT_WORKER`, evidence row carries no worker); a missing current-deployment entry refuses (row 7, `NEEDS_REVIEW`); a stale one still refuses as `NEW_VERSION`. |
| 2 | Yes. Without `issueId` the key was hashed instead and the ticket could skip its spot check. | `R1-2` (2 tests, Standard preset with a fixture key found by search) | `src/engine/events.ts` stops substituting the issue key for a missing ID; `src/engine/bind.ts` returns no binding when the preset hashes the issue ID and the ID is absent (`BIND_FAILED`, ticket goes to a person). Demo (fixed list) is unaffected. |
| 3 | Yes. Maya on both lists earned a proposal from three row-2 closes. | `R1-3` (2) | `src/engine/state.ts`: credit only when `decisionRow === 3` (a verified person close). Rows 1, 2 and 8 never credit. |
| 4 | Yes for Approve, Approve with changes, close; yes for an agent resubmission and for another reviewer's Approve in between. Approve then Send back already behaved (that variant did not reproduce, kept as a control). | `R1-4` (5) | `src/engine/state.ts`: only the last Approve before the close can match, by the same reviewer, same cycle. An Approve with changes (new case), any person's Send back, and the worker's own `AGENT_ACTION` or `READY_FOR_REVIEW` on the ticket clear pending Approves. The CREDIT signal now names the Approve (`panelActionId`). |
| 5 | Yes for the type-change and handoff cases and for the resolution-loss-then-new-grant case. A duplicate reopen was already folded (control). | `R1-5` (4) | `src/engine/types.ts` (`CloseRecord`, `Binding.lastClose`), `state.ts` (records the close: worker, deployment, type, captured requester, cycle, changelog ID), `signals.ts` (a reopen is judged against that record even when the binding is voided; charged to the close's deployment). One loss per close is kept via `lossCharged`, which a new grant in the cell now resets, so a reopen after a new grant inside the 30-day window costs it. |
| 6 | Yes. A separate changelog entry at the close's timestamp was ignored. | `R1-6` (2); `trust.test.ts` "a resolution change inside the close's own changelog entry" (old timestamp test rewritten) | `signals.ts`, `state.ts`: a resolution item is part of the close only when it shares the close's changelog ID (checked against the recorded close and against every CLOSE entry in the log, so sort order does not matter). The time rule is gone. |
| 7 | Yes. Another ticket in the cell kept getting `TRUSTED_CLOSE`. | `R1-7` (1: Hold, then cleared by the reconcile redelivery) | `state.ts`: a bound CLOSE with a null closer emits a HOLD signal for the binding's cell. Reconcile delivers the same changelog entry with the author resolved; the resolved duplicate replaces the unresolved one (existing dedup rule), so the Hold disappears on its own. |
| 8 | Yes. By null, a stranger, Leo himself and a discovered app were all accepted. | `R1-8` (3) | `types.ts` (`SYSTEM_ACTOR`, `RosterAddEvent.discovered`), `events.ts`, `state.ts` (`rosterWriteRefusal`, used by the roster pre-pass and the main fold, so it is independent of delivery order): accepted only from an admin under their own ID, or from `by = 'system'` with `discovered.accountType = 'app'` for an account that is not a configured admin, granter or reviewer. Everything else is rejected (`AUTHOR_UNRESOLVED`, `AGENT_WRITTEN`, `NOT_ADMIN`, `NOT_AN_APP`, `PERSON_ACCOUNT`). |
| 9 | Yes. The grant was tagged LIVE and survived Reset. | `R1-9` (4) | `ledger.ts`: `Ledger.presetName` (optional); `append` stamps every non-SEED event DEMO under a Demo ledger; `grant()` takes provenance from the active preset, ignores a caller's claim and refuses a mismatch (`PRESET_MISMATCH`); `resetDemo` keeps the preset; new `switchPreset`. `state.ts`: under Demo every non-SEED event derives as DEMO, under Standard SEED and DEMO events are ignored (`SAMPLE_UNDER_STANDARD`), so a switch never revives a Demo grant even if a caller forgot to reset. |
| 10 | Yes. | `R1-10` (1) | `decision.ts`: when the record is missing or storage is unreadable, the cached roster is honoured in addition to the live roster. |
| 11 | Yes. | `R1-11` (2) | `reconcile.ts`: targets are the issues with close evidence (or a recorded close) in the last 35 days, whatever their state now. |
| 12 | Yes, as a behaviour: a healthy-storage cache miss was refused with no signal to the caller that a lookup was needed. The pure function cannot look anyone up. | `R1-12` (4) | `decision.ts`: new async `closeDecisionResolved(..., lookup)` resolves the miss first (never for a roster account); `Closer.lookupFailed`; `Decision.needsLookup` marks an unresolved miss. Only a failed lookup during a storage outage refuses a person with the row-8 reason. |
| 13 | Yes. | `R1-13` (3) | `presets.ts` (`demoPreset(issues)`), `demo/seed.ts` (`seedTickets(project)`, `demoConfig(project)` takes the six fixtures from seed group D by key, `seedHistoryEvents(project)`), `demo/goldenPath.ts` (project-parametric run; step 4 label uses the counted passes). Remapping to `SUP` keeps six spot checks, 32 closes, 9 and 32 on the counters. |
| 14 | By inspection and by experiment. The old ten-run test never calls `resetDemo`: with `resetDemo` replaced by a no-op the old A7 test still passed and the new one failed. | `golden.test.ts` "A7 with a real reset between runs" (2 tests) | New `runGoldenPathWithLedger(project, ledger)` and `seedLedger()`; the test feeds each run's ledger to `resetDemo`, asserts zero events, grants, evidence and bindings, reseeds, and asserts every step (counters, statuses, streaks, passes, refusals, labels) against the first run. A negative control shows a run on an un-reset ledger differs. |
| 15 | Yes. Tied timestamps with duplicates of smaller envelope IDs turned zero credits into a grant. | `R1-15` (1) and two new properties in `properties.test.ts` (spread and tied timestamps, duplicates on either side, 1,000 runs each); the existing shuffle and twin properties now also stamp duplicates with smaller and larger IDs. With the old sort comparator restored, the tied property fails with a counterexample. | `events.ts`: sort by timestamp, then the event type's lifecycle rank, then the logical identity (issue, changelog ID, type); never the envelope ID. |

## API changes (for the other workers)

Existing export names and the golden-path snapshot shape (`Snapshot`, `GoldenRun`, `runGoldenPath()`, `goldenPath.steps()/cascade()/run`) are unchanged; every new parameter is optional with the old default.

New exports:
- `SYSTEM_ACTOR` (`'system'`), `CloseRecord`, `AccountLookup` (types.ts).
- `closeDecisionResolved(ticket, binding, closer, cells, grants, flags, now, lookup)` (decision.ts): async; the host should call this instead of `closeDecision` and pass its user lookup.
- `switchPreset(ledger, 'Standard' | 'Demo')` (ledger.ts).
- `closeEntryKey` (signals.ts), `seedTickets(project)` (seed.ts), `demoPreset(issues)` (presets.ts), `runGoldenPathWithLedger(project, ledger)` and `seedLedger(project)` (goldenPath.ts).
- `EventBuilder.rosterDiscovered(accountId, name, version, accountType = 'app')`.

Changed behaviour or shapes (callers must adapt):
1. **ROSTER_ADD** is refused unless it is `by: SYSTEM_ACTOR` with `discovered: { accountType: 'app' }`, or `by` is a config admin. `by: null` (what `src/forge/validator.ts` wrote) is now rejected. `src/forge/validator.ts`, `src/forge/triggers.ts` and `test/forge/seed.test.ts` already use the new shape when I last read them.
2. **AGENT_ACTION without `issueId`** no longer binds under Standard (BIND_FAILED). Hosts must send Jira's stable issue ID.
3. **Credit** needs `decisionRow === 3`. A host that writes CLOSE rows for person closes must write row 3 (as `closeDecision` returns for a person with healthy storage).
4. `closeDecision`: a binding whose `issue` differs from `ticket.issue` is ignored; `flags.currentDeployments` must contain the closer's agent or the close is refused; `Decision.needsLookup` may be set; `Closer.lookupFailed` is new.
5. `Ledger.presetName` (optional), `newLedger(events, presetName?)`, `GrantFailure` gains `PRESET_MISMATCH`. `grant()` ignores `req.source` and refuses a claim that conflicts with `config.preset.name`. Hosts should create the ledger with the active preset name so `append` stamps Demo events.
6. `Binding.lastClose` (optional) and `CreditSignal.panelActionId` (optional) are new fields in state output.
7. Event ordering inside one timestamp changed (lifecycle rank, not envelope ID); `SignalContext.closeEntries` is optional and new.
8. `demoConfig(projectKey = 'HELP')`, `seedHistoryEvents(projectKey)`, `runGoldenPath(projectKey)`, `goldenPath.steps(projectKey)`, `goldenPath.cascade(projectKey)`: optional project argument.
9. Under the Standard preset, events with source SEED or DEMO are ignored (rejected as `SAMPLE_UNDER_STANDARD`); under Demo every non-SEED event derives as DEMO.

## Choices I made where the review left room (flag if you disagree)

- **Finding 15, tie order.** I ordered ties by lifecycle rank, so an Approve and its close that share a millisecond now sort Approve first and credit. Codex's picture ("each close sorting first, zero credits") was a symptom: the real defect was that a duplicate changed the result. The alternative (close first at a tie) would refuse an Approve that is the cause of the close. Anything that can only lower trust sorts before a GRANT at a tie.
- **Finding 2.** I reject the binding rather than bind with a "review" flag. The outcome at the gate is the same (row 4, a person closes), but such a ticket can never earn credit. A later event that carries the ID binds it normally.
- **Finding 12.** The synchronous gate still cannot decide a miss; it now says so (`needsLookup`) and the resolver does the lookup. With healthy storage and a failed lookup the close is still refused (`UNKNOWN_CLOSER`), because the account could be an unregistered app. The spec says a failed lookup refuses a person only in the outage row; this healthy-storage case is not written down and is an open question for Walter.
- **Finding 6.** A resolution item is part of the close only through the changelog ID. A host that cannot supply a changelog ID per item will see same-instant resolution edits count as losses (the safe side).
- **Finding 9.** Stamping at ingestion works only for ledgers created with a preset name; the grant stamp and the derive-time rules cover callers that forgot.
- A second Approve by the same reviewer before a close is fine; a person's Send back always clears pending Approves, even from a non-listed account (it can only deny credit).

## Run record

```
$ npx vitest run test/engine
 Test Files  13 passed (13)
      Tests  248 passed (248)

$ npm test            (includes the forge worker's tests as they stood at the time)
 Test Files  20 passed (20)
      Tests  319 passed (319)

$ npm run typecheck
> earned-autonomy-engine@0.1.0 typecheck
> tsc --noEmit
(no output, exit 0)

$ EA_PROPERTY_RUNS=5000 npx vitest run test/engine/properties.test.ts
 Tests  16 passed (16)
```

The A2 properties ran at the default 1,000 runs in every engine run above and once at 5,000. An earlier `npm test` run failed two tests that belonged to other workers' files (a banned word in `test/forge/manifest.test.ts`, caught by the engine hygiene scan, and a forge reset test still using `by: null` for a roster add); both were fixed by those workers before the final run recorded here.

Not run: anything live (Forge, Jira, probes, A3 to A6, A8 to A11), a browser check, the replay and UI workers' suites on their own.

---

# Round 2: Codex R2 findings (brief A-fix2, Wed Dec 9 2026)

Source: `docs/reviews/CODEX_ENGINE_R2.md` (FIX FIRST, 6 blockers: 4 new, 2 partly closed R1 items, plus two REJECTED choices). Rule followed: every item written as a failing test first (H21; 18 of the new tests failed before the fix, the property was checked against 5 mutated tie ranks), then fixed. Tests: `test/engine/codexR2.test.ts` (29), `test/engine/ties.test.ts` (3 properties, 1,000 runs), oracle and generator extended in `properties.test.ts`.

| Item | Reproduced | Test | Fix |
|---|---|---|---|
| R2-N1 tied closes manufacture credit; R1-4 failed Approve then native close | Yes (both Codex probes, plus a handoff variant) | `R2-N1`, `R2-N1b` | Tie-rank credit is gone. Credit needs an explicit link: `CLOSE.approvalId` names the panel Approve, or an `APPROVE.closeId` confirmation ("Count this as an approval?") names the close (`state.ts` `awardCredit`, `credit.ts`). A native close earns nothing; `countableClose(state, issue, who, reviewers?)` says when the prompt is available. |
| R2-N2 tied rollout moves old work to the new deployment | Yes | `R2-N2` (3 and Standard x10) | `events.ts` `TIE_RANK`: a bind folds before a rollout (old deployment, goes to review). |
| R2-N3 tied Resume overrides Pause | Yes | `R2-N3` | Resume folds before Pause: Pause wins. |
| R2-N4 Demo twin displaces a live event | Yes (twin with an earlier canonical form) | `R2-N4` | `dedupKey` starts with provenance (`LIVE`/`SEED`/`DEMO`). `Ledger.presetName` and `newLedger(events, presetName)` are required; `append`, `resetDemo`, `switchPreset` throw and `grant` returns `PRESET_MISMATCH` on a ledger with no preset name. Standard still ignores SEED and DEMO evidence. |
| R1-9 (untagged ledger) | Via R2-N4 | `R2-N4` last two | Same fix. |
| R1-12 / decision 3: failed lookup, healthy storage | Yes | `R2-N5` | `closeDecision` passes with code `LOOKUP_FAILED_PASSED` (row 3, `row.reason`, `Decision.verify`), no credit (`CLOSE.reason`), `unverifiedClosers(state, now)` feeds reconcile, a later system ROSTER_ADD (`app`) puts the account on the roster at Needs review and flags the row `CLOSER_IS_AGENT`. Outage plus failed lookup still refuses (row 8). |
| R1-13 default HELP list | Yes | `R2-13` | `DEMO_SPOT_CHECK_ISSUES` deleted; `DEMO` now lives in `demo/seed.ts` (`demoPresetFor(project)`), read from seed group D. |
| Tie rule 1b (all tied pairs) | Property | `ties.test.ts` | Ranks: Approve, agent writes, Approve with changes, Send back, handoff/type change, resolution change, reopen, rollout, Resume, Pause, reconcile, Grant, close; a confirmation after the Grant. `cellState.walk` reads credits before losses inside one millisecond. A null-author reopen, resolution change or Send back always holds, even on a voided ticket. |

## API changes (for the other workers)
- `Ledger.presetName` and `newLedger(events, presetName)` are now REQUIRED. Callers fixed: `static/agents-ui/src/preview/session.ts` (already done in 7ac203f), engine tests. `src/forge/resolvers.ts` already passed it.
- New optional fields: `CloseEvent.approvalId`, `CloseEvent.reason`, `ApproveEvent.closeId`, `EvidenceRow.approvalId/reason`, `CloseRecord.reason`, `Decision.verify`; new `DecisionCode` `LOOKUP_FAILED_PASSED`; `EvidenceRow.flag` may be `CLOSER_IS_AGENT`.
- New exports: `countableClose`, `unverifiedClosers`, `demoPresetFor`, `CloseReason`. `DEMO` moved from `presets.ts` to `demo/seed.ts` (still exported from the engine index). `DEMO_SPOT_CHECK_ISSUES` removed.
- `EventBuilder.close(issue, closer, row, { approvalId?, reason?, native? })`: a close written straight after the same reviewer's Approve on that issue carries that Approve's ID (it plays the panel); `native: true` writes a Jira-side close. New `countAsApproval(issue, reviewer, closeChangelogId)`. The golden path, the UI preview session and the replay ladder work unchanged through this.
- **Forge must change (not done here, not mine):** `src/forge/resolvers.ts` `closeAsUser` must write `approvalId: <the Approve's changelogId>` on the CLOSE it writes after Approve (today it writes none, so panel Approves earn no credit in the live Forge path); `countAsApproval` must write the confirmation as an APPROVE with `closeId: closeRow's changelogId` (and no `at` back-dating); `src/forge/triggers.ts`/`gate.ts` should pass `reason: 'LOOKUP_FAILED_PASSED'` on the CLOSE when `Decision.code` is that; reconcile should call `unverifiedClosers` and deliver a system ROSTER_ADD for each `app` found.

## Choices to flag
- A second Approve by another reviewer no longer cancels a close's explicit link (the link names the Approve); intervening Approve with changes, Send back, agent write, reopen, handoff and type change still do. The R1-4 "other reviewer last" test still passes because the builder only auto-links the same reviewer's immediately preceding Approve.
- Confirmation is only valid for the close of the current cycle by the same reviewer, row 3, not logged as a failed lookup.
- Spec 5.9 and 5.4 are untouched; the row-3 log of `LOOKUP_FAILED_PASSED` is my choice of row (Walter or spec may prefer a new row number).

## Run record

```
$ npx vitest run            (whole repo)
 Test Files  22 passed (22)
      Tests  351 passed (351)
$ npm run typecheck         (exit 0, no output)
$ EA_PROPERTY_RUNS=5000 npx vitest run test/engine/properties.test.ts test/engine/ties.test.ts
      Tests  19 passed (19)
```
Not run: anything live, the Forge changes listed above (OPEN: owner is the Forge worker), a browser check. Negative controls: with the Grant, rollout, close, Pause/Resume, handoff, reopen and Approve ranks each moved, `ties.test.ts` fails.
