# Brief C2-fix: close Codex Forge review R1 (Sonnet worker), round 2 of 3

Written Wed Dec 9 2026 about 02:40 ET by the orchestrator. Same repo, branch, ownership and rules as docs/briefs/C2_FORGE.md (manifest.yml, src/index.ts, src/forge/**, src/admin/**, test/forge/**, kestrel/**, docs/PROBES.md, docs/reports/FORGE_REPORT.md, root package.json). Forge CLI not logged in: no deploy, register, install or tunnel. Verify every Forge API you newly rely on against the live developer.atlassian.com docs (WebFetch) and cite them in FORGE_REPORT.md with V/I tags.

Read docs/reviews/CODEX_FORGE_R1.md (FIX FIRST, 7 blockers, 6 majors), docs/reviews/ENGINE_FIX_LOG.md "Round 2" (the engine just changed: credit now needs an explicit Approve-to-close link carried on the close event; Demo provenance is part of event identity; ledger presetName is required; a failed lookup with healthy storage PASSES with `LOOKUP_FAILED_PASSED`, no credit, queued for reconcile verification). Adapt the Forge layer to those engine changes too.

Reproduce each finding as a failing test first (mock storage and Jira), then fix, then pass. Write docs/reviews/FORGE_FIX_LOG.md, one line per finding.

Orchestrator decisions:
1. Atomicity (finding 1): use the KVS transaction API if the live docs confirm it (conditional writes in one transaction); event, revision and validator projection commit together; a grant re-reads inside the transaction and fails "The record changed. Review again." if any reopen or demotion landed. If no transaction API exists, write the design limit plainly in FORGE_REPORT.md and use the safest available scheme, with a test of the reopen-during-grant race.
2. Validator (finding 2): for an agent close, read the issue's CURRENT request type and assignee from Jira in the validator (one GET; accept the latency; measure it later in probe 1). Mismatch with the binding refuses (handoff or type change goes to review). If the read fails, Hold (refuse with the HOLD reason) for agents; people are never refused for this.
3. Authorship and direction (finding 3): only `atlassianId` or the exact changelog history entry decide who reopened and which way the status moved; otherwise Hold until reconcile reads it.
4. Canonical close (finding 4): the close evidence is the Jira changelog entry into Done (its changelog ID); Done-to-Done and out-of-order recloses never consume a cycle claim; the panel passes the real decision row and the Approve ID (engine link).
5. Reconcile (finding 5): paginate history fully; an HTTP error or partial read keeps Hold and does NOT refresh freshness; no 5-second suppression of distinct signals; Grant runs reconcile first.
6. KVS keys (finding 6): keys from SHA-256 hex (or base64url) of the dedup identity; the fake KVS enforces the live key alphabet and length from the docs.
7. Tenant-scoped cache (finding 7): cache keyed by installation/context; distinguish "record missing" from "read failed"; partial batch errors surface.
8. Decision evidence (finding 8): every validator decision (including people, automation and outage passes) is logged with a retry path; console line plus a storage row when storage is up.
9. Kestrel scope and admin check (finding 10): add `read:jira-user` to Kestrel; the admin resolvers verify Jira ADMINISTER permission server-side.
10. Setup check (finding 11): "Validator active on every path into Done" turns green only from recorded per-path probe results (native, REST-as-actor, bulk), never from attestation; the handler emits the decision telemetry PROBES.md expects; update PROBES.md.
11. Seed requester (finding 12): if customer creation fails, the admin picks a verified second real account as requester (or adopts manually created requests); never the installer silently.
12. Automation trap (finding 13): setup requires exact-ID automation allowlisting BEFORE rules run (setup check names any automation rule actor not yet allowlisted); allowlist validation runs against the effective roster (configured plus discovered). A discovered app can be released from the roster only by an admin action that also wipes its bindings, credits and grants (logged), after which it may be allowlisted; write this as a dated spec note proposal in FORGE_REPORT.md for Walter.
13. Tests (finding 14): assert the agent cannot grant; the bypass test checks the setup state.
Done when `npx vitest run` (whole repo) and `npm run typecheck` pass; commit your paths, message `forge: close Codex R1 findings`, with the Co-Authored-By line. Reply 150 to 250 words.

## Addendum (orchestrator, Wed Dec 9 2026 about 10:45 ET; Walter said "yes start the Forge fix round")
- The engine is final for now (commit 8b6f7af, Codex rounds closed). Read docs/reviews/ENGINE_FIX_LOG.md "Round 2". Also wire: `closeAsUser` writes `approvalId` (the panel Approve that triggered the close); "Count this as an approval?" writes `closeId` and never back-dates; a test asserts a Forge-path panel Approve then close earns exactly one credit, and a native close earns none until confirmed.
- Forge CLI stays on 14.2.0 (16.x needs a newer Node than this laptop has). Never upgrade it or Node. Walter is logging in himself; still no register, deploy, install or tunnel in this task.
- Do not edit src/engine/** (report any engine bug with a failing test under test/forge/findings and stop that item).
