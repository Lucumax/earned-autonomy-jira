# F5: Prepare-workflow apply refused as "changed" (ea-clean-4817, Dec 13)

## Cause (proven live, walter-dev, Dec 13)
Read-only: POST `/rest/api/3/workflows` (the app's read) on a never-edited workflow (space Scratch F5, created for this) and on the hand-edited HELP workflow.

Every read returns a new UUID in `transitions[].transitionScreen.id` of both "Resolved" moves. These stayed the same:
- the workflow ID, `version.id` and `versionNumber`;
- validator and post-function rule IDs;
- order and leaf count.

Same after a validate call and with the editor opened or closed unsaved. At 10e15b0 the preview hashed the payload with those IDs (`workflow.ts:362`) and apply compared them (`:349`), so it never matched. Creating the status is not the cause.

## Fix
`comparedHash` (`src/forge/workflow.ts:76`) drops only `transitionScreen.id` before hashing. It is used at `:364`, `:365` and `:380`. The payload sent to Jira is unchanged, still taken from apply's own read. A changed screen (parameters), any other rule ID, the version or the content is still refused. After the Codex review (`docs/reviews/CODEX_F5.md`), the per-field fingerprint diagnostics were removed from the stored preview record and from the log. A refusal now logs only three booleans: same workflow ID, same version ID, same payload hash (`:227`). No paths, no values.

## Recovering
Pressing Prepare again already makes a fresh preview from fresh reads, under a new token and record (`:353`, `:380`). Before the fix it could never succeed, because every read differs. Expiry reads "expired" or "no matching preview", never "changed".

## Tests
`test/forge/workflowStale.test.ts`, 6 tests:
- The reproduction fails on 10e15b0 with "The workflow changed", and passes now.
- A real screen change, a new version, or a changed validator ID is refused.
- Preview-again recovers, and the stored preview holds no fingerprint.

## Not yet live-tested on the apply path
- Creating a status without `id` (`:129`).
- New transition IDs (`:151`) and ports (`:26-27`).
- The generated gate `parameters.id` (`:181`).
- Whether Jira rejects a stale version.
- An async `taskId` (fails safe).

Live run: deploy to development, then Prepare on SF5 (still unedited).
