# Continuation: Earned Autonomy for Jira (Codegeist), from Thu Dec 10 2026, about 4:05 PM ET

Paste this into a fresh Claude Code session started in `Lucumax/earned-autonomy-jira`. This track only: the QNX entry has its own session and repo; do not touch it.

## Read first
1. Workspace rules: the workspace `CLAUDE.md` (approvals, review, evidence).
2. `docs/TASK_RECORD.md`, last two sections; `docs/reviews/NORTHSTAR_CODEX.md`; `docs/PROBES.md`; `docs/submission/VIDEO_SCRIPT.md` and `DEVPOST_TEXT.md` (drafts).
3. Hackathon OS: VSH `build/hackathon_os/README.md` on branch `os/learnings-astra-2026-12-01` (worktree `.worktrees/vsh-os-learnings-2026-12-01`), rules up to H99. Apply H92 (north-star review at each gate), the UX gates of `feedback-hackathon-os-gates-on-every-ux-milestone`, H96 and H98.

## Where it stands
- Due **Tue Dec 22 2026, 3 PM ET**. Branch `build/overnight-2026-12-09`, local only, no remote, nothing pushed.
- walter-dev (development): Earned Autonomy 2.19.0, Kestrel 2.10.0; 60 fresh SAMPLE tickets loaded, nothing done on them yet (no approvals, no grant).
- Production: both apps deployed as 2.0.0 on Dec 10, not installed anywhere, no sharing link.
- Tests: 638 of 638, typecheck clean (Dec 10 08:11 ET).
- Live matrix: 12 of 24 rows plus "second tab refused"; 1 of 10 timed reopens.

## Next, in order (from the north-star review; check it yourself before acting)
1. Read the new ticket keys; rewrite the video script in story order: refused, three approvals, grant, Kestrel closes, Leo reopens, refused naming his ticket, Maya fixes it. Fix overclaims (README, script, text): "once Jira processes the reopen", spot checks fixed for the demo, drop "People are never blocked", headline number not "reviews you no longer do".
2. Fix the two screens in the video: the refusal message first and plain (no account IDs), and the queue chart showing the drop and the reopen step. Run the UX gates, then a Codex review with screenshots.
3. Full rehearsal on the fresh data; check chart from a fresh load, Grant timing and busy label.
4. Fresh-install test from production: create the sharing link(s), install on an empty site, run the sequence. **Ask Walter first**: creating and using sharing links, and any new site, need his yes in this session.
5. The other 12 matrix rows and 9 timed reopens; new screenshots; final script and text; video.

## Approvals
None carry over to the new session. Ask Walter again for each: Reset demo (it deletes SAMPLE tickets), deploys (development or production), sharing links, any push, publishing, the Devpost submission, any message. Earlier yeses (recorded in the task record) do not carry into the new session.

## Guardrails
Forge CLI stays 14.2.0. Deploy: `npm run build` in `static/agents-ui`, then `forge deploy -e development --non-interactive` in the root and in `kestrel/`. Sonnet writes, Codex reviews (`codex exec -s read-only ... -o docs/reviews/X.md - < brief`, logs ignored), Claude orchestrates and verifies. Commits end with the Co-Authored-By line. Walter's one account plays reviewer, granter and requester; Kestrel is a script, not an AI. Chrome: long waits inside one browser batch drop the connection; wait outside the browser.
