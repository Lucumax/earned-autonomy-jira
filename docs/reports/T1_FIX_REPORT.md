# T1-FIX report (branch bonus/2026-12-11)

**Items**
1. Spot checks (A13.1): DONE, proof only. `toolsFix` "no saved agent decision" (Standard, real HMAC: drawn and undrawn tickets give one identical line), "saved spot-check refusal returned", source test (tools.ts names no key, draw or spot flag). DEVIATION: `readonly.ts` still reads the install key once, into the fold, because a spot-check loss changes a status (signals.ts:126); a keyless fold would misreport trust. Never returned.
2. UI 5.7 (A13.2): DONE, own commit adfbd39, `payload.ts` only (+15 lines). `agentSubmitted = submitted && !sentToReview`. Test `spotFlagSubmission` (close/reopen, handoff, send-back, SPOT_CHECK history). 4 of 5 fail before.
3. Caller (A13.3/4): DONE. Principal only, differing context refuses, `myself` first, canonical key. `toolsFix` A13.3/4, `toolsFixBrowse` (401/403/404/429/5xx/throw, moved key).
4. Provenance (A13.5): DONE. Complete names map, email/ID/lowercase-key scrub, no example key. Template-walk test in `toolsFix`.
5. Freshness (A13.6): PARTIAL. Head before/after, one retry, digest required, record validation, Holds applied, ambiguity, name-only: tested. NOT DONE literally: events carry no seq, so "contiguous up to head.seq" is the digest of committed keys at an unchanged seq. Holds: the Agents page does not apply gate Holds, so the tool is stricter than the page for held cells; equality test covers the no-Hold case.
6. Wording (A13.7): DONE (a trailing period in the gate text is not doubled).
7. Prompt: DONE, preface removed, no-result line, no example keys.
8. No `app.rovo`; `rovo:mcp` commit 3943cbc untouched, revert dry-run clean.

**Results (run)**
- `npm test`: 805 passed, 51 files (baseline 775/48).
- `npm run typecheck`: clean. agents-ui typecheck clean, build OK.
- `forge lint` (14.2.0): 0 errors, 1 warning (`app.rovo`, as A13.8).
- `git diff production-2.1.0 -- src/engine src/forge/validator.ts`: empty.
- No existing test modified against the tag (`--diff-filter=M` on `test/`: empty). Edited only branch-added `toolsRead`/`toolsNoWrites` (new Browse shape, wording).

**Not run:** live Rovo/MCP, a second non-browsing account, any deploy. Other new tests mostly fail before only because the API changed.

**Commits:** adfbd39 (UI), 5c63a94 (tools, prompt, tests), report commit follows.
