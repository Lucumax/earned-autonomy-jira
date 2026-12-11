# Live run on walter-dev, 2026-12-09, saved before the demo reset

Every ticket is SAMPLE data except HELP-61, 62 and 63 (path probes, not deleted by Reset). Account IDs are replaced by role names.

| File | What it holds |
|---|---|
| `gate-decisions.txt` | All 83 decisions the close gate logged, in log order (time, then the record) |
| `ticket-history.txt` | HELP-1 to 63: title, status, assignee, requester, labels, every status and assignee move (UTC) |
| `roster-before-grant.jpg` | Agents page before the grant |
| `kestrel-refusals.jpg` | Kestrel's last queue pass: 1 closed, 9 refused, with reasons |
| `chart-44-41-9.jpg` | "Needs you" 44, 41, 9 |

Counts in the gate log: 32 TRUSTED_CLOSE, 12 SPOT_CHECK (6 tickets, tried twice), 15 NEEDS_REVIEW (11 of them because the tickets were not assigned
to Kestrel yet, a setup gap fixed in 152b133), 15 AUTOMATION (the loader closing history), 4 PERSON, 2 NOT_WORKER, 2 STORAGE_UNREADABLE (a bug, fixed
before the run), 1 LOST_TRUST:HELP-41.

## Needed after the reset
- Jira does not reuse numbers. Seed ticket N keeps its title ("VPN request 41") but gets a new key; the app maps spot checks and history to it.
- The workflow, the gate on all transitions into Done, request types, reviewers, granter, roster and the confirmed storage code are settings, not demo data.
- Cast for the story, by title: approve VPN 1 to 3; spot checks VPN 35 to 40; the reopened ticket is VPN 41; the last refusal is VPN 43; Hardware is 42, 44, 45.
