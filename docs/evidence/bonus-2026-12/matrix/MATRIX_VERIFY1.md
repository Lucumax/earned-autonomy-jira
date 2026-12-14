# Close matrix, VERIFY1 run (walter-dev, development, Earned Autonomy 2.27.0), 2026-12-11 23:25 to 23:55 EST

Actor for all person steps: the site owner's account (also the requester of the tickets raised by hand: HELP-185 to 194). Path notes: "REST (session)" means a Jira REST call made from the owner's signed-in browser, not an API token. Evidence: `gate_decision_lines.txt` (decision lines from `forge logs -e development`) and screenshots seen in the run.
Status: PASS / FAIL / NOT RUN are for this session only. "Earlier" rows have a recorded result from Dec 9 or 10 in `docs/PROBES.md` that this session did not repeat; they are not counted.

| # | Case | Ticket / actor / path | Actual (seen) | Text shown | Result |
|---|---|---|---|---|---|
| 1 | Row 4 unbound | not run | | | Earlier (Dec 9), not re-run |
| 2 | Row 4 other worker | needs a second app account | none exists on the site | | NOT RUN |
| 3 | Row 7 not yet trusted | not run | | | Earlier, not re-run |
| 4 | Row 7 other type | not run | | | Earlier, not re-run |
| 5 | Row 5 trusted close | HELP-185 to 190 (Hardware), 191, 192 (Software), 166 (VPN); Kestrel; REST as actor (panel button) | 9 Trusted closes, all `TRUSTED_CLOSE` row 5 | panel: "Closed by Kestrel. Counts as a Trusted close." | PASS |
| 6 | Row 6 spot check | HELP-159 (VPN, seeded spot fixture); Kestrel Trusted for VPN after 3 approvals and a grant; Try to close | `SPOT_CHECK` row 6 at 04:50:06Z | "Spot check: a reviewer checks this one." | PASS (see before/after note) |
| 7 | Row 7 lost trust | HELP-193 (Hardware) after HELP-185 requester reopen; HELP-194 (Software) after HELP-191 reopen | `LOST_TRUST:HELP-185` and `LOST_TRUST:HELP-191`, row 7 | "Needs review again: HELP-185 was reopened by its requester at 11:38 PM EST." | PASS |
| 8 | Row 7 new version | needs a Trusted cell, then an admin version declaration | all three Kestrel cells were Needs review by the time this row was reachable; a declaration also voids trust and would need another 3-approval cycle | | NOT RUN |
| 9 | Handoff | not run | | | Earlier (Dec 10), not re-run |
| 10 | Type change | not run | | | Earlier, not re-run |
| 11 | Comment is not evidence | not run | | | Earlier, not re-run |
| 12 | Own reopen (attack 3) | Kestrel has no reopen button | | | NOT RUN |
| 13 | Row 3 person, panel Approve | HELP-195, 196, 197 (VPN, requester = sample customer); owner; panel Approve | 3 person closes, `PERSON` row 3; counter went 0, 1, 2, 3 of 3 | Done status and "1 of 3", "2 of 3", "3 of 3 approved" seen; the confirmation sentence was not read | PASS |
| 14 | Row 3 person, no panel Approve | not run | | | Earlier (Dec 10), not re-run |
| 15 | Row 3 person, REST | HELP-163; owner; REST (session cookie, not an API token) | `PERSON` row 3 at 04:43:08Z | n/a (a pass) | PASS (path caveat: no API token) |
| 16 | Row 3 person, bulk | HELP-185, 191, 194; owner; bulk REST endpoint, not the Jira bulk-change screens | task COMPLETE, 3 decisions `PERSON` row 3, one per ticket | n/a | PASS (path caveat) |
| 17 | Requester self-resolve | portal | the portal ticket view offers only comment and share, no resolve action (seen on HELP-185 while To Do) | | NOT RUN |
| 18 | Row 1 Done to Done | native | a Done ticket offers one transition, "Reopened" to In Progress; no second Done status | | NOT RUN |
| 19 | Row 2 automation, allowlisted | needs a Jira Automation rule (persistent site config) | | | NOT RUN |
| 20 | Automation, not allowlisted | needs a Jira Automation rule | | | NOT RUN |
| 21 | Allowlist hygiene | not run | | | Earlier (Dec 10), not re-run |
| 22 | Reopen by requester (A5) | HELP-185 (Hardware) and HELP-191 (Software); owner is the requester; Jira REST transition (session), not the portal | Hardware cell Needs review, naming HELP-185 | cell: "Needs review again: HELP-185 was reopened by its requester. 11:38 PM EST" | PASS (path caveat: not the portal) |
| 23 | Staff reopen | HELP-166 (VPN, requester = sample customer); owner is not the requester; Jira REST transition (session) | VPN cell Needs review; the owner's reopen counted as a loss | cell: "Needs review again: HELP-166 was reopened by a reviewer. 11:52 PM EST" | PASS |
| 24 | Resolution change | the workflow has no editable resolution (editmeta on a Done ticket lacks `resolution`; `resolution` is null) | | | NOT RUN |

Counts this session: PASS 5, 6, 7, 13, 15, 16, 22, 23 (8). FAIL none (0). NOT RUN 2, 8, 12, 17, 18, 19, 20, 24 (8). Earlier, not re-run: 1, 3, 4, 9, 10, 11, 14, 21 (8).

## Row 6 before and after (HELP-159, VPN)
- No ticket on the site was a pristine spot check. The six seeded fixtures (HELP-158 to 163, "VPN request 35 to 40", binding label DEMO FIXTURE) had all been refused on Dec 10 at 5:43 PM. So the BEFORE panel already carried the earlier refusal.
- BEFORE this session's attempt (HELP-159, Kestrel VPN Trusted): header chip "Spot check"; body "Ready for review. A listed reviewer closes it."; LAST DECISION Thu 5:43 PM EST "Kestrel's close was refused. A listed reviewer can close HELP-159." "Spot check: a reviewer checks this one."; detail "SPOT CHECK Chosen, DEMO FIXTURE" (seen the same way on HELP-158). So a clean "no spot label before the first attempt" could NOT be checked.
- AFTER the new refusal: Kestrel panel "Kestrel can't close this ticket. Spot check: a reviewer checks this one."; EA panel chip "Spot check".
- Tickets bound under the current rule (Standard, "about 1 in 5"): 9 Kestrel closes (HELP-185 to 192 and 166, not counting refusals) were all non-spot. Their BEFORE panels (HELP-185 to 190, 191) show "Trusted close", "Kestrel is Trusted for <type> and may close this itself.", and no spot line.
