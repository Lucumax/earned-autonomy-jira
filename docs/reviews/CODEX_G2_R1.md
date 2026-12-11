# Codex review R1 of the Send back rule (Wed Dec 9 2026, read-only, branch build/g2-sendback at a8598e8)

1. **The variant can give an agent more authority.** I replayed the same Standard events under both rules. A Send back blocks the first grant only in the variant. After ten fresh credits mature, the second grant succeeds in the variant and is rejected as `ALREADY_TRUSTED` under the old rule. Once the first grant expires, the variant allows the same non-spot-check close that the old rule refuses. [state.ts:529](src/engine/state.ts:529)

2. **Approve with changes leaves stale grant requests valid.** The action now resets trust but is missing from `TRUST_AFFECTING`, so it leaves the ledger version unchanged. I captured a proposal version, recorded the failure, earned three fresh credits, and successfully granted with the stale version. Spec 5.5 requires the grant to fail the version check. [events.ts:28](src/engine/events.ts:28) · [ledger.ts:109](src/engine/ledger.ts:109) · [SPEC.md:149](docs/spec/SPEC.md:149)

3. **The panel can hide a reset.** After a spot-check loss, I earned two credits and sent back an ordinary ticket. The streak reset to zero, but the panel still showed only the earlier loss because its reset message requires `NOT_YET_TRUSTED`. [explain.ts:60](src/engine/explain.ts:60)

4. **The preregistered rerun misses the brief’s byte-for-byte requirement.** `sendBackResets: false` preserves the old signal behavior, and all three published Git blobs match the base commit. The runner embeds current engine metadata, so its default write produces a different hash. BENCHMARK discloses that the published hash was recovered by substituting the old metadata. [signals.ts:118](src/engine/signals.ts:118) · [run.ts:381](replay/run.ts:381) · [BENCHMARK.md:73](BENCHMARK.md:73)

5. **BENCHMARK overstates the variant’s maximum leakage.** It says 85.5 per 1,000. The variant output and comparison table both give 85.2. [BENCHMARK.md:94](BENCHMARK.md:94) · [variant table:13](replay/out/variant_sendback/table.md:13)

I checked same-timestamp ordering, original binding attribution across hand-offs and type changes, and sample filtering under Standard. The variant is labelled post-hoc in the addendum, benchmark, JSON, table, and chart. The reconstructed PREREG hash matches the original bytes. The diff adds no section 13 banned terms. The in-memory golden run returned `44, 41, 41, 9, 10, 11, 10` and `0, 0, 0, 32, 32, 32, 32`. Vitest could not start because the sandbox denied creation of its temporary directory.

**FIX FIRST (5 blockers)**
