Reviewed `a299b02` read-only. All 628 tests passed across 35 files, and type checking passed. Forge UI Kit was checked in source only.

1. **CLOSED** `src/forge/store.ts:430`.
2. **NOT CLOSED · MAJOR** `src/admin/index.tsx:66`, `src/forge/admin.ts:205`. The losing first opener still sees write controls and can set the site time zone. Gate both on committed membership. Rare with two or three admins.
3. **CLOSED** `src/forge/resolvers.ts:211`.
4. **NOT CLOSED · MAJOR** `src/forge/seed.ts:279,466`. The first ambiguous create reports only a slot. Reset can delete using an ID resolved from a key. Name the title immediately and require a recorded ID. Uncommon.
5. **NOT CLOSED · MAJOR** `src/forge/jira.ts:322,372`. A slow project lookup or rejected Description can exhaust the safety margin before the next POST. Check the lease at each POST. Rare.
6. **NOT CLOSED · BLOCKER** `src/forge/seed.ts:151,211`, `src/admin/index.tsx:212`. Reproduced: Reset deletes the last ticket of a partial load and pauses. Load refuses, and Reset is disabled. Include `resetTally` in `demoHasData`. Plausible with one admin.
8. **CLOSED** `kestrel/src/actions.ts:84`.
9. **NOT CLOSED · MINOR** `static/agents-ui/src/payload.ts:155`. When retained history starts at a reopen point, the caption bypasses evidence checks. Use “Now” for an unverified first loss point. Rare.
10. **NOT CLOSED · MINOR** `static/agents-ui/src/payload.ts:476,498`. Reproduced: Maya approves and closes, then Nora moves Done to Done. The panel says Nora closed it after review. Use the actual close and its linked approval. Uncommon.
11. **CLOSED** `static/agents-ui/src/components/PanelView.tsx:34,166`.
12. **NOT CLOSED · MINOR** `README.md:21`, `docs/PROBES.md:127`. The README counts the type-change probe as passed, but the checked-in HELP-108 trace reports “not yet trusted for Hardware.” Mark that result unverified or supply the matching trace. Every reader sees the claim.
13. **CLOSED** `src/admin/index.tsx:53`.
14. **CLOSED** `src/admin/index.tsx:29,91` by source inspection.

**New defect · MAJOR** `src/forge/seed.ts:589`. If an unanswered create made nothing, Reset’s instruction to delete by title can lead an admin to delete an unrelated matching ticket. Ask them to inspect matches and verify provenance before deleting. Rare with one to three admins.

**FIX FIRST (1 blocker)**