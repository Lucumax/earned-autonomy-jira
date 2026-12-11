# Engine report (brief A): rules v3 as code and tests, seed table, golden path

Branch `build/overnight-2026-12-09`, local only. Spec: `docs/spec/SPEC.md` v3.1 (sections 1, 5, 7, 10, 11.4, 12 A1, A2, A7, A12, 13). Section 5 is implemented as written; no rule was changed.

**Amended 2026-12-09 (R1 fix pass).** Codex review R1 (`docs/reviews/CODEX_ENGINE_R1.md`, 15 findings) was reproduced and closed; see `docs/reviews/ENGINE_FIX_LOG.md` for each finding, its test and its fix, and the API changes. Where this report's original text differs from the fix log, the fix log wins: interpretation 3 (resolution change), interpretation 14 (tie order) and the test counts below were updated in place.

## Verification (run, not assumed)

```
$ npx vitest run test/engine      (after the R1 fixes; see ENGINE_FIX_LOG.md for the run record)
 Tests  248 (the original 207, plus 37 R1 regression tests, 2 A7 reset tests, 2 A2 redelivery properties)

$ npm run typecheck
> earned-autonomy-engine@0.1.0 typecheck
> tsc --noEmit
(no output, exit 0)
```

- Property tests (A2) ran at the spec's 1,000 runs each in every `npm test`. The suite was also run 12 times in a row (all green, fresh random seeds each time) and once as a soak with `EA_PROPERTY_RUNS=20000` (`Tests 14 passed (14)`, 46 s).
- Mutation check: I broke the engine on purpose to confirm the tests can fail (anyone may grant; version declaration not ending old grants; reviewer may be the requester; dedup removed; sort ignoring stable IDs). Each was caught by a property or unit test and then reverted. Two mutations were not caught by A2 alone because other rules cover the same hole (an agent listed as reviewer is still refused through the reviewer list; a requester reopen not counting as a loss is caught by the unit tests, not by A2). Unit tests were added for the first.
- Not run: anything live (Forge, Jira, probes, A3 to A6, A8 to A11); the chart and replay (not in this brief); real-browser checks.

## Files (all under the paths the brief allows)

`package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `docs/reports/ENGINE_REPORT.md`.

`src/engine/`: `types.ts`, `util.ts`, `presets.ts` (Standard and Demo exactly as 5.11), `hmac.ts` (pure SHA-256 and HMAC-SHA-256), `spot.ts`, `bind.ts`, `signals.ts` (`toSignals`), `credit.ts`, `cellState.ts`, `events.ts` (validate, dedup, sort), `state.ts` (`deriveState`), `decision.ts` (`closeDecision`, rows 0 to 9), `versions.ts` (`declareVersion`), `ledger.ts` (version-checked `grant`, `demote`, `resetDemo`), `allowlist.ts` (A12b), `text.ts` (fixed refusal strings), `explain.ts`, `reconcile.ts` (35-day re-read list, "Needs you" queue), `builder.ts` (deterministic event builder), `index.ts`.
`src/engine/demo/`: `seed.ts` (seed table A to G), `goldenPath.ts` (`goldenPath.steps()`, `goldenPath.cascade()`, `runGoldenPath()`).

The engine has no `node:` imports, no `Date.now`, no randomness, no Node globals. A test bundles it for a browser with rolldown (`platform: 'browser'`) and runs the whole golden path in an empty `vm` context with no `process`, `require` or `Buffer`; the result equals the Node run byte for byte.

## Test counts by area (248 total after the R1 fixes)

| Area | Tests |
|---|---|
| HMAC and SHA-256 against `node:crypto` (incl. RFC 4231, keys over one block, unicode) | 5 |
| A1 5.3 rows 0 to 9 and allowlist hygiene A12b (`decision.test.ts`) | 41 |
| A1 5.4 credit conditions 1 to 5 and every no-credit case (`credit.test.ts`) | 27 |
| A1 5.5 grants, 5.6 losses and not-a-loss, Hold, Pause, 5.8 versions, 5.9 edges, misconfiguration (`trust.test.ts`) | 49 |
| A1 5.10 attacks 1 to 9 (`attacks.test.ts`; attack 9 shows the rubber-stamp IS accepted) | 12 |
| 5.5 ledger version check, 5.11 presets, reset demo (`ledger.test.ts`) | 11 |
| A2 properties, 1,000 runs each (`properties.test.ts`; two redelivery properties added in R1) | 16 |
| A12 offline (`spot.test.ts`) | 5 |
| A7 offline: seed table, every step of the table, J4 cascade, 10 of 10 resets, and ten runs with a real Reset between them (`golden.test.ts`) | 24 |
| Codex R1 regression tests, one group per finding (`codexR1.test.ts`) | 37 |
| `bind`, `toSignals`, `cellState`, queue, reconcile list (`units.test.ts`) | 12 |
| `explain` fixed templates (`explain.test.ts`) | 5 |
| Hygiene: no Node imports or globals, browser bundle runs, banned words, paths, names (`hygiene.test.ts`) | 4 |

A2 properties: (1) an independent oracle, written from the spec, checks that every live grant in 1,000 random logs has a granter's GRANT event, at least N keys each with a person's close and a matching listed Approve from someone other than the requester, the current deployment, and no later loss; (2) no GRANT event means nothing is ever Trusted; (3) no Approves, or no person closes, means nothing is credited; (4) blanked reviewer, closer or granter identity and random field corruption never throw and never grant without evidence; (5) arbitrary garbage input grants nothing; (6) forged agent approvals, grants, send backs, declarations, pauses, resumes, resolution changes and comments leave the whole state identical (only the `rejected` list grows); (7) an agent's own reopen never raises trust, streak or a proposal; (8) shuffled delivery with duplicates, twins with new IDs and twins with an unresolved author, and coarse timestamps with many ties, all give the same state; (9) after any run of declarations including rollbacks, no cell of that agent holds a grant, and no deployment ID repeats; (10) a live grant is never older than its deployment.

## A12 offline numbers

- Fixed documented key (`test-install-key-0001-not-a-secret`, a fixture), issue IDs 10001 to 11000: 203 of 1,000 = 20.3% (spec band 18% to 22%; passes). I did not search for a key; the first one tried is the one in the test. Note for A12 live: with n = 1,000 the standard deviation is about 1.3 points, so a random key has roughly a 10% chance of landing outside 18% to 22%. The fixed-key test is a regression check; the next number is the distribution.
- Informational, 20 keys x 10,000 IDs: min 19.32%, mean 19.97%, max 20.73% (expected 19.92%).
- The pure-TypeScript first byte equals the `node:crypto` first byte for 200 IDs, so the rule is exactly "first byte of HMAC-SHA-256(installKey, issueId) below 51". Stable over retry and reopen: tested on 60 tickets. The key never appears in state, evidence, decisions or texts (attack 6 test).

## Golden path (A7 offline)

`runGoldenPath()` computes everything from engine state. Asserted: Needs you 44, 41, 41, 9, 10, 11, 10; Reviews you no longer do 0, 0, 0, 32, 32, 32, 32; Kestrel VPN Needs review 0 of 3, then 3 of 3 with proposal, Trusted, Trusted, Needs review again, Needs review, Needs review; HELP-41 refused at step 1 with `NEEDS_REVIEW` and "Needs review: Kestrel is not yet trusted for VPN."; step 4 has 32 Trusted closes (HELP-41 first), the 6 DEMO FIXTURE spot checks refused with `SPOT_CHECK` and the 3 Hardware tickets refused with `NEEDS_REVIEW`; step 5 reads "Needs review again: HELP-41 was reopened by its requester at 9:02."; HELP-43 is refused at step 6 with `LOST_TRUST:HELP-41`; the payoff (Maya closes HELP-41 by hand, row 3, no credit) gives 10. J4: from step 4, declaring Kestrel v4 turns VPN and Software to Needs review in one update ("an admin declared a new version of Kestrel (Model A v4)"), Hardware stays Needs review, and every Heron and Wren row is unchanged (deep equal). Ten fresh runs are byte-identical.

Snapshot shape (`Snapshot`): `step`, `label`, `at`, `counters {needsYou, reviewsNoLongerDone}`, `countLabel` ("Demo ladder: 3 (Standard: 10 over 14 days)"), `roster[]` (agent, version, ticket type, status, streak, n, proposal, and the fixed-template `line`), `kestrelVpn`, `decisions[]`, `lastDecision`, `focusDecision`, `ledgerVersion`, `lines[]` (from `explain`), `timeline[]` (one point per step). Steps: `load`, `1` to `6`, `payoff`; `goldenPath.cascade()` returns `{before, after}` with `before` = step 4 and `after.step` = `j4`.

## Interpretations (where the spec is ambiguous; each picks the reading that never lets an agent gain trust it should not)

1. **Credit is pending until the window ends.** A credit counts once W days (Standard 14) have passed since the close with no counted reopen, resolution change or void; Demo (W = 0) counts at the close. Only pending credit is voided by an agent's own reopen or another non-counted reopen. A counted reopen is a loss and wipes the streak regardless.
2. **"Matches the close that followed in the same cycle"** means: same issue, same closure cycle, Approve timestamp not after the close, the person who closed is the person who approved, the Approve is the last panel action before the close (an Approve with changes, a Send back or a resubmission by the worker in between clears it), and the close is a row-3 person close (R1-3, R1-4). A different person closing after someone else's Approve earns nothing. Approvals by roster accounts are dropped.
3. **Missing data counts against the agent.** A requester's (or, with the probe 3 flag, a listed reviewer's) reopen with no recorded close still counts as a loss, because delivery is not guaranteed (5.9). A person's resolution change after a close is a loss with no time limit (the spec gives 30 days only for reopens); a resolution item inside the close's own changelog entry (same changelog ID, wherever it sorts) is part of the close and ignored; a separate entry at the same timestamp is a loss (R1-6). One loss is charged per close until a new grant in the cell resets it, so a reopen after a new grant, inside the window of the close it reopens, costs that grant (R1-5).
4. **Staff reopen.** Probe 3 is open, so `staffReopenCounts` (default true) makes a listed reviewer's reopen count like the requester's, labelled "staff reopen". Set it false to log only.
5. **Failed spot check** = a listed reviewer's Send back on a spot-checked ticket while that cell holds a live grant. A Send back otherwise is not a loss. **Second reviewer:** where another listed reviewer exists, an Approve on a spot-checked ticket by the person who granted that cell earns no credit.
6. **Hold** is shown for cells that hold a live grant (an unresolved author, or reconcile older than 26 h in Standard). A cell with no grant stays Needs review with its loss reason, and its proposal is withheld while an unresolved event exists. An unresolved author on a negative event (reopen, resolution change, Send back) holds the ticket's cell. Duplicates with the same (issue, changelog ID, type) merge and the resolved-author copy wins, so reconcile clears Hold simply by delivering the resolved event.
7. **Unclassifiable closer (amended R2).** If storage works, the closer is not on the roster or allowlist and the user lookup FAILED, the close passes with a log row (`LOOKUP_FAILED_PASSED`, row 3 with `reason`), earns no credit, and the account is queued for reconcile verification (`unverifiedClosers`); if reconcile finds an `app`, it joins the roster at Needs review and the close is flagged `CLOSER_IS_AGENT`. A cache miss that was never looked up still returns `needsLookup`. Only a failed lookup during a storage outage refuses a person (spec 5.3 row 8, EA-03). Row 1 (Done to Done) is payload-only, so it still passes during an outage for non-roster accounts.
8. **Row 8 codes.** The brief lists no code for row 8; I used `STORAGE_UNREADABLE` (with distinct texts for roster, app and failed lookup) and `UNKNOWN_CLOSER`. A passing person during an outage returns code `PERSON` with `decisionRow: 8`.
9. **Version declaration.** Only config admins may declare; agents and non-admins are ignored. All old deployments of the agent lose trust on every type in one step. The new deployment's cells carry the "admin declared a new version" reason only for types that were Trusted just before; others stay "not yet trusted". In-flight (not closed) tickets are marked sent to review and refused with `NEW_VERSION`; "Needs you" is not changed by a declaration.
10. **Grants are validated again inside the fold**, on merit (granter listed and not an agent, a proposal exists, current deployment, not paused, not already Trusted, no Hold). The ledger's version check is the live guard; the fold is the truth, so a late reopen timestamped before a grant also leaves the cell at Needs review. The ledger version is global: any trust-lowering event (a reopen on any ticket, a declaration, a Pause, a grant) bumps it, so "Review again" can appear for an unrelated reopen. That is deliberately safe rather than minimal. Demotions never fail the version check; they bump it.
11. **Streak does not decay.** Credits do not expire on their own; only a loss, a grant expiry (Standard 90 days) or a new version resets them. A grant's expiry is treated as a loss at the expiry time.
12. **Counters.** "Needs you" = open bound tickets that are Ready for review or Reopened (a reopen by the worker itself is In progress). "Reviews you no longer do" = row 5 closes whose source is not SEED.
13. **Panel label shows only after submit** (`submitted` on the ticket view). A close that landed after its cell had already lost trust is flagged `CLOSE_AFTER_LOSS` in the evidence row (the reopen-race case in 5.9).
14. **Event identity is trusted from the host.** The engine takes reviewer, closer and granter from the event only; the host must fill them from Forge context `accountId`, never from input (5.4). Timestamps never establish causality (R2): credit needs the explicit link (the CLOSE names the panel Approve's changelog ID, or the reviewer's "Count this as an approval?" confirmation names the close). Ties in one millisecond resolve to the CONSERVATIVE outcome by a fixed type rank (`TIE_RANK` in `events.ts`: bind before rollout, Pause over Resume, type change, handoff and reopen before the close, Grant before the close that could feed it), then the logical identity (provenance, issue, changelog ID, type), never the envelope ID. Hosts must write the closer, reviewer and granter from Forge context, and roster additions only as verified discovery (`by` = `system`, `discovered.accountType` = `app`) or as an admin.
15. **Out of the guarantee, as in 5.1:** an agent using a person's API token and registered nowhere looks like a person to this engine.

## Not implemented, and why

- Anything that needs Jira or Forge (validator wiring, panel, triggers, storage adapters, probes): other workers own those. The engine exposes the pure functions they call.
- The expression-fallback route (5.3), Rovo action, replay, real-model arm: out of scope for this brief.
- Time-of-day text uses UTC (`9:02`), matching "days are elapsed, server UTC". The seeded grants therefore print their backdated times in explain lines.

## Setup notes

- `npm install --save-dev --ignore-scripts typescript vitest fast-check` worked first time; vitest ran without any install script. I added `@types/node` (tests use `node:crypto`, `node:fs`, `node:vm`) and `rolldown` (pinned to the version vitest already pulls in) for the browser-bundle test. TypeScript resolved to 7.0.2, vitest to 5.1.2, fast-check to 4.11.
- No network calls other than `npm install`. No `forge` commands. No remote added, nothing pushed.
