# T1-FIX3 report (branch bonus/2026-12-11, base e899c38)

**Fixed:** a person's close no longer releases spot-check detail. Standard preset, real HMAC.
- Tests (10 of 14 fail before the fix): `test/forge/toolsFix3.test.ts`, scenarios (a) person closes, (b) then requester reopens, (c) after a handoff. Each asserts on the panel (banner, cell line, timeline, binding), the roster (cells, lines, snapshot, queue reason) and who-can-close. Two positive tests: the detail still shows after the agent's own close.
- Fix: one predicate, `payload.ts:295` `agentSubmittedIssue` (own move to review, a close with closer = the agent, or a saved decision under its name). Used at `payload.ts:265` (queue reason), `:326` (roster cell), `:582` (panel), and `tools.ts:157`. Roster snapshot lines are cleaned at `payload.ts:284,376`.
- Roster/snapshot: FIXED in the payload layer; no file I may not touch was needed.

**Limits.** The state keeps no durable record of an agent's submission (a reopen or send-back clears it). So in Standard, "agent submits, person closes, requester reopens" now shows the generic sentence until the agent has its own close or decision. In the Demo preset (fixed public fixtures) the old rule stays, because the tag test `timezone.test.ts` requires it. Roster `cause` for a hidden loss is `SENT_BACK`, cast (falls to the UI default).

**Results (after commit ac5a8c0):** `npm test` 833 passed, 55 files (baseline 819/54). `npm run typecheck`, agents-ui typecheck and build: clean. Edited `toolsNoWrites` import allowlist.
- `git diff production-2.1.0 -- src/engine src/forge/validator.ts`: empty. Tag-test modifications: 0.

**Not run:** live, deploy.
