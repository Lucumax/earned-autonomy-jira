# Submission text, draft 2

DRAFT 4 (Thu Dec 10 2026, after story loop 3), not submitted. Bracketed items are not proved yet. Keys follow the Dec 10 load on walter-dev.

**Name:** Earned Autonomy for Jira
**Tagline:** AI agents earn the right to close tickets, one ticket type at a time, and lose it when a requester reopens one they closed within 30 days.

## Inspiration
An AI agent that closes tickets quickly looks great until a new hire writes "it says resolved, I'm still locked out". A help desk adding an agent has to decide how much of its work a person checks. We wanted that decision to be visible, adjustable and based on what happened to the agent's own tickets: the agent earns the right to close, one kind of ticket at a time, and loses it when Jira processes a requester's reopen of a ticket it closed in the last 30 days.

## What it does
Every agent starts at **Needs review**. The agent cannot close a ticket by itself; a listed reviewer approves the close (or a person closes it). When enough of its work in one ticket type holds up (approved by a person, not reopened), the app proposes trust. Only a listed person can grant it.

A trusted agent closes that type on its own. About 1 in 5 closes still goes to a person. Trust is lost when the requester reopens a ticket the agent closed in the last 30 days (once Jira delivers the reopen event; the event arrived in 0.9 seconds in our one timed run, and the time to the visible refusal is not yet measured), when a spot check fails, or when an admin declares a new version of the agent. When a reopen caused it, the next refusal names that ticket.

In our live runs on Dec 10 (our development test site, and a fresh site with the production build, set up by hand; sample tickets and a scripted agent), the tickets awaiting review went from 44 to 41 after three approvals, then from 41 to 9 when the agent retried its queue after one grant. Six spot checks (fixed for the demo) and three Hardware tickets stayed with the lead. Once Jira processed one requester's reopen, the agent was back on review, the count went to 10, and its next close was refused, naming that ticket.

It decides who may close a ticket. It does not judge the work done before that.

## How we built it
- **Atlassian Forge:** a workflow validator on the transitions into Done (on our test workflow we verified native, REST and bulk moves), triggers, storage with conditional writes, a scheduled check, and an Agents page and ticket panel inside Jira Service Management.
- **Fixed rules, no AI in the decision.** Given the same Jira events, configuration, stored state and evaluation time, the rules give the same answer, so a refusal can be explained and replayed.
- **Credit needs a person:** an approval counts only from a listed reviewer's own Jira account, and a requester's reopen of an agent close within 30 days, once Jira processes it, takes trust away. The person who filed a request cannot approve it.
- **Kestrel**, a tiny second Forge app, plays the agent under its own account. Kestrel follows a fixed script.

## Challenges
Running it live taught us what tests could not. Forge reports a key that was never written as a failed read, so our gate, which refuses when storage is down, refused a good close. And our gate correctly refused 11 tickets the agent had never been assigned, which was a fault in our demo agent, not the gate.

## What we are proud of
We wrote down the pass line for our benchmark before running it. Across 200 simulated 90-day histories the ladder let through 4 to 7 percent fewer weighted wrong closes than random checks with the same number of reviews. That run also showed us a weak spot: sloppy agents could still collect enough approvals over time. So we made the shipped rule stricter (sending work back resets the count; merged Dec 9, post-hoc, labelled as such in BENCHMARK.md). We ran that version afterwards and label it as such: 8 to 10 percent fewer, but it reviews 83 to 90 of every 100 simulated tickets (the first rule: 65 to 80). We also publish where it loses: checking everything catches more, and undeclared model changes are caught slowly.

## What's next
Ready-made rule sets for larger desks, a weekly summary for the lead, and a pilot with a real help desk.

## Try it
[Install links: production 2.1.0 is deployed; sharing links pending.] Production 2.0.0 was run end to end by the owner on a fresh site after setting up the workflow by hand (REPRODUCE.md has the steps). 2.1.0 adds guided setup (Quick start, Prepare the demo workflow), tested on our development site. No Jira needed to look around: the local preview in the README runs the real engine on the sample data.

**Honest labels:** sample tickets and people; scripted agent; simulated benchmark. Automated tests: 733 in 42 files on Dec 10 (in-memory storage, fake Jira; passing tests are not live behaviour). Built with help from AI coding tools.
