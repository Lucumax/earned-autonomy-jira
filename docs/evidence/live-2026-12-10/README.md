# Second live run on walter-dev, Thu Dec 10 2026, about 12:38 to 12:47 AM ET

Earned Autonomy 2.16.0 and Kestrel 2.7.0 (development), all on SAMPLE tickets after the reset of Dec 9.

| Step | Result |
|---|---|
| Kestrel starts work, one press | 44 waiting for review |
| Kestrel tries HELP-104 | Refused: "Needs review: Kestrel is not yet trusted for VPN." |
| Three approvals (HELP-64, 65, 66) | 41 waiting, proposal shown |
| Grant, then Kestrel retries its queue, one press | Closed 32, refused on 9 (6 spot checks, 3 Hardware) |
| HELP-104 reopened by its requester | Trust for VPN lost, 10 waiting |
| Kestrel tries HELP-106 | "Needs review again: HELP-104 was reopened by its requester at 12:46 AM EST." |

The orchestrating agent did the approvals, the grant and the reopen in Walter's signed-in browser; Walter's one account plays reviewer, granter and requester. Kestrel is a script, not an AI.
`gate-decisions.txt`: the app's own log for the hour; account ids replaced by names.
Seen and fixed afterwards: the grant took over 10 seconds with no sign of progress, chart labels, both apps sharing one icon.

## More matrix rows the same night (2.17.0)
`gate-decisions-matrix.txt`: the app's own log for rows 9 (HELP-99), 10 (HELP-108, switched from Hardware to Software), 11 (HELP-98) and 14 (HELP-107). Row 21 (Kestrel refused on the allowlist) is an admin page action, seen on screen on 2.17.0 and again on 2.18.0; it writes no gate decision.
