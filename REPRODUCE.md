# Reproduce

Two routes. **Judges** install the production build from the installation links and follow the numbered steps in "For judges: start here" below; no Node and no CLI. **Developers** use sections 1 to 5: steps 1 to 4 need only Node and re-run the tests, the replay benchmark and the local preview (the replay takes minutes, see section 3); step 5 puts the apps on a Jira development site and needs an Atlassian account and the Forge CLI. Sections 1 to 5 do not deploy to production; the judge route installs the already deployed production build.

Run everything from the repository root unless a step says otherwise.

## For judges: start here

What you will do: let a scripted agent (Kestrel, not an AI) try to close sample tickets in Jira. Jira refuses it. After people approve its work and one person grants trust, it may close. After a requester reopens one of its closes, Jira refuses it again. All tickets are SAMPLE data.

**How far these steps have been checked.** They were followed twice, from install to the second refusal, each time on a brand-new free Jira Service Management site and from a second Atlassian account that had no access to our development site, installing from the two links below. Sun Dec 13, 2026 (production 2.2.0): an AI worker agent (Claude Sonnet 5.5) followed these written steps. Mon Dec 14, 2026 (production 2.3.0): the same route again, with the guided workflow step. A person other than us has not followed them, as far as our reports show. **Measured times, from the first install click to the first and to the second refusal: about 20 and about 25 minutes on Dec 13** (including about 4 minutes of by-hand workflow editing, step 9, and about 4 minutes of waiting for the sample loader), **15 min 17 s and 20 min 56 s on Dec 14** (the guided Apply worked, so no by-hand editing; 60 SAMPLE requests in about 4 minutes). Expect about 20 to 25 minutes to the second refusal (the two runs: about 25 and about 21). Dec 13, of the 14 numbered steps: 10 worked as written, 2 differed in wording (steps 1 and 2), 1 failed (step 9, the guided **Apply these changes** on 2.2.0; its by-hand route worked) and the optional step 11 was read, not run. Dec 14: the guided Apply worked on the first press; the setup check was read ("6 of 12 checks pass"), not run further; the storage self-test, path probes, "Run the check now" and a second-reviewer close were not run. Versions: Dec 13 recorded from the deploy (Earned Autonomy 2.2.0, Kestrel 2.1.0); Dec 14 read in Administration, Connected apps, app details (the install page shows none): Earned Autonomy 2.3.0, Kestrel 2.1.0. Two runs on two sites are not proof it works everywhere; where something has not been seen, it still says `UNVERIFIED:`. Reports: [docs/reports/J1_JUDGE_PATH_REPORT.md](docs/reports/J1_JUDGE_PATH_REPORT.md) (Dec 13), [docs/reports/J2_JUDGE_RERUN_REPORT.md](docs/reports/J2_JUDGE_RERUN_REPORT.md) (Dec 14). Before that, the run that went end to end on a fresh site (Dec 10, build 2.0.0, by the owner) set the workflow up by hand, see [the hand route](#fresh-site-with-the-production-build-by-hand-run-once-by-the-owner-dec-10-2026).

**Three things to know before you start.**
- **Check which Atlassian account the install page shows (the avatar at the top right), before you press anything.** If you have two accounts, the install page (developer.atlassian.com) can keep showing the other one and lists only that account's sites (this happened on the first try of the Dec 13 run; nothing was installed). Use its own "Switch account", then install.
- **Step 9: use the guided route, with the by-hand steps as the fallback.** The guided **Apply these changes** worked on the first press on production 2.3.0 (verified once, Dec 14, on one clean site). On production 2.2.0 it was refused on a standard workflow, and the by-hand steps worked (about 3 minutes).
- **Rovo questions need a site that has Rovo.** The free site showed none. Steps 1 to 14 do not use Rovo.

### What you need first (the app cannot create these)

- A Jira Cloud site with Jira Service Management, where you are a site admin (the admin page needs the Jira administrator permission). Use a test site: the app changes a workflow.
- A site with no project that has the key HELP. The loader creates "Employee Help" (key HELP, company-managed service project) itself; if HELP already exists it uses that one. `UNVERIFIED:` what happens when HELP exists and is not a company-managed service project (the code only checks that it exists).
- One account is enough. It plays the reviewer, the granter and the requester of one ticket (called Leo in the story). The other sample tickets are raised by a sample customer, "Lin (SAMPLE)", that the loader creates. Fallback if it cannot: a second real person (see step 7).
- Done by hand: three request types (step 6), because Atlassian's create call for request types is experimental and leaves them off the portal (the loader says so itself, captured in the J1 run), and, in the workflow, the two settings in step 8, which the app neither sets nor checks.

### Part A. Install

1. Install both apps on the site from the two links in [README, "Install it on a Jira site"](README.md#install-it-on-a-jira-site): Earned Autonomy and Kestrel. As of Dec 14, production is Earned Autonomy 2.3.0 and Kestrel 2.1.0 (the install page shows no version; read it in Administration, Connected apps, app details). A site created a minute ago may not be in the install dropdown yet: on Dec 14 the dropdown first listed only the other site, and the new one appeared on a retry about a minute later. On a fresh site each link completed with no space created first: "Get app", pick the site in the dialog "Install '...' by Lucumax" (it lists only sites you administer; a yellow warning says "Only install apps from developers you trust"), press **Install**, wait about 40 seconds ("Installing...") for "Installation successful". There was no separate permissions screen beyond that dialog. With two Atlassian accounts, check the avatar first (see "Three things to know" above). The "Let's start by creating your first space" welcome screen appears at the site's root URL on a brand-new site; you do not need to create a space for steps 2 and 3, because the loader makes the HELP space itself.

### Part B. Set up (admin page, automatic unless marked by hand)

2. Open the admin page: Jira settings (the gear), **Marketplace apps** (under "Jira admin settings"; not "Apps"), then **Apps** in the left menu, then **Earned Autonomy**. (Typing `/jira/settings/apps` into the address bar gives a "We can't find the page" error, so use the menu.) The heading is "Earned Autonomy: setup". Open it yourself before anyone else: the first person with the Jira administrator permission to open it becomes the app admin. Anyone else sees only "Only an app admin who also holds the Jira administrator permission can change these settings."
   You should see a "Quick start" with four steps. The one marked NEXT is highlighted: step 1, "Load demo data".
3. Press **Load demo data** (step 1). The loader first looks for Kestrel. Expected: "Found Kestrel scripted actor (...). Add it to the roster?" and a button **Add it to the roster** (it sits below the fold of the page; scroll down to find it). Press it. Expected: "Kestrel is on the roster at Needs review, as a scripted actor. Press Load demo data again."
   - If it says "Kestrel is not on the roster yet", the lines under it say why (not installed, or no app account named "Kestrel scripted actor" found, or more than one). Install Kestrel (step 1) and press again. By hand instead: in "Agents and declared versions" enter Kestrel's account ID (shown in Kestrel's panel under "Show admin diagnostics"), the name `Kestrel` and the version `Model A v3`, then **Add to roster**. The name must be Kestrel for it to be marked SCRIPTED ACTOR.
4. Press **Load demo data** again. Automatic: it lists you as reviewer for VPN, Hardware and Software and as a granter, and creates the project "Employee Help" (HELP). Expected, on a site with no request types yet: "The request types are not all there." with the line "Add these request types in Project settings, Request types, then press Load again: VPN, Hardware, Software." Quick start step 2 now reads NEXT. It took about 20 seconds. On the Dec 13 run the line under step 1 read "Project made. Tickets wait for step 2", and "Setup check" showed "6 of 12 checks pass" with "Yes: 3 agent(s) on the roster" (Kestrel plus two seeded SAMPLE agents, Heron and Wren).
   - If the project could not be created, the line says "Create a company-managed Jira Service Management project with the key HELP (name: Employee Help), then press Load again." Do that by hand.
5. Nothing to press yet. Step 4 only made the project; the tickets are loaded in step 7, and the note on what to do if the loader pauses is there, under step 7.
6. By hand: open the Employee Help (HELP) space, then **Space settings**, **Request management**, **Request types** (or go to `/jira/servicedesk/projects/HELP/settings/request-types` on your site). A new space already has "Ask a question", "Submit a request or incident" and "Emailed request". Press **Create request type**, choose **Create blank**, and create three request types named exactly **VPN**, **Hardware** and **Software**. Each needs a Name and a **Portal group** (required; the list offers "General" and "Hide from portal"; we chose "General"); the work type defaulted to "Submit a request or incident", which is what the guide wants. Press **Add to space**; each shows "Request type created". It took about a minute each. Names are matched ignoring case.
7. Press **Load demo data** again. While step 2 is NEXT, step 1 has no button in the Quick start, so use the **Load demo data** button in the "Demo data" section below it. Expected final message: "Demo data loaded: 60 SAMPLE requests." Quick start steps 1 and 2 read DONE (step 2's label stayed stale until we reloaded the page). HELP-1 shows "Lin (SAMPLE)" as its reporter; HELP-41 shows "<your name> raised this request via API", so one account really was enough up to step 12.
   - **If the loader pauses.** If it says another load is running, or "Paused so that a call never outlasts its lease. Press the button again to carry on.", wait about 30 seconds and press again. Loading 60 requests takes several calls; the page repeats the call by itself up to 30 times and tells you to press again if it stops. On Dec 13 it carried on by itself ("Working: 8 of 60 SAMPLE requests are in so far", then 20, 36, 53, then "All SAMPLE requests are in. 7 of 15 history requests are closed so far.") and finished after about 3 to 4 minutes without a second press; the buttons are greyed out while it runs. On Dec 14 the 60 requests took about 4 minutes, from one press. Neither report records the "another load is running" or "Paused" message, so the advice to wait and press again was not exercised on a clean site.
   - If it says "No seeded customer could be created", go to "Sample requester" on the same page, enter the account ID of a second real person (not you, not an app) and press **Set requester**, then load again. That person needs the Jira Service Management Customer role; without it Jira answered HTTP 401 to "raise on behalf of" in our first test.
   - If it says some history requests could not be closed, the workflow needs a move from In Progress into Done; fix that and press the button again.
   - Requests are titled "SAMPLE: VPN request 41" and so on. On a new HELP project the key equals the number (HELP-41). Jira does not reuse numbers after a Reset, so look up a ticket by its title.
8. In the workflow of the HELP project, two settings the app neither sets nor checks. To get to the workflow editor: open the HELP space, **Space settings**, **Workflows**, and edit "HELP: Default ESM workflow for Jira Service Management" (seen Dec 13 on a new site; this is the workflow "Submit a request or incident" uses). You will use the same editor in step 9. Look at both settings now, before step 9, and look at the first again after step 9 (whichever route you use there).
   - Customers (portal users) must not be able to move a request to Done themselves. Jira's editor says rules do not run on customer transitions, so the gate would be skipped (`docs/PROBES.md` 0.4). Where the switch is (seen Dec 13): in the workflow editor, click a move into Done (for example "Resolved") and in its side panel look for "Customer transitions: Rules won't work when customer transitions are enabled." with the switch "Customers can make this transition". On the new site's default Service Management workflow ("HELP: Default ESM workflow for Jira Service Management", the one "Submit a request or incident" uses) it was OFF on the moves we opened, so no change was needed (on that run it was also OFF on the moves we added by hand in step 9).
   - A Done request must be reopenable from the ticket's status menu. Seen Dec 13: that workflow has a move "Reopened" from Done to In Progress, and the status menu of a Done ticket offered "Reopened -> In Progress". (`UNVERIFIED:` on other workflows.)
9. Press **Prepare the demo workflow** (Quick start step 3). The first press only previews: "Ready to change the workflow ... Nothing has been changed yet. The preview is good for 10 minutes." and a list of changes (the status "Ready for review"; the moves "Ask for review" and "Back to work"; the existing move into Done also starting from Ready for review; the close gate on every move into a Done status). Then press **Apply these changes**.
   - **Guided route (seen once, Dec 14, production 2.3.0, one clean site, one press).** The message read "Changed the workflow ... reading it back shows the new status, the moves and the close gate on every move into Done." Pressing Prepare again read "The workflow ... is already prepared: nothing to change." (the Dec 14 capture clipped the end of that message; the full wording, "Done: The workflow ... is already prepared: nothing to change.", is from the Dec 13 run). In the workflow editor (read only) the status "Ready for review" existed; the moves were "Ask for review", "Back to work" and "Resolved" starting from Ready for review; "Earned Autonomy close gate" sat on both "Resolved" moves. There is no move named "Close": the gate sits on the existing "Resolved" moves. This is one run. On production 2.2.0 on Dec 13 the same button was refused twice with "Not done / The workflow changed. Preview again.". If it says that, press **Prepare the demo workflow** again for a fresh preview; if it is refused again, use the by-hand route.
   - **The "Not live-tested" line stays.** The preview ends with "Not live-tested: this site has no status "Ready for review", so this change creates it." After a successful Apply the page still shows its "Not live-tested" caveat; that wording is stale in the app.
   - Automatic part. It refuses, with the reason and the hand steps, when: the workflow has no status named "In Progress"; VPN, Hardware and Software do not all use one workflow; another project uses that workflow; the project is team-managed; the gate is already on a move but switched off; Jira's own check finds an error. Nothing is changed in those cases.
   - **By hand (fallback; worked, about 3 minutes, Dec 13, on 2.2.0).** In the workflow editor (path in step 8), add a status **Ready for review** (category In progress). Add the moves **Ask for review** (In Progress to Ready for review), **Back to work** (Ready for review to In Progress) and one move from Ready for review to Done (we named it **Close**; the guided route lets "Resolved" start from Ready for review instead). Then, on every move into Done (our **Close** and both existing **Resolved** moves), open the move, choose **Add rule**, **Validate details**, **Earned Autonomy close gate** ("This rule requires no configuration."), one move at a time. Press **Update workflow**; the toast reads "Workflow updated. It may take some time to update the work item affected by your recent changes." Afterwards **Prepare the demo workflow** answered "Done: The workflow ... is already prepared: nothing to change." and Quick start steps 1 to 4 all read DONE. On that run Close had no screen and its Resolution field showed red and empty; Jira let us save anyway.
   - **After either route, check customer transitions again** (the first setting in step 8): open each move into Done and confirm "Customers can make this transition" is still off. On the by-hand route on Dec 13 it was off on the existing moves and on the ones we added. After the guided Apply on Dec 14 the editor was read only for the status, the moves and the gate, and the switch was not looked at, so for the guided route this check is yours to do.
   - The Quick start offers this step after the sample tickets exist; doing it after steps 6 and 7 worked, so the order is not the problem.
10. Press **Make me the reviewer and granter** (step 4) if it does not already read DONE (the loader in step 4 already lists you). Expected: "You are now a reviewer for VPN, Hardware, Software and on the may-grant list."
11. Optional, not needed to see a refusal: the "Setup check" lists what is still missing, one line each starting "Missing:", with the next thing to do on top. On both clean-site runs (Dec 13, J1; Dec 14, J2) it read "6 of 12 checks pass". The lines not passing were the automation actors, the storage self-test, the three path tests and "15 close(s) got past a refusal or have no validator decision"; we did not look into that last line in either run, so we cannot say what the 15 closes are. "Every check passes" also needs **Run the storage self-test** (then **Confirm this code** if it asks), **Save rule actors** (empty is allowed), and, for each of the three paths, **Arm this path, then move the ticket into Done** (see `docs/PROBES.md`). The gate does not depend on the setup check.

### Part C. The three things to try

12. **Refuse.** Open "SAMPLE: VPN request 41" (HELP-41). In its **Kestrel (SCRIPTED ACTOR)** panel press **Start work**. Expected: "Kestrel started work on N ticket(s)." (it takes the eligible demo tickets, not every labelled sample ticket; 45 were started in each of the two clean-site runs. It assigns each to Kestrel and moves it to Ready for review; HELP-43 stays In progress; the Agents page then showed 44 or 45 awaiting review in our runs). Then press **Try to close**. Expected: an amber box "Kestrel can't close this ticket." with "Needs review: Kestrel is not yet trusted for VPN." Seen Dec 13: "Kestrel started work on 45 ticket(s)." after about 2.5 minutes ("Kestrel is working: 14 done so far." and so on while it runs), then Try to close gave exactly the amber box above. The Agents page (the HELP space, "Agents" in the left sidebar, near the bottom) shows Kestrel's VPN as Needs review. Where the panels sit: the **Kestrel (SCRIPTED ACTOR)** panel is in the ticket body under "Similar requests" (scroll down; the orange app button in the toolbar under the title jumps to it). The **Earned Autonomy** panel is not drawn until you click its app button, **Earned Autonomy**, in the same toolbar under the ticket title (it then says "Loading" for about 8 seconds).
13. **Allow.** Open HELP-1, HELP-2 and HELP-3 (VPN) one at a time. In the **Earned Autonomy** panel press **Approve** on each. Seen Dec 13: the ticket moves to Done and the panel reads "Future VPN tickets require review" and "Closed by <your name> after review." (we did not catch the text "Approved and closed. It counts once it holds up."; it may flash too briefly). The app closes the ticket as you. After the third, the Agents page shows "Kestrel can now be allowed to close VPN tickets" and a button **Let Kestrel close VPN tickets**; press it. Seen Dec 13: the button shows "Working..." for about 10 seconds, then "Granted. The record keeps who granted it and the reviews that earned it." and Kestrel's VPN cell reads Trusted ("Spot check about 1 in 5. Granted by <your name>."). Then, in any ticket's Kestrel panel, press **Retry my queue**. Seen Dec 13 (it took about 2 minutes): "Kestrel closed 32 and was refused on 9."; the 9 are HELP-35 to HELP-40 ("Spot check: a reviewer checks this one.") and HELP-42, HELP-44, HELP-45 ("Needs review: Kestrel is not yet trusted for Hardware."), which stay with you. HELP-41 is now closed by Kestrel. Before you reopen anything, look at the Agents page. Seen Dec 14 (one run): the six are marked there, in a row "HELP-35 to HELP-40 (6)" labelled "Spot check" (eye icon, DEMO FIXTURE), under the page text "Spot checks are marked."; the tile reads "Spot check about 1 in 5." On Dec 13 the page was not looked at at this point.
14. **Refuse again.** As the requester of HELP-41 (the same account that pressed Load demo data), move HELP-41 out of Done from the ticket's status menu (we used "Reopened"). Wait for Jira to deliver the event: on our development site on Dec 11 the event reached the gate 0.9 and 1.0 seconds after the reopen in two runs, and the visible refusal came 57.4 and 92.4 seconds after the owner's click (operator-driven, so it includes the person's own steps); the Jira documentation says up to about 3 minutes (`docs/PROBES.md`, probe 3). Then open HELP-43 and, in its Kestrel panel, press **Try to close**. Expected: "Needs review again: HELP-41 was reopened by its requester at (time)." Seen Dec 13 (about 30 seconds after the reopen, no "Run the check now" needed): exactly "Needs review again: HELP-41 was reopened by its requester at 10:14 AM EST." The Agents page shows "10 tickets awaiting review" with "9 -> 10 · after HELP-41's requester reopens" (it showed 45 or 44, then 41, then 9, then 10). The spot-check tickets are marked in the ticket's Earned Autonomy panel ("Spot check: a reviewer checks this one." under "LAST DECISION"). On the Agents page, before the reopen they carry the "Spot check" mark (step 13); after the reopen they fold into the row "HELP-35 to HELP-41 (7) ... Needs review again: HELP-41 was reopened by its requester", with no separate "Spot check" label (seen in both runs). Seen Dec 14: the second refusal read "Needs review again: HELP-41 was reopened by its requester at 2:00 PM EST."
    - If HELP-43 is still open and the refusal does not name HELP-41, press **Run the check now** on the admin page, then retry once the Agents page shows Kestrel's VPN trust was lost because HELP-41 reopened. If HELP-43 already closed, record that the expected refusal did not occur. This recovery was not tested on a clean site: on both clean-site runs the refusal came without it, and "Run the check now" was not pressed.
    - The reopen must come from the request's reporter. One account cannot approve a request it filed ("You filed this request, so a different reviewer must approve it."), so closing the reopened ticket again needs a second reviewer account.

**Rovo (optional; needs a site that has Rovo).** On the brand-new free site there was no Rovo chat or agent: no Rovo entry in the app switcher or the top bar, and the address `home.atlassian.com/chat` redirected to Atlassian's Rovo marketing page ("Get Rovo" / "Try Rovo"). So the questions could not be asked there, and nothing was bought or started. On our own production install (our demo site, which has Rovo) the agent "Agent Manager" answered from the real record on Dec 13; see [README, "Rovo and MCP"](README.md#rovo-and-mcp-two-read-only-questions) for what was asked and what was not tested. If your site has Rovo, you can ask it which agents may close VPN requests, or why a ticket (for example HELP-41, after step 12) was refused; we did not test those exact words on a judge's site. On our site, on Dec 13, it declined the two requests we made to act (to close HELP-41 and to approve Kestrel for VPN) and pointed to the Agents page; a request to grant was not asked. This part has been run by us on our demo site only, not on a site a judge set up.

**To start over:** **Reset demo** on the admin page deletes only SAMPLE requests and records. Ticket keys after a new load are new numbers.

## Requirements

- Node 24 (the apps declare the `nodejs24.x` runtime) and npm.
- For step 5 only: an Atlassian account, a Jira Service Management development site, and the Forge CLI.

## 1. Install

```
npm install --ignore-scripts
```

`--ignore-scripts` stops any dependency from running install scripts.

## 2. Tests and type check

```
npx vitest run
npm run typecheck
```

Reported counts, not re-run when this page was edited: 842 tests in 57 files (Dec 14, commit 743a7bd, deployed to production as Earned Autonomy 2.3.0; the production deploy report shows 842 of 842 and the type check clean). Earlier reports: 836 in 56 files (Dec 13, commit 10e15b0, 2.2.0), 733 in 42 files (Dec 10, 2.1.0) and 819 in 54 files (Dec 11). Run the commands above to get your own numbers. These tests use in-memory storage and a fake Jira. They do not prove behaviour in a real Jira (see the pending probes in [docs/PROBES.md](docs/PROBES.md)).

## 3. Replay benchmark

The runner is bundled with `rolldown` (already a dev dependency) and run with Node:

```
node node_modules/rolldown/bin/cli.mjs replay/run.ts -f esm --platform node -o replay/out/.build/run.mjs && node replay/out/.build/run.mjs
```

It prints the tables and the SHA-256 of `replay/out/results.json`, and rewrites `results.json`, `table.md` and `chart.svg` in `replay/out/`. On the author's 16-thread laptop it took about 5.5 minutes, and about 10 minutes on a later run while other jobs were running (4,140 engine runs of 90 simulated days; one machine, so treat it as an estimate). Everything is seeded; there is no clock and no `Math.random`.

SHA-256 of the archived `replay/out/results.json` as committed (LF line endings), from the Dec 9 run on engine commit `8b6f7af`:

```
ac893c6447fc5891dba316f20624fe965ae463f66e5721334b13176fa620725a
```

To check the committed file without a re-run, hash the LF form stored in git: `git show HEAD:replay/out/results.json | sha256sum` (a Windows checkout with CRLF line endings gives a different hash). The post-hoc variant's archived file, `replay/out/variant_sendback/results.json`, hashes to `e184dde0d58fd1cde0d4a5fa849db3638551a0c5ffb2f330f26057eca65ccd67` the same way (engine `946ae47`). Both matched when this page was edited.

The file records the engine commit, whether engine files had uncommitted changes and a hash of the engine sources. A changed engine therefore gives a different hash on purpose, and the engine has changed since (`src/engine/` was last touched in commit `41b3e5a`), so a fresh run on this tree writes a different engine block and will not print the hash above; the Dec 9 runs and the rerun of the preregistered arm on `946ae47` are reported to differ only in that block (BENCHMARK.md), and no rerun on the current tree was made for this page. On one machine a fresh full re-run on 9 Dec 2026 is reported to have given the same hash and to have taken 567 seconds. The two-machine check has not been done, so a mismatch on yours is useful news and not yet a known fault. Method and failure cases: [BENCHMARK.md](BENCHMARK.md). The preregistration is [PREREG.md](PREREG.md).

`--render-only` after `run.mjs` redraws the table and chart from an existing `results.json`.

## 4. Local UI preview

```
cd static/agents-ui
npm install --ignore-scripts
npm run dev
```

Open http://127.0.0.1:8790/ (port fixed; the command fails if the port is taken). The preview runs the real engine on the sample data with a mock Forge bridge. Use the step bar:

| Step | Tickets awaiting review | Closed by Kestrel | Kestrel, VPN |
|---|---|---|---|
| 1 | 44 | 0 | Needs review, 0 of 3 |
| 2 | 41 | 0 | 3 of 3, proposal |
| 3 | 41 | 0 | Trusted |
| 4 | 9 | 32 | Trusted |
| 5 | 10 | 32 | Needs review again, naming HELP-41 |
| 6 | 11 | 32 | Needs review |

These counts come from the seed table in `docs/spec/SPEC.md` section 7 and are checked by `test/engine/golden.test.ts`. Everything in the preview is SAMPLE data.

Other commands in that folder: `npm run build` (production bundle for Forge), `npm run typecheck`, `npm run shots` (needs Playwright's browser; writes screenshots).

## 5. Forge deploy to a development environment

This is the only developer step that touches an outside service. Do it only on a development site you own. Production deploys and sharing links are the owner's decision; the installation links used in the judge route were created by the owner and install the already deployed production build.

**We used Forge CLI 14.2.0** on Node 24.19 and did not test other CLI versions. Install it with scripts off, then rebuild its keychain module if needed (after a scripts-off install, `forge login` failed for us until `keytar` was rebuilt):

```
npm install -g @forge/cli@14.2.0 --ignore-scripts
```

If `forge login` fails with a keychain error, run `npm rebuild keytar` inside the global `@forge/cli` folder, then log in again. Log in yourself, in your own terminal. Never paste a token into a chat or a file.

```
forge login
forge whoami

# governance app
cd static/agents-ui && npm install --ignore-scripts && npm run build && cd ../..
forge register "Earned Autonomy"
forge lint
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira

# Kestrel, the scripted actor (separate app)
cd kestrel
npm install --ignore-scripts
forge register "Kestrel (scripted actor)"
forge lint
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira
cd ..
```

Notes:

- `manifest.yml` names the owner's app ID. `forge register` gives you your own app and rewrites that line. Do not commit that change to a shared branch.
- Read the scope list on the consent screen. `manage:jira-configuration` and `manage:servicedesk-customer` are there so the seed loader can create the sample project and a sample customer.
- After a manifest change that adds a scope, deploy again and install with `--upgrade`. Whether a change that only adds modules needs it on a production install is not known.
- `forge lint` output and probe results belong in `docs/TASK_RECORD.md`. Probe 1 to 4 results are in `docs/PROBES.md` and `docs/evidence/`.
- Then follow the workflow steps and probes in [docs/PROBES.md](docs/PROBES.md): create the request types, attach "Earned Autonomy close gate" to every transition into Done, open the admin page and read the setup check, load the demo data, run Kestrel's "Start work".
- Removing the app: take the validator off every transition first, then `forge uninstall`.

## Fresh site with the production build, by hand (run once by the owner, Dec 10 2026)

This is the path that was run end to end on a new site (`forge site provision`, Dec 10 2026) with both apps installed from the Forge production environment (2.0.0). Provenance, from the task record: the owner installed both apps with `forge install -e production` in the Forge CLI (not through the installation links, which were created later that evening), and the owner's signed-in browser session did the clicks (approvals, grant, reopen), observed by the orchestrating agent. One account played reviewer, granter and requester. The workflow was set up through Jira's workflow API, the request types by hand. Production Earned Autonomy is now 2.3.0 (Kestrel 2.1.0), with guided setup (Quick start, Prepare the demo workflow, finding Kestrel). The guided setup was run on a clean free site on Dec 13 (production 2.2.0: the Quick start and the Kestrel finder worked, the guided Apply did not) and again on Dec 14 (production 2.3.0: the guided Apply worked), both through the judge route above (step 9). The manual steps below are the Dec 10 owner run, kept for the record.

1. Install both apps: with the installation links ([Earned Autonomy](https://developer.atlassian.com/console/install/4bf62981-307e-448b-9b23-b7a4c0ab043c?signature=AYABeGN%2FqF38biGwA1x%2FPdxFDYcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBUifv8zIur2Y%2Fmjvu5v1XigAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDPcM3tA%2FJTOQrckbWgIBEIA7ld1GpZ3cFkn8hRHlRUKvmtU3q8j2MDq7V4eXToewdH16jHvtNupXiOnJMDgqdrWh8QBo51v8HospHoQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFPK2tNg3Lb0WUXqPnLnCGsAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMmAVIHR76OSUNalmgAgEQgDveigmyT2RlS4Uu4W2S9IQg03nCWVNrARPaeXDFlpcrXi1DRYCZY4JjNaHiP2rMqslV2Fa09ABlS%2FIKlQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASHcjNsXoIEfexC9aHqlpIMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCdNmvFPwWShbpPPACARCAO3C5cbwDwD8NSc32wSYvk%2FH130Y3%2FDvnUgMWsczqXa%2BQavgQi0lKvwx4Q0pui3GQpVV%2BGoboKw%2FNEeCeAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAZWVuHq%2BtTDLW29ceHJQ%2B3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADI6QAs%2FwZ8N%2B%2FdRFgRRyMNHk26LsUiVULpnae1losx5gGTRCG9lhmvb8fjHhfMwOj9ChNtLq%2F7swkbti%2BMYSO2fd%2BA%3D&product=jira), [Kestrel](https://developer.atlassian.com/console/install/2685ea59-7e34-488b-be73-3b965e38cd78?signature=AYABeErJgYk3s3wuklVxT7VRU04AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnc6y96KCh%2FpKOiffbwBpPwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNzh%2Fo%2Foc4%2FFRm39OwIBEIA7a59f4n1UZfE9c5fzBGLp2B1V8YQkjXJxzx2Ix9BG%2BhJ4EA4LJUgMTDTC96iIin4hOqt3jqmxnZvahYYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTiqsO%2FtN83Fwlbm69DC3mAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMDn635yXv4iDW8dWrAgEQgDuTkWhYH3n8BRa5UdnMS5nz7xfTo6ycVeFGM7qVdcr4yiA32vTtPOh2hOBrXMSKuarHrj2VEhVt7s0mGQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAV7XuOBYDBxrP%2FgP4AmIIeAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy7A0Nt8US5vQ5%2FYGMCARCAO5iVApCR6WBCY3aZeietZ6Sb1nenOxJVHZD4FMMCv7K9iVx7ShhiafYGmnuRp%2FKz8YjiMFOUeBPsDIkHAgAAAAAMAAAQAAAAAAAAAAAAAAAAALR4jLKVFzt0plmJXUQ6rRT%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADItjNJ5I6iPHH%2BQ5NdmGSYYH%2B54yeXcW4aQ%2FAF5IuJjELnVFdEs42Bfzv5gO%2FlddTNcn8XTkfHYLkTopIJQscGTIXQ%3D&product=jira)), or as the owner did, from production (`forge install -e production --site <site> --product jira --confirm-scopes`, in the repo root and in `kestrel/`). Choose "Only necessary" on the cookie banner.
2. Find Kestrel's app account: `GET /rest/api/3/user/search?query=Kestrel` returns one app account named "Kestrel scripted actor". On the Earned Autonomy admin page, add that account ID to the roster (name Kestrel, version "Model A v3"). It is recognised as SCRIPTED ACTOR. (Since 2.1.0 the app can find it for you: the admin page's Load demo data asks "Add it to the roster?". Run on a clean free site on Dec 13, step 3 above.)
3. Press Load demo data once: it creates the "Employee Help" (HELP) service project and stops to ask for request types. Create three request types by hand, named VPN, Hardware and Software (work type "Submit a request or incident", any portal group).
4. Workflow of that project (we used Jira's workflow API: read with `POST /rest/api/3/workflows`, check with `POST /rest/api/3/workflows/update/validation`, write with `POST /rest/api/3/workflows/update`; the workflow editor was not used on that site): reuse or add a status "Ready for review" (In Progress category), add "Ask for review" (In Progress to Ready for review), "Close" (Ready for review to Done) and "Back to work" (Ready for review to In Progress), and put the "Earned Autonomy close gate" validator on EVERY transition into Done. Leave customer transitions off on every transition into Done (Jira's editor says rules do not run on them).
5. Press Load demo data again: "Demo data loaded: 60 SAMPLE requests" (HELP-1 to 60 on a new site; the reopen ticket is reported by the installer).
6. The story: on the requester's VPN ticket (HELP-41 on a new site), Kestrel's panel Start work, then Try to close (refused); approve HELP-1, 2, 3 in the Earned Autonomy panel; "Let Kestrel close VPN tickets" on the Agents page; Kestrel's Retry my queue (the count of tickets awaiting review goes from 41 to 9); reopen HELP-41 from Jira's status menu as its requester; Kestrel's Try to close on HELP-43 is refused and names HELP-41; the Agents page shows 10.

One account playing reviewer and requester cannot approve its own request: the panel says so. Use a second reviewer account to close the reopened ticket.

## Rovo and MCP (not part of the judge route above)

Both use the same two read-only tools, `who-can-close` and `why-refused`, in production since 2.2.0 (now 2.3.0). What was asked, what was seen on which site, and the limits are in [README, "Rovo and MCP"](README.md#rovo-and-mcp-two-read-only-questions). In short:

- **Rovo agent "Agent Manager":** answered from the real record on our production install (a site with Rovo) on Dec 13 (production 2.2.0), and declined the two requests we made to act: to close HELP-41 and to approve Kestrel for VPN (a request to grant was not asked). On Dec 14, after the 2.3.0 deploy, two questions (who can close VPN, why HELP-42 was refused) gave answers that agreed with the pages, except that one clause (Wren's VPN line) was only partly visible on the Agents page and was not compared. The spot-check wording differs between the tool's answers and the page (see README). It needs a site with Rovo; the free site in the judge run had none.
- **MCP:** off until a site admin enables it for this app. Called with one client, MCP Inspector 2.19.0, as one caller, the site owner, on the same install on Dec 13: nine calls, real answers, no write, then switched off again (production 2.2.0; not rerun on 2.3.0). Eight of the nine answers matched the Rovo answers; the ninth, malformed input, was asked on MCP only. The consent screen read "Read, Write, and Search" although both tools only read. Not tested with a caller other than the owner, for Rovo or MCP; only one MCP client (MCP Inspector 2.19.0) was used. We did not write steps for a judge to turn MCP on and connect a client, and none has been run by anyone but us.
- **Known risk (our reading):** `forge lint` warns that an `app.rovo` field is required for this module from 5 Jan 2027 on, and on Dec 11 we found no published `@forge/manifest` version (13.7.0 to 13.11.0-next.4) that allows it (details in the README).


## What this page does not show

Probes 1 to 4 and 16 of the 24 close-matrix rows are recorded as run live on our development site (`docs/PROBES.md`, section 4; the Dec 11 additions are in `docs/reports/`); 8 rows have no recorded result (rows 2, 8, 12, 17, 18, 19, 20, 24). Four of the 16 (rows 15, 16, 22, 23) were driven through Jira's REST API from the owner's signed-in browser session. Row 11 (a comment saying "Approved by Maya" is ignored) is recorded as a refusal, but the saved log line for that ticket names a reopen, not the comment, so on its own it does not show how a comment is treated. Still pending: the 8 rows above, 8 more reopen-to-refusal timings (2 of 10 done), a judge run by a person rather than an AI worker agent, the guided Apply on more than one site (it worked once, Dec 14), the Rovo questions on a site a judge sets up, MCP with a caller other than the owner, and `forge eligibility`. Heron is not built.
