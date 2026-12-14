# T1-FIX4 report: chart no longer reads a loss on a ticket the agent never submitted

Branch `bonus/2026-12-11`, from `2f0e5c3`. Fix commit below; this report is in a second commit.

## What changed
- `static/agents-ui/src/payload.ts:213-221` (`buildSeries`): on Standard (`state.preset.spotCheck.kind !== 'fixed'`), every chart loss mark on a ticket for which `agentSubmittedIssue` is false is rewritten to the generic cause (`HIDDEN_LOSS_CAUSE`, the one the roster tile already uses) with `issue: null`. The chart then captions it "Trust ended" or "Now", never "Spot check failed" or a ticket-named reopen. No new strings. Demo preset unchanged.
- No change to `src/engine`, `src/forge/validator.ts`, `kestrel`, the manifest, any write path or any tag-`production-2.1.0` test.

## Tests (`test/forge/toolsFix4.test.ts`, 3 new)
Standard preset, a saved Trusted point, events stored as `event`/`reopen` (not `load`), regex covers "Spot check failed".
- (a) person-only close, (b) the same then a requester reopen: no ticket key and no "spot check" in any chart point; (a) shows "Trust ended".
- Positive: agent closes its own ticket, requester reopens: caption still names the ticket.
- On `2f0e5c3` (a) and (b) fail: (a) "Spot check failed", (b) "after HELP-203's requester reopens". The positive passes before and after.

## Counts
See the final message; run after the final commit.

## Not done
No live Jira run, no browser, no deploy.
