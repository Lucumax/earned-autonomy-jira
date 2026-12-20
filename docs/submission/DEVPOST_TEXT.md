# Devpost submission text, final

Submitted Fri Dec 11 2026; revised the same day after an independent audit; updated Dec 13 for production 2.2.0, the Rovo agent and the MCP tools, and Dec 14 for production 2.3.0 and the guided Apply (approved and saved by the owner Dec 20); shortened Dec 20 after an independent review, with the longer run history left to README.md and REPRODUCE.md. Field by field; the Devpost "About" story is everything below the Tagline line. One bonus track can be chosen on Devpost: Best app with Atlassian MCP.

**Name:** Earned Autonomy for Jira
**Video:** https://youtu.be/gHi5mTSALw4 (3:44, Public since Dec 20, includes the Rovo and MCP segment)
The earlier 2:58 cut, submitted Dec 11 without that segment, stays up as an unlisted video at https://youtu.be/JzvOsfLvB7s.
**Code:** https://github.com/Lucumax/earned-autonomy-jira (MIT licence)
**Tagline:** AI agents earn the right to close tickets, one ticket type at a time, and lose it when a requester reopens a ticket they closed up to 30 days earlier and Jira has processed the reopen.

## Inspiration
A service desk lead needs to decide which tickets an agent can close on its own. A bad VPN close can leave a new hire locked out even though Jira says the ticket is resolved. Earned Autonomy gives the lead a way to grant closing rights by request type, based on the agent's own record in Jira.

## What it does
**Watch Jira refuse, allow, then refuse again.** Jira blocks the first VPN close. A reviewer approves three VPN closes and the lead grants VPN trust. In the live demo, 32 closes then go through, while six fixed demo spot checks and three Hardware tickets stay with the reviewer. When the requester reopens HELP-41, Jira processes the event, VPN goes back to review, and the next refusal names HELP-41. The requester's reopen counts for up to 30 days after the original close.

The Forge workflow validator enforces the decision. The Agents page shows who has trust, and the ticket panel records why a close was refused. The demo uses sample tickets and Kestrel, a scripted actor. In a separate, post-hoc simulation under assumed error rates, the shipped rule let through 8 to 10 percent fewer severity-weighted wrong closes than random checks at the same review budget. It still reviewed 83 to 90 of every 100 simulated tickets.

**Start with the [3:44 demo](https://youtu.be/gHi5mTSALw4).** The [judge guide](https://github.com/Lucumax/earned-autonomy-jira/blob/main/REPRODUCE.md#for-judges-start-here) has both install links and the full 20 to 25 minute walkthrough. Guided Apply on production 2.3.0 was verified once on a clean site. The guide includes the manual fallback.

## How we built it
- **Atlassian Forge:** a workflow validator on the moves into Done, triggers, storage with conditional writes, a scheduled check, an Agents page and ticket panel (Custom UI) and an admin page (UI Kit) inside Jira Service Management.
- **Fixed rules, no AI in the decision.** The same Jira events, configuration, stored state and evaluation time give the same answer, so a refusal can be explained and replayed.
- **Credit needs a person.** An approval counts only from a listed reviewer's own Jira account, and the person who filed a request cannot approve it.
- **Kestrel**, a small second Forge app, plays the agent under its own account. It follows a fixed script: a scripted actor, not an AI. Heron and Wren on the roster are seeded sample agents.
- **A Rovo agent and two read-only tools.** "Agent Manager" answers which agents may close a request type and why a close was refused. The same two tools are exposed through Atlassian's MCP endpoint for Forge apps. Neither can grant, approve or close.

## What we learned
Tests and live runs showed different things. Running the judge route on clean sites, from a second account, found a setup step that failed on one build and worked on the next, which no test on our own site had shown. We also learned how little one run proves: most live results here are one or two runs, and the repository says which.

## Honest labels
Sample tickets and people; a scripted agent; a simulated benchmark with our own assumed error rates. The 842 automated tests use a fake Jira and in-memory storage, and passing tests are not live behaviour. We have not measured savings or safety at a real desk, and we claim neither. A person other than us has not followed the judge steps. Built with help from AI coding tools. The run history, limits and open questions are in the [README](https://github.com/Lucumax/earned-autonomy-jira#readme).

## Bonus track: Best app with Atlassian MCP
A desk lead can ask an MCP client who may close VPN tickets and why Jira refused a specific close. Forge exposes `who-can-close` and `why-refused` through `rovo:mcp`. Both tools read the gate's record. Access starts off. On Dec 13, the site owner enabled it on production 2.2.0, used MCP Inspector 2.19.0 to list both tools and make nine calls, then disabled it. MCP was verified once on that build. Rovo Agent Manager uses the same two tools, and two Rovo questions were checked again on 2.3.0. [Test evidence and limits](https://github.com/Lucumax/earned-autonomy-jira#rovo-and-mcp-two-read-only-questions).
