# Codex review R1 of the Forge layer (Wed Dec 9 2026, read-only, snapshot 04c793b)

Reviewed `04c793b` read-only. All 71 Forge unit tests passed. Live Jira probes and eligibility checks remain unverified.

### Close, credit and grant integrity

1. **BLOCKER** `src/forge/store.ts:141,164,180,237`, `src/forge/resolvers.ts:175` · §§5.5, 5.8–5.9, A5. The claim serializes competing grants for one version. A reopen writes its event before claiming a version, while a grant claims before writing its event. A grant can therefore validate against a listing that omits the reopen. An older rebuild can also overwrite the demoted gate, and a failed write can strand a claim. Commit the event, revision and validator projection together using a conditional transaction and a consistent read.

2. **BLOCKER** `src/forge/validator.ts:18,88`, `src/forge/gate.ts:100` · §5.3 rows 4–7, EA-02, probe 1. The validator compares the binding’s type to itself. A Trusted worker can close immediately after a type change or handoff, including a same-transition assignee change. Verify current Jira facts and applicable `modifiedFields` before an agent pass. Use Hold when facts are unavailable. Jira’s `user.accountId` and status IDs are mapped correctly. [Validator payload](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/)

3. **BLOCKER** `src/forge/changes.ts:47,95`, `src/forge/triggers.ts:135,225` · §§5.4, 5.6, 9.1, probe 3. A sole associated user may be an assignee. Reading today’s status to orient an older transition can turn a requester reopen into a close. Either error can suppress a demotion. Use `atlassianId` or the exact history entry for authorship and direction, with Hold pending resolution. [Jira events](https://developer.atlassian.com/platform/forge/events-reference/jira/)

4. **BLOCKER** `src/forge/triggers.ts:159,171`, `src/forge/resolvers.ts:250`, `src/forge/store.ts:221` · §§5.3–5.4, 5.9. A Done-to-Done event or a reclose delivered before its reopen can consume the cycle claim and discard the actual close. The panel also hardcodes row 3 and rebuilds before its synthetic close timestamp. Use Jira’s canonical close event and changelog ID, and preserve the actual decision row.

5. **BLOCKER** `src/forge/jira.ts:119`, `src/forge/reconcile.ts:21,50,61`, `src/forge/resolvers.ts:166` · §§5.6, 5.9, A5. Reconcile reads only the oldest history page, treats HTTP errors as empty history, and suppresses distinct signals within five seconds. It still refreshes freshness, and Grant skips reconcile. Paginate, match exact IDs, retain Hold on incomplete reads, and reconcile at the required entry points. [Jira changelog API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-changelog-get)

6. **BLOCKER** `src/forge/kv.ts:82`, `src/forge/store.ts:40` · §§5.9, 9.2, A6. Every event dedup key contains `|`, which `safeKey` encodes using forbidden `~` characters. Live KVS rejects the event writes. Use base64url or SHA-256 and enforce Forge’s actual alphabet in the fake. [KVS limits](https://developer.atlassian.com/platform/forge/limits-kvs-ce/)

### People, install key and Forge contracts

7. **MAJOR** `src/forge/validator.ts:36,58,81`, `src/forge/kv.ts:60` · §5.3 row 8, EA-03. A warm invocation can reuse another tenant’s roster and refuse a person. Healthy storage plus a failed first-time user lookup also refuses, and partial batch errors are silently dropped. Scope the cache by installation, distinguish failed and missing records, and verify a reliable identity path for first-time people. [Tenant isolation](https://developer.atlassian.com/platform/forge/tenant-data-isolation/), [batch operations](https://developer.atlassian.com/platform/forge/storage-reference/kvs-batch/)

8. **MAJOR** `src/forge/validator.ts:98`, `src/forge/triggers.ts:153` · §§5.3–5.4. Outage passes and ordinary unbound human or automation closes lack evidence. Persist the decision with a retry path independent of validator storage availability.

9. **A11/A12/EA-10.** No key exposure through responses, logs, errors or Kestrel was found. Governance resolvers read it internally, including `scrub` at `src/forge/resolvers.ts:64`. Neither manifest declares egress or remotes. Record both eligibility results and the live A12 checks before making those claims.

10. **MAJOR** `kestrel/manifest.yml:19`, `kestrel/src/index.ts:16`, `src/forge/admin.ts:72,126` · §§9.3, 16.3. Kestrel’s `/myself` probe lacks `read:jira-user`. Admin bootstrap assumes module access proves Jira-admin permission. Add the scope and verify `ADMINISTER` server-side. Live docs confirm the template, JQL endpoint and resolver account types. Custom UI `asUser()` still needs a probe and has a native-close fallback. [Current-user scope](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-myself/), [admin module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-admin-page/)

11. **BLOCKER** `docs/PROBES.md:59,64,75`, `src/forge/admin.ts:205` · A3–A5, §16.3. Setup can turn green from attestation alone. The runbook expects invocation and actor logs the handler never emits, and probe 1 can pass despite stale type acceptance. Add decision telemetry, require recorded per-path results, then disable and retest bypassing paths.

12. **MAJOR** `src/forge/seed.ts:143,163`, `docs/PROBES.md:85` · A6, probe 6. Customer creation failure falls back to the installer and still uses `raiseOnBehalfOf`. The second real requester cannot be selected. Accept a verified requester or explicitly adopt manually created requests.

13. **MAJOR** `src/forge/admin.ts:145,168`, `src/forge/triggers.ts:99` · §5.3 row 0, A12b. Discovered agents survive config-only removal, and allowlist validation checks only configured agents. Require exact-ID automation allowlisting before rules run and validate against the effective roster.

14. **MINOR** `test/forge/resolvers.test.ts:49`, `test/forge/triggers.test.ts:118` · §§5.4–5.5, A3. The agent test never attempts a grant, and the bypass test never checks setup. Assert both outcomes directly.

**FIX FIRST (7 blockers)**
