# Code review round 2: fixes for CODEX_FINISH_R1 (Codex, read-only)

You review code written by another model family. Do not edit files or run anything that writes. Repo: Earned Autonomy for Jira (Atlassian Forge, Codegeist). Your round 1 review is `docs/reviews/CODEX_FINISH_R1.md` (5 BLOCKERS, 3 MAJOR, 2 MINOR). Range now: `git diff a1818c7..9dde667 -- src static kestrel test` (commits a670315 reopened-ticket panel action, 7619ed8 items 1 to 7, 4dd332a projectUsages live shape, 9dde667 items 8 to 10).

Facts read live on a fresh production site (one-atlas-ezxx, Dec 10 2026), for checking assumptions:
- `GET /rest/api/3/workflow/{id}/projectUsages` returned `{"workflowId":"...","projects":{"nextPageToken":null,"values":[{"id":"10202"}]}}`.
- `GET /rest/servicedeskapi/servicedesk/{id}/requesttype` gives each request type an `issueTypeId`; VPN, Hardware, Software all were `10027`.
- The existing "Resolved" (In Progress to Done) transition had `actions: []`, one validator (our `forge:expression-validator`, set by hand), a screen rule `{ruleKey:"system:transition-screen", parameters:{screenId:"10435"}, id:<uuid>}`, conditions present.
- The full story ran there on production 2.0.0 (old code): 3 approvals, grant, 32 Kestrel closes, requester reopen, next Kestrel close refused naming the reopened ticket.

Do, in this order:
1. For each of your round 1 items 1 to 10: FIXED, PARTLY FIXED or NOT FIXED, with file:line and one line of why.
2. New defects the fixes introduced, especially: the confirm token (replay, expiry, binding, storage leak), the copied Close transition (rule ids, conditions that reference the old transition, a copy that Jira rejects only at update not validation), `isRepairCycle` (a cycle where credit should be earned but is now refused, or the reverse), and the server-side `closeAfterFixing` action (can a non-reviewer call it; can it close a ticket that is not a reopened agent close).
3. Tests that pass without proving the behaviour.

Output: numbered, most severe first, each BLOCKER (must fix before a development deploy), MAJOR or MINOR, with file:line, failure scenario and fix. Say plainly if there is no blocker. Under 700 words.
