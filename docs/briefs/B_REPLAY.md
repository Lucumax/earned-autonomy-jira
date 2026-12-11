# Brief B: ticket generator, replay benchmark, PREREG (Sonnet worker)

Written 2026-12-08 by the orchestrator. Repo: this folder, branch `build/overnight-2026-12-09`. Local only, no push.

## Read first
`docs/spec/SPEC.md` sections 5.11, 11 (all), 12 (A9), 13 (EA-07), 15 (BENCHMARK.md row). Then `docs/reports/ENGINE_REPORT.md` and the engine's public API in `src/engine/` (built by worker A; do not edit it; if you find an engine bug, write it in your report with a failing test case under `replay/findings/`, do not fix it).

## You own
`replay/**`, `PREREG.md`, `BENCHMARK.md`, `docs/reports/REPLAY_REPORT.md`. Do NOT edit `package.json` (the orchestrator adds `"replay": "..."` after you report the exact command), `src/**`, `test/**`.

## Order (PREREG before any scored run, H40 and spec 11.2)
1. Write `PREREG.md` first: hypotheses, the four policies, histories (200 of 90 days; 30 with an undeclared mid-way swap; 30 gaming agents trying attacks 1 to 5), assumptions (`p_review` 0.8 with 0.5 sensitivity; severity weights access 3, Software 2, Hardware 1; `p_detect` swept 0.1 to 0.9), metrics (severity-weighted wrong closes reaching requesters, reviews spent, with denominators and 95% bootstrap intervals; days from undeclared swap to loss of trust; gaming agents promoted), the matched budget rule (random spot check rate = the ladder's reviews divided by closes, per history), the seed values, and the pass line verbatim from 11.2: at matched budget the ladder lets fewer weighted wrong closes through at every `p_detect` of 0.6 or more, and at most 1 of 30 gaming agents is promoted. A miss is published as a miss. Commit PREREG.md ALONE first (message `PREREG: replay benchmark preregistration`), record its SHA-256 in the commit body, before writing or running any scoring code.
2. `replay/generator.ts`: deterministic ticket streams from a seeded PRNG you write (no Math.random). Each history: agents, ticket types (VPN = access, Software, Hardware), per-cell true error rates (state them in PREREG as assumptions), arrivals over 90 days, requester reopens of wrong closes with probability `p_detect` within 30 days, reviewer catches with `p_review`.
3. `replay/policies.ts`: no gate; review everything; random spot check at the matched budget; the ladder = the real engine with the Standard preset (call the engine; do not reimplement its rules).
4. `replay/run.ts`: runs every policy on the same streams, sweeps `p_detect`, computes metrics with bootstrap intervals (seeded), prints a table, writes `replay/out/results.json` and `replay/out/table.md`, and prints the SHA-256 of `results.json`. Deterministic: two runs give the same hash (A9 on one machine; note that the two-machine check is still open).
5. `BENCHMARK.md`: PREREG summary on top, method, FAILURE CASES FIRST (where the ladder loses or ties, with numbers), then the headline (observed crossover `p_detect`, or "no crossover appeared"), the table, the hash, the limits from 11.3, and the label REPLAY on every chart or table. Pass line result stated plainly: met or missed.
6. A small SVG chart `replay/out/chart.svg` (weighted wrong closes vs `p_detect`, one line per policy, light background, readable labels, REPLAY label); no chart library needed.

## Run
TypeScript via `npx tsx` (add nothing to package.json; if `tsx` is missing, use `node --experimental-strip-types` on Node 24, or tell the orchestrator). Keep total runtime under 5 minutes.

## Done when
The replay runs twice with the same hash; BENCHMARK.md reports what happened, including a miss if it missed. Commit your own paths only (`git add <paths>`), message `replay: generator, policies, matched-budget benchmark, results`, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never change PREREG.md after the first commit; add a dated addendum section instead.

## Rules
No absolute paths, no secrets, banned words "enforced", "prevents", "certified". No push, no forge commands. Final reply 150 to 250 words: pass line met or missed, crossover, gaming agents promoted, the hash, the exact run command, open issues.
