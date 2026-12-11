# G2_SENDBACK: Send back counts as a failure (orchestrator brief, Wed Dec 9 2026 about 2:30 PM ET)

Worktree: Lucumax/earned-autonomy-jira-g2, branch build/g2-sendback (from 54f8e7f). One writer here: you. Never push. node_modules is a junction to the main checkout: never run npm install here.

## Walter's decision (chat, Wed Dec 9 2026 about 12:30 ET, "yes to you recommendations")
Send back and Approve with changes count as a FAILURE that resets the streak (spec 5.5 "N credits with no failure"). The preregistered replay run stays as published; this is a SEPARATELY LABELLED run beside it.

## Do
1. Spec: add a dated amendment note to docs/spec/SPEC.md (do not rewrite locked text silently): under 5.4/5.5, "Amendment Wed Dec 9 2026 (Walter, chat): Send back and Approve with changes are failures: no credit, and the streak toward N resets to zero for that cell. On a Trusted cell they act like a failed spot check (loss) only when the ticket was a spot check; otherwise no change." Keep the section 13 banned words out.
2. Engine (src/engine/**): implement exactly that, failing tests first (test/engine/sendback.test.ts). Explain/text strings: the panel says what happened in plain words (e.g. "Sent back: Kestrel's VPN streak starts again (0 of 3)."). Golden path numbers (44, 41, 41, 9, 10, 11, 10 / 0,0,0,32,32,32,32) must not change unless the golden path contains a Send back; if they change, STOP and report instead of changing the seed.
3. Replay: add the rule as a labelled policy variant, not a replacement. PREREG.md gets a dated ADDENDUM section (post-hoc, written after seeing the preregistered result; state that plainly) naming the variant, the same pass line and G1/G2 measures. Run both: the preregistered policy must reproduce results.json SHA-256 ac893c6447fc5891dba316f20624fe965ae463f66e5721334b13176fa620725a byte for byte (if not, stop and report); write the variant's outputs to replay/out/variant_sendback/. Build/run command: node node_modules/rolldown/bin/cli.mjs replay/run.ts -f esm --platform node -o replay/out/.build/run.mjs && node replay/out/.build/run.mjs (add a flag or second entry for the variant).
4. BENCHMARK.md: add a section "Post-hoc variant: Send back resets the streak (not preregistered)" with the G1, G2 and matched-budget table, and one honest sentence on what changed. Never call it preregistered.
5. Whole-repo `npx vitest run`, `npm run typecheck`. Commit as `engine: Send back resets the streak (Walter, Dec 9)` and `replay: post-hoc Send back variant` with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
Do not touch src/forge/**, static/**, kestrel/** (another worker is in the main checkout). Reply in 150 to 250 words with G2 before/after per p_detect.
