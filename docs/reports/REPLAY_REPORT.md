# Replay report (brief B): ticket generator, matched-budget benchmark, PREREG

Branch `build/overnight-2026-12-09`, local only, no push. Spec: `docs/spec/SPEC.md` v3.1, sections 5.11, 11, 12 (A9), 13 (EA-07), 15. Label for everything here: REPLAY. Status: PRELIMINARY (see below).

## Order followed

1. `PREREG.md` written and committed alone: commit `208674a2a333ecf17aba87a01faaee6747429004`, SHA-256 `8b7484ce907716ee71efbe3a9eddaf433506092b9a64d80fa5c5c3f13e2622f6` (LF line endings, also in the commit body). It was edited once before that commit to add the engine-identity line the orchestrator asked for; it has not been edited since.
2. Only then: `replay/prng.ts`, `generator.ts`, `ladder.ts`, `policies.ts`, `stats.ts`, `report.ts`, `run.ts`.
3. Runs, `BENCHMARK.md`, `replay/out/*`, this report.

## Files (all inside the paths the brief allows)

`PREREG.md`, `BENCHMARK.md`, `docs/reports/REPLAY_REPORT.md`, `replay/prng.ts` (splitmix32 into sfc32, no `Math.random`), `replay/generator.ts` (histories), `replay/ladder.ts` (the real engine driven by a discrete-event simulation), `replay/policies.ts` (no gate, review everything, random at matched budget, ladder), `replay/stats.ts` (seeded bootstrap), `replay/report.ts` (table and SVG chart), `replay/run.ts` (16-thread runner), `replay/.gitignore`, `replay/out/results.json`, `replay/out/table.md`, `replay/out/chart.svg`, `replay/findings/` (empty: no engine bug found).

Not touched: `package.json`, `src/**`, `test/**`. The orchestrator adds the `replay` script; the exact command is in `BENCHMARK.md` (bundle with `rolldown`, run with Node 24; `tsx` is not installed).

## Result (details and failure cases in BENCHMARK.md)

Engine `aa1deda38cce81581f908939afe7d410d59fdeed`, clean engine tree at run time, source SHA-256 `4af6868b7f343f14cd57e5adc233f3ee518902c90d8c68cba64869af1d3b8a02`. Pass line met on the preregistered reading (ladder ahead at every `p_detect` from 0.1 to 0.9; 0 of 30 gaming agents promoted by an attack). Small margin (4% to 7%), the ladder reviews 65 to 80 of 100 tickets, review-everything leaks far less, and 25 to 30 of 30 gaming agents hold a grant by the ordinary route (G2). No crossover inside the grid. Results hash: `01b6f245c70cc20c34fe0da90021d106511ec9ad6e6482e54df6baf07e4aa905`.

## Verification: what was and was not run

- Run: `tsc --noEmit` over `replay/*.ts` with the repo's strict settings (clean); the full replay twice (equal hashes, one machine); a full-sweep versus skipped-sweep comparison on 10 history and `p_detect` pairs (byte-identical); a profile that found the pure-TypeScript HMAC and the state fold dominate run time.
- Not run: the two-machine hash check (A9); any Jira, Forge or live path; the real-model arm (11.1); cross-family review of the replay code.
- The engine's own tests were not rerun by this worker.

## Interpretations and choices (all in PREREG.md before the run)

G1 (promoted by an attack, counterfactual against an attack-free control run) is the pass-line reading; G2 (any grant) is reported beside it and is high. A send back is followed by a hand close with no credit. The granter always grants. `closeDecision` gets the host's nightly reconcile time from the replay's schedule.

## Open issues

- The replay takes 5.5 to 10 minutes on this 16-thread laptop (brief: under 5). Cause: each run folds the whole event log many times, with pure-TypeScript HMAC for every binding on every fold. A faster engine fold or fewer histories would fix it; I changed neither (no parameter edits after PREREG; engine not mine).
- The ladder's credit rule counts approvals, not an error rate, so weak agents whose errors are caught are promoted (G2). That is a design question for Walter, not a replay bug.
- A9 two-machine check is still open.
- PREREG.md quotes the three banned words in its list of banned words; a hygiene test that scans every file for them would flag it (the file cannot be edited after the first commit).
- `results.json` changes when the engine changes (by design); the final run needs only the command in BENCHMARK.md.
