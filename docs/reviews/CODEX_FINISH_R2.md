### Round 1 status

1. **FIXED** `src/forge/workflow.ts:296` and `src/forge/jira.ts:257`. Reads the live `projects.values` shape, follows pagination, and requires HELP to be the sole project.
2. **PARTLY FIXED** `src/forge/workflow.ts:252`. Resolves all three work types and refuses split workflows, but selects by name from the cached desk. Verify the desk belongs to HELP and resolve the configured request-type IDs.
3. **FIXED** `src/forge/workflow.ts:100,123`. Rejects a miscategorized review status and an initial transition into Done.
4. **PARTLY FIXED** `src/forge/workflow.ts:163`. Copies rules, but preserves screen and condition IDs and accepts rules whose behavior may change on the new transition.
5. **PARTLY FIXED** `src/forge/workflow.ts:315,341`. Binds the token to the admin, project key, workflow version and payload. Concurrent confirmation remains possible.
6. **FIXED** `src/forge/jira.ts:324`. A validation response must contain an explicit `errors` array.
7. **PARTLY FIXED** `src/forge/seed.ts:234`. Discovery requires confirmation, but any app already rostered as Kestrel is reused. Verify the installed account ID before seeding.
8. **PARTLY FIXED** `src/engine/state.ts:165` and `src/forge/resolvers.ts:258`. The fold blocks repair credit, but resubmission changes the actions without changing the cycle.
9. **FIXED** `static/agents-ui/src/payload.ts:230`. Uses the recorded reopen author and falls back to “after the reopen.”
10. **PARTLY FIXED** `test/forge/loop1Screens.test.ts:114`. Tests the section model. The rendered panel remains untested.

### Findings

1. **BLOCKER** `src/forge/workflow.ts:143–169`. The copied Close shares the live screen rule’s UUID and any nested condition IDs. App rules can also retain `parameters.id` or configuration tied to the old transition. With one source, the equality check passes even for a condition that checks for In Progress. Jira could reject the copy at update after a clean validation, or publish a Close with different behavior. Extend the existing transition with another source where supported, or allowlist portable rules, regenerate instance IDs, and verify the published workflow before marking it ready. [Jira OpenAPI](https://dac-static.atlassian.com/cloud/jira/platform/swagger-v3.v3.json)
2. **BLOCKER** `src/forge/workflow.ts:76,181`. A matching Forge gate with `disabled: "true"` counts as installed. Setup can leave a Done path unguarded. Require an enabled gate and refuse or repair disabled instances. [Jira workflow rules](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-workflows/)
3. **MAJOR** `src/forge/workflow.ts:315–342`. Two confirmations can read the same pending token and both POST. An older confirmation can also delete a newer preview. Atomically claim each token, bind to the immutable project ID, and recheck expiry and sharing immediately before the write.
4. **MAJOR** `src/forge/resolvers.ts:248–265,331`. An unlisted caller or requester is refused, but the action trusts the stored cycle. If Jira has since closed and reopened the ticket after a human close, a reviewer can close that new cycle while events lag. Verify the live status and latest close/reopen pair before transitioning.
5. **MAJOR** `src/forge/resolvers.ts:258` and `src/engine/credit.ts:13`. After Kestrel resubmits a repair, Approve returns success while the fold awards zero credit. Conversely, a staff reopen configured to count as a failure can earn credit on the repair close. Apply the same cycle policy across waiting stages and honor `staffReopenCounts`.
6. **MINOR** `src/forge/workflow.ts:318,331`. Expiry uses the invocation start time. Abandoned previews persist at one record per admin. Check the current clock at consumption and give pending records a storage TTL.

### Test gaps

1. **MAJOR** `test/forge/prepareDemo.test.ts:335,388` and `test/forge/loop3Panel.test.ts:38`. The copy uses a synthetic screen and permissive update stub, replay runs sequentially, and the transition fake ignores live status. Add a live-shaped rule fixture with update-only rejection, concurrent confirmation, and stale-cycle and unlisted-reviewer cases.
2. **MINOR** `test/forge/loop1Screens.test.ts:127`. Serializing the model cannot catch duplicate rendered text or an initially open diagnostics panel. Render the component with Forge UI Kit stubs.

Read-only review. No tests or Jira writes run.