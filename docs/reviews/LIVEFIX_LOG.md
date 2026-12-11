# Live fix round 1 after CODEX_LIVEFIX_R1 (brief docs/briefs/LIVEFIX_R1.md), Thu Dec 10 2026

Tests are in `test/forge/liveFixR1.test.ts` (plus the helper changes in `test/forge/helpers.ts` and the fake in `test/forge/kestrel.test.ts`). Nothing was run against Jira or Forge; no forge command, no push, no network. Each item was reproduced by a test that failed on the code before its fix (items 1 and 3d are controls that pass either way, as the brief says for item 1).

| # | Decision | What changed | Tests |
|---|---|---|---|
| 1 | Rejected, pinned | Nothing in the engine or validator. Two tests pin EA-03: a never-seen account in a lookup outage with healthy storage passes with row 3 and `LOOKUP_FAILED_PASSED` and caches nothing; a roster agent in the same outage is refused. | `1a`, `1b` |
| 2 | Fix | A page load never writes the settings for the time zone: the zone has its own storage key (`tz`), read into the settings by `Store.getConfig` and published through the existing gate projection. `Store.saveConfig` now writes only the top-level settings the caller changed onto the settings as stored now. Admin actions read the settings again after their Jira permission check. Release, the Agents page viewer name and the Jira event handler save only what they learned. Settings saved in today's shape (zone inside `cfg`) read as before; no migration. | `2a` to `2f` |
| 3 | Fix | Kestrel reads the ticket itself right before the assign (unassigned or its own, and still `EA-SAMPLE`), assigns, reads the history, and if a person was assigned in between hands the ticket back, leaves it and says so. The one-request window is in a code comment and in the README limits. | `3a` to `3e` |
| 4 | Fix | The immutable issue ID is recorded at creation (`seedIds`). Reset reads each ticket again (by ID; for tickets loaded before IDs were recorded, by the ID their key resolves to), requires the SAMPLE label, the sample project, the app's own title and the recorded ID, deletes by ID, and lists anything else as left alone. The remaining window is documented. | `4a` to `4c` |
| 5 | Fix | Creation is recorded as pending before the call; a creation with no answer is recovered by its exact title (`SAMPLE: <Type> request <n>`) through search and then read back; while Jira's search has not caught up the loader waits up to 90 s rather than make a duplicate. Labels are applied separately, checked, retried, and Load does not go on while any request is unlabelled. One Load or Reset at a time through a 30 s lease. | `5a` to `5d` |
| 6 | Fix | A failed read or delete keeps the request on the list; Reset says how many are left and does nothing else until they are gone; Reset is open whenever anything was loaded (including a partial load or a pending creation). | `6a` to `6c` |
| 7 | Fix | Load keeps its phase (`seedPhase`) and never replays earlier steps; every call tries at least one new unit; the closing step remembers which history tickets it tried (`seedCloseTried`). Reset removes the demo records a slice at a time within the budget. Kestrel's calls are told which tickets earlier calls tried and carry on after them; a call with zero closes does not end the chain, a call that tried nothing new does, and there is a call limit. | `7a` to `7g` |
| 8 | Fix | A drop from Trusted is named from the losses recorded in that interval: only a reopen is a reopen; expiry, new version, failed spot check and resolution change have their own labels; with no loss recorded it reads "Trust ended". The point added from the present state is named "now" and captioned "Now". | `8a` to `8d`, `chart.test.ts` updated |
| 9 | Fix | Times outside Date's range never reach Intl: loss texts and the panel line print without a time. | `9a` to `9c` |


# Live fix round 2 after CODEX_LIVEFIX_R2 (brief docs/briefs/LIVEFIX_R2.md), Thu Dec 10 2026

Tests are in `test/forge/liveFixR2.test.ts` (plus `chart.test.ts`, `liveFixR1.test.ts`, `helpers.ts` and `test/engine/trust.test.ts` updated where behaviour or text changed). Nothing was run against Jira or Forge; no forge command, no push, no network. Items marked "control" pass on the old code too (they pin a property the new design must keep).

| # | What changed | Tests |
|---|---|---|
| A | The key-diff merge, `reloadConfig` and `saveTimeZone` are gone. `Store.updateConfig(op)` reads the settings fresh, applies one operation, and writes with the ledger head's conditional write (the only conditional write storage offers here; the self-test proved it live). A change to anything the gate is built from goes through `mutate`, so settings and the rebuilt gate land in one commit; other changes (demo progress, a viewer's name) write the settings alone and still advance the revision, so a gate built before them is refused and rebuilt. Up to 5 tries, then "Someone else changed this at the same time. Try again." Every admin op, the seed code, the Jira event handler and the viewer name use it. A page load changes no permission: the first admin is set only while the list is still empty, and the zone and a name go through the helper. `cfg` is a plain key and cannot take its own condition, so the head is the revision. `saveConfig` remains, for setting up a store only. A `tz` key from 2.16.0 still reads and is deleted by the next change. | `A1` (control), `A2` to `A6` |
| B | The demo lease is taken, taken over and released with the same conditional write (`Store.casWrite`) and an owner token; a release removes only its own lease. No Jira write is started with under 8 s of lease left (even the first of a call). | `B1`, `B2` (controls), `B3` |
| C | `findByMarker` adopts a request only if exactly one matches: exact title, sample project, created by the app's account, created after the attempt began (30 s clock allowance), not already in the record. Several matches: none adopted, named. Reset deletes only with a resolved ID, the expected title, the SAMPLE label and the app's record; one it cannot decide on (no title, or a label it never saw land) stays on the list and is named; one that positively is not ours is left alone. `IssueFacts` gained `creatorId` and `createdAt`. | `C1` to `C4` (`C2` control) |
| D | Kestrel sends no assign call, no history read and no hand-back for a ticket that is already its own. Otherwise it hands back only when the history entry that moved the ticket from a person to Kestrel was made by Kestrel just now, and a fresh read still shows Kestrel holds it. The adapter returns the entry's author (`by`). | `D1` to `D3` |
| E | Reset keeps a step (`events`, `bypass`, `rebuild`) in the tally; the evidence-log cleanup and the final rebuild are inside the time budget and resume. An older record with no phase is believed to be projected only if SEED events exist in the log; otherwise Load runs the history step. | `E1`, `E2` |
| F | The chart folds a live end point into its run when the counters explain it ("44, 41 (3 Approves)"); "Now" stays for a difference nothing explains, and for a drop from Trusted that only an expiry explains. The chart starts when demo loading ended (`demoReadyAt`, set when Load finishes; a record without it starts at `demoLoadedAt`). Losses are matched to the charted agent and ticket type; the earlier-ticket fallback is removed. Golden path pinned: 44, 41, 9, 10, 11. The headline under the big number is built from the same last two points, so it follows. | `F1` to `F4`, `chart.test.ts` |
| G1 | Each manifest has its own `icon`: `resource:agents-ui;icon.svg` (the header mark, from `static/agents-ui/public`) and `resource:kestrel-assets;icon.svg` (new `kestrel/static`, new resource `kestrel-assets`). Not linted: the `resource:` form is from memory of the Forge docs. | `G1` |
| G2 | `refusalLines` leaves out a refusal the message already carries. | `G2` |
| G3 | "N reviews is a small sample, so spot checks continue" (card and grant record; SPEC.md amended). | `G3`, `trust.test.ts` |
| G4 | The Grant button (and the panel's Approve, Approve with changes, Send back, Count it) shows a busy label at once, is disabled and has `aria-busy`. Grant path, call counts for the same scenario (44 open tickets, 3 approved closes, demo history): before, 18 Jira history reads one after another, 18 single binding reads, 5 log listings, 4 install-key reads, 56 storage calls; after, histories 6 at a time (3 rounds), 1 batch binding read, 4 listings, 1 key read, 33 storage calls. Same tickets read, same checks, same conditional write. | `G4a`, `static/agents-ui/scripts/busy-check.mjs` |

Not run: the forge CLI (lint, deploy), anything against real Jira or Forge storage. The preview `?slow=` switch is only for checking the busy state locally.


# Live fix round 3 after CODEX_LIVEFIX_R3 (brief docs/briefs/LIVEFIX_R3.md), Thu Dec 10 2026

Tests are in `test/forge/liveFixR3.test.ts`. Tests of the removed recovery and hand-back code (R1 `3c`, `3e`, `5a`, `5b`; R2 `C1`, `C2`, `D2`, `D3`, `E2`) were deleted with it. Nothing was run against Jira or Forge; no forge command, no push. Controls that pass on the old code too: `3a`, `8a`, `8b`.

| # | What changed | Tests |
|---|---|---|
| 1 | `Store.mutate` reads the settings after the revision it commits under (a change in between moves the revision, the commit fails, the attempt repeats). `updateConfig` already read in that order. | `1a` |
| 2 | Every settings change checks admin membership inside its conditional write, and names the first admin there while the list is empty. `isAdmin` and the controls come from the committed list. | `2a`, `2b` |
| 3 | A Grant, after the full reconcile, reads the histories of the proposal's own tickets once more before it commits; a reopen found there moves the ledger version and the grant fails. A reopen dated before the grant that arrives after it removes trust (already true). | `3a` (control), `3b` |
| 4 | Removed: title search, adoption, the matching window, the 90 s wait, `creatorId`/`createdAt`. Load stops on an unanswered create and names the title; Reset never searches, and names unresolved titles in its final message. | `4a`, `4b` |
| 5 | One guard (`guardFor`) in front of every Jira write in Load and Reset (project, customer, create, label, transition, delete); progress saves carry the lease owner and fail (`LeaseLostError`) if it is not theirs. | `5a`, `5b` |
| 6 | Load refuses while a Reset tally exists. Chunked rebuild declined; limit in README. | `6a` |
| 7 | Declined as briefed. Phase inference and the SEED-event check removed: a record with no phase starts at the set-up. | R1 `7d` still passes |
| 8 | Removed: history read and hand-back, `assignTo`, `lastAssigneeChange`, `AssigneeChange`. Kestrel assigns only an unassigned ticket. | `8a` to `8c` |
| 9 | A stored loss-naming step needs a matching loss on the charted cell in its interval, else "Now"; the present-state point never says "Left the queue". | `9a`, `9b`, `chart.test.ts` |
| 10, 11 | "Closed by X." unless an Approve is behind the close; a refusal older than the close is shown as an earlier decision, in the past tense, without the instruction. | `10`, `11` |
| 12 | README: counts, live status, limits. | |
| 13 | Each admin result renders only in its own section. | `13` |
| 14 | Text fields are registered with `useForm` and read with `getValues` when a button is pressed. Not reproduced locally (UI Kit cannot run here): to retest live. | `14` (source check only) |
| 15 | PROBES.md rows 10 and 21 recorded; 12 of 24 live, 12 not run. | |

Grant path after round 3: storage listings of the log rise from 4 to 6 and three more histories are read in one round, for the proposal check.


# Live fix round 4 after CODEX_LIVEFIX_R4 (brief docs/briefs/LIVEFIX_R4.md), Thu Dec 10 2026

Tests are in `test/forge/liveFixR4.test.ts` and `test/forge/liveFixR4Post.test.ts`. R1 `4c` was rewritten (it pinned deleting by key). Each new test failed before its fix. Nothing was run against Jira or Forge; no forge CLI.

| # | What changed | Tests |
|---|---|---|
| 1 | `demoHasData` counts an unfinished Reset (`resetTally`), so Reset stays enabled after the last ticket is deleted and the call pauses. Whole sequence tested: partial load, Reset pauses, Load refuses, Reset finishes, Load works. | `1a` |
| 2 | The time zone is saved only for a committed admin, checked inside the write. A page opened by a non-admin shows no write controls. | `2a` (zone, server); the page check is by source (UI Kit cannot run here) |
| 3 | An unanswered create names its title at once. Reset deletes only by recorded ID; a request with none is left alone and named. | `3a`, `3b`, R1 `4c` |
| 4 | `createRequest` and `createProjectIfAbsent` call a check immediately before every POST (the retry without a description included); a low lease stops before the POST. | `4a`, `4b` (own `@forge/api` mock) |
| 5 | An unverified first loss point is "Now". The closing line uses the last close that is not a Done to Done move, and its approval. | `5a`, `5b` |
| 6 | No message tells a person to delete by title: they open the matches and check each is a SAMPLE ticket made by this app. | `6` (source) |
| 7 | PROBES row 10 links `docs/evidence/live-2026-12-10/gate-decisions-matrix.txt` (the HELP-108 refusal). The earlier 05:44Z "not yet trusted for Hardware" line is named as not the type-change result. | `7` |

Not run: the forge CLI, anything against real Jira or Forge, UI Kit rendering of the admin page.
