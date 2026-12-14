# J2 judge re-run report (Mon 2026-12-14)

(V) seen, (I) inferred. Clock: machine local (EST). Site ea-clean-5293 (new free JSM, second account). Versions (V, Administration > Connected apps > app details; the install page shows none): Earned Autonomy 2.3.0, Kestrel 2.1.0. Evidence: `docs/evidence/bonus-2026-12/judge-rerun/run-2026-12-14-ea-clean-5293.txt`.

| Step | Result | Seen |
|---|---|---|
| Sign-up | PASS | Second account shown; one onboarding question, no skip (IT support). |
| Install both | DIFFERENT | First install click 13:39:49. Right after creation the dropdown listed only ea-clean-4817; the new site appeared on a retry about 1 min later. No consent screen beyond the dialog. |
| Guided route to workflow | PASS | 60 SAMPLE requests in about 4 min. |
| Apply, once, 13:51:04 | PASS | "Changed the workflow ... reading it back shows the new status, the moves and the close gate on every move into Done." Prepare again: "The workflow ... is already prepared: nothing t[o change]". Editor, read-only: status Ready for review; moves "Ask for review", "Back to work", "Resolved" from Ready for review; "Earned Autonomy close gate" on both Resolved moves. No move "Close" (brief expected one). |
| Refusal 1 | PASS | 13:55:06 (15m17s): "Needs review: Kestrel is not yet trusted for VPN." |
| Allow | PASS | "Granted."; "Kestrel closed 32 and was refused on 9." |
| Spot marks, before reopen | DIFFERENT | Agents page row "HELP-35 to HELP-40 (6) ... Spot check" (eye icon, DEMO FIXTURE); "Spot checks are marked." Tile: "Spot check about 1 in 5." |
| Refusal 2 | PASS | 14:00:45 (20m56s): "Needs review again: HELP-41 was reopened by its requester at 2:00 PM EST." Agents page then folds the six into "HELP-35 to HELP-41 (7) Needs review", no Spot check label. |
| Setup check | PASS | "6 of 12 checks pass." Not passing: automation actors, "15 close(s) got past a refusal or have no validator decision", storage self-test, 3 path tests. |
| Rovo | look only | None in the app switcher; chat not opened. |

Mismatches:
- README.md:66, REPRODUCE.md:11, :27: say 2.2.0; now 2.3.0.
- REPRODUCE.md:15, :48, README.md:70: say Apply is refused; it worked.
- REPRODUCE.md:64: no spot marks on the Agents page; before the reopen there are.
- REPRODUCE.md:27: new site may be missing from the install dropdown for a minute.
- REPRODUCE.md:46: "Not live-tested" line stays after a successful Apply.
- Chart label "after 2 approvals" after three.

Changes: site, both apps, roster, HELP space, 3 request types, 60 SAMPLE requests, workflow Applied, HELP-1/2/3 approved, VPN granted, 32 closed, HELP-41 reopened. Nothing on other sites.

Not run: storage self-test, path probes, Run the check now, Rovo chat, second-reviewer close. README and REPRODUCE not edited.
