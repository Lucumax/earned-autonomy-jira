# Closing fixes after docs/reviews/CODEX_LIVEFIX_R4.md

All small. Failing test first. No new machinery. Same constraints as LIVEFIX_R1.md.
1. BLOCKER item 6: an unfinished Reset keeps Reset enabled (`resetTally` counts in `demoHasData`). Test the whole sequence: partial load, Reset deletes the last ticket and pauses, Load refuses, Reset finishes, Load works.
2. Item 2: write controls and the time zone save only for committed members.
3. Item 4: the first unclear create names the title at once; Reset deletes only by recorded ID.
4. Item 5: check the lease at each POST, retries included.
5. Items 9 and 10: an unverified first loss point says "Now"; the closing line uses the actual close and its linked approval, not a later Done to Done move.
6. New defect: never tell a person to delete by title. Ask them to open the match and check that it is a SAMPLE ticket made by this app.
7. Item 12: HELP-108's log is now in docs/evidence/live-2026-12-10/gate-decisions-matrix.txt; link it from PROBES row 10.
Report in under 120 words.
