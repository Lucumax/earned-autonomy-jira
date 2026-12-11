# Fix round 1 after docs/reviews/CODEX_LIVEFIX_R1.md (orchestrator decisions, Thu Dec 10 2026)

Reproduce each finding with a failing test first, then fix. The engine's decisions stay locked.

| # | Finding | Decision |
|---|---|---|
| 1 | Lookup outage passes an unregistered app | REJECTED, as specified: EA-03 and spec 5.3 row 8. A person is never refused for a failed lookup with healthy storage; the close earns no credit and reconcile verifies it; roster agents never reach this branch. Add one test that pins this with a never-written user-cache key, and one that a roster agent is refused in the same outage. |
| 2 | Opening Admin can restore revoked authority | FIX. A page load must never write the config. Keep the time zone in its own key; the gate projection picks it up. Test: an allowlist removal that lands during the page load's Jira call survives. Look for any other read-wait-write of the whole config in admin operations and report it; fix it if the fix is small. |
| 3 | Kestrel can take a person's ticket | FIX. Immediately before the assign, read the ticket itself (not search) and stop unless it is unassigned or Kestrel's own and still SAMPLE. After the assign, read the changelog: if a person was assigned in between, give the ticket back to them, leave it, and say so. Jira has no conditional assign, so a window of one request remains: say that in a code comment and in the README limits. |
| 4 | Reset can delete a repurposed ticket | FIX as far as Jira allows. Delete by the immutable issue ID recorded at creation; immediately before each delete re-read label, project and that the app's own record created it; skip and report anything else. Document the remaining window. Tickets already loaded on walter-dev have only keys recorded: handle that (resolve the ID at reset). |
| 5 | Load can duplicate or strand samples | FIX. Recover a created request by a unique marker that exists from creation (the summary "SAMPLE: ... N" plus the app's record is acceptable if the request API cannot take a label at creation); retry labelling separately; a second Load or Reset while one runs is refused with a plain message and a lease that expires. |
| 6 | Reset can report success with samples left | FIX. Keep failed deletions for retry, say how many are left, enable Reset whenever anything was loaded. |
| 7 | Continuations may not advance | FIX. Persist the phase and the last ticket; give final cleanup a budget; Kestrel carries on after the last attempted ticket and chains after a slice with zero closes, with an end condition. |
| 8 | Chart can invent a reopen | FIX. A reopen label needs a reopen event in that interval; expiry, new version and others get their own true label; a synthetic end point is "Now". |
| 9 | Malformed timestamp can throw | FIX as proposed. |

Constraints: no new scopes, egress, modules or dependencies; nothing added to the validator path; no push, no forge CLI, no network; do not edit docs/TASK_RECORD.md. Full suite, both type checks, both UI builds. Log each item with its test name in `docs/reviews/LIVEFIX_LOG.md`. Local commits ending with "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>".
