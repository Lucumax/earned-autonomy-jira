# Codex review R3 (final confirm) of the Forge layer (Wed Dec 9 2026, read-only, snapshot 9cd6061)

Reviewed `9cd6061` read-only. All 143 Forge tests passed. Live probes remain pending.

### R1 findings

| # | Status | Evidence |
|---|---|---|
| 1 | PARTLY CLOSED | The revision and key digest reject stale listings for new heads. The storage gate can still accept an unrelated error. `src/forge/store.ts:154,321,344`, `src/forge/kv.ts:74` |
| 2 | PARTLY CLOSED | One Jira GET checks both facts and unreadable data returns Hold. A previously assigned ticket can still close on the old grant immediately after unassignment because a current `null` assignee passes. **Blocker.** `src/forge/jira.ts:182`, `src/forge/validator.ts:133–156`. [Atlassian response example](https://support.atlassian.com/jira/kb/moved-issues-doesnt-return-request-type-information-through-restapi/) |
| 3 | CLOSED | Exact changelog ID only. Unknown direction holds the cell. `src/forge/changes.ts:134`, `src/forge/triggers.ts:146–152` |
| 4 | PARTLY CLOSED | The panel writes `approvalId`. Trigger-first and manual confirmations write `closeId`. Automatic matching still lacks exact transition identity. `src/forge/resolvers.ts:297–355` |
| 5 | PARTLY CLOSED | Failed reads hold the cell, but `total` can override explicit `isLast: false`, allowing incomplete history to refresh freshness. **Blocker.** `src/forge/jira.ts:213–220`, `src/forge/reconcile.ts:57–64,132–150` |
| 6 | CLOSED | Event keys are hashed and the fake enforces the Forge alphabet. `src/forge/store.ts:48–57`, `src/forge/kv.ts:269–278` |
| 7 | CLOSED | Tenant-scoped cache, surfaced partial reads and the approved lookup fallback. `src/forge/validator.ts:61–96`, `src/forge/kv.ts:175–183` |
| 8 | PARTLY CLOSED | Canonical unbound closes consume decisions. Provisional unbound closes remain unresolved. `src/forge/triggers.ts:166–197`, `src/forge/reconcile.ts:53–55` |
| 9 | PARTLY CLOSED | Static key and egress checks hold. A11 and live A12 remain pending. `src/forge/store.ts:179–190`, `manifest.yml:56`, `kestrel/manifest.yml:19` |
| 10 | CLOSED | Kestrel has the user scope, and admin writes require Jira `ADMINISTER`. `kestrel/manifest.yml:23`, `src/forge/admin.ts:143–148,211–215` |
| 11 | PARTLY CLOSED | Setup matches the expected ticket, actor, outcome and row. The invocation path remains unverified. `src/forge/admin.ts:65–89` |
| 12 | CLOSED | A verified second requester is supported. Seeding stops if none is available. `src/forge/admin.ts:325–334`, `src/forge/seed.ts:142–160` |
| 13 | PARTLY CLOSED | Setup checks declared rule actors. Release identifies bound tickets from an eventually consistent listing, so it can miss ticket history. `src/forge/admin.ts:93–101,351–367`, `src/forge/store.ts:269–270` |
| 14 | CLOSED | Both missing assertions are present. `test/forge/codexR1.test.ts:422–439` |

### R2 blockers and major

- **Storage self-test — PARTLY CLOSED, blocker.** Forge documents mixed atomic transactions. Both records are checked, but the stale attempt also changes the value to `-1`, and the classifier accepts unrelated 4xx codes. Green does not establish why the write failed. `src/forge/kv.ts:66–81,226–255`. [Transaction API](https://developer.atlassian.com/platform/forge/rest/v2/api-group-forge-kvs/#api-forge-storage-kvs-v1-transact-post), [KVS errors](https://developer.atlassian.com/platform/forge/storage-reference/kvs-errorhandling/)
- **Unreadable assignee and same-transition unassignment — CLOSED.** Both refuse. `src/forge/validator.ts:133–153`
- **Approve-to-close — PARTLY CLOSED, blocker.** Confirmation timing is fixed. The single new same-reviewer close can still belong to a concurrent native action, for example when the panel’s global transition then runs Done-to-Done. Jira returns 204 without a changelog ID. `src/forge/resolvers.ts:283–329`. [Jira transition API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-transitions-post)
- **Coverage — PARTLY CLOSED, blocker.** A native pass on the bulk probe ticket can verify bulk. `src/forge/admin.ts:78–89`
- **Release — PARTLY CLOSED.** Bulk deletion is implemented. The listing gap above remains. `src/forge/admin.ts:354–363`

### New blockers

- A close lacking an exact changelog ID skips bypass logging. Reconcile skips unbound tickets, so an armed probe can miss a bypass permanently. `src/forge/triggers.ts:179–185,199–207`, `src/forge/reconcile.ts:53–55`
- The new Jira parser accepts the first field shaped like `requestType.id`. An unrelated field can mask an unreadable or changed request type and preserve an agent’s grant. `src/forge/jira.ts:125–138`, `src/forge/validator.ts:139–141`

**FIX FIRST (7 blockers)**
