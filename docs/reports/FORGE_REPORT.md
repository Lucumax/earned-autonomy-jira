# Forge report (brief C2): manifest, validator, triggers, resolvers, admin page, seed, Kestrel skeleton, probe runbook

Branch `build/overnight-2026-12-09`, local only. Written Wed Dec 9 2026 by the Forge worker. Nothing here has run against Jira or Forge: the Forge CLI is not logged in, no app is registered, no site exists. Everything below that says "passes" means unit tests with in-memory storage and a fake Jira.

## Verification (run, not assumed)

```
$ npm test
 Test Files  25 passed (25)
      Tests  423 passed (423)        (whole repo; test/forge alone: 10 files, 143 tests)       [after the C2 round-3 fix, see the last section]

$ npm run typecheck
(no output, exit 0)                  (engine, src/forge, src/admin, kestrel/src, test/forge, and the UI worker's payload builders it imports)

$ forge lint            (governance app)
Error: Not logged in. If a local keychain is available, run forge login ...
```
`forge lint` needs a login, so it did not check the manifest. Every module key, field and scope in `manifest.yml` is tagged V or I below. Not run: `forge deploy`, `register`, `install`, `tunnel` (forbidden this round), any Jira call, any Rovo piece, the UI Kit admin page in a browser, the Custom UI inside Jira, `forge eligibility` (A11).

## Files

| Path | What |
|---|---|
| `manifest.yml` | Governance app: `jira:workflowValidator` (function), `jira:projectPage` "Agents" and `jira:issuePanel` (Custom UI resource `static/agents-ui/build`), `jira:adminPage` (UI Kit), `trigger` on `avi:jira:updated:issue` and `avi:jira:assigned:issue`, `scheduledTrigger` (day), 8 scopes, app id `TO-BE-REGISTERED`. No `remotes`, no `permissions.external`. |
| `src/index.ts` | Entry points: `validator`, `onIssueEvent`, `reconcile`, `handler` (resolver). |
| `src/forge/kv.ts` | The only import of `@forge/kvs`; `KvLike` interface; `safeKey`. |
| `src/forge/store.ts` | Storage layout, event log (one key per event), ledger-version claims, install key, rebuild of the gate and bindings. |
| `src/forge/gate.ts` | `GateRecord` (everything the validator needs but the binding) and `decideFromGate` (one call into the engine). |
| `src/forge/validator.ts` | Spec 5.3 over the payload. |
| `src/forge/changes.ts`, `triggers.ts`, `reconcile.ts` | Event reading, binding, close, reopen, resolution change, handoff, type change, discovery, bypass log, reconcile. |
| `src/forge/resolvers.ts`, `admin.ts`, `seed.ts`, `snapshot.ts`, `jira.ts`, `config.ts` | Resolvers, admin backend, seed and reset, live snapshot, Jira REST, stored config. |
| `src/admin/index.tsx` | UI Kit admin page. |
| `kestrel/` | Separate tiny Forge app (own manifest and package.json): SCRIPTED ACTOR panel. |
| `test/forge/*.test.ts` | 7 files, 71 tests. |
| `docs/PROBES.md` | Runbook for probes 1 to 8, the 24-attempt matrix, A5 table, record sheet. |

Shared root files touched: `package.json` and `package-lock.json` (Forge packages, `react`, `yaml`, `@types/react`), `tsconfig.json` (include the new folders, `jsx`), `vitest.config.ts` (include `test/forge`).

## Docs read (live, Wed Dec 8 2026; the date the session was open)

Read with WebFetch (full text of the relevant sections):
1. https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/
2. https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/
3. https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/
4. https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-admin-page/
5. https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/
6. https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/
7. https://developer.atlassian.com/platform/forge/events-reference/jira/
8. https://developer.atlassian.com/platform/forge/events-reference/product_events/
9. https://developer.atlassian.com/platform/forge/limits-kvs-ce/
10. https://developer.atlassian.com/platform/forge/runtime-reference/storage-api-basic/
11. https://developer.atlassian.com/platform/forge/manifest-reference/permissions/
12. https://developer.atlassian.com/platform/forge/manifest-reference/ (top level: `app`, runtime names)
13. https://developer.atlassian.com/platform/forge/manifest-reference/resources/
14. https://developer.atlassian.com/platform/forge/manifest-reference/scopes-product-jira/ , `.../scopes-product-jsm/` , `.../scopes-forge/`
15. https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/ and `.../runtime-reference/product-fetch-api/`
16. https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/
17. https://developer.atlassian.com/platform/forge/check-jira-issues-assigned-using-workflow-validator/
18. https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-request/ , `.../api-group-requesttype/` , `.../api-group-customer/`

Not readable or not found: `.../runtime-reference/kvs-api/` and `.../storage-reference/key-value-store/` (404); the Jira Cloud REST v3 pages for projects and workflows are script-rendered, so the WebFetch returned nothing and the only evidence for the project template key and the workflow rule keys is web-search snippets (I). Also read from the installed packages: `@forge/kvs` 2.1.4 typings (`keyPolicy: 'FAIL_IF_EXISTS'`, `batchGet`, `setSecret`, `query` with `BEGINS_WITH`), `@forge/resolver` 2.0.2, `@forge/react` 12.6.1 typings, and `forge --help` for CLI 14.2.0 (`forge site provision`, `register`, `install --site --product`, `logs --functionKey`, `eligibility`).

## Verified (V) and inferred (I)

| # | Assumption | Tag | Source and note |
|---|---|---|---|
| 1 | `jira:workflowValidator` exists, is Preview, takes `key`, `name`, `description`, `function` (or `expression`), `projectTypes` (default company-managed) | V | page 1 |
| 2 | Lambda payload: `issue.id`, `issue.key`, `configuration`, `context.cloudId`, `user.accountId`, `transition.from.id` (not on create), `transition.to.id`, `modifiedFields`; return `{result, errorMessage}` | V | page 1 |
| 3 | `transition.from/to.id` are status IDs, so Done to Done is two Done status IDs | V | page 1 (payload example) |
| 4 | The payload carries no request type | V | page 1 (absence). The type comes from the stored binding. |
| 5 | No timeout is stated for validators; behaviour of REST, bulk and portal transitions is not stated; uninstall behaviour of a function validator is not stated (an expression validator evaluates false) | V (absence) | page 1. All three are probes. |
| 6 | `jira:projectPage`, `jira:issuePanel` accept `resource` + `resolver.function` (Custom UI, no `render`); `jira:adminPage` takes `render: native` for UI Kit; issuePanel needs `title` and `icon` | V | pages 2 to 4. The Custom UI YAML is derived by the docs, not shown. |
| 7 | `trigger` takes `events` and an optional `filter`; events can take up to 3 minutes to arrive | V | page 5 |
| 8 | `scheduledTrigger` interval is `fiveMinute`, `hour`, `day` or `week`; max five per app; errors are not retried; duplicates are possible | V | page 6 |
| 9 | `avi:jira:updated:issue` payload has `changelog`, `associatedStatuses` (only when status changed), `associatedUsers`, optional `atlassianId`, `selfGenerated`, `timestamp`; `avi:jira:assigned:issue` has `changelog` with from/to as account IDs and Jira also sends an updated event for the same change | V | page 7 |
| 10 | The changelog type, the issue type, a changelog ID, the order inside `associatedStatuses`, the shape of `associatedUsers`, and whether `atlassianId` is set for an app account | I | **not documented**. `changes.ts` accepts several shapes, derives a changelog ID if none, and reads the issue's current status over REST to order `associatedStatuses`. Probe 3 records the real shape (the trigger logs field names only). |
| 11 | No delivery guarantee or ordering is stated | V (absence) | pages 7, 8. Reconcile (daily and on demand) re-reads 35 days of agent tickets. |
| 12 | KVS value limit 240 KiB raw, key 500 characters from `[a-zA-Z0-9:._\s-#]`, 4,000 reads and writes per minute per install in 10 KB units, 25 operations per transaction | V | page 9 |
| 13 | `kvs.get` is strictly consistent; `kvs.query` is eventually consistent | V | page 10 |
| 14 | `kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' })`, `kvs.batchGet`, `kvs.setSecret`/`getSecret` exist in `@forge/kvs` 2.1.4 | V | typings. The error code raised for an existing key is not documented (I); `kv.ts` confirms by reading the key. |
| 15 | Conditional writes on a plain key (compare and set) | V (absent) | only `keyPolicy` exists for plain keys; transaction `check` needs Custom Entities (typings, search result). So the atomic grant uses a FAIL_IF_EXISTS claim marker per ledger version. |
| 16 | `storage:app` enables app storage; the secret store encrypts | V | page 10 and scopes-forge |
| 17 | Scope names `read:jira-work`, `write:jira-work`, `read:jira-user`, `manage:jira-configuration`, `read:servicedesk-request`, `write:servicedesk-request`, `manage:servicedesk-customer` | V | pages 14 |
| 18 | Which scope each REST call needs | V for the request create (`write:servicedesk-request`), customer create (`manage:servicedesk-customer`, needs the Jira Administrator permission), request type read (`read:servicedesk-request`); I for the rest | `read:jira-work` for issue, changelog, search, transitions and `write:jira-work` for transition, label edit and delete are I until lint |
| 19 | No outbound domain is reachable unless declared; `permissions.external.fetch.backend` and `remotes` declare them | V | page 11. Our manifests declare neither; a test parses both. |
| 20 | `api.asApp().requestJira(route`...`)`; `asUser()` without an account ID works only in UI Kit modules | V | page 15. Whether a Custom UI resolver may call `asUser()` is I (the panel's Approve closes as the reviewer through it; the fallback is the native close plus "Count this as an approval?"). |
| 21 | Resolver context includes `accountId`; `accountType` values and whether `accountId` is set in every module are not stated | V / I | page 16. A request with no `accountId` records nothing. |
| 22 | Custom UI `resources[].path` is the directory with `index.html`; UI Kit `path` is the source file | V | page 13 |
| 23 | Runtime names `nodejs26.x` (recommended), `nodejs24.x`, `nodejs22.x` | V | page 12. The manifest uses `nodejs24.x`, arm64, 256 MB (a choice, not a requirement). |
| 24 | `POST /rest/servicedeskapi/request` takes `serviceDeskId`, `requestTypeId`, `requestFieldValues`, `raiseOnBehalfOf` | V | page 18 |
| 25 | The request type API documents only a GET (no create call) | V (absence) | page 18. Request types are a guided step. |
| 26 | `POST /rest/servicedeskapi/customer` takes `displayName`, `email`, needs the Jira Administrator permission | V | page 18. Whether the app account has it is I (probe 6). |
| 27 | Cloud template key `com.atlassian.servicedesk:company-managed-general-service-project` | I | web-search snippet of the REST docs only |
| 28 | `/rest/api/3/search/jql` (POST, `nextPageToken`) replaces `/rest/api/3/search` | I | secondary sources only; the code uses the new one |
| 29 | A Jira admin page is opened only by Jira admins, so the first opener may become app admin | I | used for bootstrap only when no admin is set and `context.extension.type` is the admin page |

## Design decisions

- **Event-sourced.** The engine folds events, so the app stores one key per event (`ev#...`), never one big value. `rebuild()` folds the log with `deriveState` and writes the **gate record**, the per-ticket **bindings** and a timeline. Each trigger run re-folds the whole log; fine for the demo (hundreds of events), a known scaling gap for a busy Standard site (compaction not built).
- **How values stay far below 240 KiB.** Events and bindings are each under 2 KB (a test asserts it). The only growing value is the gate record, kept under a 200 KiB soft limit by dropping cells of superseded deployments when it would exceed it (test: 150 agents with two versions each). Total data is unbounded in count, not in value size.
- **Validator path.** One `batchGet` (gate, binding, cached user type); a failed or partial batch is an unreadable record, never trusted (F7). At most one Jira user lookup for an uncached non-roster closer. For an AGENT close that would pass, one more read of the ticket's current assignee and request type (F2; two parallel GETs in the first design, now `getCurrentFacts`), and a failed read is Hold. Every decision is stored (`dg#` rows) and printed as one `[earned-autonomy] decision {...}` line, so the log is the record when storage is down (F8). A thrown error refuses with a reason (never silently allows).
- **Atomic commit and grant (5.5, F1).** Superseded design: the `tv#` claim marker is gone. Every commit is one `kvs.transact()` of at most 24 plain operations (events, removals, gate, holds, touched bindings) plus one conditional set of the ledger head entity record `{seq, version, count}` (condition: `seq` equals the expected value, or the record does not exist). A concurrent writer fails whole and re-reads. (R2 #1: `seq` is the monotonic revision, up by one on every commit including a delete-only one; a stale listing is detected by the head's SHA-256 `digest` of the sorted event keys, because a count cannot see a delete plus an add. Superseded: the earlier `listing.length < head.count` check.) A grant runs reconcile first and reads its ledger version inside the commit. A larger projection spills into follow-up commits that are each conditional on the previous head. Limit: a commit carries at most 24 operations (25 with the head), so a single mutation may add at most 10 events.
- **Install key.** Generated once with `crypto.randomBytes`, kept with `kvs.setSecret`, read only by `Store.installKey()`. No resolver returns it; `scrub()` removes it from output as a second guard; a test greps every resolver output and every ordinary storage value for it. Kestrel has no storage scope and imports nothing from the governance code (a test reads its source).
- **Identity.** Reviewer, granter and admin identity is `context.accountId` only. Tests: a payload naming another reviewer is ignored; a non-listed account is refused; no account means nothing recorded; the requester cannot approve; a person is never added to the roster by discovery.
- **CLOSE evidence is Jira's history entry** (F4). The trigger records the close under the exact changelog entry's ID and time, with the row the VALIDATOR logged for that move (taken once from the decision log, never recomputed). A close with no validator decision is row 8 (no credit) and logged as a bypass. The panel's Approve moves the ticket as the user, reads the new history entry back, and writes the CLOSE under its ID with the Approve's ID as `approvalId`; Jira's later event for the same entry is then a no-op. Credit needs that explicit link (engine Round 2).
- **Setup check honesty (F11).** "Validator active on every path into Done" shows only when the storage self-test passed, each of the three paths has a recorded probe result (the admin arms a test ticket per path; the result is read from the decision and bypass logs), and no bypass is logged. Nothing can be attested by hand; the `recordPaths` operation is removed.

## Deviations and things to know

1. (Changed in R2 #8.) Every move into Done is now recorded as a CLOSE event (decision log read, discovery run), including ordinary unbound human and automation closes; storage grows by one small event per Jira close. A move with no validator decision is logged as a bypass only for a bound ticket, an agent closer or an armed path-probe ticket (otherwise a project the validator was never attached to would keep the setup check red for ever).
2. Pause, CSV, Rovo and Heron are not built (cut list). The engine supports Pause; no resolver exposes it.
3. Heron and Wren are SAMPLE roster entries with placeholder IDs (`acct-heron`, `acct-wren`), as in the seed.
4. The seed's group G history is closed by the app's own account, which is put on the automation allowlist (a non-roster account); the trigger ignores the app's own self-generated events.
5. `forge lint` could not run; `forge eligibility` not run.
6. The engine changed under this work (Codex R1 fixes: roster writes need `SYSTEM_ACTOR` plus `discovered`, `closeDecisionResolved`, preset-stamped ledgers). The code uses the new API and passes against the engine as of this commit. If the engine changes again, `test/forge` plus `npm run typecheck` will say.
7. Contract: `static/agents-ui/src/contract.ts` exists. The resolvers import its types and the UI worker's `buildRosterPayload` and `buildPanelPayload` directly, so shapes agree by construction (typecheck proves it; no run in Jira). Risk: if that worker renames a field, this build breaks at typecheck, not silently.

## C2 fix round: Codex R1 findings (this commit)

One line per finding with its tests is in `docs/reviews/FORGE_FIX_LOG.md`. Regression tests are in `test/forge/codexR1.test.ts` (29) and `test/forge/fixPositive.test.ts` (8); 26 of the 29 failed on the previous commit 61a7af0 before the fixes (F2a, F14a and F14b were control or test-gap findings that already passed).

**Docs read for the new reliance (WebFetch, 2026-12-09), V = stated on the page, I = inferred or not stated.**
- Custom Entity Store (https://developer.atlassian.com/platform/forge/runtime-reference/custom-entities/): V entity `name` 3 to 60 characters, attributes with a `type` of string, integer, float, boolean or any, and indexes optional (each entity has a `by-key` index). I: whether a condition may use a non-indexed attribute. The storage self-test probes it.
- Entity storage (https://developer.atlassian.com/platform/forge/runtime-reference/storage-api-custom-entities/): V integer attribute type checked strictly on write; the page itself does not describe attribute conditions.
- Transactions and conditional writes (Forge transactions and KVS conditions pages, read earlier in this session): V a transaction carries up to 25 operations; V conditional writes are documented for Custom Entity Store records only; V plain KVS operations in a transaction are unconditional. I: that one transaction may mix plain KVS operations with a conditional entity set. Probe 0 (the self-test) is the only proof.
- Batch get (KVS batch page): V up to 25 keys per call and a `failedKeys` list. Code treats any failed key as an unreadable record.
- Limits (limits-kvs-ce page): V key pattern and 500-character limit, 240 KiB value limit. The fake storage now enforces the key pattern, and keys are SHA-256 hex (F6).
- Workflow validator payload, Jira events, scheduled trigger, Jira changelog, mypermissions and JSM customer pages: unchanged readings from the first round, plus V that the changelog API pages with `startAt`/`maxResults`/`total` (the adapter now follows every page), V that `GET /rest/api/3/mypermissions?permissions=ADMINISTER` reports the caller's permission (admin bootstrap, F10).

**Design limits and unconfirmed points.**
- The head entity and the self-test rest on I: a mixed KVS plus entity transaction. If the self-test shows it is refused, the design must change before live use (probe 0 lists the fallbacks). No live write has been made.
- A mutation adds at most 10 events and a commit writes at most 24 operations; a larger binding projection spills into follow-up conditional commits.
- Not built: adopting sample requests created by hand (finding 12 offered it as an alternative; a verified second real account is the route taken). Not built: any change to `src/engine`.

**Spec-note proposal (for Walter; not applied).** Proposed dated note to spec 5.1, 2026-12-09: "A discovered app account stays on the roster at Needs review until an admin either confirms it as an agent or releases it to the automation allowlist. A release is an admin action under the admin's own ID, deletes the system-written roster record for that account, and is written to the audit log. Nothing else removes a discovered account." The code does this (`releaseDiscoveredApp`, `confirmAgent`); the allowlist check uses the effective roster, discovered accounts included, so a partner agent can never be allowlisted by accident (A12b). This changes the engine contract only by use of existing events, but it is a behaviour the spec does not yet state.

**Not run.** Finding 9 (`forge eligibility` for A11 and the live A12 checks) needs a login: not run, nothing is claimed about them. No Forge command, no Jira call and no deploy was run in this round. The storage self-test, the path probes and the `read:jira-user` scope are exercised only against the in-memory fakes (and a mocked `@forge/kvs` for the key and batch cases).

## What cannot be known until the probes run

Probe 1: validator duration and whether a failure shows our text in the native dialog. Probe 2: that Kestrel's `asApp` transition carries Kestrel's own account ID (both in the validator payload and as the event author). Probe 3: the real event payload shape, whether `atlassianId` is set for app accounts, the delivery delay, whether a changelog ID exists. Probe 4: whether REST, bulk and portal transitions invoke the validator. Probe 5: project creation (template key), validator attach (guided step expected), uninstall behaviour. Probe 6: seeded customer and `raiseOnBehalfOf`. Also: whether `asUser()` works inside a resolver (the Approve button), whether the resolver `accountId` is set on the project page, and whether the Custom UI bundle (`static/agents-ui/build`) deploys as built.

## Top three probe risks found in the live docs

1. **The validator is blind to the request type and to its own coverage.** The payload has no request type (V), no timeout is stated, and the page does not say that REST, bulk or portal transitions call it or what happens on uninstall. So a type change is only seen when its event arrives (up to 3 minutes, V), and A3 (every path into Done) can only be settled by probe 4.
2. **The event payload is undocumented where this app depends on it.** The docs name `changelog`, `associatedStatuses`, `associatedUsers` and `atlassianId` but define no changelog ID, no item shape, no order for the two statuses and no statement that an app account sets `atlassianId`. Binding, close, reopen author and dedup all lean on this; the code is tolerant and falls back to Hold plus reconcile, but probe 3 may show Hold is common.
3. **Atomic commits rest on an unconfirmed transaction shape, and listing is eventually consistent (V).** Only Custom Entity Store records take a condition (V), so the commit sets the ledger head entity conditionally inside a transaction that also writes plain keys (I; probe 0). Every fold reads the log with `query`; a listing shorter than the head's count fails closed. The gate record is read with strongly consistent `get`/`batchGet`, so the validator is not affected, but "Needs you" can lag. Jira Automation's own app account is a related trap: unless it is on the allowlist before it first acts, it is discovered as an agent and put on the roster at Needs review; an admin then releases it to the allowlist (logged), see the spec-note proposal above.

## C2 round 3: Codex R2 findings (this commit)

One line per finding with its tests is in `docs/reviews/FORGE_FIX_LOG.md` ("Round 3"). Regression tests are in `test/forge/codexR2.test.ts` (35). Run against the code Codex R2 reviewed (94899f5), 27 of the 35 fail; the others are controls (the positive halves of the self-test and path checks, the exact-ID match, panel-first ordering). Some of the 27 fail in part because the shared test fakes changed shape with the code (the facts read, `hasAdminPermission(accountId)`), so "failed before" is not a clean per-test proof.

**Transaction API citation (R1 #1, decision 1).** Forge REST, Transaction group (https://developer.atlassian.com/platform/forge/rest/v1/api-group-transaction/, read 2026-12-09): V it describes "Key-Value Store and/or Custom Entity Store operations that must all succeed or fail together", with `set`, `delete` and `check` arrays whose items take `key`, `entityName` and `conditions`; V 204 on success, 400 listed without a description. It states no limit, no condition semantics and no error code. Entity transactions page (https://developer.atlassian.com/platform/forge/storage-reference/entities-transactions/): V "Each condition is checked and must be true; if any condition is not met, the entire transaction will fail"; no error code. Error-handling page (.../entities-errorhandling/): V a list of codes (RATE_LIMIT_EXCEEDED, INVALID_KEY, KEY_TOO_LONG, NOT_FOUND, MAX_SIZE, ENTITY_*, query codes); none is a failed condition. **I, not documented anywhere I could read:** the code and status of a failed condition, and that a plain `set` and a conditional entity `set` may share one `@forge/kvs` transaction (the REST page says "and/or"). So the code identifies a failed condition by exclusion (a ForgeKvsAPIError with a 4xx status that is not 429 and a code outside the documented non-condition list), `commit()` returns "lost the race" only for that, and the self-test records the code the site actually returns (`conflictCode`). If the site returns something that does not look like that, the self-test FAILS and the setup check stays red; that is the intended failure direction.

**What the self-test now proves, and what it does not.** Success: a mixed transaction, then BOTH the plain key and the entity record read back as written; a second write with the now-correct condition also lands. Refusal: a stale write must be refused with a recognisable condition-failure error, and BOTH records must read back unchanged. Anything else (accepted, refused with a quota or key error, a record changed) is a failure. It does not prove behaviour under concurrency or at the 25-operation limit; it ran only against the in-memory simulation here.

**Not documented, taken as inferred (I), please confirm in probes.**
- The Jira "get issue" response carries the request type as a custom field whose value has `requestType.id` (found by shape, or by the field named "Request Type" with a null value), and `assignee` as null when unassigned. The Jira REST reference pages are script-rendered and could not be read; probe 1 records the real shape. If the shape is wrong every agent close is Held (the safe direction).
- `POST /rest/api/3/issue/{key}/transitions` returns no body and no history ID (204). The panel therefore binds its close by the history entries that are new after the move (read before and after), and binds nothing if there are none or several.
- The validator payload does not say which path a move took (V by absence). A path probe is therefore only as good as its own ticket plus the expected closer, outcome and table row recorded when it was armed.
- No Jira read lists Automation rule actors to an app. The setup check uses the admin's own list ("Save rule actors") and checks it against the allowlist.

**Reads and writes added or changed.** One `GET /rest/api/3/issue/{key}?fields=*all&expand=names` per agent close that would pass (replaces two GETs). The changelog is read once before and once after a panel Approve (new). Trigger events that move a ticket into Done read the changelog to find the exact entry (new for tickets that are not bound). The ledger-head entity gains a string attribute `digest` (manifest).

**Spec-note proposal addendum (for Walter; not applied).** Proposed dated note to spec 5.1, 2026-12-09, extending the one above: "Releasing a discovered app account deletes every event that names it (discovery, binding, close, credit, grant, declared version) and every event on the tickets it was bound to, clears its Holds, and is audit-logged, so registering the account again starts from zero. Before any Jira Automation rule runs, the admin lists the rule's actor account; the setup check names any listed actor that is not yet on the allowlist." The code does this (`releaseDiscoveredApp`, `declareRuleActors`).

**Still not run.** R1 #9 (A11 `forge eligibility`, live A12 checks) needs a login: NOT RUN, nothing is claimed. No Forge command, Jira call or deploy was run in this round.

## C2 round 4: Codex R3 findings

One line per finding with its tests is in `docs/reviews/FORGE_FIX_LOG.md` ("Round 4"). Regression tests: `test/forge/codexR3.test.ts` (28).

**Documentation read for the self-test (R3 #1, read 2026-12-09).** KVS error-handling page (https://developer.atlassian.com/platform/forge/storage-reference/kvs-errorhandling/): V 16 codes at HTTP 400 except `RATE_LIMIT_EXCEEDED` (429): `KEY_TOO_SHORT`, `KEY_TOO_LONG`, `INVALID_KEY`, `NOT_FOUND`, `MAX_SIZE`, `MAX_DEPTH`, `INVALID_FILTER_CONDITION`, `INVALID_FILTER_VALUES`, `LIST_QUERY_LIMIT_EXCEEDED`, `QUERY_WHERE_INVALID`, `QUERY_WHERE_FIELD_INVALID`; none is a failed condition or transaction. Forge REST KVS transaction endpoint (https://developer.atlassian.com/platform/forge/rest/v2/api-group-forge-kvs/): V "must all succeed or fail together"; 204 and a bare 400; no error code. Transactions page: V only `TOO_MANY_REQUESTS` for exceeding limits. So NO page documents a failed-condition code: the self-test cannot be PASS today and reports AMBER with the code the site returns; an admin confirms it on the admin page (stored with who and when). `NON_CONDITION_CODES` now lists every code those pages name.

**Eventual consistency of release (R3 #8).** Release finds the records to delete in a `query` listing, which is eventually consistent (V). A record or a ticket binding the first listing did not show can survive the delete. The release therefore runs a second listing pass after the final projection and reports what it still finds; a listing that cannot be confirmed as current (its key digest does not match the ledger head) is reported as unconfirmed, never as clean. This narrows the gap, it does not close it: a record that is not yet visible to either pass is not found, and the only guarantee is a repeat release after a short wait that reports nothing left. Registering the account again before then can inherit that record.

**Request type (R3 #7).** V: the Service Management "Get customer request" example response shows `requestTypeId` and `serviceDeskId` as strings (https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-request/; the schema page does not list the field types). I: that string is the same ID the binding stores; I: the value shape of a configured request-type custom field. An agent close that would pass now makes two reads (issue assignee, service request), or one with a configured field.

**Still not run.** R1 #9 (A11 `forge eligibility`, live A12 checks): NOT RUN, needs a login. No forge command, Jira call or deploy was run in this round.
