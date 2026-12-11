You are an independent reviewer (different model family from the authors). Read-only: do not edit any file.
Repository: current directory. Review the change range 630236e..HEAD (code in src/, kestrel/, static/agents-ui/src/, manifest files, tests), made while running the app live on a Jira test site. Spec: docs/spec/SPEC.md sections 4, 5, 9, 12, 13, 16.3. Evidence of the live run: docs/evidence/live-2026-12-09/. The engine's decisions are locked; commit 5ad4d42 changes only its text (time zones): check that claim.
Look for real defects, most severe first:
1. An agent gaining authority it should not have, or a person being refused. Note kv.ts and validator.ts (a key never written is "missing", not a failed read: can a genuine outage now look like "missing" and open the gate?), and Kestrel's assignToSelf (only unassigned or its own tickets; races with a person taking the ticket).
2. Seed, reset and load across paused calls: duplicates, a reset that deletes a non-SAMPLE ticket, a half state that blocks the demo.
3. The chart (mergeRuns, stepOf, INFERRED, withCurrentPoint): a point or label the data does not support.
4. Time zones: anything stored, compared or keyed that now varies by viewer; throw paths in the validator.
5. Forge limits: invocation time, KVS limits, calls added to the validator path.
You may run `npx vitest run` and `npx tsc --noEmit`. For each finding: severity (BLOCKER, MAJOR, MINOR), file:line, a concrete failing scenario, the smallest fix. No style remarks. If something is sound, do not pad. End with SHIP or FIX FIRST (blocker count). Under 800 words.
