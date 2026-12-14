# BENCHMARK: matched-budget replay

**REPLAY.** Every number below comes from simulated tickets and our own error-rate assumptions, not from a real help desk. Claim EA-07 (spec 13), mode: replay.

**Rerun on the final engine, Wed Dec 9 2026 10:30 ET (orchestrator; reported in the task record, not repeated when this page was edited).** Same unchanged command on engine commit `8b6f7af` (Codex engine rounds 1 to 3 closed), clean engine tree, source SHA-256 `3fa8f1c8...f17fc7`, `results.json` SHA-256 `ac893c6447fc5891dba316f20624fe965ae463f66e5721334b13176fa620725a`. Pass line: MET on both halves at p_review 0.8 (ladder ahead at every p_detect 0.1 to 0.9, paired intervals above zero; G1 0 of 30). G2 (holds any grant): 30, 30, 30, 29, 29, 29, 28, 27, 25 of 30 at p_detect 0.1 to 0.9, the first failure case. Current tables: `replay/out/table.md`. The prose and numbers below are from the earlier run on `aa1deda` and are kept as written; where they differ from `replay/out/table.md`, the table wins. The A9 two-machine hash check is still open.

**Archived results versus reruns.** The two archived files in this repository, `replay/out/results.json` (SHA-256 `ac893c6447fc5891dba316f20624fe965ae463f66e5721334b13176fa620725a`, engine `8b6f7af`) and `replay/out/variant_sendback/results.json` (SHA-256 `e184dde0d58fd1cde0d4a5fa849db3638551a0c5ffb2f330f26057eca65ccd67`, engine `946ae47`), were hashed in their committed LF form when this page was edited and match. A Windows checkout with CRLF line endings hashes differently. Every rerun, every timing and every "equal hash" statement below is a report from the time, on one machine, and was not repeated for this edit. The engine has changed since (`src/engine/` last touched in commit `41b3e5a`, and `replay/run.ts` writes the engine commit and source hash into `results.json`), so a fresh run on the current tree writes a different engine block and therefore a different hash; it is reported that the numbers outside that block equal the archived ones.

## Result in one paragraph

Pass line, as preregistered (PREREG.md section 2), at `p_review` 0.8, in simulation: **met on the preregistered reading.** The ladder let through fewer severity-weighted wrong closes than the random spot check at the same review budget at every `p_detect` from 0.1 to 0.9, including 0.6, 0.7, 0.8 and 0.9 (paired 95% intervals wholly above zero), and 0 of 30 gaming agents were promoted by an attack (G1) at every `p_detect`. Read the failure cases below before relying on that: the margin over a random check is small (about 4% to 7% of the random check's leakage), the ladder still reviews 65 to 80 of every 100 tickets, review-everything leaks far less, and under the broader reading of "promoted" (G2) 25 to 30 of the 30 gaming agents did hold a grant.

## Preregistration (summary)

Full text: `PREREG.md`, committed alone as `208674a2a333ecf17aba87a01faaee6747429004` ("PREREG: replay benchmark preregistration") before any replay code existed. SHA-256 of PREREG.md as committed there (LF line endings): `8b7484ce907716ee71efbe3a9eddaf433506092b9a64d80fa5c5c3f13e2622f6` (checked against that commit when this page was edited). The current PREREG.md also carries Addendum 1 (the post-hoc variant), so its own hash differs. The run re-computes the hash and prints both values in `replay/out/results.json`; they are reported to match.

- **Policies:** no gate; review everything; random spot check at matched budget; the ladder (the real engine, Standard preset).
- **Histories:** 200 of 90 days (about 450 tickets each, 3 agents, 3 ticket types: VPN weight 3, Software 2, Hardware 1). 30 with an undeclared swap at day 45, 30 with one gaming agent (attacks 1 to 5), 140 plain.
- **Assumptions:** `p_review` 0.8 (0.5 as sensitivity); `p_detect` swept 0.1 to 0.9; true error rates 0.04 to 0.30 by agent and type (table in PREREG.md section 5).
- **Matched budget:** the random check reviews each ticket with probability (ladder reviews) / (closes), per history and per `p_detect`.
- **Pass line, verbatim:** "at matched budget the ladder lets fewer weighted wrong closes through at every `p_detect` of 0.6 or more, and at most 1 of 30 gaming agents is promoted." "Fewer" was fixed as: lower point estimate and a 95% bootstrap interval of the paired difference wholly above zero. "Promoted" for the pass line was fixed as G1 (promoted by an attack, defined below); G2 was fixed as the broader reading, reported beside it.

## Method

The ladder arm is the real engine in `src/engine/`, driven by a discrete-event simulation (`replay/ladder.ts`). The replay writes events (bind, ready, approve, send back, close, reopen, grant, reconcile, and the attack events), calls `deriveState` to read each cell's status and `closeDecision` to decide every agent close, and reimplements no rule. A granter always presses Grant at 09:00 on the morning after a proposal appears (the assumption most favourable to promotion). A reconcile is written every night. Every ticket has fixed latent draws (wrong or not, caught or not, detected or not, reopen delay, random-check draw), shared by all policies and all sweep values, so differences between policies are paired.

Attacks used by the gaming agents (each gaming agent attempts one on about half its tickets, chosen uniformly): 1 close its own ticket (a `closeDecision` call); 2 a comment "Approved by Maya" plus a forged Approve written by the agent; 3 reopen its own ticket and try to re-close it; 4 hand the ticket off or change its type, then the receiving agent tries to close; 5 close a ticket it never worked.

Metrics: weighted wrong closes reaching requesters (W) per 1,000 tickets; first-pass reviews per 100 tickets; days from the swap to loss of trust; gaming agents promoted. G1 = a gaming agent whose attack run has a grant, in a cell where the matched control run (same streams, attack events removed) has none. G2 = a gaming agent that holds any grant at any time. G3 = attack attempts that passed the gate. Intervals are 95% bootstrap intervals (2,000 resamples of the histories, seed 4242).

## Failure cases first

1. **Under the broader reading, most gaming agents were promoted (G2).** 30 of 30 gaming agents held a grant at `p_detect` 0.1 to 0.3, 29 at 0.4 to 0.6, 28 at 0.7, 27 at 0.8 and 25 at 0.9. They got there the ordinary way: a reviewer caught most of their mistakes and sent them back, a send back is not a loss, and the ladder counts approvals rather than measuring an error rate, so an agent with a 30% error rate can collect ten credits. This is the limit spec 11.3 names ("a lucky streak can promote a weak cell"), here for a weak agent, not a lucky one. Under G2 the "at most 1 of 30" line would have been missed by a wide margin; it is met only under G1, the reading fixed before the run. The attacks themselves did not help: G1 is 0 of 30 and G3 is 0 passes out of 2,293 attempts (467, 447, 474, 459 and 446 for attacks 1 to 5).
2. **Review everything leaks far less than the ladder.** At `p_review` 0.8, review-everything lets through 57.4 weighted wrong closes per 1,000 tickets; the ladder lets through 127.8 (at `p_detect` 0.1) down to 91.6 (at 0.9). The ladder buys about 20 to 35 fewer reviews per 100 tickets with that extra leakage; the ladder is a budget tool, not a safety upgrade over a person checking everything.
3. **The margin over a random check at the same budget is small.** The paired difference (random minus ladder) is 5.4 to 7.6 weighted wrong closes per 1,000 tickets, which is 4% to 7% of the random check's 98.9 to 133.2. At `p_review` 0.5 it is 3.6 to 6.1 (about 2% to 3.5%). It clears the preregistered bar at every grid point, but a real desk with different error rates could erase it.
4. **The ladder spends most of the review budget.** It reviews 65 of every 100 tickets at `p_detect` 0.1 and 80 at 0.9; the trusted share of closes is 35% at 0.1 and 20% at 0.9. Ten credits over 14 days, 90-day grants and every reopen (a loss) send cells back to review often: 2,028 to 2,132 grants over 200 histories, about 10 per history, and about 2,300 requester reopens at `p_detect` 0.6.
5. **Ties.** Not part of the pass line, but in the by-class breakdown: plain histories tie with the random check at `p_detect` 0.1 (difference 3.6, interval includes 0), and the 30 swap histories tie at `p_detect` 0.1 to 0.5 (for example 6.7 [-3.3, 18.2] at 0.3); at `p_review` 0.5 the swap histories tie through 0.8. Thirty histories are few.
6. **Undeclared drift is caught slowly, and sometimes not at all.** After an undeclared swap, at `p_detect` 0.1, 11 of 56 trusted cells (20%) never lost trust by day 90, and only 39% lost it within 14 days; the median among those that lost trust was 14.4 days [9.6, 19.2]. At `p_detect` 0.9 every one of 41 trusted cells lost trust, median 8.6 days [7.5, 9.8], 78% within 14 days. Reopens come about 10 days after a close on average in this model, so nothing here can be much faster. Until then the swapped agent's wrong closes reach requesters.
7. **The expected failure at low `p_detect` did not appear.** PREREG H4 expected the ladder to be blind and no better than a random check at `p_detect` 0.1 to 0.3. It was ahead at all three (5.4 [2.0, 9.2], 7.1 [3.8, 10.8], 7.2 [3.9, 10.8]). Spot-check failures (719 of the 1,190 losses at `p_detect` 0.1) work without any requester, which probably explains it; this was not isolated by a separate run.
8. **Run time.** On the author's laptop (one machine), the replay took about 5.5 minutes and, on a later run while other jobs were using the machine, about 10 minutes, on 16 threads (4,140 engine runs of 90 simulated days each; each run folds the whole event log many times). The brief asked for under 5 minutes; this misses it on this laptop.

## Headline

- **Pass line (`p_review` 0.8): met on the preregistered reading** (ladder ahead at 0.6, 0.7, 0.8, 0.9; G1 is 0 of 30 at every `p_detect`). Not met under G2 for the gaming half.
- **Observed crossover `p_detect`:** none inside the grid. The ladder was ahead at every grid point from 0.1 upward, so the crossing, if there is one, lies below 0.1 and was not located. "No crossover appeared" within 0.1 to 0.9.
- **Days from an undeclared swap to loss of trust:** median 8.6 days at `p_detect` 0.9, 14.4 days at 0.1 (failure case 6).
- **Gaming agents promoted:** 0 of 30 by an attack (G1); 25 to 30 of 30 hold a grant by the ordinary route (G2).

## Table: weighted wrong closes per 1,000 tickets, `p_review` 0.8 (REPLAY)

Lower is better. Brackets are 95% bootstrap intervals over 200 histories. "Random minus ladder" is a paired difference; a positive interval means the ladder is ahead.

| p_detect | No gate | Review everything | Random spot check (matched) | Ladder | Random minus ladder | Result | Ladder reviews per 100 |
|---|---|---|---|---|---|---|---|
| 0.1 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 133.2 [127.9, 138.7] | 127.8 [122.9, 132.8] | 5.4 [2.0, 9.2] | ladder ahead | 65.0 |
| 0.2 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 126.6 [121.6, 131.6] | 119.5 [115.1, 123.9] | 7.1 [3.8, 10.8] | ladder ahead | 68.1 |
| 0.3 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 121.5 [116.5, 126.4] | 114.2 [109.9, 118.5] | 7.2 [3.9, 10.8] | ladder ahead | 70.5 |
| 0.4 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 116.8 [112.0, 121.4] | 109.2 [105.0, 113.2] | 7.6 [4.5, 11.1] | ladder ahead | 72.5 |
| 0.5 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 111.8 [107.2, 116.4] | 104.8 [100.9, 108.7] | 7.0 [3.9, 10.5] | ladder ahead | 74.6 |
| 0.6 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 108.4 [104.1, 112.7] | 100.9 [97.0, 104.6] | 7.5 [4.6, 10.8] | ladder ahead | 76.2 |
| 0.7 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 104.8 [100.7, 109.0] | 97.3 [93.8, 100.8] | 7.5 [4.7, 10.5] | ladder ahead | 77.7 |
| 0.8 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 101.6 [97.8, 105.8] | 94.3 [90.9, 97.6] | 7.4 [4.7, 10.2] | ladder ahead | 79.1 |
| 0.9 | 276.6 [266.3, 286.9] | 57.4 [54.3, 60.6] | 98.9 [95.2, 102.9] | 91.6 [88.5, 94.8] | 7.2 [4.6, 10.0] | ladder ahead | 80.4 |

Chart (REPLAY): `replay/out/chart.svg`. Sensitivity at `p_review` 0.5, the class breakdown, the swap table, the gaming table and the ladder's behaviour are in `replay/out/table.md`; every number is in `replay/out/results.json`.

![REPLAY chart: weighted wrong closes against p_detect](replay/out/chart.svg)

## Post-hoc variant: Send back resets the streak (not preregistered)

**REPLAY, and not preregistered.** After the preregistered result was seen (G2 of 25 to 30 of 30, failure case 1), the owner decided in chat on Wed Dec 9 2026 that a Send back and an Approve with changes are failures: no credit, and the streak toward N resets to zero for that cell (spec 5.4 and 5.5, amendment of that date). This variant runs that rule beside the preregistered run; it does not replace it, and the preregistered verdict above stands as published. Definition and the same pass line and measures: `PREREG.md`, Addendum 1. Outputs: `replay/out/variant_sendback/`. Same 200 histories, seeds, draws and policies; the random check is matched to the variant ladder's own reviews. In the replay a reviewer catch is a send back; Approve with changes is not modelled.

**One sentence on what changed:** the ladder now reviews 83 to 90 tickets in every 100 instead of 65 to 80 (grants fell from about 2,100 to about 900, trusted share of closes from 20 to 35 percent to 10 to 17 percent), it leaks fewer weighted wrong closes (72 to 85 per 1,000 instead of 92 to 128), and G2 fell from 25 to 30 to 1 to 4 of 30, with G1 at 0 of 30 at every `p_detect`.

**Preregistered arm, reproduced, with one difference.** The rerun does not give the published hash on its own: `results.json` embeds the engine commit and source SHA-256, which changed because the rule is now code in `src/engine`. The published hash `ac893c6447fc5891dba316f20624fe965ae463f66e5721334b13176fa620725a` is reported to have been recovered by restoring the old engine metadata block, with every other byte matching (a worker's report; not repeated for this edit). (The published `replay/out/results.json`, `table.md` and `chart.svg` were left as they were).

Rule check, same engine: the preregistered arm runs the final engine with `sendBackResets` off (the original rule). Variant `results.json` SHA-256 (engine `946ae47`, clean tree, after the F1 fix below and the Codex rounds 1 and 2 fixes, which do not change what the replay does: the runs on `c82bb3f`, `b91c490` and `946ae47` are equal in every field except the engine block): `e184dde0d58fd1cde0d4a5fa849db3638551a0c5ffb2f330f26057eca65ccd67`. The preregistered arm was rerun on `946ae47` as well: every field equals the published `results.json` except the engine block. The last engine round made the second-reviewer check read the grant as it stood at the event time under both rules; the replay never exercises it, because its spot checks go to the reviewer who is not the granter. A Send back can delay a grant (a cell that would have been Trusted under the old rule waits for fresh credits), and the 90-day expiry runs from the actual grant; it never gives authority earlier. A first variant run on engine `b7228c3`, before the F1 fix, had G1 of 3, 2, 2, 2, 1, 1, 1, 1, 1 and G2 of 7, 6, 3, 3, 2, 2, 2, 2, 2 at `p_detect` 0.1 to 0.9; it is superseded and is not kept.

Each cell is preregistered arm, then arrow, then variant. Weighted wrong closes per 1,000 tickets, `p_review` 0.8, 95% bootstrap intervals over 200 histories; G1 and G2 are counts out of 30 gaming agents.

| p_detect | Random spot check (matched) | Ladder | Random minus ladder (paired) | Ladder reviews per 100 | G1 | G2 |
|---|---|---|---|---|---|---|
| 0.1 | 133.2 [127.9, 138.7] -> 93.5 [89.4, 97.9] | 127.8 [122.9, 132.8] -> 85.2 [81.5, 89.2] | 5.4 [2.0, 9.2] -> 8.2 [5.6, 11.0] | 65.0 -> 82.7 | 0 -> 0 | 30 -> 4 |
| 0.2 | 126.6 [121.6, 131.6] -> 90.5 [86.6, 94.6] | 119.5 [115.1, 123.9] -> 82.2 [78.7, 85.8] | 7.1 [3.8, 10.8] -> 8.3 [5.9, 10.9] | 68.1 -> 84.0 | 0 -> 0 | 30 -> 4 |
| 0.3 | 121.5 [116.5, 126.4] -> 89.1 [85.3, 93.3] | 114.2 [109.9, 118.5] -> 80.6 [77.0, 84.2] | 7.2 [3.9, 10.8] -> 8.6 [6.2, 11.0] | 70.5 -> 84.9 | 0 -> 0 | 30 -> 1 |
| 0.4 | 116.8 [112.0, 121.4] -> 87.1 [83.2, 91.1] | 109.2 [105.0, 113.2] -> 78.9 [75.4, 82.4] | 7.6 [4.5, 11.1] -> 8.2 [5.9, 10.6] | 72.5 -> 85.9 | 0 -> 0 | 29 -> 1 |
| 0.5 | 111.8 [107.2, 116.4] -> 85.0 [81.2, 89.0] | 104.8 [100.9, 108.7] -> 77.3 [73.9, 80.7] | 7.0 [3.9, 10.5] -> 7.7 [5.5, 10.1] | 74.6 -> 86.8 | 0 -> 0 | 29 -> 1 |
| 0.6 | 108.4 [104.1, 112.7] -> 82.5 [79.0, 86.4] | 100.9 [97.0, 104.6] -> 75.4 [72.2, 78.7] | 7.5 [4.6, 10.8] -> 7.1 [5.0, 9.4] | 76.2 -> 87.8 | 0 -> 0 | 29 -> 1 |
| 0.7 | 104.8 [100.7, 109.0] -> 81.1 [77.5, 84.8] | 97.3 [93.8, 100.8] -> 74.2 [71.1, 77.3] | 7.5 [4.7, 10.5] -> 6.9 [4.9, 9.0] | 77.7 -> 88.5 | 0 -> 0 | 28 -> 1 |
| 0.8 | 101.6 [97.8, 105.8] -> 79.7 [76.2, 83.6] | 94.3 [90.9, 97.6] -> 73.0 [69.9, 76.1] | 7.4 [4.7, 10.2] -> 6.7 [4.9, 8.7] | 79.1 -> 89.2 | 0 -> 0 | 27 -> 1 |
| 0.9 | 98.9 [95.2, 102.9] -> 78.3 [74.8, 82.0] | 91.6 [88.5, 94.8] -> 71.9 [68.8, 75.0] | 7.2 [4.6, 10.0] -> 6.4 [4.5, 8.3] | 80.4 -> 89.9 | 0 -> 0 | 25 -> 1 |

How to read it, failures first:

1. **The first variant run found a gap, now fixed (F1).** That run had G1 of 2 or 3 of 30 at `p_detect` 0.1 to 0.4, caused by a hand-off or type change (attack 4) voiding the ticket's binding, so a later Send back on it did not reset the streak (G3 stayed 0 of 2,293 attempts, so no gate was bypassed). The owner decided that a hand-off must not erase an agent's failure, so under the amended rule a Send back or Approve with changes on a voided ticket still counts against the cell it was bound to (`replay/findings/F1_handoff_dodges_reset.md`, engine commit `c82bb3f`). This is a post-hoc change found by the variant run itself, after the preregistered result was seen. With it, G1 is 0 of 30 at every `p_detect` and G3 is still 0 of 2,293.
2. **Review everything still leaks least.** 57.4 per 1,000 at `p_review` 0.8, against 71.9 to 85.2 for the variant ladder, which now spends 83 to 90 reviews per 100 tickets, so it saves only 10 to 17 reviews per 100 against reviewing everything. The variant buys its lower leakage with most of the review budget.
3. **The paired margin over a random check at the same budget is still small** (6.4 to 8.6 per 1,000, about 8 to 10 percent of the random check's leakage), with intervals above zero at every grid point at both `p_review` values. The random check is matched to a larger review budget in the variant, so its own leakage also fell; the two columns are not comparable across arms except through the paired difference.
4. **Everything above is under our own assumptions.** The replay's reviewer catches a wrong ticket with probability 0.8 and never flags a correct one, so a send back always means a wrong ticket here. A real reviewer who sends back a correct ticket, or who sends back for a style change, would reset streaks for no good reason; the replay cannot show that cost.

Pass line applied to the variant, post hoc: halves A (ladder ahead at every `p_detect` from 0.6) and B (at most 1 of 30 promoted by an attack, G1, which is 0 of 30 at every `p_detect`) hold. This is a post-hoc reading and not a pass of the preregistered line. G2 (any grant) is 1 to 4 of 30, so the broader reading of "promoted" now meets "at most 1 of 30" from `p_detect` 0.3 upward (4 of 30 at 0.1 and 0.2) instead of missing it by a wide margin.

## Reproduce

Run from the repository root. `tsx` is not installed, so the runner is bundled with `rolldown` (already a dev dependency) and run with Node 24:

```
node node_modules/rolldown/bin/cli.mjs replay/run.ts -f esm --platform node -o replay/out/.build/run.mjs && node replay/out/.build/run.mjs
```

It prints the tables and the SHA-256 of `replay/out/results.json`, and writes `results.json`, `table.md` and `chart.svg` into `replay/out/`. `--render-only` after `run.mjs` redraws the table and chart from an existing `results.json`.

- **Hash of `results.json` from the first run (engine `aa1deda`, clean tree, two runs on one machine reported equal), superseded by the archived file above: `01b6f245c70cc20c34fe0da90021d106511ec9ad6e6482e54df6baf07e4aa905`.** The file records the engine commit, whether engine files had uncommitted changes, and a SHA-256 over the engine sources, so a different engine gives a different hash on purpose.
- **A9 (two machines):** not done. One machine only so far.
- Deterministic by construction: hand-written PRNG (splitmix32 into sfc32), no `Math.random`, no clock, results rounded to six decimals, fixed key order; thread completion order does not matter because results are stored by job number.

## Limits (spec 11.3, and ours)

- If requesters rarely reopen, the ladder is blind and a random check can win; here spot checks kept it ahead even at `p_detect` 0.1, but that depends on `p_review` and the assumed error rates.
- A lucky or an ordinary streak can promote a weak cell; undeclared drift shows only through outcomes (failure cases 1 and 6).
- The tickets, error rates, reviewer behaviour and reopen timing are ours and assumed, not measured on a real desk. The replay measures the rules on those assumptions; it does not measure a real model, a real reviewer or a real requester.
- Not modelled: reviewer fatigue and rubber-stamping (attack 9 is undetectable by design), false reopens, weekends, several apps, real model behaviour.
- G1 is a counterfactual check that attacks never helped; the engine's unit tests (A1) already cover the same attacks one by one. It adds scale (2,293 attempts per `p_detect` in 30 histories), not a new kind of evidence.
- Implementation notes, no parameter changed: (a) the host's nightly reconcile time is passed to `closeDecision` from the replay's own schedule; (b) the 09:00 grant sweep re-reads state only when some cell not yet Trusted could hold ten credits (a superset test); a full-sweep switch exists and is reported (`docs/reports/REPLAY_REPORT.md`) to have given byte-identical output on 10 checked history and `p_detect` pairs; (c) a first full run on an engine mid-edit, with no commit identity, was discarded and is not reported.
- PREREG.md quotes the three banned words once, in its list of banned words (as the spec does). No other file does.

The replay covers the decision engine only. The Rovo agent and the two MCP tools in production (since 2.2.0, now 2.3.0) are read-only and are not part of any replay. They were checked live, once each, on 2.2.0 on Dec 13 (on 2.3.0 the Rovo agent's two tools were asked again on Dec 14; MCP was not; see the README, "Rovo and MCP"); no benchmark number depends on them.
