# A5 reopen to refusal, VERIFY1 (walter-dev, development 2.27.0), 2026-12-11 EST (times UTC)

Reopen made by the requester account through Jira REST (browser session), click time = Jira changelog `created`. Trigger = the `event shape` log line. Refusal = the validator decision line. The refusal was caused by an operator button press, so "click to refusal" includes tool latency and is NOT the engine's own delay.

| Run | Cell | Reopen (Jira changelog) | Trigger log line | Cell shows Needs review (first read) | Next Kestrel close | Click to refusal |
|---|---|---|---|---|---|---|
| 1 | Hardware, HELP-185 | 04:38:39.02 | 04:38:39.93 (0.9 s) | read at about 04:39:15 (about 36 s, read latency); cell stamp 11:38 PM | HELP-193 refused 04:39:36.42, `LOST_TRUST:HELP-185` | 57.4 s |
| 2 | Software, HELP-191 | 04:40:23.42 | 04:40:24.43 (1.0 s) | not read in time | HELP-192 close at 04:40:25.37 (1.96 s after the reopen) was ADMITTED (`TRUSTED_CLOSE`); next close HELP-194 refused 04:41:55.77, `LOST_TRUST:HELP-191` | 92.4 s to the first refusal |

Median 74.9 s, maximum 92.4 s (2 runs; operator-driven). Trigger delay 0.9 s and 1.0 s. Finding: in run 2 a Trusted close made 1.96 s after the reopen click passed, because the trigger had arrived 1.0 s after the click and the loss was not stored before the validator read the cell (I: ordering inferred from the log times). The cell was refused from the next attempt onward. A5 target is 10 runs; got 2.
Blocker for more runs: each run loses a cell's trust. Re-earning needs 3 approvals by a person who is not the requester (tickets raised on behalf of the sample customer) plus a grant, then a new Trusted close, a reopen and a second ticket for the refusal. Hardware and Software were Trusted at the start (sample grants); VPN was re-earned in this session for row 6 and then spent on row 23 (staff reopen, not an A5 run).
