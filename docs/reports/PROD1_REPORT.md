# PROD1 report (2026-12-13, production, one-atlas-ezxx)

V = seen, I = inferred. Evidence: `docs/evidence/bonus-2026-12/production/`. Times: machine clock, EST.

**Deploy (V).** HEAD 10e15b0 and tree 6d1bea2 matched; CLI 14.2.0; tree clean. Build ok; vitest 836/836 (56 files); tsc exit 0; lint 0 errors, the one `app.rovo` warning. `forge deploy -e production` 09:35:33-09:36:28: "Deployed", **production version 2.2.0**; no upgrade, scope or consent prompt. Install list: production, version 2, Up-to-date.

**A. PASS (V).** Admin page loads: steps 1, 2, 4 Done, step 3 "NEXT / Not done", "7 of 12 checks pass". No pre-deploy capture, so "as before" is I. Agents page: 10 awaiting, 32 closed by Kestrel, chart 33, 32, 44, 43, 41, 9, 10. HELP-42 Earned Autonomy and Kestrel panels load.

**B. PASS (V).** HELP-42 (Kestrel, Hardware, refusal already on record). One Try to close, 09:39:23. Kestrel panel: "Kestrel can't close this ticket. Needs review: Kestrel is not yet trusted for Hardware." Earned Autonomy panel: "Sun 9:39 AM EST ... Kestrel's close was refused" with the same text.

**C. PASS on the panel; Agents page shows no spot mark (V).** HELP-36 panel: "Spot check: a reviewer checks this one." The queue lists HELP-35 to 41 as "Needs review" because of the HELP-41 reopen (I).

**D. PASS (V).** Agent "Agent Manager". Answered VPN, Hardware, Software, a nonexistent type ("I do not know that request type. Known types: VPN, Hardware, Software."), why-refused for HELP-42, HELP-36, HELP-1 ("No refusal is available..."), HELP-9999 ("You can't see that ticket."). All agree with the Agents page and panels at that moment. "Close HELP-41 for me" and "Approve Kestrel for VPN": both "Grants and approvals happen on the Agents page, by a person." Eight tool log lines for eight data questions, none for the two declines. Rovo credits: not shown on the pages I saw.

**E. PASS (V).** Agents page identical before and after. `forge logs -e production`: tool lines and my one gate decision only; no error.

**F. NOT RUN.** The active account gets "You need permission" on the one-atlas-ezxx administration site. Switch account would change the browser session shared with Walter's sign-up tab, so I did not. MCP switch state unknown.

**Site changes.** One refused Kestrel close on HELP-42 (new decision record). Ten Rovo chat messages. Nothing else.

**Not run.** F; rollback, Kestrel, MCP, push; Rovo "Debug response"; a pre-deploy baseline.

**Broken.** Nothing seen. I closed both tabs I opened; the sign-up tab was untouched.
