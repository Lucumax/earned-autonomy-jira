# UI report (brief C1): Custom UI roster and issue panel, local preview

Branch `build/overnight-2026-12-09`, local only. Spec sections 1, 2, 5.2, 6, 7, 8, 14, 15; TASK_RECORD "Build-time edit" (roster and panel are Forge Custom UI).

## Verified (run, not assumed)
- `npm run build` in `static/agents-ui`: passes (Vite 8, React 18, TypeScript 7, base `./`, output `static/agents-ui/build/`, not committed).
- `npx tsc --noEmit` in `static/agents-ui`: passes, no output.
- `npm run dev` serves `http://127.0.0.1:8790/` (HTTP 200); in that dev page: default roster showed Needs you 9, step 2 gave 41, the Grant button moved it to step 3 (Trusted), HELP-41 panel opened; zero console errors or warnings. Server stopped afterwards (no listener on 8787 to 8799).
- `node scripts/shots.mjs` (Playwright, serves the build on 8790): 40 PNGs saved, `zero console errors`.
- Text contrast (WCAG ratio script over the token pairs actually used, light and dark): every text pair is at least 4.7:1 (lowest: subtle text on the sunken surface, 4.74 light).
- Not run: anything inside Forge (`forge` commands, `@forge/bridge` against a real host, `view.theme.enable()` against real tokens), screen-reader testing, real-device 390 px, Jira's own token values. The Forge path (`ForgeDataSource`) is written but untested against a backend.

## Files
`static/agents-ui/`: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`,
`src/contract.ts` (resolver payload types), `src/payload.ts` (pure payload builders over engine state), `src/dataSource.ts` (`ForgeDataSource`, `PreviewDataSource`), `src/preview/session.ts` (preview-only engine re-run that also yields full `State`), `src/preview/PreviewBar.tsx`, `src/App.tsx` (routing, theme, ready flag), `src/main.tsx`, `src/format.ts`, `src/hooks.ts`, `src/theme.css`, `src/components/` (`RosterView`, `PanelView`, `NeedsChart`, `CellTimeline`, `Ladder`, `birds`, `icons`, `Chips`, `PreviewFrame`), `scripts/shots.mjs`.
Also `docs/reports/UI_REPORT.md` and `docs/shots/*.png`.

## Resolver payload contract (for the backend worker)
Types are in `static/agents-ui/src/contract.ts`; engine types are imported by relative path from `../../../src/engine`, not copied. Every payload carries `schema: 'ea.ui.v1'`; the UI rejects anything else.
- `invoke('getRoster')` returns `RosterPayload`: `viewer`, `preset`, `agents`, `ticketTypes`, `counters`, `series` (Needs-you points), `cells` (engine `RosterRow` plus loss, granter, sample flag), `queue` (engine `QueueRow` plus names and a fixed-template reason), `proposals` (with the `ledgerVersion` to pass back), `lines`, and the raw engine `Snapshot`.
- `invoke('getPanel', { issueKey })` returns `PanelPayload`: `label`, `stage`, `binding`, `loss` banner, `lastDecision` (the engine `DecisionRecord`, so the refusal text is repeated), `timeline` (cell story from engine signals, grants and evidence), `actions` (Approve, Approve with changes, Send back, "Count this as an approval?"), `known:false` for keys with no record.
- `invoke('panelAction', req)` takes `{action:'approve'|'approveWithChanges'|'sendBack'|'countAsApproval', issueKey}` or `{action:'grant', agentId, ticketTypeId, ledgerVersion}` and returns `{ok, message}`. The backend must take the reviewer and granter from Forge context `accountId`, never from the request (spec 5.4).
- The backend should build both payloads with `buildRosterPayload` and `buildPanelPayload` from `static/agents-ui/src/payload.ts`: they take only an engine `State`, a `Snapshot` and the decision log, so the preview and the real resolvers return identical shapes. `payload.ts` imports only the engine and `contract.ts`.

## Screenshots (`docs/shots/`, name = view_step_width_theme)
64 PNGs, shot by `node scripts/shots.mjs` (zero console errors). Roster and HELP-41 at steps 1, 4, 5 at 1440, 1280, 390 and 320 px; roster steps 2 and J4, HELP-41 payoff and HELP-43 step 6 at 1440 and 390 px; each in light and dark.

## Comparison with the references
- `c1_roster_hero.png` (roster): Ours is better on data honesty and detail: every number, the whole chart (44, 41, 9, 10 with captions "3 Approves", "32 Trusted closes", "HELP-41 reopened"), tile status, ladder fill, the queue and the proposal come from engine state, and the tiles name why a cell lost trust. Ours adds the queue, the proposal card with Grant, SAMPLE/SIMULATED/DEMO FIXTURE labels and a dark theme. Weaker: the reference's bird art is more painterly (ours is flat low-poly, by design); the reference shows Hold cells and a left nav, ours shows no Hold because the engine produces none in this run, and the nav belongs to Jira; the hero number is a little smaller than the reference's.
- `c2_moment_of_loss.png` (panel): Ours has the same beats (loss banner, refusal text, step timeline 1, 2, 3, "Granted by Maya", "32 closes", "HELP-41 reopened", drop to Needs review) drawn from engine signals, plus binding, buttons and the 5.4 "Count this as an approval?" prompt. Weaker: the reference's floating "Can't move HELP-43 to Done" dialog is a card in the panel for HELP-43 (not an overlay), and its glass background and photographic gradient are deliberately not used (no gradients on data, Forge CSP).
- `c3_title_card.png`: out of scope (video card, not UI). The product mark here is an original three-bar ladder.
- `screen1_roster.png` / `screen2_loss.png` (earlier wireframes): ours replaces the table with tiles and a chart, keeps their label key and wording, and adds the area chart they lacked. Their "Needs you: 10 after reopen" and 44, 41, 9, 10 strip are the chart's captions here.

## Interpretations
- Closure cycle is shown as engine `cycle + 1` (the engine starts at 0), so HELP-41 reads "2, after 1 reopen" like the reference.
- The tile ladder is `round(streak / N * 5)` bars filled (Trusted fills all five), so "2 of 3" fills 3 of 5.
- "Spot check about 1 in 5" on Trusted tiles comes from the Standard rule (first byte below 51 of 256); the Demo spot checks appear in the queue marked DEMO FIXTURE.
- The panel's "Last decision" is the last logged close decision for that ticket; the engine log carries no time, so none is shown. At HELP-41 step 5 it still reads "Trusted close" (that was its last decision before the reopen).
- In the preview the Approve buttons answer "use the step bar" (the three Approves are golden-path step 2); Grant works at step 2 and moves to step 3.
- The issue page around the panel in the preview (title, Leo's two composed lines, details) is a labelled stand-in, not part of the Forge build. Leo's lines are the spec's composed lines and carry SAMPLE.

## Known gaps
- `ForgeDataSource` and the Forge theme path are untested without a backend; `data-hook-ready` is set on `#ea-root`.
- The preview's `session.ts` repeats the golden path's step sequence using engine exports (the engine's `Session` class is not exported) and throws if its counters or ledger version ever differ from `goldenPath.run()`; a change to the engine's steps needs the same change there.
- Queue is grouped by type, label and reason; no per-ticket expand, no Pause/Hold actions, no admin page (other worker).

## Round 2: gap hunt 1 and 5 fixes (docs/gap_hunt/GAP_1_5.md)
Verified: `npx tsc --noEmit` and `npm run build` pass; all 64 screenshots re-shot, zero console errors. Not run: Forge host, screen reader, a second reviewer pass.

Part 5 (first screen)
- P0 refusal headline: the panel now says "Kestrel's close was refused" with "A listed reviewer can close HELP-41." directly under it. Jira's "Can't move ... to Done" wording moved into the small print, so it no longer reads as the team being blocked.
- Opening state: the preview opens at step 1. The hero is "44 tickets awaiting review", the strip reads "Engine-run demo · Sample tickets" (it replaces the per-number SAMPLE chip), the one-point plot collapsed to "44 tickets awaiting review at the start." and one primary button "See the approvals" jumps to step 2. At 600 px and below the step buttons, view and theme controls sit behind "Preview controls" (44 px targets, step picker).
- Lede is now "Review agent work before it closes. Grant agents close authority by ticket type."
- HELP-41 panel: the refusal, the Approve buttons and "Count this as an approval?" come first, above metadata and history, at every width.

Part 1 table
1. The earlier allowed close is now "Before the reopen", neutral dashed styling, kept text "Trusted close", with "This is past. The ticket is open again."
2. Verdict order is loss banner, current decision, reviewer buttons, then (historical decision), then binding and history.
3. The last chart point and caption turn amber for a loss or a declared version ("HELP-41 reopened", "New version declared"); the last caption is always shown, even at 320 px.
4. Desktop plot is about 220 px; next to the count it reads "41 → 9 · 32 Trusted closes" (previous value, now value, caption), 44 stays on the chart.
5. At 600 px and below the proposal and Grant button sit between the counters and the chart.
6. HELP-41 payoff: the label is captioned "Kestrel · VPN", "Closed by Maya after review." sits with Leo's reply, "Count it" is secondary.
7. Issue context and verdict sit side by side; binding, trust history and the decision log span both columns below.
8. At 800 px and below each agent is one card with three flat, labelled status rows.
9. 44 px preview targets on phone, step picker, chart captions 13 px (14 px on phone).

Orchestrator items
- (a) The ladder draws N bars for the active preset: 3 for the Demo ladder; Standard draws 10 thin bars (not rendered in a shot, the engine run is Demo only). Trusted fills every bar.
- (b) Kestrel Hardware "2 of 3 held up" at step 4 is SAMPLE history in the engine, not live work: seed rows HELP-59 and HELP-60 (`src/engine/demo/seed.ts`, lines 150 to 153, source SEED, backdated to 3 Dec). The count now carries a SAMPLE chip inline. No engine finding.
- (c) Every decision shown in the panel carries its time and step ("Mon 9:00 UTC · step 4"): the last-decision card plus a decision log when there are two or more. In the preview the log carries `at` and `step`. The Forge backend stores only the last decision with an `at`, so there it shows the time and no step.

Contract changes (additive): `PanelPayload.lastDecision` is a `DecisionLogEntry` (adds `closerName`, `at`, `step`); new `decisionHistorical` and `decisionHistory`; `SeriesPoint.tone`. `buildPanelPayload` accepts the same `DecisionRecord & {at}` array the backend already passes. The engine's `newLedger` now requires `presetName`; no other worker had changed `static/agents-ui/src/preview/session.ts`, so I made that one-line change myself (`newLedger(seedHistoryEvents(), 'Demo')`). The preview was re-shot against the engine as it stood in the working tree (uncommitted engine edits by another worker), with the numbers unchanged: 44, 41, 41, 9, 10, 11 and 32.

Comparison again (c1_roster_hero, c2_moment_of_loss)
- c1: with the hero's own "44 → 9" line, 220 px plot, amber last point and N-bar ladders ours now matches the reference's immediate read and keeps data it lacks (queue, proposal, SAMPLE labels, amber loss detail). Still weaker: no Hold cells (the engine run has none), flat low-poly birds instead of painted ones, hero number a little smaller.
- c2: cause, consequence and the reviewer's action now sit together in the first screen (Leo's reply, "Kestrel lost Trusted for VPN", Approve), and the step line carries the same 1, 2, 3, "Granted by Maya", "32 closes", "HELP-41 reopened" beats. Still weaker: the refusal is a card, not the floating Jira dialog, and there is no glass background.

## Round 3: painted agent avatars

- The polygon SVG birds are replaced by the painted masters in `design/art/masters/{kestrel,heron,wren}.png`, shown as `<img>` with `srcset` (192 and 384 px WebP, quality 82), width and height set, alt text "Kestrel", "Heron", "Wren", `decoding="async"`. Files live in `static/agents-ui/src/assets/birds/` (86 KB in total in the build, 49 KB with the 192 px set only) and are imported through Vite, so they are local hashed assets and satisfy the Forge Custom UI CSP. No remote image is loaded.
- Dark mode: the cream square is knocked out to transparency (flood fill from the border with a tight tolerance so the heron's white neck is kept, 2 px alpha erosion and a soft edge, colours un-matted from cream). Checked at 2x on dark and white backdrops; edges are clean. A few small cream pockets remain between the heron's crest plumes, not visible at 92 px. Script: scratchpad `make_birds.py` (not committed; inputs are the masters).
- SCRIPTED ACTOR and SAMPLE chips are unchanged. CSS selector `.agent svg.bird` became `.agent img.bird` (92 px, 68 px at 800 px and below).
- Checked: `npx tsc --noEmit` and `npm run build` pass; shots re-taken with zero console errors: `roster_step4_1440_{light,dark}.png`, `roster_step4_390_{light,dark}.png`, `panel_help-41_step5_1440_light.png` (no bird in the panel, unchanged). Not re-shot: the other steps and the 1280 and 320 sizes.
