# D0 spot-flag report (2026-12-11)

**Defect: real.** SPEC 5.7 says the spot-check label shows only once the agent submits.

**What leaked.** `buildPanelPayload` (static/agents-ui/src/payload.ts, binding view, formerly lines 550-551) always copied `ticket.spotCheck` and `ticket.spotCheckLabel` into `PanelPayload.binding`. `getPanel` (src/forge/resolvers.ts:144) sends that payload to every viewer, and `PanelHistory` (static/agents-ui/src/components/PanelView.tsx:228) rendered "Spot check: Chosen [DEMO FIXTURE]". The header label was already gated (`label = null` while IN_PROGRESS and unsubmitted, payload.ts:~505), but the flag was in the JSON and on screen regardless.

**When.** Whenever the ticket was IN_PROGRESS and not submitted: from binding until the agent moves it to review, and again after a Send back. Every viewer: the agent, requester, reviewers, anyone who can open the issue.

**Not leaking.** The roster queue lists only waiting tickets (READY_FOR_REVIEW or REOPENED, reconcile.ts:55). `cellLine` holds the general rule, identical on every ticket. REOPENED tickets already show "Needs review", and the agent saw the flag in the earlier cycle.

**Fix.** payload.ts: `hideSpot = stage === 'IN_PROGRESS' && !submitted` (the same gate as the label) sets `binding.spotCheck=false`, `spotCheckLabel=null`. The flag is no longer sent. No change to src/engine, validator.ts or existing tests.

**Files.** static/agents-ui/src/payload.ts; new test/forge/spotFlagUnsubmitted.test.ts (4 tests; the leak test fails before the fix and passes after).

**Results.** Root `npm test`: 733 tests in 42 files before; 737 in 43 after. Root and agents-ui typecheck clean; agents-ui build OK.

**Not run.** Live Forge, browser or screenshots; agents-ui `shots`/`busy` scripts.
