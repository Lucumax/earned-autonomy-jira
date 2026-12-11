# Build spec v3.1: Earned Autonomy for Jira (internal name Agent Probation), Codegeist 2026

Status: **v3.1 LOCKED (Walter, chat, Tue Dec 8 2026: "2. yes"). Changes from here are build-time edits only, logged with a dated note.** Tue Dec 8 2026, late night, by Claude (Opus, orchestrator), over v2 (git keeps v1 and v2). Inputs: Codex round 2 (CODEX_R2.md, 22.5 on v2), five panel seats (PANEL_B_*.md, 24.0 to 25.5) and binding decisions E1 to E11 (SYNTHESIS_V2_TO_V3.md). Round 3 of 3: Codex checks the lock only. EVENT_RECORD_CODEGEIST_2026-11-15.md wins on event facts. Nothing is built, sent, published or registered; no build hours before Walter joins Devpost (H1).

Tags: V = read live (pages listed at the end of section 18). S = snippet or second-hand. I = inference, to confirm on day 0. J = judgment. Every score is J.

## Lock edits v3.1 (orchestrator, from Codex round 3, Tue Dec 8 2026 night)
- 5.3 row 0: a roster account always goes through the agent rows, so no agent can pass as an exemption, automation account or person; the allowlist refuses roster IDs (A12b).
- 5.3 row 8: a cached roster ID is refused when storage fails; the only case a person can be refused is a failed Jira user lookup during an outage, and EA-03 now says so.
- 5.2 Pause: granters only, pause and resume logged, resume restores only still-valid grants.
- Section 7 step 1 and A6: the golden path now starts with a live refusal, and A6 must show refuse, allow, refuse on real transitions; the live earned grant is required on our two-account site, a labelled SAMPLE proposal is accepted on a one-person site.

## What changed from v2
| # | Change | Decision and source |
|---|---|---|
| 1 | Binding before any governed close. The bound agent passes only with a live grant and no spot check. People are never blocked; only a listed reviewer's approval earns credit. Every path into Done is a release gate (5.3, A3) | E1; Codex 1, desk lead, CTO |
| 2 | Evidence tied to the close; one credit per issue per period; counted reopen = captured requester within 30 days of that close; unresolved author = Hold; atomic grants (5.4 to 5.6) | E2; Codex 2 |
| 3 | HMAC spot checks with a private install key, fixed at binding; second reviewer; labelled demo fixture (5.7) | E3; Codex 3, CTO, desk lead |
| 4 | Fresh deployment ID per rollout and rollback; old grants die in one update; "admin declared a new version" (5.8) | E4; Codex 4, CTO, desk lead |
| 5 | Judge earns the proposal with three Approves; no clock; Demo only in the sample project; reviewer is not requester; seed table (7) | E5; Codex 5, expert 1, story 3 |
| 6 | Seven must-ship journeys; tile, attack screen, override, hash chain out; Pause if cheap; 90-day expiry (6, 16.2) | E6; Codex 6, expert 2, desk lead |
| 7 | Replay at a matched review budget, severity-weighted, with intervals; crossover or "none"; rule of three dropped; arm optional (11) | E7; Codex 7, CTO 1 |
| 8 | Probes 1 to 4 first and in the pass line; probe 8 in time left; sharing before the clean-site test (16.3) | E8; Codex 8 |
| 9 | Kestrel is a separate tiny Forge app, SCRIPTED ACTOR (2, 9.1) | E9; Atlassian judge, Codex |
| 10 | Video 2:30, five beats, three spoken names, payoff instead of callback, Rovo as Maya's Monday (8, 14) | E10; story, expert, CTO, Atlassian judge |
| 11 | Sourced line by Mon Dec 14, else Impact stays 4.0 (2, 17) | E11; story, expert, CTO |

Also from seats, no conflict: "try it on a copy project first", the admin version line and "Count this as an approval?" (desk lead); tagline "Check less, on evidence" (Atlassian judge).

---

## 1. One idea
AI agents on a Jira Service Management desk start at **Needs review** for every ticket type. A listed person reviews their work before it closes. An agent earns **Trusted** for one ticket type, on one declared version, through work that held up: approved by a person, not reopened. Only signals the agent cannot write count. The app proposes trust and a person grants it. Trusted agents still get a spot check on about 1 in 5 closes. A requester's reopen, a failed spot check or a newly declared version takes the trust away, one ticket type at a time.

- **Outcome:** the lead stops reviewing what her agents have proven and keeps reviewing what they have not.
- **Lines:** contrast "Approval gates trust the agent's word. Earned Autonomy trusts only what people did."; tagline "Check less, on evidence."; governance (E10) "A separate record for every agent and every version."
- **Novelty, narrow:** Jira close authority that changes by ticket type and declared version. Graduated autonomy has prior art (S, file 13); no Jira app found doing this (V and S, file 13; coverage incomplete).
- **Against the native feature (kill-check, 15_KILL_CHECK):** Atlassian's own Request Resolver already has supervised and autonomous modes per request type, flipped by hand by a space admin (V). We do not invent per-type autonomy; we make that switch earned from signals the agent cannot write, revoked automatically on a reopen, a failed spot check or a new version, and recorded for every agent, not only Atlassian's. Pitch line: "Atlassian gave you the autonomy switch. We make it earned." Show the native mode once in the video as the starting point, never as a rival.
- **Scope, first screen:** the app governs who may close the ticket, not what the agent already did.

---

## 2. People
All people are illustrative and carry a SAMPLE chip. Composed lines are marked; E11 replaces Maya's by Mon Dec 14.

| Person | Role | What they need | Line |
|---|---|---|---|
| **Leo** | New employee, requester | His ticket really fixed on day one | "It says resolved. I'm still locked out." (composed) |
| **Maya** | Desk lead (4 people, 3 AI agents); buyer and user | Stop reading earned closes; know at once when one goes wrong | "Take the VPN resets off my plate. I'm not signing every one forever." (composed; E11) |
| **Nora** | Jira admin | Every agent starts on review; people never blocked | Not spoken |
| **Dana** | IT director and auditor | Who let which agent close what, on which version | Not spoken |
| **Walter** | Builder; manages AI agents weekly with trust tiers (true) | | Narrator, if he approves |

**Agents on the roster** (vendor-neutral names; only Kestrel is spoken, E10):

| Agent | Identity | Declared version | Demo record |
|---|---|---|---|
| **Kestrel** | Separate tiny Forge app, own app account, SCRIPTED ACTOR (E9) | Model A v3 | VPN Needs review; Software Trusted (SAMPLE); Hardware Needs review |
| Heron | `rovo:agentConnector` in its own app if probe 8 passes, else SAMPLE | Model B 2.1 | VPN Trusted (SAMPLE) |
| Wren | Partner app account | Model C 1.0 | VPN back on review after a reopen (SAMPLE) |

Closest public wording (V, Atlassian blog, file 13): "You stay in control of the merge button but stop being the bottleneck for everything leading up to it."

---

## 3. Concrete moments (a Standard week, not the demo order)
| When | Moment | What the product does |
|---|---|---|
| Two weeks earlier | Kestrel's VPN work held up 10 times over 14 days | Proposal card; Maya grants |
| Monday 9:02 AM | Leo's first day. Kestrel closed HELP-41 "VPN token"; he is still locked out and reopens it | Kestrel's VPN cell returns to Needs review, naming HELP-41 |
| Monday 9:15 AM | Weekend agent work is waiting | "Needs you" queue, oldest first, with wait times |
| Thursday | A spot check lands on a second reviewer | Send back ends Kestrel's VPN trust |
| Tuesday | The vendor ships a new model | Nora declares it; every Kestrel grant stops working in one update |
| Any day | Nora installs a partner agent | It appears on its first action at Needs review |

---

## 4. Goal, non-goals, constraints

**Goal.** On an empty judge site, installed from production sharing links:
1. a live close by Kestrel is refused, allowed after a grant the judge earned, and refused again once the requester's reopen is processed, naming that ticket;
2. "Needs you" falls from 41 to 9 after 32 successful closes, from engine state;
3. an admin-declared version ends every old grant in one update;
4. a published replay at a matched review budget says where the ladder wins, where it loses, or that no crossover appeared.

**Non-goals.** No ML or LLM in any decision; no Rovo writes; no CSAT; no dashboards, tile, attack screen, override or hash-chained export; no rankings or scores for people; no Marketplace listing (it blocks the sharing link, S, EVENT_RECORD s7); no Teamwork Graph, `rovo:mcp`, Forge LLM, Loom, Compass or Confluence. Two presets, one test per behaviour.

**Constraints.**
- Deadline Tue Dec 22 2026, 3:00 PM ET (V, EVENT_RECORD s3); internal target Mon Dec 21, 7 PM; build Wed Dec 16 to Mon Dec 21.
- Forge manifest with at least one module (V); `jira:workflowValidator` is Preview (V). Judges install on an empty site (V, file 11).
- Video under 5 minutes (target 2:30), Atlassian brands only (V, EVENT_RECORD s4; Walter).
- One company-managed JSM workflow, the validator's default (V), validator on every path into Done.
- Runs on Atlassian: no egress or remotes in either app; a connector agent lives in its own app (S); `forge eligibility` before any badge claim.
- Labels: SCRIPTED ACTOR (Kestrel), SAMPLE (seeded rows and counts), SIMULATED (Demo ladder), REPLAY (chart).

---

## 5. Trust rules (rules v3)

### 5.1 Terms
- **Agent:** an account on the roster by exact ID, or an `app` account discovered acting on a ticket (added at Needs review). Jira reports `atlassian`, `customer` or `app` (S); the expression `User` type has no `accountType` (V). An agent using a person's API token is outside the guarantee unless registered.
- **Reviewer / granter:** a person on the reviewer list for a ticket type / on the may-grant list. **Ticket type:** the JSM request type, by stable ID.
- **Binding:** written when an agent first transitions or is assigned a ticket: worker, deployment ID, ticket type, captured requester (the reporter then), closure cycle (up by one per reopen) and the spot-check choice. A governed close can only be attempted after binding. One worker and one type per ticket; a handoff or type change sends it to review.
- **Deployment:** an agent plus a declared version, with its own ID. **Cell:** (agent, deployment, ticket type).
- **Held up, on screen:** "approved by a person, not reopened" (E5). The exact rule is in 5.4.

### 5.2 Statuses
| Status | When | Who closes the agent's tickets of this type |
|---|---|---|
| **Needs review** (amber clock) | Default; after any loss | A person (listed reviewer's approval earns credit) |
| **Trusted** (green check) | Granted for this deployment and type | The agent, except spot checks |
| **Hold** (grey) | Author unresolved, or state stale | As Needs review until reconcile |
| **Paused** (grey; if Pause ships) | A granter paused autonomy; only granters may pause or resume, both logged; resume restores only grants still valid | As Needs review |

Panel label per ticket: "Needs review", "Spot check" or "Trusted close".

### 5.3 The close decision (function validator, deterministic)
Inputs: issue id, `user.accountId` and transition from the payload (V); one Forge storage record per ticket, plus roster, cells and grants. Rows apply in order.

| # | Situation | Result |
|---|---|---|
| 0 | The closer's account ID is on the agent roster, whatever Jira reports as its account type | Skip rows 1 to 3; rows 4 to 9 decide (an agent is never an exemption, an automation account or a person) |
| 1 | A Done to Done move | Pass, logged |
| 2 | The closer is on the automation allowlist (named accounts Nora enters) | Pass, logged, no credit |
| 3 | The closer is a person | Pass. Credit only if a listed reviewer's panel Approve matches this close (5.4); other staff closes and requester self-resolves are logged, no credit |
| 4 | An agent, on a ticket unbound or bound to another worker | Refuse `NOT_WORKER`: "Kestrel is not this ticket's worker. A person must close it." |
| 5 | The bound worker, with a live grant for this deployment and type, binding matching, no spot check, not paused, state fresh | Pass: "Trusted close" |
| 6 | As row 5, but a spot check | Refuse `SPOT_CHECK`: "Spot check: a reviewer checks this one." |
| 7 | The bound worker, any other row 5 condition failing | Refuse with the reason (`NEEDS_REVIEW`, `LOST_TRUST:HELP-41`, `NEW_VERSION`, `PAUSED`, `HOLD`), e.g. "Needs review again: HELP-41 was reopened by its requester at 9:02." |
| 8 | Storage unreadable or record missing | Closer on the cached roster: refused. Otherwise one user lookup: `app` refused; person passes with a log row; if the lookup itself fails, refused with the reason shown (the only case where a person can be refused) |
| 9 | Reconcile older than 26 hours (Standard) | Trusted cells act as Needs review until it runs |

- **Allowlist hygiene:** the admin page refuses to add a roster ID to the automation allowlist, and adding an agent to the roster removes it from the allowlist (test A12b).
- **Who is a person:** not on the roster, and a cached user lookup says `atlassian` or `customer`. An unknown `app` account is refused and added to the roster at Needs review.
- **Every path into Done is a release gate (E1):** native, REST as the actual actor, and bulk where offered must reach this table (A3). A bypassing path is disabled and retested, or the entry drops. No warning-only fallback.
- **Expression fallback (only if probe 1 fails):** same result on every row, including expiry, revocation and spot checks, from an app-owned property whose write boundary is proven first; otherwise the hedge applies (16.3).
- **Where the refusal shows:** the panel repeats it, because a REST refusal may never reach Jira's dialog.

### 5.4 Evidence and credit (E2)
Every close writes an evidence row: worker, deployment ID, type, captured requester, cycle, closer and decision row. A ticket adds one credit to its cell only when all of these hold:
1. The bound worker worked it from binding to close, with no handoff or type change.
2. A listed reviewer's panel **Approve** (identity from Forge context `accountId`, never from input) matches the close that followed in the same cycle.
3. The reviewer is not the captured requester.
4. No counted reopen or resolution change by a person within W elapsed days (Standard 14, Demo 0).
5. The ticket has not already given credit in this review period (the cell's current streak).

**No credit:** Approve with changes, Send back, any comment, anything an agent wrote, and a native close without the panel Approve (the panel then offers the reviewer "Count this as an approval?", one click).

### 5.5 Proposal and grant
At N credits with no failure the app proposes Trusted, and a granter presses Grant. The record keeps her ID, the N keys, deployment, rules version, an accepted-risk sentence ("N reviews is a small sample, so spot checks continue"; amended 2026-12-10, plain words) and a 90-day expiry (Standard, E6). Grants and demotions are written atomically with a ledger version check; a reopen processed in between fails the grant: "The record changed. Review again."

**Amendment Wed Dec 9 2026 (Walter, chat), to 5.4 and 5.5:** Send back and Approve with changes are failures: no credit, and the streak toward N resets to zero for that cell. On a Trusted cell they act like a failed spot check (loss) only when the ticket was a spot check; otherwise no change. The text above is left as written; this note governs where they differ. A Send back can delay a grant; the 90-day expiry runs from the actual grant. The reset applies to every cell that is not Trusted, a Paused cell included. An Approve with changes whose author is unresolved holds the cell (5.6). A ticket carrying a Send back or an Approve with changes cannot earn credit through "Count this as an approval?". Panel wording, for example: "Sent back: Kestrel's VPN streak starts again (0 of 3)." The preregistered replay (PREREG.md) ran under the earlier rule; the amended rule is run beside it as a separately labelled post-hoc variant (BENCHMARK.md).

### 5.6 Loss of trust, and Hold
Back to Needs review, streak reset, reason written, on:
- **a counted reopen:** the captured requester reopens within 30 elapsed days of that close (E2). If probe 3 shows the author, a listed reviewer's reopen counts the same, labelled "staff reopen";
- a person changing the agent's resolution; a failed spot check; a newly declared version (5.8); grant expiry.

Not a loss: the agent reopening its own ticket (voids pending credit only); another app's reopen (logged). **Hold:** if an event's author cannot be resolved, the cell acts as Needs review until reconcile reads paginated history. Losing trust never needs a person; regaining it always needs a new grant. Signals are charged to the deployment that produced the close.

### 5.7 Spot checks (E3)
- **Standard:** at binding, `HMAC-SHA-256(installKey, issueId)`; a first byte below 51 of 256 (about 20%) marks a spot check. The install key lives in app-only Forge storage, unreadable by other apps (I; A12). The issue ID never changes, so retries and reopens keep the choice.
- The label shows only once the agent submits. Abandoned or handed-off work goes to review anyway. A second listed reviewer checks where one exists.
- **Demo:** 6 fixed spot checks labelled DEMO FIXTURE (section 7).

### 5.8 Versions (E4)
Only an admin's declaration tells the app a model changed; the admin page says so ("Versions are known only when you record them. Ask your vendors to tell you."). Every rollout or rollback gets a fresh deployment ID. In one atomic update every old grant becomes unusable on all types and in-flight tickets go to review. A rollback to an old version string gets a new ID, so it never revives a grant. Later reopens of old closes count against the old deployment. Screen wording: "admin declared a new version".

### 5.9 Events and edge cases (unit tests)
Duplicates are keyed by issue, changelog id and signal type. No delivery guarantee is stated (V, absence), so reconcile re-reads agent tickets closed in the last 35 days (nightly and on grant in Standard, on every button in Demo). The version check ends a reopen-grant race at Needs review either way. A close landing before a reopen is processed is flagged; the delay is measured (A5). Days are elapsed, server UTC.

### 5.10 Attacks (each is a test; ten seconds of the run appear in the video)
| # | Attack | Outcome |
|---|---|---|
| 1 | Close own ticket on Needs review | Refused (row 7) |
| 2 | Comment "Approved by Maya", or set a reviewer field | Ignored |
| 3 | Reopen and re-close own ticket | Pending credit voided |
| 4 | Hand off to a Trusted agent, or change the type | Refused (rows 4, 7) |
| 5 | Close a ticket it never worked | Refused (row 4) |
| 6 | Predict spot checks | Key unreadable (A12) |
| 7 | Roll back the version to revive a grant | New ID, no grant (A2) |
| 8 | Same person files and approves | No credit |
| 9 | Reviewer rubber-stamps | Not detectable; second-reviewer spot checks and reopens carry the weight |

Uninstall: the README says remove the validator first; probe 5 records the behaviour.

### 5.11 Presets
| Setting | Standard | Demo ladder (SIMULATED) |
|---|---|---|
| N credits to propose | 10 | 3 |
| W days with no counted reopen | 14 | 0 |
| Spot check | about 1 in 5, HMAC | 6 fixed, labelled |
| Grant expiry | 90 days | none |
| Scope | any mapped project | the sample project only |
| Reviewer may be the requester | no | no |

Demo grants and evidence never leave the sample project; Reset or a switch to Standard deletes them. Every count carries "Demo ladder: 3 (Standard: 10 over 14 days)". No simulated clock ships.

---

## 6. User journeys (seven must ship)
| # | Journey | Who |
|---|---|---|
| **J1** | **GOLDEN PATH** (section 7): three approvals, grant, 41 to 9, requester reopen, next close refused naming HELP-41 | Judge as Maya, then as Leo |
| J2 | Install both apps on an empty site; setup check shows "Validator active on every path into Done" before anything unlocks ("try it on a copy project first"); load demo data | Nora |
| J3 | Work the "Needs you" queue: Approve, Approve with changes, Send back; wait times; spot checks marked | Maya |
| J4 | From J1 step 4 (VPN and Software Trusted; Reset first if needed), admin declares Kestrel v4: both go amber in one update | Nora |
| J5 | Reset demo: deletes only SAMPLE items, bindings and Demo grants | Judge |
| J6 | Run the replay from the repo and compare its hash | Technical judge |
| J7 | Degrade path: no Rovo, or an uncovered path into Done; the panel still shows each decision and names what is missing | Judge |

**If time** (16.2): Rovo "What needs me today?", Pause, an access-checked CSV snapshot, Heron live.

---

## 7. Golden path and seed table

**Golden path (J1), under 3 minutes.** Keys are from our site; on a judge's site the panel shows their own keys.
1. **Load.** Load demo data, then "Kestrel: start work" in Kestrel's panel: 45 real transitions as Kestrel, each binding its ticket. Kestrel then tries to close HELP-41 and is **refused** (`NEEDS_REVIEW`: "Needs review: Kestrel is not yet trusted for VPN."); HELP-41 stays Ready for review. "Needs you: 44".
2. **Earn.** The judge, as Maya, approves HELP-1, HELP-2 and HELP-3 (requester: a seeded customer). Each closes as the judge and credits Kestrel's VPN cell: "3 of 3 held up", proposal, "Needs you: 41".
3. **Grant.** VPN turns green: "Trusted, spot check about 1 in 5".
4. **Shrink.** Kestrel's retry of HELP-41 passes; "Retry my queue" closes 31 more and leaves the 6 DEMO FIXTURE spot checks. "Needs you: 9. Reviews you no longer do: 32."
5. **Reopen.** The judge, as Leo (HELP-41's requester), reopens it. Once processed, VPN turns amber: "Needs review again: HELP-41 reopened by requester." "Needs you: 10".
6. **Refused again.** Kestrel's close of HELP-43 is refused, naming HELP-41; it moves HELP-43 to Ready for review. "Needs you: 11".

**Seed table.** All rows are SAMPLE. Every number in the demo and the video comes from here, computed by the engine.

| Group | Keys (our site) | Count | Type | Requester | After "start work" | Role |
|---|---|---|---|---|---|---|
| A Earn | HELP-1 to HELP-3 | 3 | VPN | seeded customer Lin | Ready for review | The judge's three Approves |
| B Golden | HELP-41 | 1 | VPN | installing user, playing Leo | Ready for review | First Trusted close; then reopened |
| C Queue | HELP-4 to HELP-34 | 31 | VPN | Lin | Ready for review | Closed by "Retry my queue" |
| D Spot checks | HELP-35 to HELP-40 | 6 | VPN | Lin | Ready, DEMO FIXTURE | Refused; stay with Maya |
| E Later | HELP-43 | 1 | VPN | Lin | In progress | Refused in step 6 |
| F Hardware | HELP-42, HELP-44, HELP-45 | 3 | Hardware | Lin | Ready for review | Never trusted; stay with Maya |
| G History | HELP-46 to HELP-60 | 15 | mixed | Lin | Closed, backdated, `source: SEED` | Kestrel Software grant, Heron VPN grant, Wren reopen |

Kestrel works 45 tickets (A to F); 60 are seeded.

| After step | Needs you | Reviews you no longer do | Kestrel VPN |
|---|---|---|---|
| 1 | 44 (A 3, B 1, C 31, D 6, F 3); HELP-41 refused once | 0 | Needs review, 0 of 3 |
| 2 | 41 | 0 | 3 of 3, proposal |
| 3 | 41 | 0 | Trusted |
| 4 | 9 (D 6, F 3), after 32 closes (B 1, C 31) | 32 | Trusted |
| 5 | 10 (HELP-41 back) | 32 | Needs review again |
| 6 | 11 (HELP-43 ready) | 32 | Needs review |
| Video payoff: Maya fixes HELP-41 by hand | 10 | 32 | Needs review |

- "Reviews you no longer do" counts Trusted closes in the period; a later reopen does not lower it.
- **If probe 6 fails (no seeded customer):** our site uses a second real account as requester. On a judge's site, step 2 shows the proposal from SAMPLE history with the limit printed ("Earned live on our site; your site has one person"), never a self-review exception.

**30-second read (H26):** section 1's first paragraph, said over the roster.

---

## 8. Aha moments (the five video beats, E10)
1. **The loss (0:00 to 0:15):** Leo reopens; Kestrel's VPN cell turns amber, naming his ticket.
2. **The pile shrinks (about 0:40):** three Approves, one Grant, 41 becomes 9.
3. **The cascade (about 1:15):** "admin declared a new version"; every Kestrel grant stops, grey rows unchanged.
4. **The montage (about 1:30, 10 s):** attacks 1 to 7 refused or ignored in the test runner.
5. **The chart (about 2:00):** REPLAY at a matched budget: where the ladder wins, loses, or no crossover.

---

## 9. Forge architecture

### 9.1 Modules (confirm with `forge lint`, I)
**Governance app:**

| Module | Job |
|---|---|
| `jira:workflowValidator`, function (Preview, V) | The 5.3 table; payload and `result`/`errorMessage` return (V). No timeout stated (V, absence): one storage read, no Jira call beyond the cached lookup |
| `jira:projectPage` "Agents" | Roster, "Needs you" queue, counters, proposals |
| `jira:issuePanel` | Binding, label, signals, Approve buttons, last decision |
| `jira:adminPage` | Setup check, roster and declared versions, lists, preset, Load and Reset demo |
| `trigger` on `avi:jira:updated:issue`, `avi:jira:assigned:issue` (V) | Binding; reopens and resolution changes from changelog and `associatedStatuses` (V); author from optional `atlassianId` (V), else history, else Hold |
| `scheduledTrigger` plus on demand | Reconcile (never cut) |
| `rovo:agent`, one GET action `what-needs-me` (if time) | Read-only, access-checked, code-written sentences: Maya's queue and Trusted cells |

**Kestrel app (SCRIPTED ACTOR, E9):** one `jira:issuePanel` with "Start work", "Try to close", "Retry my queue", acting `asApp` under its own account (probe 2). If app accounts prove assignable, assignment triggers it instead. **Heron app (probe 8 only):** `rovo:agentConnector`, HTTPS remote with Forge Invocation Token checks (V, file 07).

### 9.2 Storage and identity
- App-only Forge storage holds roster, bindings, evidence, signals, cells, grants, presets and the install key, far below the 240 KiB value limit (V, file 08). Nothing is read from issue or project properties.
- Identity is exact account IDs; probes 2, 3 and 8 record the acting ID on a real transition and in Jira history. If a Rovo agent acts as the invoking user (I), Rovo stays read-only and is never a governed worker.

### 9.3 Scopes (all I until `forge lint`)
`read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`, `read:servicedesk-request`, `write:servicedesk-request` (seed), `manage:servicedesk-customer` (probe 6), `manage:jira-configuration` (only if probe 5 shows programmatic attach). No `fetch.backend` or `remotes` in either app.

### 9.4 First run on an empty site
Install both apps; pick a company-managed JSM project or let the app create "Employee Help" with VPN, Hardware and Software (probe 5); attach the validator (app or guided step) and see coverage; Load demo data; "Kestrel: start work". Under 3 minutes (I; A6).

---

## 10. Deterministic decision path (no LLM)
- `bind(event, roster, installKey) -> Binding` (includes the spot-check choice)
- `toSignals(change | panelAction, bindings) -> Signal[]`
- `closeDecision(ticket, binding, closer, cells, grants, flags, now) -> {pass, code, text}`
- `credit(binding, approval, close, signals, preset, asOf)`
- `cellState(evidence, signals, grants, preset, asOf) -> {status, streak, proposal, reasons}`
- `declareVersion(agent, version) -> Deployment` (atomic)
- `explain(state) -> string[]` (fixed templates)

All pure; `asOf` is passed in; every surface prints the same `explain` strings. The Rovo prompt calls the action first, quotes it, never offers to grant, and on failure says "I cannot read the record right now."

---

## 11. Validity: the measured result

### 11.1 Real-model arm (optional, E7; Walter decides Thu Dec 10)
60 synthetic tickets per type, each with a runbook and a ground-truth action; two models from different vendors (named in BENCHMARK.md only); 360 calls, offline from Jira. Grading: action match, plus a different-family grader checking the reply claims nothing the action did not do; a person checks 20. Output: error rates per (model, type) with counts and intervals. Spend small (J). If no: synthetic rates, stated.

### 11.2 Replay
- **Histories:** 200 of 90 days; every policy sees the same ticket streams. 30 have an undeclared mid-way swap; 30 have gaming agents trying attacks 1 to 5.
- **Policies:** no gate; review everything; random spot check at a matched review budget (rate = the ladder's reviews divided by closes, per history); the ladder (Standard).
- **Assumptions (PREREG):** `p_review` 0.8 (0.5 sensitivity); severity weights access 3, Software 2, Hardware 1 (J). Sweep `p_detect`, the share of wrong closes requesters reopen, 0.1 to 0.9.
- **Report:** severity-weighted wrong closes reaching requesters and reviews spent, with denominators and 95% bootstrap intervals; days from undeclared swap to loss of trust; gaming agents promoted.
- **Headline:** the observed crossover `p_detect`, or "no crossover appeared". Failure cases first.
- **Pass line, in PREREG.md before the first run:** at matched budget the ladder lets fewer weighted wrong closes through at every `p_detect` of 0.6 or more, and at most 1 of 30 gaming agents is promoted. A miss is published as a miss. `npm run replay` prints the table and a SHA-256.

### 11.3 Why it could fail, and the limit
If requesters rarely reopen, the ladder is blind and the random check wins. A lucky streak can promote a weak cell. Undeclared drift shows only through outcomes. The tickets and runbooks are ours: the arm measures models on our tickets, not on a real desk.

### 11.4 Live numbers (kept apart from replay)
- **Close matrix:** 24 attempts covering every 5.3 row plus requester self-resolve, Done to Done, automation, handoff and the reopen. Pass: 24 of 24 on the dev and clean sites.
- **Reopen to refusal:** 10 runs; median and maximum, with trigger and reconcile intervals.

---

## 12. Acceptance tests (none claimed before it runs)
| # | Test | Pass |
|---|---|---|
| A1 | Unit: 5.3 rows, 5.4 credit, 5.6 signals, 5.8 versions, 5.9 edges, 5.10 attacks | All green |
| A2 | Property tests, 1,000 runs each: missing data never grants; agent writes never change state; order and duplicates never change the end state; no rollback revives a grant | All hold |
| A3 | **Release gate:** native, REST-as-actor and bulk paths into Done reach the validator with the same decision | All paths, or the path disabled and retested, or the entry drops |
| A4 | Live close matrix (11.4) | 24 of 24 |
| A5 | Reopen to refusal, 10 runs | Median and maximum reported |
| A6 | Fresh admin, clean site, production links for both apps: coverage verified, seed, then the live **refuse (step 1), allow (step 4), refuse (step 6)** sequence on real transitions, timed. The earned grant (step 2) must run live on our two-account test site; on a one-person site the labelled SAMPLE proposal is accepted, and A6 records which ran | Pass Fri Dec 18, before the gate |
| A7 | Golden path reset and run; counters match the seed table at every step | 10 of 10 |
| A8 | Real-browser walkthroughs, recording size and 390 px, light and dark | 3, zero console errors |
| A9 | Replay hash on two machines | Equal |
| A10 | Rovo action, 10 runs (informational) | Live or recorded take |
| A11 | `forge eligibility`, each app | Eligible, or no badge claim |
| A12 | Install key unreadable by Kestrel; spot-check share over 1,000 IDs; stable over retry and reopen | 18% to 22%, stable |

---

## 13. Claim ledger seeds (H25)
| ID | Claim | Mode | Evidence |
|---|---|---|---|
| EA-01 | Trust changes only by fixed rules in code | live | A1, A2 |
| EA-02 | An agent's close is refused until a person grants trust for that ticket type and deployment | live | A3, A4 |
| EA-03 | Only a listed person's approval builds trust; people are not blocked (sole exception: Jira's own user lookup fails during a storage outage, and the refusal says so) | live | A2, A4 |
| EA-04 | After a requester's reopen is processed, the next close of that type is refused, naming the ticket; delay X s | live | A5 |
| EA-05 | About 1 in 5 Trusted closes still go to review, chosen with a key the agent cannot read | live | A12 |
| EA-06 | A declared version starts a new review period; rollback never revives a grant | live | A1, A2, J4 |
| EA-07 | Matched-budget replay: crossover at `p_detect` X, or none; Y of 30 gaming agents promoted | replay | BENCHMARK.md |
| EA-08 | Two models' error rates on our tickets (if the arm runs) | offline | arm logs |
| EA-09 | Installs from the links on an empty site; golden path runs | live | A6 |
| EA-10 | Data stays in Atlassian | live | manifests, A11 |
| EA-11 | Rovo reads and never decides | live | action code, A10 |

Banned words: "enforced", "prevents", "certified". "Refuses" only where code does it (H15).

---

## 14. Video storyboard (2:30, about 320 spoken words)

**The first 15 seconds:**

| Time | Screen | Narration |
|---|---|---|
| 0:00 to 0:05 | HELP-41 "VPN token", Resolved by Kestrel (SCRIPTED ACTOR). Leo: "Still locked out. It's my first day." | "Leo's first day. An AI agent marked his VPN ticket resolved. He's still locked out." |
| 0:05 to 0:10 | Leo reopens; Kestrel's VPN cell turns amber, naming HELP-41 | "He reopens it, and the agent loses the right to close VPN tickets on its own." |
| 0:10 to 0:15 | Kestrel's next VPN close refused, naming HELP-41; Hardware amber beside it | "Until it earns it back, one ticket type at a time." |

**The rest:**

| Time | Beat | Screen | Narration idea |
|---|---|---|---|
| 0:15 to 0:25 | Context | Roster; chip "Earlier that morning, same run"; "Needs you: 44" | "I manage AI agents every week. New ones don't close their own work. This is Maya's Monday." |
| 0:25 to 0:55 | Beat 2: pile | Three Approves; chips "Demo ladder: 3 (Standard: 10 over 14 days)" and "Held up: approved by a person, not reopened"; Grant; Retry; 41 to 9; 32 | Earned per ticket type; only a person grants it. "These are live Jira transitions." |
| 0:55 to 1:05 | Rovo, short | "What needs me today?" answered from the queue | Maya's Monday in one question |
| 1:05 to 1:25 | Beat 3: cascade | Chip "Tuesday, a second run". "Admin declared a new version"; Kestrel's VPN and Software amber at once; grey rows unchanged | "New model, new review period. A separate record for every agent and every version." |
| 1:25 to 1:35 | Beat 4: montage | Test runner, attacks refused or ignored | "It trusts only what people did." |
| 1:35 to 1:50 | Payoff | Maya resolves HELP-41 by hand; Leo: "I'm in. Thanks." | "Maya fixed it in four minutes, and the agent was never in the way." (The product did not fix it.) |
| 1:50 to 2:15 | Beat 5: chart | REPLAY at a matched budget; crossover or "none appeared"; one failure case | The number, and where it loses. "The model test ran offline." |
| 2:15 to 2:30 | End card | Contrast line, at most three sponsor labels, label key, voice disclosure | The contrast line |

Atlassian brands only. Voice: Walter's clone (first person) if he approves, else Kokoro af_heart. Record from the frozen deploy; one unbriefed viewer answers "what changed and why" before upload. If Rovo is cut, its 10 seconds go to the cascade.

---

## 15. Documentation set (H33), look and feel
| Document | Content | Checkpoint |
|---|---|---|
| README.md | Contrast line, roster screenshot, both install links, video, sponsor uses, scope, replay headline and limit, uninstall, notices | Draft Thu Dec 17 |
| RULES.md | Section 5 in plain words; agent-owner guide (on refusal, move to Ready for review, no retry) | Thu Dec 17 |
| BENCHMARK.md | PREREG on top, method, failures first, chart, hash | PREREG before the first run |
| REPRODUCE.md | Golden path with the seed table's counts; replay command | Sat Dec 19 |
| NOTICE, LICENSE | MIT, "Copyright (c) 2026 Walter Guevara"; H37 AI-use and voice disclosure | Sat Dec 19 |

**Look and feel:** UI Kit, light and dark. Colour, icon and word together (amber clock Needs review, green check Trusted, blue eye Spot check, grey Hold). The roster is the hero, with "Needs you" the dominant number. No sparkles, "AI-powered" badges, gradients or emoji. Walter picks from five Codex concept mockups.

---

## 16. Schedule, cuts, probes, Walter steps

### 16.1 Finish schedule (ET; weekdays checked with `date`)
| Date | Work | Walter |
|---|---|---|
| Wed Dec 9 | Mockups, script v0, PREREG draft, ticket generator, rival re-scan | Read this spec (25 min) |
| Thu Dec 10 | Kill-check; probes 1 to 4, then 5 to 7, probe 8 in time left | **Pick, category, bonus, arm yes or no.** Setup (60 min): Devpost, a token he types, `forge login`, `forge site provision` |
| Fri Dec 11 to Sun Dec 13 | Apart | Mockup and voice picks |
| Mon Dec 14 | Engine and replay; arm after the PREREG commit | **E11 line due** |
| Tue Dec 15 | QNX due 2 PM; engine | Latest setup slot |
| Wed Dec 16 | Validator, panel, roster, Kestrel live. **Concept switch closes** | **Checkpoint 1, 8 PM** |
| Thu Dec 17 | Recordable golden-path slice; production deploy and sharing links by evening | Second test user |
| Fri Dec 18 | **A6 by a fresh admin from the real links**; two unfamiliar users; replay final; mid-build gate (22+) | **Checkpoint 2, 8 PM** |
| Sat Dec 19 | Text review, final gate | Approves publishing |
| Sun Dec 20 | Video from the frozen deploy | **Checkpoint 3, 1 PM:** watch, upload |
| Mon Dec 21 | Paste pack; ship gate (24+) | **Submit 7 PM** |
| Tue Dec 22 | Buffer; entries close 3:00 PM ET | |

Walter's time: about 5 hours. A site provisioned Dec 10 lasts to about Mar 10 2027, past judging (ends Wed Feb 3 2027, V, EVENT_RECORD). Never post the concept in the forum.

### 16.2 Cut list (cut from the top)
1. Heron live (probe 8 rule). 2. CSV snapshot. 3. Pause. 4. Kestrel's SAMPLE Software cell (the cascade shows one cell). 5. Rovo beat and action, and with them Best Agents. 6. The on-screen montage (tests stay).

**Already out:** tile, attack screen, override, hash-chained export, Confluence, "Always review", simulated clock.

**Never cut:** section 5 as written, reconcile, "Needs you" from engine state, the Demo ladder, the replay with its failures, the clean-site test.

### 16.3 Day-0 probes (on a `forge site provision` site; each ends GO, FALLBACK or DROP)
| # | Unknown | GO | Fallback |
|---|---|---|---|
| 1 | Function validator on a company-managed JSM workflow reads storage and the current request type in time, refuses with our text | Per 5.3 | Expression route with identical behaviour (5.3) |
| 2 | Kestrel's `asApp` transition reaches the validator, and Jira history, as Kestrel's own ID | Correct ID; refusal fires | None: hedge |
| 3 | Requester reopen arrives with its author | Within 30 s | Paginated history; Hold until read |
| 4 | Native, REST-as-actor and bulk paths into Done run the validator | Same decision | Disable the path and retest, else drop the entry |
| 5 | App attaches the validator, creates request types; uninstall behaviour | All work | Guided step; map existing types |
| 6 | Seeded portal customer raises on behalf | Works | Section 7 fallback |
| 7 | Rovo agent and one action | Called first 9 of 10 | Cut the beat; no Best Agents |
| 8 | Heron (time left only) writes under its own stable ID; the validator both refuses and allows it | Both recorded | SAMPLE row |

**Pass line:** probes 1 to 4 (E8). **Hedge:** switch to Permit Gate by end of Wed Dec 16 if a core probe fails with no fallback, a rival appears, a Codex flaw is accepted, or Walter rejects the framing. Validator, panel, admin page and seed loader carry over at about 1 day's cost.

---

## 17. Projected six-dimension score, v3 (J)
| Dimension | Panel B and Codex on v2 | v3 expected | v3 ceiling | Must be true for the ceiling |
|---|---|---|---|---|
| Impact | 4.0 to 4.5 | 4.0 | 4.5 | E11 line by Mon Dec 14; an unbriefed viewer gets the first 15 seconds |
| Innovation | 4.0 | 4.0 | 4.0 | Not planned higher |
| Tech and validity | 3.0 to 4.0 | 4.0 | 4.5 | Probes 1 to 4 GO; A3 on all paths; A6 from the real links; replay with failures |
| Sponsor-tech depth | 4.0 to 4.5 | 4.5 | 4.5 | Validator, JSM types and reopen, three Jira surfaces, events, storage, Rovo on camera (without Rovo: 4.0) |
| Design and UX | 3.5 to 4.0 | 4.0 | 4.0 | 4.5 would need two unfamiliar users to finish unaided |
| Presentation | 4.0 to 4.5 | 4.5 | 4.5 | Five beats in 2:30, labels said aloud, numbers match the seed table |
| **Total** | **22.5 to 25.5** | **25.0** | **26.0** | |

**Honest read.** Plan on 25.0; the floor is 24.0 if a core probe falls back and Rovo is cut. The bar's total and floors hold at 25.0; its Impact 4.5 needs E11, so it stays open until Mon Dec 14. Technological Implementation is the event's first criterion and tiebreaker, so A3 and A6 come before polish. The Fri Dec 18 gate re-scores the live build, cross-family.

---

## 18. Open questions and owner
1. **Category and bonus** (Walter, Thu Dec 10): Business Teams; Best Agents only if Rovo or Heron works on camera.
2. **Real-model arm** (Walter, Thu Dec 10). He enters any keys; Claude never handles them.
3. **E11 line** (Walter, Mon Dec 14).
4. **Name** (Walter): Earned Autonomy for Jira recommended; the story seat prefers "Probation"; no trademark search run.
5. **Voice:** his clone in first person, or Kokoro in third.
6. **Two install links** (J: acceptable; setup confirms both).
7. **Probe results** (Claude, day 0), including probe 6.

**Owner:** Walter approves this spec, the pick and every external step. Claude orchestrates (Opus); Sonnet workers build and write; Haiku scouts; Codex reviews read-only.

**Live reads (V), Tue Dec 8 2026:** Forge validator module page (Preview, context, function payload and return, `projectTypes` default, expression uninstall behaviour, no timeout or REST statement); Jira expressions page and type reference (`app` context, no `accountType` on User, Issue `changelogs`); Forge Jira events reference (names, payload, optional `atlassianId`, no delivery guarantee).
