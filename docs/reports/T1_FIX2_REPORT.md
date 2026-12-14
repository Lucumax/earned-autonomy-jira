# T1-FIX2 report (branch bonus/2026-12-11, base 15aba4c)

**Fix 1: no spot detail before a bound-agent decision.** DONE.
- Tests (fail before): `toolsFix2` "who-can-close ... never name a ticket or a spot check", "handled alone", "after a real decision"; `toolsFix2Panel` banner, cell line, timeline. Standard preset, real HMAC.
- Tool: `tools.ts:27,152,198`. A loss naming a ticket with no recorded agent close and no saved decision under the agent's name reads "Needs review again: a reviewer sent work back." Status word unchanged.
- Panel: `payload.ts:278,554,560` (banner, cell line, timeline loss node), own commit ca0ab9b.
- NOT done (outside the brief): roster-page `cells[].loss` and `snapshot` lines still carry the specific loss text; the roster has no decisions to test against.

**Fix 2: self-mapped IDs.** DONE. `safeName(..., id)` `tools.ts:76,88,89,188`. Tests: opaque ID as its own name (agent and person), and as a names-map key.

**Fix 3: fail closed.** DONE. `readonly.ts:93` runs the engine's `normalizeEvents`; any rejected event throws. Test: stored `{type:'GRANT'}` with a head and digest that include it gives the failure line.

**Results (run)**
- `npm test`: 818 passed, 54 files (baseline 810/52).
- `npm run typecheck`, agents-ui typecheck, agents-ui build: clean.
- `forge lint`: 0 errors, 1 warning (`app.rovo`).
- `git diff production-2.1.0 -- src/engine src/forge/validator.ts`: empty. No test existing at the tag modified.
- Edited branch-added `toolsNoWrites` allowlist (`readLatestDecision`, `normalizeEvents`).

**Not run:** live Rovo/MCP, any deploy.

**Commits:** ca0ab9b (UI), 06c4076 (tools, tests), report commit follows.
