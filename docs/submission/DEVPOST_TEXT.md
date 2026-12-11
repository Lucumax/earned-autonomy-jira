# Devpost submission text, final

Final for submission, Fri Dec 11 2026. Field by field; the Devpost "About" story is everything from Inspiration to Honest labels.

**Name:** Earned Autonomy for Jira
**Video:** https://youtu.be/JzvOsfLvB7s (2:59, unlisted, English subtitles)
**Code:** https://github.com/Lucumax/earned-autonomy-jira (MIT licence)
**Tagline:** AI agents earn the right to close tickets, one ticket type at a time, and lose it when a requester reopens one they closed within 30 days.

## Inspiration
Help desks are starting to let AI agents close tickets, and the lead running the desk has to decide which ones. We picked this because the choice today is all or nothing: check every close, which gives back little of the time the agent was meant to save, or check none, and requesters get stuck with bad closes. Jira already holds the evidence that settles it, which closes a person approved and which ones the requester reopened, so we built the decision on that.

An AI agent that closes tickets quickly looks great until a new hire writes "it says resolved, I'm still locked out". A help desk adding an agent has to decide how much of its work a person checks. We wanted that decision to be visible, adjustable and based on what happened to the agent's own tickets: the agent earns the right to close, one kind of ticket at a time, and loses it when Jira processes a requester's reopen of a ticket it closed in the last 30 days.

## What it does
Every agent starts at **Needs review**. The agent cannot close a ticket by itself; a listed reviewer approves the close (or a person closes it). When enough of its work in one ticket type holds up (approved by a person, not reopened), the app proposes trust. Only a listed person can grant it.

A trusted agent closes that type on its own. About 1 in 5 closes still goes to a person. Trust is lost when the requester reopens a ticket the agent closed in the last 30 days (once Jira delivers the reopen event; the event arrived in 0.9 seconds in our one timed run, and the time to the visible refusal is not yet measured), when a spot check fails, or when an admin declares a new version of the agent. When a reopen caused it, the next refusal names that ticket.

In our live runs on Dec 10 (our development test site, and a fresh site with production build 2.0.0, workflow set up by hand; sample tickets and a scripted agent), the tickets awaiting review went from 44 to 41 after three approvals, then from 41 to 9 when the agent retried its queue after one grant. Six spot checks (fixed for the demo) and three Hardware tickets stayed with the lead. Once Jira processed one requester's reopen, the agent was back on review, the count went to 10, and its next close was refused, naming that ticket.

It decides who may close a ticket. It does not judge the work done before that.

## How we built it
- **Atlassian Forge:** a workflow validator on the transitions into Done (on our test workflow we verified native, REST and bulk moves), triggers, storage with conditional writes, a scheduled check, and an Agents page and ticket panel inside Jira Service Management.
- **Fixed rules, no AI in the decision.** Given the same Jira events, configuration, stored state and evaluation time, the rules give the same answer, so a refusal can be explained and replayed.
- **Credit needs a person:** an approval counts only from a listed reviewer's own Jira account, and a requester's reopen of an agent close within 30 days, once Jira processes it, takes trust away. The person who filed a request cannot approve it.
- **Kestrel**, a tiny second Forge app, plays the agent under its own account. Kestrel follows a fixed script.

## Challenges
Running it live taught us what tests could not. Forge reports a key that was never written as a failed read, so our gate, which refuses when storage is down, refused a good close. And our gate correctly refused 11 tickets the agent had never been assigned, which was a fault in our demo agent, not the gate.

## What we are proud of
We wrote down the pass line for our benchmark before running it. Across 200 simulated 90-day histories the ladder let through 4 to 7 percent fewer weighted wrong closes than random checks with the same number of reviews. That run also showed us a weak spot: sloppy agents could still collect enough approvals over time. So we made the shipped rule stricter (sending work back resets the count; merged Dec 9). In the post-hoc simulation, the shipped rule let through 8 to 10 percent fewer severity-weighted wrong closes than random checks at its own matched review budget, reviewing 83 to 90 of every 100 tickets (the first rule: 65 to 80). We also publish where it loses: checking everything catches more, and undeclared model changes are caught slowly.

## Who it helps
- **The help desk lead (the company):** switch on an agent and stay in control, review less only where the agent has proven itself, and see the reason for every close and every refusal.
- **Employees who file requests:** when they reopen a ticket the agent closed, it counts, and the agent goes back on review for that ticket type.
- **Atlassian and builders (our view):** agent controls that live inside Jira's own workflow, for any agent that works under its own Jira account and is listed on the roster.

We have not measured savings at a real desk. In simulation the shipped rule reviews 83 to 90 of every 100 tickets, so the case today is safe, controlled adoption more than large time savings.

## What's next
Ready-made rule sets for larger desks, a weekly summary for the lead, and a pilot with a real help desk.

## Try it
**Judges, start here:** [REPRODUCE.md, "For judges"](https://github.com/Lucumax/earned-autonomy-jira/blob/main/REPRODUCE.md#for-judges-start-here). You need a Jira site with Jira Service Management where you are a site admin, and about 20 minutes.

Install on a test Jira site with Jira Service Management (production build 2.1.0): [Earned Autonomy](https://developer.atlassian.com/console/install/4bf62981-307e-448b-9b23-b7a4c0ab043c?signature=AYABeGN%2FqF38biGwA1x%2FPdxFDYcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBUifv8zIur2Y%2Fmjvu5v1XigAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDPcM3tA%2FJTOQrckbWgIBEIA7ld1GpZ3cFkn8hRHlRUKvmtU3q8j2MDq7V4eXToewdH16jHvtNupXiOnJMDgqdrWh8QBo51v8HospHoQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFPK2tNg3Lb0WUXqPnLnCGsAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMmAVIHR76OSUNalmgAgEQgDveigmyT2RlS4Uu4W2S9IQg03nCWVNrARPaeXDFlpcrXi1DRYCZY4JjNaHiP2rMqslV2Fa09ABlS%2FIKlQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASHcjNsXoIEfexC9aHqlpIMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCdNmvFPwWShbpPPACARCAO3C5cbwDwD8NSc32wSYvk%2FH130Y3%2FDvnUgMWsczqXa%2BQavgQi0lKvwx4Q0pui3GQpVV%2BGoboKw%2FNEeCeAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAZWVuHq%2BtTDLW29ceHJQ%2B3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI6QAs%2FwZ8N%2B%2FdRFgRRyMNHk26LsUiVULpnae1losx5gGTRCG9lhmvb8fjHhfMwOj9ChNtLq%2F7swkbti%2BMYSO2fd%2BA%3D&product=jira) and [Kestrel, the scripted actor](https://developer.atlassian.com/console/install/2685ea59-7e34-488b-be73-3b965e38cd78?signature=AYABeErJgYk3s3wuklVxT7VRU04AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnc6y96KCh%2FpKOiffbwBpPwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNzh%2Fo%2Foc4%2FFRm39OwIBEIA7a59f4n1UZfE9c5fzBGLp2B1V8YQkjXJxzx2Ix9BG%2BhJ4EA4LJUgMTDTC96iIin4hOqt3jqmxnZvahYYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTiqsO%2FtN83Fwlbm69DC3mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDn635yXv4iDW8dWrAgEQgDuTkWhYH3n8BRa5UdnMS5nz7xfTo6ycVeFGM7qVdcr4yiA32vTtPOh2hOBrXMSKuarHrj2VEhVt7s0mGQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAV7XuOBYDBxrP%2FgP4AmIIeAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy7A0Nt8US5vQ5%2FYGMCARCAO5iVApCR6WBCY3aZeietZ6Sb1nenOxJVHZD4FMMCv7K9iVx7ShhiafYGmnuRp%2FKz8YjiMFOUeBPsDIkHAgAAAAAMAAAQAAAAAAAAAAAAAAAAALR4jLKVFzt0plmJXUQ6rRT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADItjNJ5I6iPHH%2BQ5NdmGSYYH%2B54yeXcW4aQ%2FAF5IuJjELnVFdEs42Bfzv5gO%2FlddTNcn8XTkfHYLkTopIJQscGTIXQ%3D&product=jira). Production 2.0.0 was run end to end by the owner on a fresh site after setting up the workflow by hand (REPRODUCE.md has the steps). 2.1.0 adds guided setup (Quick start, Prepare the demo workflow), tested on our development site. No Jira needed to look around: the local preview in the README runs the real engine on the sample data.

**Honest labels:** sample tickets and people; scripted agent; simulated benchmark. Automated tests: 733 in 42 files on Dec 10 (in-memory storage, fake Jira; passing tests are not live behaviour). Built with help from AI coding tools.
