# Codex review R2 (confirm) of the engine (Wed Dec 9 2026, read-only, snapshot aa1deda)

Reviewed `aa1deda` read-only. All 248 engine tests passed. Targeted Node probes also compared the regressions with the parent commit.

### Round 1

1. **CLOSED** — Cross-ticket bindings are ignored and a missing current deployment refuses the agent. `src/engine/decision.ts:33,101,116`
2. **CLOSED** — Standard refuses to bind without the stable Jira issue ID. `src/engine/events.ts:113`, `src/engine/bind.ts:32`
3. **CLOSED** — Credit requires a non-agent row-3 close. Row 2 earns zero. `src/engine/state.ts:309`
4. **PARTLY CLOSED** — Intervening review actions clear approval, but the close still carries no approval ID. A failed Approve followed later by the same reviewer’s native close still earned credit on all three tickets and enabled a grant in the probe. `src/engine/state.ts:315,531`, `src/engine/events.ts:126`
5. **CLOSED** — Reopens use the recorded close after handoff or type change. A fresh grant clears the previous loss flag. `src/engine/signals.ts:43,72`, `src/engine/state.ts:507`
6. **CLOSED** — The same-entry exemption uses the changelog ID. A separate same-millisecond edit counts. `src/engine/signals.ts:88`, `test/engine/codexR1.test.ts:216`
7. **CLOSED** — An unresolved bound close emits Hold. Resolved redelivery supersedes it. `src/engine/state.ts:287`, `src/engine/events.ts:185`
8. **CLOSED** — The discovered app’s own ID cannot authorize a roster add for Leo. `src/engine/state.ts:82`, `test/engine/codexR1.test.ts:261`
9. **PARTLY CLOSED** — The Demo grant is removed, but the supported untagged ledger still retains Demo evidence. After switching to Standard, the probe found ten matured credits and successfully granted from them. `src/engine/ledger.ts:23,41,113,142`
10. **CLOSED** — The missing-record branch checks cached roster membership before accepting a person classification. `src/engine/decision.ts:64,94`
11. **CLOSED** — Recent close evidence keeps reopened tickets in reconcile scope. `src/engine/reconcile.ts:13`
12. **PARTLY CLOSED** — A successful lookup resolves the healthy cache miss. A failed lookup still refuses Maya with `UNKNOWN_CLOSER`. `src/engine/decision.ts:88,167`
13. **PARTLY CLOSED** — `SUP` retains six fixtures and the label uses the computed count. Default `HELP` still reads its fixture list from a separate constant. `src/engine/demo/seed.ts:51`, `src/engine/presets.ts:16`, `src/engine/demo/goldenPath.ts:285`
14. **CLOSED** — The ten-run test resets the previous ledger, reseeds, and checks every step. `test/engine/golden.test.ts:186`
15. **CLOSED** — Earlier and later duplicate envelope IDs leave the authority result unchanged. `src/engine/events.ts:235`, `test/engine/codexR1.test.ts:465`

### New blockers

- **Tied closes manufacture credit.** Three native closes followed by unrelated tied Approves yielded a Demo grant. Three type changes followed by tied closes also yielded a grant because the closes folded first. Both probes earned zero before the fix. `src/engine/events.ts:208`, `src/engine/state.ts:315`, `src/engine/cellState.ts:71`
- **Tied rollout transfers old work to the new deployment.** Ten Standard binds preceding a same-millisecond rollout credited the new deployment and enabled `TRUSTED_CLOSE`. The parent earned zero credits for it. `src/engine/events.ts:200`, `src/engine/state.ts:189`
- **Tied Resume overrides a later Pause.** The parent returned `PAUSED`. This commit returned `TRUSTED_CLOSE`. `src/engine/events.ts:201`, `src/engine/state.ts:521`
- **Demo duplicates can suppress live revocation.** In a mixed ledger, a Demo twin displaced a live requester reopen before Standard filtered it out. Kestrel retained `TRUSTED_CLOSE`. `src/engine/events.ts:185,235`, `src/engine/state.ts:149`

**(a) REJECT** — Timestamp equality cannot establish that an Approve caused the close under §5.4.

**(b) REJECT** — Refusing a person after a failed lookup with healthy storage violates §5.3 row 8 and EA-03.

**FIX FIRST (6 blockers)**
