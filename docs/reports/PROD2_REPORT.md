# PROD2 report (2026-12-14, production, one-atlas-ezxx)

V = seen. Evidence: `docs/evidence/bonus-2026-12/production-2/`. Times: machine clock, EST.

**Deploy (V).** HEAD 743a7bd and tree e283b2d matched; CLI 14.2.0; tree clean. Build ok; vitest 842/842 (57 files); tsc exit 0; lint 0 errors, the one `app.rovo` warning. `forge deploy -e production` 13:31:34-13:32:35: "Deployed", **production version 2.3.0**; no upgrade, scope or consent prompt. Install list: one-atlas-ezxx and ea-clean-4817 production, version 2, Up-to-date. Tree clean afterwards.

**A. PASS (V).** Admin page loads: "7 of 12 checks pass." (same as PROD1); step 3 not pressed. Agents page: 10 awaiting, 32 closed by Kestrel, chart 33, 32, 44, 43, 41, 9, 10; VPN 7, Hardware 3, Software 0 waiting; three agents on the roster.

**B. PASS (V).** HELP-42, one Try to close at 13:35. Kestrel panel: "Kestrel can't close this ticket. Needs review: Kestrel is not yet trusted for Hardware." Earned Autonomy panel (after reload): "Mon 1:35 PM EST ... Kestrel's close was refused" with the same text.

**C. PASS (V).** Agent "Agent Manager". "Who can close VPN tickets?": Kestrel needs review again (HELP-41 reopened 5:14 PM EST), Heron trusted since 4:00 AM EST, Wren needs review again; "People close as usual; listed reviewers approve." "Why was HELP-42 refused?": "On 2026-12-14 at 1:35 PM EST, Kestrel's close of HELP-42 was refused: Needs review: Kestrel is not yet trusted for Hardware." Both agree with the pages; the Wren VPN line was only partly visible on the Agents page, so that clause is not compared.

**D. PASS (V).** Agents page identical before and after C. `forge logs -e production`: the 13:35 gate decision and two tool lines (who-can-close, why-refused); no error.

**Site changes.** One refused Kestrel close on HELP-42; two Rovo chat messages. Nothing else.

**Not run.** Rollback, Kestrel, development, push, MCP switch, setup buttons; Rovo credits not looked for.
