You are an independent reviewer (different model family from the authors). Read-only: do not edit any file.

Repository: the current directory. Spec: docs/spec/SPEC.md (v3.1 LOCKED), section 5 is the rulebook; section 7 the seed table and golden path; section 10 the function list; section 12 A1, A2, A7, A12 the tests.
Code under review: src/engine/** and test/engine/**, report docs/reports/ENGINE_REPORT.md.

Task: find defects where the engine's behaviour departs from spec section 5, in this priority:
1. Any path where an agent gains or keeps close authority it should not (a Trusted close that should be refused; credit counted that should not be; a rollback or new deployment that revives a grant; an agent-written event that changes state; a reopen not costing trust).
2. Any path where a person is refused (only allowed in 5.3 row 8 when the user lookup fails).
3. Golden-path numbers that are produced by special-casing instead of by the general rules (hard-coded counts, key lists used outside the seed, demo-only branches that would change Standard behaviour).
4. Tests that pass vacuously (assert nothing meaningful, property tests whose generators cannot reach the interesting cases).
5. Determinism (hidden Date.now, Math.random, iteration-order dependence).

For each finding give: severity (BLOCKER, MAJOR, MINOR), file:line, the rule in the spec it breaks (section and row), a concrete reproducing input or scenario, and the smallest fix. Reproduce by reading code paths carefully; you may run `npm test` if the sandbox allows. Do not report style. End with a one-line verdict: SHIP ENGINE, or FIX FIRST with the blocker count. Keep it under 900 words.
