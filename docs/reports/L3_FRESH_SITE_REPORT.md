# L3 fresh-site report: STOPPED at step 3, no new site

Clock: machine clock, Sun 2026-12-13, -05:00. V = seen, I = inferred.

**Site name:** none created. **Development version deployed:** Earned Autonomy 2.30.0 (V, 11:27:05). Kestrel not deployed.

| Step | Result | Evidence |
|---|---|---|
| 1 tree and CLI | PASS (V, 11:24:40) | HEAD 743a7bd8c597231fdd25f70db70f4c743bf14469, tree e283b2d1..., status clean, Forge CLI 14.2.0 |
| 2 build, tests, types, lint, deploy | PASS (V) | UI build exit 0; vitest "57 passed (57)", "842 passed (842)"; tsc exit 0; lint 0 errors, 1 warning (`app.rovo` field, due before 5 Jan 2027); deploy "Deployed Earned Autonomy to the development environment." |
| 3 `forge site provision` | FAIL, no new site (V, 11:27:16) | Printed: "You already have a demo site." with site `one-atlas-ezxx`, active, expires 2027-03-10. Nothing created, nothing secret printed, no prompt. |
| 4 install on new site | NOT RUN | No new site. Installing on `one-atlas-ezxx` is on the not-approved list. |
| 5 to 10 (Chrome path, Apply test, spot-mark check, setup check, Rovo) | NOT RUN | Depend on step 4. No browser tab opened. |

**Cause (I):** the CLI allows one demo site per account. The account's one site is `one-atlas-ezxx`, so a second provision cannot succeed, and the brief bars both a second provision and any use of that site.

**Not answered:** whether the commit-743a7bd fix makes Apply work on a clean site. Still unproven.

**Changes made:** only the development deploy of Earned Autonomy 2.30.0 (approved), and these two files. No push, no install, no site change.

**Options for Walter (I):** (a) allow this run on one-atlas-ezxx, if it is reset or clean enough to count; (b) free the demo-site slot some other way and approve one more provision; (c) use a fresh free Jira site created by hand, with the development build installed by CLI.

**Changes to REPRODUCE.md or README.md:** none from this run. The Apply claim stays as written.

Evidence: `docs/evidence/bonus-2026-12/fresh-site-dev/cli-run.txt`.
