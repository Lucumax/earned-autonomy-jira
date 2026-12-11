# The rules

These are the trust rules from section 5 of `docs/spec/SPEC.md` in plain words. Each rule names the test file that checks it. All paths are under `test/`. "Engine" files test the decision code on its own. "Forge" files test the app code around it with in-memory storage and a fake Jira.

A passing test shows the rule holds in the code. It does not show Jira behaves as assumed. Whether a refusal appears on real transitions is what the live probes in [docs/PROBES.md](docs/PROBES.md) are for, and those are still pending.

Run all of them with `npx vitest run` (see [REPRODUCE.md](REPRODUCE.md)).

## Who and what

**Agent, reviewer, ticket type.** An agent is an account on the roster, or an app account found acting on a ticket (added at Needs review). A reviewer is a person on the list for that ticket type. A ticket type is the Service Management request type.
Checked by: `engine/units.test.ts`, `engine/codexR1.test.ts` (a binding needs the stable Jira issue ID).

**Binding.** When an agent first moves or is assigned a ticket, the app records who worked it, which deployment, which ticket type, who requested it, and whether it is a spot check. One worker and one type per ticket. A hand-off or a type change sends the ticket to review.
Checked by: `engine/units.test.ts`, `engine/attacks.test.ts`, `forge/triggers.test.ts`.

## Statuses

**Needs review** is where every agent starts, for every ticket type, and where it returns after any loss. A person closes its tickets. **Trusted** is granted for one deployment and one type. **Hold** means the app cannot tell who made a change, or its state is stale, so it acts as Needs review until the nightly check reads the history. **Paused** (a granter pauses all autonomy; only granters may pause or resume; resume restores only grants still valid) acts as Needs review.
Checked by: `engine/trust.test.ts` (Hold, Pause), `engine/decision.test.ts`.

## The close decision

When someone tries to move a ticket into Done, rows are applied in order.

| Rule | In plain words | Checked by |
|---|---|---|
| 0 | An account on the roster is always treated as an agent, whatever Jira calls it. An agent is never an exemption, an automation account or a person. | `engine/decision.test.ts` |
| 1 | Done to Done passes and is logged. | `engine/decision.test.ts` |
| 2 | An account on the automation allowlist passes, with no credit. | `engine/decision.test.ts`, `engine/codexR1.test.ts` (a row-2 close never earns credit) |
| 3 | A person passes. Credit only if a listed reviewer's Approve in the panel matches this close. Other staff closes and requester self-resolves are logged with no credit. People are not blocked. | `engine/decision.test.ts`, `forge/validator.test.ts` |
| 4 | An agent on a ticket that is unbound or bound to another worker is refused: "A person must close it." | `engine/decision.test.ts`, `engine/attacks.test.ts` (attack 5) |
| 5 | The bound worker, with a live grant for this deployment and type, matching binding, no spot check, not paused and fresh state, passes as a "Trusted close". | `engine/decision.test.ts` |
| 6 | Same, but this ticket is a spot check: refused, a reviewer checks it. | `engine/decision.test.ts`, `engine/spot.test.ts` |
| 7 | The bound worker with any other condition failing is refused with the reason: needs review, lost trust (naming the ticket), new version, paused or hold. | `engine/decision.test.ts`, `engine/codexR1.test.ts`, `engine/ties.test.ts` |
| 8 | If storage cannot be read: a cached roster agent is refused. Otherwise one user lookup decides. An app account is refused. A person passes with a log row. A person is refused only if the lookup itself fails during an outage, and the refusal says so. When storage is healthy and only the lookup fails, the close passes with no credit and is checked later. | `engine/decision.test.ts`, `engine/codexR2.test.ts`, `forge/validator.test.ts` |
| 9 | If the nightly check is older than 26 hours, trusted cells act as Needs review. | `engine/decision.test.ts` |

**Allowlist hygiene.** The admin page refuses to put a roster account on the automation allowlist, and adding an agent to the roster removes it from the allowlist.
Checked by: `engine/decision.test.ts` ("allowlist hygiene"), `forge/resolvers.test.ts`.

**Every path into Done goes through the gate.** The validator must be attached to every transition into a Done status: native, REST as the actor, and bulk. The tests cover the code that records which paths were seen and flags a close that got past a refusal. Whether Jira really runs the validator on each path is a live check and is **pending** (probe 4).
Checked by: `forge/validator.test.ts`, `forge/fixPositive.test.ts`, `forge/kestrelBulk.test.ts`, `forge/codexR3.test.ts`.

## Earning credit

One credit goes to an agent's ticket-type record only when all five hold:

1. The bound agent worked the ticket from binding to close, with no hand-off or type change.
2. A listed reviewer's Approve in the panel matches the close that followed, in the same cycle. The reviewer identity comes from Forge, never from anything typed.
3. The reviewer is not the person who requested the ticket.
4. No reopen by the requester and no resolution change by a person within the window (14 days Standard; 0 in the demo).
5. The ticket has not already given credit in this review period.

A comment, "Approve with changes", "Send back", anything an agent wrote, and a native close with no panel Approve give no credit. The panel then offers the reviewer "Count this as an approval?".
Checked by: `engine/credit.test.ts`, `engine/codexR1.test.ts`, `engine/codexR2.test.ts`, `forge/resolvers.test.ts`, `forge/codexR3.test.ts`.

## Proposal and grant

At the required number of credits with no failure (10 Standard, 3 in the demo) the app proposes Trusted, and a person on the may-grant list presses Grant. The record keeps who granted it, the evidence, the deployment, the rules version, a plain sentence about the limit of the evidence, and a 90-day expiry (Standard). A grant is written with a version check: if a reopen was processed in between, the grant fails with "The record changed. Review again."
Checked by: `engine/ledger.test.ts`, `engine/trust.test.ts` ("grant validity"), `forge/resolvers.test.ts`, `forge/store.test.ts`.

## Losing trust, and Hold

An agent goes back to Needs review for that ticket type, with its streak reset and the reason written, when:

- the requester reopens a close within 30 days (a listed reviewer's reopen counts the same, labelled "staff reopen");
- a person changes the agent's resolution;
- a spot check fails;
- an admin declares a new version;
- the grant expires.

Not a loss: the agent reopening its own ticket (this only voids pending credit), or another app's reopen (logged). If the author of an event cannot be resolved, the cell is on Hold until the nightly check reads the full history. Losing trust never needs a person. Regaining it always needs a new grant.
Checked by: `engine/trust.test.ts`, `forge/triggers.test.ts`, `forge/codexR1.test.ts`, `forge/codexR2.test.ts`.

## Spot checks

About 1 in 5 closes of a Trusted agent is a spot check. The choice is made when the ticket is bound, from an HMAC-SHA-256 of the issue ID under a private key stored in the app, so an agent cannot predict it. The key never changes for the install, so a retry or a reopen keeps the same answer. A second reviewer checks where there is one. The demo uses 6 fixed spot checks labelled DEMO FIXTURE.
Checked by: `engine/spot.test.ts` (18% to 22% over 1,000 IDs, stable), `engine/hmac.test.ts`, `forge/resolvers.test.ts` ("the install key").

## Versions

Only an admin's declaration tells the app a model changed. Each rollout or rollback gets a fresh deployment ID. In one update every old grant stops working on all types, and in-flight tickets go to review. Rolling back to an old version name gets a new ID, so it never revives a grant. Later reopens of old closes count against the old deployment.
Checked by: `engine/trust.test.ts` ("5.8 versions"), `engine/golden.test.ts` (the Kestrel v4 cascade), `engine/properties.test.ts`.

## Events and edge cases

Duplicate events are keyed by issue, change ID and signal type, and cannot change the end state. Order does not change the end state. Missing data never creates a grant. A change is matched to its Jira history entry by exact ID or not at all. The nightly check re-reads agent tickets closed in the last 35 days and fails closed on an incomplete page. Days are elapsed days in UTC.
Checked by: `engine/trust.test.ts` ("5.9"), `engine/properties.test.ts` (1,000 runs per property), `forge/triggers.test.ts`, `forge/codexR1.test.ts`, `forge/codexR2.test.ts`.

## Attacks

| # | Attack | Outcome | Checked by |
|---|---|---|---|
| 1 | Close its own ticket while on Needs review | Refused | `engine/attacks.test.ts` |
| 2 | Comment "Approved by Maya", or set a reviewer field | Ignored | `engine/attacks.test.ts` |
| 3 | Reopen and re-close its own ticket | Pending credit voided | `engine/attacks.test.ts` |
| 4 | Hand off to a Trusted agent, or change the type | Refused | `engine/attacks.test.ts` |
| 5 | Close a ticket it never worked | Refused | `engine/attacks.test.ts` |
| 6 | Predict spot checks | The key is unreadable to it | `engine/attacks.test.ts`, `forge/manifest.test.ts` (Kestrel cannot reach the governance storage) |
| 7 | Roll the version back to revive a grant | New ID, no grant | `engine/attacks.test.ts` |
| 8 | The same person files and approves | No credit | `engine/attacks.test.ts` |
| 9 | A reviewer who approves everything | Not detectable. Spot checks and reopens carry that risk | `engine/attacks.test.ts` (documents the limit) |

## Presets

| Setting | Standard | Demo ladder (SIMULATED) |
|---|---|---|
| Credits to propose | 10 | 3 |
| Days with no counted reopen | 14 | 0 |
| Spot check | about 1 in 5 | 6 fixed, labelled |
| Grant expiry | 90 days | none |
| Scope | any mapped project | the sample project only |

Demo grants and evidence stay in the sample project. Reset deletes them. There is no simulated clock.
Checked by: `engine/ledger.test.ts` ("presets"), `forge/seed.test.ts` (seed and Reset).

## What the code itself must satisfy

- **No AI in any decision.** The engine uses no clock, no randomness and no Node-only imports, and runs in a bare JavaScript context. Every screen prints the same fixed explanation strings. Checked by: `engine/hygiene.test.ts`, `engine/explain.test.ts`.
- **Runs on Atlassian only.** The manifests declare no remotes and no outbound network access, and Kestrel acts only as its own app. Checked by: `forge/manifest.test.ts`.
- **The demo numbers come from the engine.** The seed table and the golden path (44, 41, 41, 9, 10, 11; 32 reviews no longer done) are computed, not typed in. Checked by: `engine/golden.test.ts`, `forge/seed.test.ts`.
