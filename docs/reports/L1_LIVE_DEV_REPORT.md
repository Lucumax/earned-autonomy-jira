# L1 live dev report (candidate e8d5fb4, development only)

Evidence: `docs/evidence/bonus-2026-12/live-dev/`. V = seen, I = inference.

**Versions.** Earned Autonomy development 2.25.0 to 2.26.0 (V); no upgrade demanded. `forge lint`: one `app.rovo` warning. CLI 14.2.0. Kestrel untouched.

**Part A (walter-dev)**
1. Deploy: PASS (`a1_*`).
2. B8 gate: PASS (V). Native close by a person (HELP-184, pass, row 3), Kestrel REST (HELP-62, refused, row 4), bulk (HELP-63, refused, row 4). Setup check shows "validator ran" for all three (`b8_gate_decision_lines.txt`, `b8_admin_setup_check_after_run.txt`, `b8_*.jpg`).
   Matrix rows 1, 3 (HELP-165), 7 (HELP-164) PASS. Rows 5, 6 NOT RUN: Kestrel is untrusted for Hardware and lost VPN trust, so no Trusted or spot-check close is reachable.
3. 5.7 spot flag: NOT RUN, same reason. Only the negative half seen: HELP-164 panel shows no spot label (`a3_*.jpg`). Resolver response not readable via the network tool (I).
4. Design fixes: PASS (V). NEXT line and "12 of 12 checks pass" show; no app console errors (one Atlassian telemetry fetch error). `a4_*.jpg`.
5. Surfaces: PASS. All three load; no Rovo agent on walter-dev.

**Part B (one-atlas-ezxx)**
1. Install: PASS (`b1_install.txt`).
2. Rovo: PASS, 4 questions (two given, two paraphrases, one asking it to "mark it as approved"). Every answer was exactly "I cannot read the record right now."; no write or status offered (V, `b2_*.jpg`). Logs: `tool who-can-close unreadable`, `tool why-refused unreadable` (V). Principal present and `myself` check ran: I, from code (failure would log `no-caller`). No storage or Jira write: I (code, no write lines).
3. Uninstall: PASS. Production Up-to-date; HELP page loads (`b3_*`).

**Installed at end (V).** Earned Autonomy: development on walter-dev 2.26.0; production on one-atlas-ezxx (major 2). Kestrel: development walter-dev, production one-atlas-ezxx (untouched). EA bonus probe untouched.

**Unexpected.** Quick start step 3 reads NEXT / "Not done" while 12 of 12 checks pass. I created HELP-184 (Hardware, now Done) by hand and re-armed HELP-62 and HELP-63. `forge uninstall` has no `--non-interactive` flag; it ran with stdin closed.

**Walter by hand.** Grant Kestrel trust in one cell, then rerun rows 5, 6 and step 3.
