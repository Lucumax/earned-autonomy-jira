# Brief A: decision engine, rules as tests, seed table, golden path (Sonnet worker)

Written 2026-12-08 23:00 ET by the orchestrator (Claude Opus). Repo: this folder (`Lucumax/earned-autonomy-jira`), branch `build/overnight-2026-12-09`. Local only: NO remote, NO push. Git identity is already set (Lucumax noreply).

## Read first
- `docs/spec/SPEC.md` (v3.1 LOCKED): sections 1, 5 (all), 7, 10, 11.4, 12 (A1, A2, A7, A12), 13. Section 5 is law; do not change a rule. Where the spec is ambiguous, pick the reading that never lets an agent gain trust it should not, write it down in your report under "Interpretations", and move on.

## Goal
A pure, deterministic TypeScript decision engine in `src/engine/` that implements spec sections 5 and 10, with every rule as a unit test, property tests, the seed table A to G and the golden path computed from engine state.

## You own (create or edit only these)
`package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `src/engine/**`, `test/engine/**`, `docs/reports/ENGINE_REPORT.md`. Do not create `manifest.yml`, `src/frontend`, `src/resolvers`, `kestrel/`, `replay/`, `preview/` (other workers own them).

## Stack
- Node 24, TypeScript (strict, ES2022, `"type": "module"`), vitest, fast-check. `npm install --save-dev typescript vitest fast-check`. Use `--ignore-scripts` on the first install; if vitest then fails because a native binary is missing, rerun the install without it and note it in the report.
- Scripts: `"test": "vitest run"`, `"typecheck": "tsc --noEmit"`.
- The engine must run in Node (Forge functions) AND in a browser bundle (local preview). So: no `node:` imports inside `src/engine/` (except an optional test-only file), no `Date.now()`, no randomness. Time (`asOf`, `now`) is always passed in as epoch milliseconds UTC.
- HMAC-SHA-256: implement SHA-256 and HMAC in pure TypeScript (`src/engine/hmac.ts`); test it against `node:crypto` vectors in `test/engine/hmac.test.ts`.

## Design (required shape; names from spec section 10)
- Types for Agent, Deployment (fresh ID per declaration, including rollback to an old version string), Cell key (agent, deploymentId, ticketTypeId), Binding, Evidence row, Signal, Grant, Preset (Standard, Demo), Status (`NEEDS_REVIEW`, `TRUSTED`, `HOLD`, `PAUSED`).
- State is derived from an event log: `deriveState(events, config, asOf)` sorts the deduplicated events by (timestamp, stable id) and folds them. Dedup key for Jira-sourced signals is (issue, changelogId, signalType) per 5.9. So delivery order and duplicates cannot change the end state by construction; A2 then tests it.
- Functions (all pure): `bind`, `toSignals`, `closeDecision(ticket, binding, closer, cells, grants, flags, now) -> {pass, code, text, row}`, `credit`, `cellState(...) -> {status, streak, proposal, reasons}`, `declareVersion(agent, version) -> Deployment` (atomic: all old grants of that agent unusable on all types; in-flight tickets to review), `explain(state) -> string[]` (fixed templates only).
- `closeDecision` implements the 5.3 table rows 0 to 9 in order, with the exact refusal codes (`NOT_WORKER`, `SPOT_CHECK`, `NEEDS_REVIEW`, `LOST_TRUST:<KEY>`, `NEW_VERSION`, `PAUSED`, `HOLD`) and the spec's wording ("Kestrel is not this ticket's worker. A person must close it.", "Spot check: a reviewer checks this one.", "Needs review again: HELP-41 was reopened by its requester at 9:02.", "Needs review: Kestrel is not yet trusted for VPN."). Row 8 (storage unreadable) and row 9 (reconcile older than 26 h, Standard) included; allowlist hygiene (A12b) included.
- Grants and demotions are written through a small ledger with a version check: `grant(ledger, expectedVersion, ...)` fails with "The record changed. Review again." if a reopen was processed in between (5.5).
- Spot checks (5.7): Standard = first byte of HMAC-SHA-256(installKey, issueId) < 51, fixed at binding. Demo = fixed set (HELP-35 to HELP-40), labelled DEMO FIXTURE.
- Presets exactly as 5.11 (Standard N 10, W 14 days, expiry 90 days; Demo N 3, W 0, no expiry, sample project only).

## Tests (vitest)
1. A1: one or more tests per 5.3 row (0 to 9), per 5.4 credit condition (1 to 5) and each "no credit" case, per 5.6 loss signal and the not-a-loss cases, Hold, 5.8 versions (including rollback gets a new ID and never revives a grant), 5.9 edges, and 5.10 attacks 1 to 8 (attack 9 is documented as not detectable; write a test that shows the rubber-stamp IS accepted, so the limitation is visible).
2. A2 property tests with fast-check, `numRuns: 1000` each: missing data never grants; agent-written events never change cell state; permuting delivery order and duplicating events never change the end state; no rollback revives a grant.
3. A12 (offline part): over 1,000 issue IDs with a fixed documented key, the spot-check share is between 18% and 22%; the choice is stable over retry and reopen. Also report the share over 20 random keys x 10,000 IDs in the report (informational).
4. A7 offline: `src/engine/demo/seed.ts` builds seed table A to G (section 7) and `src/engine/demo/goldenPath.ts` runs steps 1 to 6 plus the payoff and the J4 cascade through the engine only. The test asserts every number in the section 7 table from engine state: Needs you 44, 41, 41, 9, 10, 11, 10; Reviews you no longer do 0, 0, 0, 32, 32, 32, 32; Kestrel VPN status per step; HELP-41 refused at step 1 with `NEEDS_REVIEW`; HELP-43 refused at step 6 naming HELP-41; J4 cascade turns Kestrel VPN and Software to Needs review in one update while Heron and Wren rows are unchanged. Expose a step-by-step API (`goldenPath.steps()` returning snapshots: counters, roster cells, last decision, timeline points) because the UI and the preview will render these snapshots.
5. Run 10 resets of the golden path in one test (A7 "10 of 10").

## Done when
`npm test` and `npm run typecheck` both pass; you ran them and pasted the summary lines into `docs/reports/ENGINE_REPORT.md` with: files, test counts per area, interpretations of ambiguous spec text, anything you could not implement and why. Commit your own paths only (`git add <paths>`; never `git add -A`), message `engine: rules v3 as code and tests, seed table, golden path`, ending with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Rules
- No absolute local paths, no personal names other than the spec's personas (Leo, Maya, Nora, Dana, Lin), no secrets, in any committed file.
- Banned words in strings and docs: "enforced", "prevents", "certified".
- Do not push. Do not run `forge` commands. No network calls except `npm install`.
- Final reply to the orchestrator: 150 to 250 words: what passed (with counts), what did not, interpretations, open questions.
