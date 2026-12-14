# VERIFY1 report (walter-dev, development, 2.27.0), Dec 11, 11:25 to 11:55 PM EST

V = seen, I = inferred. Detail: `docs/evidence/bonus-2026-12/matrix/`.

**Matrix (this session):** PASS 8 (rows 5, 6, 7, 13, 15, 16, 22, 23). FAIL 0. NOT RUN 8 (2, 8, 12, 17, 18, 19, 20, 24). Rows 1, 3, 4, 9, 10, 11, 14, 21 have Dec 9/10 results, not re-run, not counted.
- Blockers: 2 no second app account; 8 no Trusted cell left; 12 Kestrel has no reopen button; 17 portal has no resolve action; 18 Done offers only Reopened; 19, 20 need an Automation rule; 24 no editable resolution (V).
- Rows 15, 16, 22, 23 used Jira REST from the owner's browser session, not an API token, the bulk screens or the portal (V).

**Row 6 (V):** HELP-159, Kestrel Trusted for VPN. Refused `SPOT_CHECK` row 6 at 04:50:06Z: "Spot check: a reviewer checks this one." BEFORE panel: chip "Spot check", plus the Dec 10 refusal and "SPOT CHECK Chosen, DEMO FIXTURE". AFTER: "Kestrel can't close this ticket. Spot check: a reviewer checks this one." A clean "no label before" check was impossible: all six fixtures (HELP-158 to 163) were refused on Dec 10. New tickets: 9 of 9 Kestrel closes non-spot.

**A5 (2 of 10):** trigger 0.9 s and 1.0 s. Click to refusal 57.4 s and 92.4 s; median 74.9 s, max 92.4 s (operator-driven). V: in run 2 a Trusted close 1.96 s after the reopen was admitted; the next was refused. Each run spends a cell's trust; re-earning needs 3 approvals and a grant.

**YouTube (V):** JzvOsfLvB7s Visibility: Public. Nothing changed.

**Site changes (dev only):** created HELP-185 to 197 by hand (Hardware 185 to 190, 193; Software 191, 192, 194; VPN 195 to 197), labels EA-KESTREL, EA-SAMPLE added over REST. Start work x5. Approvals 3 (195 to 197). Grant: Kestrel VPN. Kestrel closes 9, refused 3 (159, 193, 194). Person closes 163, 185, 191, 194, 195 to 197. Owner reopens 185, 191, 166.

**Owner:** Kestrel Hardware, Software, VPN are all Needs review now; restoring needs 3 approvals and a grant per cell. Decide if rows 8, 19, 20 and more A5 runs justify another cycle.
