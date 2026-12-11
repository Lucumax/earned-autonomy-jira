# Code review round 3 (narrow): fixes for CODEX_FINISH_R2 (Codex, read-only)

You review code written by another model family. Do not edit files or run anything that writes. Your round 2 review: `docs/reviews/CODEX_FINISH_R2.md`. Range: `git diff 55812b0..0b13361 -- src static kestrel test package.json` (11e6b0d workflow setup, 41b3e5a panel and credit, 0b13361 orchestrator touch-ups).

This is the last code round before a DEVELOPMENT deploy to the team's own test site (not production). Scope is narrow: are your R2 BLOCKERS 1 and 2 and MAJORS 3, 4, 5 fixed, and did the fixes add a new blocker?

Live facts (fresh site one-atlas-ezxx, Dec 10 2026), for checking assumptions:
- Validation-only call (nothing written): adding a second link `{fromStatusReference:"10034", fromPort:3, toPort:1}` to the existing Resolved move (links were `[{fromStatusReference:"3", fromPort:3, toPort:1}]`) returned `{"errors":[]}`.
- projectUsages shape: `{workflowId, projects:{nextPageToken, values:[{id}]}}`.
- The gate validator as stored: `{ruleKey:"forge:expression-validator", parameters:{key, config:"", id}, id}` (no `disabled` key seen; the `disabled` shape is from the OpenAPI, unproven live).

Output: for each of R2 items 1 to 5: FIXED / PARTLY / NOT FIXED with file:line. Then any NEW blocker only (skip minor style). Under 400 words. Say plainly "no blocker" if none.
