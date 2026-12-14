# L2 live dev report (branch bonus/2026-12-11, development only)

Evidence: `docs/evidence/bonus-2026-12/live-dev2/`. V = seen, I = inferred. Nothing touched on production (one-atlas-ezxx).

**Step 0.** Regex in `test/forge/toolsScope.test.ts` made `(\.test)?\.ts`. `npm test`: 54 files, 819 passed, 0 failed (V). `npm run typecheck`: clean (V). Commit 3463276.

**Step 1.** UI build ok (`a1_ui_build.txt`). `forge deploy -e development`: Earned Autonomy 2.26.0 to 2.27.0 (V, `a1_deploy.txt`). Walter-dev install stayed "Up-to-date" at major 2 (`a1_install_list_*.txt`). Forge CLI stayed 14.2.0. Lint: the same one `app.rovo` warning.

**Step 2 (walter-dev, Chrome, signed in as the site owner, who is also the requester of the sample tickets)**
- 2a PASS. Owner could approve: HELP-167 panel Approve gave "Approved and closed. It counts once it holds up." (a person close, row 3). Hardware went 2 of 3 to 3 of 3 (`a2_help167_*`). Agents page showed "Kestrel can now be allowed to close Hardware tickets"; pressed "Let Kestrel close Hardware tickets"; message "Granted..." and the Hardware cell shows Trusted (`a2_agents_page_*`). Kestrel Software was already Trusted (SAMPLE grant) before this run (V).
- 2b row 5 PASS: Kestrel closed HELP-168 and HELP-165, both "Trusted close", row 5 (`b_row5_*`, `e_gate_decision_lines.txt`). Row 6 NOT RUN: the Hardware cell had only these two tickets and neither was a spot check. No other Trusted cell has a ticket (Software: 0 waiting; VPN is not Trusted). I did not create tickets.
- 2c NOT RUN (half). Negative half seen on both tickets: no spot-check label on the panel before the close (`c_help168_*`, `c_help165_*`); the "after refusal shows label" half needs a refused spot ticket. Resolver payload not readable (iframe; I).
- 2d PASS: "Every check passes." "12 of 12", step 3 shows OPTIONAL, no NEXT (`d_admin_*`).
- 2e PASS: three decision lines (`e_gate_decision_lines.txt`).

**Site changes.** HELP-167 approved and closed by the owner; Hardware grant made for Kestrel; HELP-168 and HELP-165 closed by Kestrel. "Start work" is global: it also moved HELP-164 from In Progress to Ready for review (V, REST). No resets, no demo load.

**Unexpected.** The EA panel only rendered after clicking the header app icon on a fresh page load. Status chip stays stale until reload.
