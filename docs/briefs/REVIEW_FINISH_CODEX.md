# Code review: Dec 10 evening changes (Codex, read-only)

You review code written by another model family. Do not edit files or run anything that writes. Repo: Earned Autonomy for Jira (Atlassian Forge, Codegeist). Range: `git diff 8145dbd..a1818c7 -- src static kestrel test` (commits efab574, 5253438, a1818c7; docs commits in between are not in scope).

What changed: the Kestrel panel shows the gate's result first and hides diagnostics behind a button; the Agents page hero, step chart, plain loss line and linked queue keys; the issue panel's failed-fix verdict (`fixFailed`); and, most consequential, `src/forge/workflow.ts` + `src/forge/admin.ts` ops `prepareWorkflow` and `makeMeReviewer` + `src/forge/seed.ts` `findKestrel`. The workflow op WRITES a judge's Jira workflow through `/rest/api/3/workflows/update` as the app. The request shapes were taken from a hand run on a fresh site on Dec 10 (POST /rest/api/3/workflows, then /workflows/update/validation returning `{"errors":[]}`, then /workflows/update returning 200, version 1; validator stored as `forge:expression-validator` with parameters `{key: "ari:cloud:ecosystem::extension/<appId>/<envId>/static/close-gate", config: "", id: <uuid>}`).

Look for, in this order:
1. Anything in the workflow op that could damage a site: touching another project's workflow, dropping existing transitions, validators, screens, properties or statuses from the payload, non-idempotence, applying without the admin's confirm, applying after validation errors, wrong app/environment in the validator key, a gate left off any transition into a Done-category status (that would be a bypass of the product's core promise).
2. Authorization: can a non-admin call `prepareWorkflow` or `makeMeReviewer`? Can `findKestrel` add the wrong account (a person, or a lookalike app) to the roster as the scripted agent?
3. Correctness of `fixFailed` (no approval credit offered where the agent's fix failed; row 14 behaviour kept), the chart steps, and the Kestrel result ordering.
4. Tests that pass without proving the behaviour.

Output: a numbered list, most severe first, each with file:line, the concrete failure scenario, and a fix. Mark each BLOCKER (must fix before deploy), MAJOR, or MINOR. Say plainly if you find no blocker. Under 700 words.
