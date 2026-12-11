# Reproduce

Short answer: steps 1 to 4 need only Node and take a few minutes plus the replay. They re-run the tests, the replay benchmark and the local preview. Step 5 puts the apps on a Jira development site and needs an Atlassian account. No step here reaches production.

Run everything from the repository root unless a step says otherwise.

## For judges: start here

You need a Jira Cloud site with Jira Service Management where you are a site admin, and about 20 minutes. No CLI needed.

1. Install both apps from the installation links in step 1 of [Fresh site with the production build](#fresh-site-with-the-production-build-by-hand-run-once-by-the-owner-dec-10-2026) (Earned Autonomy and Kestrel, production 2.1.0).
2. The sample project must be a **company-managed** Jira Service Management project (key HELP, name Employee Help). Load demo data creates it, or tells you to create it.
3. In that project's workflow: put the "Earned Autonomy close gate" validator on **every transition into Done**, make sure customers (portal users) cannot move a request to Done themselves, publish the workflow, and check that a Done request can be reopened to In Progress from Jira's status menu.
4. Follow steps 2 to 6 of the fresh-site walkthrough below. Version 2.1.0 also offers guided setup on the admin page (Quick start, Prepare the demo workflow); that was tested on our development site, and the manual steps are the path tested on a fresh production install.
5. The reopen must come from the request's reporter. One account cannot approve a request it filed, so use a second account that is an agent on the HELP service project as the reviewer who closes the reopened request.

## Requirements

- Node 24 (the apps declare the `nodejs24.x` runtime) and npm.
- For step 5 only: an Atlassian account, a Jira Service Management development site, and the Forge CLI.

## 1. Install

```
npm install --ignore-scripts
```

`--ignore-scripts` stops any dependency from running install scripts.

## 2. Tests and type check

```
npx vitest run
npm run typecheck
```

Expected on the last run (9 Dec 2026): 27 test files, 461 tests passed; the type check prints no errors and exits 0. These tests use in-memory storage and a fake Jira. They do not prove behaviour in a real Jira (see the pending probes in [docs/PROBES.md](docs/PROBES.md)).

## 3. Replay benchmark

The runner is bundled with `rolldown` (already a dev dependency) and run with Node:

```
node node_modules/rolldown/bin/cli.mjs replay/run.ts -f esm --platform node -o replay/out/.build/run.mjs && node replay/out/.build/run.mjs
```

It prints the tables and the SHA-256 of `replay/out/results.json`, and rewrites `results.json`, `table.md` and `chart.svg` in `replay/out/`. It takes about 5 to 10 minutes (4,140 engine runs of 90 simulated days). Everything is seeded; there is no clock and no `Math.random`.

Expected `results.json` SHA-256:

```
ac893c6447fc5891dba316f20624fe965ae463f66e5721334b13176fa620725a
```

To check the committed file without a re-run: `node -e "console.log(require('crypto').createHash('sha256').update(require('fs').readFileSync('replay/out/results.json')).digest('hex'))"`.

The file records the engine commit, whether engine files had uncommitted changes and a hash of the engine sources. A changed engine therefore gives a different hash on purpose. Change nothing under `src/engine/` before you compare. The hash was reproduced on one machine (a fresh full re-run on 9 Dec 2026 gave the same hash and took 567 seconds). The two-machine check has not been done, so a mismatch on yours is useful news and not yet a known fault. Method and failure cases: [BENCHMARK.md](BENCHMARK.md). The preregistration is [PREREG.md](PREREG.md).

`--render-only` after `run.mjs` redraws the table and chart from an existing `results.json`.

## 4. Local UI preview

```
cd static/agents-ui
npm install --ignore-scripts
npm run dev
```

Open http://127.0.0.1:8790/ (port fixed; the command fails if the port is taken). The preview runs the real engine on the sample data with a mock Forge bridge. Use the step bar:

| Step | Tickets awaiting review | Closed by Kestrel | Kestrel, VPN |
|---|---|---|---|
| 1 | 44 | 0 | Needs review, 0 of 3 |
| 2 | 41 | 0 | 3 of 3, proposal |
| 3 | 41 | 0 | Trusted |
| 4 | 9 | 32 | Trusted |
| 5 | 10 | 32 | Needs review again, naming HELP-41 |
| 6 | 11 | 32 | Needs review |

These counts come from the seed table in `docs/spec/SPEC.md` section 7 and are checked by `test/engine/golden.test.ts`. Everything in the preview is SAMPLE data.

Other commands in that folder: `npm run build` (production bundle for Forge), `npm run typecheck`, `npm run shots` (needs Playwright's browser; writes screenshots).

## 5. Forge deploy to a development environment

This is the only step that touches an outside service. Do it only on a development site you own. Do not deploy to production, and do not create sharing links, without the owner's approval.

**Forge CLI 14.2.0 is pinned.** It is the newest release that runs on Node 24.19. Version 16.x needs Node 24.22.1 or newer and breaks on 24.19. Install it with scripts off, then rebuild its keychain module (without that, `forge login` can fail):

```
npm install -g @forge/cli@14.2.0 --ignore-scripts
```

If `forge login` fails with a keychain error, run `npm rebuild keytar` inside the global `@forge/cli` folder, then log in again. Log in yourself, in your own terminal. Never paste a token into a chat or a file.

```
forge login
forge whoami

# governance app
cd static/agents-ui && npm install --ignore-scripts && npm run build && cd ../..
forge register "Earned Autonomy"
forge lint
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira

# Kestrel, the scripted actor (separate app)
cd kestrel
npm install --ignore-scripts
forge register "Kestrel (scripted actor)"
forge lint
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira
cd ..
```

Notes:

- `manifest.yml` names the owner's app ID. `forge register` gives you your own app and rewrites that line. Do not commit that change to a shared branch.
- Read the scope list on the consent screen. `manage:jira-configuration` and `manage:servicedesk-customer` are there so the seed loader can create the sample project and a sample customer.
- After a manifest change that adds a scope or module, deploy again and install with `--upgrade`.
- `forge lint` output and probe results belong in `docs/TASK_RECORD.md`. Probe 1 to 4 results are in `docs/PROBES.md` and `docs/evidence/`.
- Then follow the workflow steps and probes in [docs/PROBES.md](docs/PROBES.md): create the request types, attach "Earned Autonomy close gate" to every transition into Done, open the admin page and read the setup check, load the demo data, run Kestrel's "Start work".
- Removing the app: take the validator off every transition first, then `forge uninstall`.

## Fresh site with the production build, by hand (run once by the owner, Dec 10 2026)

This is the path that was run end to end on a new site (`forge site provision`) with both apps installed from the Forge production environment (2.0.0). Production is now 2.1.0, which adds guided setup for steps 2 to 4 (Quick start, Prepare the demo workflow, find Kestrel); that was run on the development site, not yet on a fresh production install, so the manual steps below remain the tested path.

1. Install both apps: with the installation links ([Earned Autonomy](https://developer.atlassian.com/console/install/4bf62981-307e-448b-9b23-b7a4c0ab043c?signature=AYABeGN%2FqF38biGwA1x%2FPdxFDYcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBUifv8zIur2Y%2Fmjvu5v1XigAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDPcM3tA%2FJTOQrckbWgIBEIA7ld1GpZ3cFkn8hRHlRUKvmtU3q8j2MDq7V4eXToewdH16jHvtNupXiOnJMDgqdrWh8QBo51v8HospHoQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFPK2tNg3Lb0WUXqPnLnCGsAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMmAVIHR76OSUNalmgAgEQgDveigmyT2RlS4Uu4W2S9IQg03nCWVNrARPaeXDFlpcrXi1DRYCZY4JjNaHiP2rMqslV2Fa09ABlS%2FIKlQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASHcjNsXoIEfexC9aHqlpIMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCdNmvFPwWShbpPPACARCAO3C5cbwDwD8NSc32wSYvk%2FH130Y3%2FDvnUgMWsczqXa%2BQavgQi0lKvwx4Q0pui3GQpVV%2BGoboKw%2FNEeCeAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAZWVuHq%2BtTDLW29ceHJQ%2B3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI6QAs%2FwZ8N%2B%2FdRFgRRyMNHk26LsUiVULpnae1losx5gGTRCG9lhmvb8fjHhfMwOj9ChNtLq%2F7swkbti%2BMYSO2fd%2BA%3D&product=jira), [Kestrel](https://developer.atlassian.com/console/install/2685ea59-7e34-488b-be73-3b965e38cd78?signature=AYABeErJgYk3s3wuklVxT7VRU04AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnc6y96KCh%2FpKOiffbwBpPwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNzh%2Fo%2Foc4%2FFRm39OwIBEIA7a59f4n1UZfE9c5fzBGLp2B1V8YQkjXJxzx2Ix9BG%2BhJ4EA4LJUgMTDTC96iIin4hOqt3jqmxnZvahYYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTiqsO%2FtN83Fwlbm69DC3mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDn635yXv4iDW8dWrAgEQgDuTkWhYH3n8BRa5UdnMS5nz7xfTo6ycVeFGM7qVdcr4yiA32vTtPOh2hOBrXMSKuarHrj2VEhVt7s0mGQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAV7XuOBYDBxrP%2FgP4AmIIeAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy7A0Nt8US5vQ5%2FYGMCARCAO5iVApCR6WBCY3aZeietZ6Sb1nenOxJVHZD4FMMCv7K9iVx7ShhiafYGmnuRp%2FKz8YjiMFOUeBPsDIkHAgAAAAAMAAAQAAAAAAAAAAAAAAAAALR4jLKVFzt0plmJXUQ6rRT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADItjNJ5I6iPHH%2BQ5NdmGSYYH%2B54yeXcW4aQ%2FAF5IuJjELnVFdEs42Bfzv5gO%2FlddTNcn8XTkfHYLkTopIJQscGTIXQ%3D&product=jira)), or as the owner did, from production (`forge install -e production --site <site> --product jira --confirm-scopes`, in the repo root and in `kestrel/`). Choose "Only necessary" on the cookie banner.
2. Find Kestrel's app account: `GET /rest/api/3/user/search?query=Kestrel` returns one app account named "Kestrel scripted actor". On the Earned Autonomy admin page, add that account ID to the roster (name Kestrel, version "Model A v3"). It is recognised as SCRIPTED ACTOR.
3. Press Load demo data once: it creates the "Employee Help" (HELP) service project and stops to ask for request types. Create three request types by hand, named VPN, Hardware and Software (work type "Submit a request or incident", any portal group).
4. Workflow of that project (we used Jira's workflow API: read with `POST /rest/api/3/workflows`, check with `POST /rest/api/3/workflows/update/validation`, write with `POST /rest/api/3/workflows/update`; the Jira workflow editor works too): reuse or add a status "Ready for review" (In Progress category), add "Ask for review" (In Progress to Ready for review), "Close" (Ready for review to Done) and "Back to work" (Ready for review to In Progress), and put the "Earned Autonomy close gate" validator on EVERY transition into Done.
5. Press Load demo data again: "Demo data loaded: 60 SAMPLE requests" (HELP-1 to 60 on a new site; the reopen ticket is reported by the installer).
6. The story: on the requester's VPN ticket (HELP-41 on a new site), Kestrel's panel Start work, then Try to close (refused); approve HELP-1, 2, 3 in the Earned Autonomy panel; Grant on the Agents page; Kestrel's Retry my queue (41 to 9); reopen HELP-41 from Jira's status menu as its requester; Kestrel's Try to close on HELP-43 is refused and names HELP-41; the Agents page shows 10.

One account playing reviewer and requester cannot approve its own request: the panel says so. Use a second reviewer account to close the reopened ticket.

## What this page does not show

Probes 1 to 4 and 12 of the 24 close-matrix rows were run live (`docs/PROBES.md`). Still pending: the other 12 rows, 9 more reopen-to-refusal timings, a clean-site install by someone other than the owner, and `forge eligibility`. Heron and the Rovo agent are not built.
