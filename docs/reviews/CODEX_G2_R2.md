# Codex review R2 (confirm) of the Send back rule (Wed Dec 9 2026, read-only, 42c431d)

Round 2 of at most 3 confirmed. Reviewed `54f8e7f..6a7e312` on `build/g2-sendback` read-only.

**R1 disposition**

1. **CLOSED** as the accepted expiry shift. The spec and test tie expiry to the actual grant date. [SPEC.md:152](docs/spec/SPEC.md:152), [sendback.test.ts:302](test/engine/sendback.test.ts:302)
2. **CLOSED.** Approve with changes now invalidates a stale grant request. [events.ts:32](src/engine/events.ts:32), [sendback.test.ts:269](test/engine/sendback.test.ts:269)
3. **CLOSED.** A newer reset takes precedence over the earlier loss in the panel. [explain.ts:62](src/engine/explain.ts:62)
4. **CLOSED** as disclosed. All three published output blobs match the base, including the published JSON SHA-256. [BENCHMARK.md:73](BENCHMARK.md:73)
5. **CLOSED.** Maximum variant leakage is 85.2 per 1,000. [BENCHMARK.md:94](BENCHMARK.md:94)

**New blockers**

1. **The variant can grant authority before the old grant would expire.** In Standard, a Send back blocked the first grant only under the variant. A requester reopen then revoked the old grant. The next ten reviews included a spot check by the original granter. The old fold still treated the revoked grant as live for reviewer eligibility, leaving nine credits. The variant counted ten and allowed a Trusted close about 15 days after the first grant. [credit.ts:85](src/engine/credit.ts:85)
2. **Approve with changes can still earn credit.** I recorded the action, closed the ticket as the reviewer, then confirmed that same close using “Count this as an approval?” The engine awarded one credit. The confirmation path does not distinguish this close from a native close. [credit.ts:122](src/engine/credit.ts:122), [state.ts:278](src/engine/state.ts:278)
3. **A Paused cell keeps its streak after an ordinary Send back.** I reproduced `PAUSED` with all three credits retained. The reset checks for a live grant, while the amendment uses Trusted status. [SPEC.md:152](docs/spec/SPEC.md:152), [cellState.ts:93](src/engine/cellState.ts:93)
4. **An unresolved Approve with changes leaves authority active.** I recorded one on a spot check and the next ordinary agent close still passed. Section 5.6 requires Hold for an unresolved author. [signals.ts:118](src/engine/signals.ts:118), [SPEC.md:159](docs/spec/SPEC.md:159)
5. **The off flag changes the legacy grant API.** With `sendBackResets: false`, Approve with changes now causes `RECORD_CHANGED` for a grant request the old engine accepted. The replay does not model that action. [events.ts:32](src/engine/events.ts:32), [ledger.ts:46](src/engine/ledger.ts:46)

The post-hoc labels, PREREG hash and all nine benchmark rows checked out. No section 13 banned words were added. The in-memory golden path returned `44, 41, 41, 9, 10, 11, 10` and `0, 0, 0, 32, 32, 32, 32`. Vitest could not start because the sandbox denied its temporary config write. I did not rerun the full replay.

**FIX FIRST (5 blockers)**
