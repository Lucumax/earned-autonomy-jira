# Earned Autonomy for Jira

**AI agents earn the right to close Jira tickets, one ticket type at a time. When Jira processes a requester's reopen within 30 days of an agent close, that ticket type goes back to review.**

**Demo video (2:59):** https://youtu.be/JzvOsfLvB7s

![Local preview of the Agents page (sample seed, real engine): tickets awaiting review step from 44 to 41 after three approvals, to 9 after the agent retries, and back to 10 after a requester reopens](docs/shots/loop2/roster_step5_1440_light.png)

*Local preview (sample seed, real engine), not a screenshot of Jira. Live frames: [docs/submission/video/frames_live/](docs/submission/video/frames_live/). Fresh-site walkthrough with the production build: [REPRODUCE.md](REPRODUCE.md#fresh-site-with-the-production-build-by-hand-run-once-by-the-owner-dec-10-2026).*

What happened live, Dec 10 (sample tickets, a scripted agent): on our development test site, recorded frame by frame for the video ([frames](docs/submission/video/frames_live/), [record](docs/TASK_RECORD.md)), and the same sequence with the same numbers on a fresh site with the production build 2.0.0, run end to end by the owner after manual workflow setup:

| Step | Tickets awaiting review |
|---|---|
| The agent tries to close a VPN ticket: Jira refuses, it has not earned VPN | 44 |
| A person approves three of its VPN tickets; the app proposes trust; she grants it | 41 |
| The agent retries its queue: 32 closes go through; 6 spot checks and 3 Hardware tickets stay with her | 9 |
| The requester of one closed ticket reopens it: the agent loses VPN, and its next close is refused, naming that ticket | 10 |

The 32 is cumulative and includes the ticket that was reopened.

An AI agent on a Jira Service Management desk starts with no right to close tickets by itself. It earns that right per ticket type (VPN, Hardware, Software) through closes that a listed reviewer approved and that the requester did not reopen. The app only proposes the right; a person grants it. After that, about 1 in 5 closes is still a spot check for a person (six fixed ones in the demo), and a requester's reopen, a failed spot check or a newly declared model version takes the right away again.

The app governs who may close a ticket. It does not judge the work the agent did before that. Every decision is made by fixed rules in code. No AI model takes part in any decision.

## What is live and what is sample

Read this before anything else.

| Part | Status |
|---|---|
| Decision engine (the rules in [RULES.md](RULES.md)) | Real code. The whole suite is 733 tests in 42 files, run on Dec 10 with in-memory storage and a fake Jira. Passing tests are not live behaviour. |
| Forge apps (rules gate, roster page, issue panel, admin page, triggers, nightly reconcile) and Kestrel | Built and installed on the owner's development Jira site (development environment). Both apps were also deployed to the Forge **production** environment on Dec 10 (2.0.0, then 2.1.0, the final build, the same evening). Installed by the owner from the production environment on a fresh demo site on Dec 10 and run end to end there (refusal, 3 approvals, grant, 41 to 9, requester reopen, refusal naming the reopened ticket) on 2.0.0, after the workflow was set up by hand. Shared by installation link since Dec 10 ([install](#install-it-on-a-jira-site)). Guided setup (Quick start, Prepare the demo workflow, find Kestrel) ships in 2.1.0; it was run on the development site, not yet on a fresh production install. **Not on the Marketplace.** |
| Storage self-test (probe 0) | Ran live on that site. A stale conditional write was refused with code `CONDITIONAL_CHECK_FAILED` (HTTP 400). The owner confirmed that code on the admin page on Dec 9 (task record). |
| Probes 1 to 4 (validator refuses and allows on real transitions, Kestrel's own account ID, requester reopen arrives with its author, native, REST and bulk paths into Done reach the validator on our configured workflow) | Run live on the development site on Dec 9 and 10 (evidence in [docs/evidence/](docs/evidence/) and the record sheet in [docs/PROBES.md](docs/PROBES.md)). Probe 1 has not covered an unassign inside the closing transition; probe 3 was one run, done from Jira by the requester's account, not from the portal. |
| 24-attempt live close matrix | **12 of 24 rows run live and passed; 12 not run.** Decision rows 8 and 9 (storage unreadable, reconcile older than 26 hours) cannot be induced on a healthy site and are covered by unit tests only. Reopen-to-refusal timing: 1 of 10 runs, event delay only. Clean-site install: run once by the owner with the production build (above). `forge eligibility`: not run. |
| Demo data (HELP tickets, people, history) | **Sample.** Every seeded row carries a SAMPLE label. The golden-path numbers (44, 41, 9, 10, 32) come from the engine run on that seed table, in tests and in the local preview, and were also seen live on the development site on Dec 9 and 10 ([evidence](docs/evidence/live-2026-12-10/README.md)): one requester reopen, one refusal naming that ticket. The six spot checks are fixed for the demo (on a real desk a private key picks about 1 in 5). |
| Kestrel | A **scripted actor**: a tiny separate Forge app that makes scripted moves under its own app account. It is not an AI. |
| Heron, Wren, Rovo agent | Heron and Wren are SAMPLE rows. The Rovo agent is not built. |
| Replay benchmark | Simulated tickets and assumed error rates, not a real help desk. See below. |

## Install it on a Jira site

Install both apps on a Jira Cloud site with Jira Service Management (a free developer site works). Use a test site: the app adds a close gate to the workflow you choose.

1. **Earned Autonomy for Jira:** [install link](https://developer.atlassian.com/console/install/4bf62981-307e-448b-9b23-b7a4c0ab043c?signature=AYABeGN%2FqF38biGwA1x%2FPdxFDYcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBUifv8zIur2Y%2Fmjvu5v1XigAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDPcM3tA%2FJTOQrckbWgIBEIA7ld1GpZ3cFkn8hRHlRUKvmtU3q8j2MDq7V4eXToewdH16jHvtNupXiOnJMDgqdrWh8QBo51v8HospHoQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFPK2tNg3Lb0WUXqPnLnCGsAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMmAVIHR76OSUNalmgAgEQgDveigmyT2RlS4Uu4W2S9IQg03nCWVNrARPaeXDFlpcrXi1DRYCZY4JjNaHiP2rMqslV2Fa09ABlS%2FIKlQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASHcjNsXoIEfexC9aHqlpIMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCdNmvFPwWShbpPPACARCAO3C5cbwDwD8NSc32wSYvk%2FH130Y3%2FDvnUgMWsczqXa%2BQavgQi0lKvwx4Q0pui3GQpVV%2BGoboKw%2FNEeCeAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAZWVuHq%2BtTDLW29ceHJQ%2B3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI6QAs%2FwZ8N%2B%2FdRFgRRyMNHk26LsUiVULpnae1losx5gGTRCG9lhmvb8fjHhfMwOj9ChNtLq%2F7swkbti%2BMYSO2fd%2BA%3D&product=jira)
2. **Kestrel (scripted actor):** [install link](https://developer.atlassian.com/console/install/2685ea59-7e34-488b-be73-3b965e38cd78?signature=AYABeErJgYk3s3wuklVxT7VRU04AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnc6y96KCh%2FpKOiffbwBpPwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNzh%2Fo%2Foc4%2FFRm39OwIBEIA7a59f4n1UZfE9c5fzBGLp2B1V8YQkjXJxzx2Ix9BG%2BhJ4EA4LJUgMTDTC96iIin4hOqt3jqmxnZvahYYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTiqsO%2FtN83Fwlbm69DC3mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDn635yXv4iDW8dWrAgEQgDuTkWhYH3n8BRa5UdnMS5nz7xfTo6ycVeFGM7qVdcr4yiA32vTtPOh2hOBrXMSKuarHrj2VEhVt7s0mGQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAV7XuOBYDBxrP%2FgP4AmIIeAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy7A0Nt8US5vQ5%2FYGMCARCAO5iVApCR6WBCY3aZeietZ6Sb1nenOxJVHZD4FMMCv7K9iVx7ShhiafYGmnuRp%2FKz8YjiMFOUeBPsDIkHAgAAAAAMAAAQAAAAAAAAAAAAAAAAALR4jLKVFzt0plmJXUQ6rRT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADItjNJ5I6iPHH%2BQ5NdmGSYYH%2B54yeXcW4aQ%2FAF5IuJjELnVFdEs42Bfzv5gO%2FlddTNcn8XTkfHYLkTopIJQscGTIXQ%3D&product=jira)

Then follow the fresh-site steps in [REPRODUCE.md](REPRODUCE.md#fresh-site-with-the-production-build-by-hand-run-once-by-the-owner-dec-10-2026). Both links install the production build 2.1.0. Privacy: [PRIVACY.md](PRIVACY.md). Terms: [TERMS.md](TERMS.md).

## Try it without Jira: local preview

The roster page and the ticket panel run in a browser on the sample data, driven by the real engine. No Atlassian account is needed.

```
cd static/agents-ui
npm install --ignore-scripts
npm run dev
```

Open http://127.0.0.1:8790/. Use the step bar to walk the golden path: 44 tickets awaiting review, three approvals, a grant, 41 becomes 9, a requester reopens HELP-41, the next close is refused and names HELP-41. The ticket page around the panel is a labelled stand-in. In the preview the Approve buttons point you to the step bar. The full steps, with tests, are in [REPRODUCE.md](REPRODUCE.md).

Screenshots at 1440, 1280, 390 and 320 px, light and dark, are in `docs/shots/`.

## Replay benchmark, in plain words

We replayed 200 simulated 90-day histories (about 450 tickets each, 3 agents, 3 ticket types) under four policies: no gate, review everything, a random spot check that spends the same number of reviews as the ladder, and the ladder itself (the real engine). The replay is REPLAY, not a measurement of a real desk.

- **The ladder let fewer weighted wrong closes through than the random check at the same review budget, at every tested value** of how often requesters notice and reopen a wrong close (0.1 to 0.9). The 95% intervals on the paired difference are above zero. This meets the pass line we wrote down before the first run.
- **The margin is small:** about 4% to 7% of what the random check lets through (5.4 to 7.6 fewer weighted wrong closes per 1,000 tickets, out of 99 to 133).
- **No crossover appeared.** We expected the random check to win when requesters rarely reopen. It did not, down to the lowest value we tried (0.1). We did not look below that.
- **Failure cases, first:**
  1. **Weak agents still earn grants.** Of 30 agents that tried to game the rules, none was promoted by an attack (0 of 30, and 0 of 2,293 attack attempts passed). But 25 to 30 of the 30 held a grant by the ordinary route: reviewers caught their mistakes and sent them back, a send back is neither credit nor a loss, and the ladder counts approvals, not an error rate. A post-hoc variant that treats a send back as a failure cut this sharply (to 1 to 4 of 30 across the tested reopen rates), and it is now the shipped rule (merged Dec 9; [BENCHMARK.md](BENCHMARK.md), post-hoc section: the ladder then reviews 83 to 90 of every 100 tickets and lets through 72 to 85 weighted wrong closes per 1,000). The numbers in this list are for the preregistered rule, and the variant stays labelled as post-hoc.
  2. **Review everything beats the ladder on wrong closes** (57 against 92 to 128 per 1,000). The ladder saves 20 to 35 reviews per 100 tickets. It is a budget tool, not an upgrade over a person checking every ticket.
  3. **The ladder still reviews 65 to 80 of every 100 tickets.** Grants expire, and every reopen sends a cell back to review.
  4. **Undeclared model swaps are caught slowly.** Median 8.6 days to lose trust when requesters notice 90% of wrong closes, 14.4 days when they notice 10%. At the low setting 11 of 56 trusted cells never lost trust within 90 days.
  5. Ties in some subgroups, and a run time of 5 to 10 minutes rather than under 5.
- Nothing here models reviewer fatigue, rubber-stamping, weekends or real model behaviour.

Full method, tables and limits: [BENCHMARK.md](BENCHMARK.md). The preregistration is [PREREG.md](PREREG.md); the private working repository records it as a standalone commit made before any replay code existed (the public repository is a single squashed export). `results.json` SHA-256 `ac893c6447fc5891dba316f20624fe965ae463f66e5721334b13176fa620725a` on one machine; a second-machine check has not been done.

## Layout

| Path | What |
|---|---|
| `src/engine/` | The decision engine: pure functions, no clock, no randomness, no Node-only imports |
| `src/forge/`, `src/index.ts` | Forge backend: rules gate (workflow validator), triggers, nightly reconcile, resolvers, seed loader, admin backend |
| `src/admin/` | Admin page (Forge UI Kit) |
| `static/agents-ui/` | Roster page and issue panel (Forge Custom UI) and the local preview |
| `kestrel/` | Kestrel, the scripted actor, a separate Forge app |
| `replay/` | Replay benchmark code and output (`replay/out/`) |
| `test/engine/`, `test/forge/` | Tests |
| `docs/` | Spec, task record, probe runbook, reports, review notes, screenshots |
| `design/art/` | Generated cover and agent avatars with their prompts |
| `manifest.yml` | Forge manifest. No remotes, no outbound network access |

Companion documents: [RULES.md](RULES.md) (the trust rules, with the test that checks each), [REPRODUCE.md](REPRODUCE.md), [BENCHMARK.md](BENCHMARK.md), [PREREG.md](PREREG.md), [NOTICE](NOTICE).

## Honest limits

- Credit comes only from a listed reviewer's approval. A reviewer who approves everything cannot be detected. Spot checks and requester reopens carry that risk.
- A version change is known only when an admin declares it.
- Several rules depend on Jira behaviour the documentation does not state. Those are the pending probes above. If the validator cannot cover every path into Done, the entry does not stand (spec section 16.3).
- Kestrel cannot take a ticket from a person with certainty. It reads the ticket itself right before it assigns it: a ticket that is already its own is not assigned again, one a person holds is left alone, and only an unassigned one is assigned. It does not hand a ticket back. Jira has no conditional assign, so a person who assigns the ticket in the one request between that read and the assign can be overwritten by the demo script. The close gate still decides every close.
- Reset demo deletes each sample request by its issue ID, after reading it again to check the SAMPLE label, the project and the title. Jira has no conditional delete, so a window of one request remains: a person who removes the label and takes the ticket between that read and the delete can lose it. Anything that no longer looks like a sample request is left alone and listed.
- If a call that creates a sample request ends without an answer, the app does not search for or adopt the request. Load stops and names the title that may now exist twice, and Reset names it too. A person deletes the extra request in Jira.
- Load and Reset share a 30 second lease and stop starting Jira writes when little of it is left; a press may need to be repeated. Load will not start while a Reset is unfinished. The final rebuild after a Reset runs in one call and is sized for the 60 sample tickets; a much larger sample set could time out.
- Before removing the app, remove the validator from the workflow first.

## Licence

Code: MIT, see [LICENSE](LICENSE). The images in `design/art/` (agent avatars and cover, generated with an image tool for this project) are released under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) by the owner (Dec 11 2026). Third-party packages and their terms are in [NOTICE](NOTICE).
