# Devpost submission text, final

Submitted Fri Dec 11 2026; revised the same day after an independent audit; updated Dec 13 for production 2.2.0, the Rovo agent and the MCP tools, and Dec 14 for production 2.3.0 and the guided Apply (approved and saved by the owner Dec 20); shortened Dec 20 after an independent review, with the longer run history left to README.md and REPRODUCE.md. Field by field; the Devpost "About" story is everything below the Tagline line. One bonus track can be chosen on Devpost: Best app with Atlassian MCP.

**Name:** Earned Autonomy for Jira
**Video:** https://youtu.be/gHi5mTSALw4 (3:44, Public since Dec 20, includes the Rovo and MCP segment)
The earlier 2:58 cut, submitted Dec 11 without that segment, stays up as an unlisted video at https://youtu.be/JzvOsfLvB7s.
**Code:** https://github.com/Lucumax/earned-autonomy-jira (MIT licence)
**Tagline:** Leo's ticket says Done, but he's still locked out. Earned Autonomy makes AI agents earn the right to close Jira tickets, one type at a time, and lose it when a requester reopens one.

## Inspiration
Leo's VPN ticket says Done. Leo is still locked out.

An agent closed his ticket, and nobody checked. Maya, who runs the desk, has two bad choices: review every ticket the agent touches, or let it close anything and find out from people like Leo. We built the choice in between.

## What it does
**Agents earn the right to close Jira tickets, one ticket type at a time, and lose it when their work comes back.**

1. **Refused.** Kestrel, the demo agent, tries to close a VPN ticket. Jira blocks it: it hasn't earned VPN yet. 44 tickets wait for Maya.
2. **Earned.** Maya approves three of its VPN closes and grants it VPN. Now 32 closes go through. Six spot checks and three Hardware tickets still come to her, so her queue drops to 9.
3. **Lost.** Leo reopens his ticket. Once Jira processes that, Kestrel's next VPN close is refused, and the refusal names Leo's ticket.

Maya sees who is trusted for what on one page, and every refused ticket says why. On sites with Rovo, she can also ask a Rovo agent. It can explain, but it can't approve, grant or close.

**Start with the [3:44 demo](https://youtu.be/gHi5mTSALw4).** To try it on a free Jira site, use the [judge guide](https://github.com/Lucumax/earned-autonomy-jira/blob/main/REPRODUCE.md#for-judges-start-here): two install links and a 20 to 25 minute walkthrough.

## How we built it
- **Atlassian Forge:** a workflow validator on the moves into Done, triggers, storage with conditional writes, a scheduled check, an Agents page and ticket panel (Custom UI) and an admin page (UI Kit) inside Jira Service Management.
- **Fixed rules, no AI in the decision.** The same Jira events, configuration, stored state and evaluation time give the same answer, so a refusal can be explained and replayed.
- **Credit needs a person.** An approval counts only from a listed reviewer's own Jira account, and the person who filed a request cannot approve it.
- **Kestrel**, a small second Forge app, plays the agent under its own account. It follows a fixed script: a scripted actor, not an AI. Heron and Wren on the roster are seeded sample agents.
- **A Rovo agent and two read-only tools.** "Agent Manager" answers which agents may close a request type and why a close was refused. The same two tools are exposed through Atlassian's MCP endpoint for Forge apps. Neither can grant, approve or close.

## What we learned
Tests and live runs showed different things. Running the judge route on clean sites, from a second account, found a setup step that failed on one build and worked on the next, which no test on our own site had shown. We also learned how little one run proves: most live results here are one or two runs, and the repository says which.

## Honest labels
Maya, Leo and the tickets are samples, and Kestrel is a script, not an AI. Our 842 automated tests use a simulated Jira; the live results come from a few recorded runs on our own test sites. One test account played every role. We haven't tried it at a real service desk, and nobody but us has followed the judge steps. Don't read 44 to 9 as time saved: in our simulation, with error rates we assumed, people still reviewed 83 to 90 of every 100 tickets. The README has the full run history and limits. Built with help from AI coding tools.

## Bonus track: Best app with Atlassian MCP
A desk lead can ask an MCP client who may close VPN tickets and why Jira refused a specific close. Forge exposes `who-can-close` and `why-refused` through `rovo:mcp`. Both tools read the gate's record. Access starts off. On Dec 13, the site owner enabled it on production 2.2.0, used MCP Inspector 2.19.0 to list both tools and make nine calls, then disabled it. MCP was verified once on that build. Rovo Agent Manager uses the same two tools, and two Rovo questions were checked again on 2.3.0. [Test evidence and limits](https://github.com/Lucumax/earned-autonomy-jira#rovo-and-mcp-two-read-only-questions).
