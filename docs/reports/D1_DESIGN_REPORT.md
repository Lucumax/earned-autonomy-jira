# D1 design pass report

Branch `bonus/design` (cut from 50fa87b, not the newer tip adfbd39 of `bonus/2026-12-11`). Shots: `docs/shots/bonus-design/before|after/`. Codex R1: `docs/reviews/DESIGN_R1_CODEX.md` (gpt-6.2-sol). No R2 (no must-fix left that needed confirming).

Most Dec 10 first-run friction was already fixed in code: the Kestrel finder (asks, then adds on a click), "Prepare the demo workflow", and the quick start. Not re-tested live.

## Five fixes
1. **Quick start action inside the active step** (`src/admin/index.tsx`). Load demo data, Prepare the demo workflow and Make me the reviewer and granter now sit in the NEXT step, and only that button is primary (before, the first primary button did step 4). Before/after: `admin_first_run_outline.txt`. The admin UI Kit page cannot be screenshotted, so these are render outlines.
2. **Setup check says what to do first** (`src/admin/setupHint.ts`, new): a NEXT line, "N of M checks pass", and the three path results listed once, not twice.
3. **Kestrel prerequisite stated in step 1** (same file).
4. **Phone hero caveat** "Includes any ticket reopened since." now shown (`theme.css`): `roster_step5_390_*`.
5. **Phone chart caption clipped** below the card (`NeedsChart.tsx`), and wrapped ticket keys with small tap targets in the queue (`theme.css`): `roster_step5_390_*`, `roster_step1_390_*`.

## Codex ranked, not fixed
- Collapse the verification details and show the loader's requester field inline: larger change, past the line budget.
- HELP-43 phone panel: move Jira-dialog text below the buttons. It would change the layout the video shows.
- Agents matrix cell styling (P2): taste, and the video shows it.

## Verification (run)
- `npm test`: 779 pass, 1 fail, of 780 (775 baseline + 5 new in `test/forge/adminFirstRun.test.ts`). The failure is `toolsScope.test.ts` "files outside the core that changed since 2.1.0": its allowlist does not include `src/admin/index.tsx`, `static/agents-ui/src/theme.css` or `NeedsChart.tsx`. I may not edit existing tests; the merger must amend it.
- Root and agents-ui typecheck clean. agents-ui build ok. Screenshot harness: zero console errors.
- `busy-check.mjs` fails identically on the untouched code (it looks for a "Grant Trusted for" button that no longer exists).

## Forbidden files
`git diff --stat HEAD` for `src/engine`, `src/forge`, `manifest.yml` and `test/` shows no changes. The only test change is the new file.

## Not run
Live Jira, a real UI Kit render, Codex R2, the 320/860/1000 widths.
