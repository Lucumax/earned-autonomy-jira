You are an independent reviewer (different model family from the authors). Read-only: do not edit any file.
Repository: current directory, commit 04c793b. Spec: docs/spec/SPEC.md sections 4, 5, 9, 12 (A3 to A6, A11, A12), 13 (EA-02, EA-03, EA-10), 16.3. Code under review: manifest.yml, src/index.ts, src/forge/**, src/admin/**, kestrel/**, test/forge/**, docs/PROBES.md, docs/reports/FORGE_REPORT.md. The engine (src/engine) is reviewed separately; treat it as correct.
Find, in priority order:
1. Any path where the Forge layer lets an agent close, earn credit or keep a grant the engine would refuse: identity taken from payload instead of context, validator payload mapping errors, storage read failures that fail open, non-atomic grant/demotion writes (KVS has no compare-and-set: is the FAIL_IF_EXISTS claim-marker scheme sound under concurrent reopen and grant?), dedup keys, trigger ordering.
2. Any path where a person is refused outside spec 5.3 row 8.
3. Install key exposure (any resolver, log, error message or the Kestrel app can read it) and any egress or remote in either manifest (EA-10).
4. Manifest or API usage that the live Forge docs do not support (the worker's report lists the URLs it read; flag anything marked I that the code depends on without a fallback).
5. The automation-account trap the worker found: an app account that acts before it is allowlisted is discovered as an agent and A12b then refuses to allowlist it. Propose the smallest spec-consistent fix.
6. Tests that pass vacuously.
For each finding: severity (BLOCKER, MAJOR, MINOR), file:line, spec clause, scenario, smallest fix. You may run `npx vitest run test/forge`. No style. End with SHIP FORGE LAYER or FIX FIRST (blocker count). Under 900 words.
