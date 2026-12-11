# Codex review R2 (confirm) of the Forge layer (Wed Dec 9 2026, read-only, snapshot 6766f0d)

Round 2 reviewed `6766f0d` read-only. All 108 Forge tests passed. Live probes remain unrun.

### R1 findings

1. **PARTLY CLOSED** — Event, gate and revision share a conditional commit. A matching event count can still admit a stale listing after deletions. `src/forge/store.ts:267–274,324–339`
2. **PARTLY CLOSED** — Row 5 checks Jira and returns Hold on thrown reads. The adapter makes two GETs, and the assignee check accepts `null`. `src/forge/jira.ts:140–149`, `src/forge/validator.ts:108–148`
3. **PARTLY CLOSED** — Associated users and current status are no longer used to infer authorship or direction. The nearest-entry fallback can still select the opposite transition when the actual entry is missing. `src/forge/changes.ts:46–48,128–158`
4. **PARTLY CLOSED** — The cycle claim is gone. Panel Approve writes `approvalId`, and manual confirmation writes `closeId`. The trigger-first path can still lose credit. `src/forge/triggers.ts:167–179`, `src/forge/resolvers.ts:225–233,310–344`
5. **PARTLY CLOSED** — Grant reconciles first. HTTP errors suppress freshness, but an empty nonfinal page ends pagination successfully. A failed read also leaves a previously unheld cell unheld. `src/forge/resolvers.ts:178–186`, `src/forge/jira.ts:168–181`, `src/forge/reconcile.ts:55–60,120–132`
6. **CLOSED** — SHA-256 keys and the fake enforce Forge’s key constraints. `src/forge/store.ts:48–57`, `src/forge/kv.ts:207–216`
7. **CLOSED** — The cache is scoped by cloud ID and partial batch failures surface. `src/forge/validator.ts:60–95`, `src/forge/kv.ts:126–133`
8. **PARTLY CLOSED** — Decisions log to console and retry storage. The trigger still skips ordinary unbound human and automation closes. `src/forge/validator.ts:152–173`, `src/forge/triggers.ts:160–161`
9. **PARTLY CLOSED** — Static key and egress checks hold. A11 and live A12 remain pending. `src/forge/store.ts:173–180`, `manifest.yml:56–65`, `kestrel/manifest.yml:19–23`, `docs/reports/FORGE_REPORT.md:137`
10. **PARTLY CLOSED** — Kestrel has the scope and bootstrap checks `ADMINISTER`. Listed app admins bypass that check on subsequent writes. `kestrel/manifest.yml:19–23`, `src/forge/admin.ts:112–118,179–184`
11. **PARTLY CLOSED** — Attestation was removed and telemetry exists. Setup still cannot establish which path ran. `src/forge/admin.ts:59–75,98–106`
12. **CLOSED** — The loader stops without a requester and accepts a second account. `src/forge/seed.ts:142–160`, `src/forge/admin.ts:284–293`
13. **PARTLY CLOSED** — Allowlisting checks the effective roster. Setup still lacks a check for unallowlisted rule actors before they run. `src/forge/admin.ts:82–102,229–238`
14. **CLOSED** — Both missing assertions are present. `test/forge/codexR1.test.ts:418–439`

### New blockers and majors

- **Blocker, R1 #1** — Forge REST documents mixed atomic transactions. The self-test reads back only the plain key and accepts any exception as proof of stale-condition rejection. Verify both records after success and rejection, including the rejection cause. `src/forge/kv.ts:167–202`. [Forge transaction API](https://developer.atlassian.com/platform/forge/rest/v1/api-group-transaction/)
- **Blocker, R1 #2** — Explicit same-transition unassignment passes. Missing assignee data also becomes `null` and passes when the type matches. Distinguish unreadable data from an explicit change and Hold on unreadable facts. `src/forge/jira.ts:140–149`, `src/forge/validator.ts:132–149`. [Validator payload](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/)
- **Blocker, R1 #4** — The panel can select a different close by the same reviewer within its time window. If the trigger wins, automatic confirmation is stamped before the REST call and folds before the close. Manual confirmation uses the correct `closeId` and current time. `src/forge/resolvers.ts:284–314,329–343`
- **Blocker, R1 #11** — Any post-arm decision marks the chosen path as verified, including a refusal on a different path. `src/forge/admin.ts:59–75`
- **Major, R1 #13** — Release deletes only discovery events and immediately allowlists the account. Binding, credit and grant events survive for replay if the account is registered again. `src/forge/admin.ts:306–315`

**FIX FIRST (6 blockers)**
