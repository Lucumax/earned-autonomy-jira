# J1 judge path report: ran to the second refusal on a clean site (rerun, Sun 2026-12-13)

Worker: Sonnet 5.5. Marks: (V) seen on screen, (I) inferred. Clock = machine local (EST).
Site: https://ea-clean-4817.atlassian.net, free Jira Service Management, created Dec 13 about 09:43 for the second Atlassian account (see "Site created" at the end). Chrome only. Production at the time: Earned Autonomy 2.2.0, Kestrel 2.1.0 (from the coordinator; the install page did not show a version number I recorded).
Evidence text: `docs/evidence/bonus-2026-12/judge-path/run-2026-12-13-ea-clean-4817.txt` and `step0-accounts-and-sites.txt`. No screenshots were saved to disk.

This is the rerun. The first run (Sat Dec 12) was blocked at step 0 because no clean site existed and the creation click was denied by the permission layer; a second attempt the same day also found no site. After Walter's chat approval ("create the site") the site was created and this run followed.

## Result

(V) The whole judge route ran, from the first install link to the second refusal ("Refuse again"). First link opened about 09:49; first refusal ("Kestrel can't close this ticket. Needs review: Kestrel is not yet trusted for VPN.") at about 10:09, so about 20 minutes (V). The second refusal was at 10:14, about 25 minutes after the first link (V). That includes about 4 minutes of by-hand workflow editing after a failed guided step and about 4 minutes of waiting for the sample loader.

Counts over the 14 numbered steps (brief step numbers): PASS 10 (steps 3, 4, 5, 6, 7, 8, 10, 12, 13, 14), DIFFERENT 2 (steps 1, 2), FAIL 1 (step 9, guided route; its by-hand fallback PASSED), and step 11 (optional setup check) read, not run. Detail below.

## Step table

| Step | Result | What I saw (V) | Clock |
|---|---|---|---|
| 1 Install both from the README links | DIFFERENT | Both links worked and no first space was needed. Each: "Get app", dialog "Install '...' by Lucumax", site list "This only lists sites that you are an admin of.", yellow "Only install apps from developers you trust", Install, "Installing..." about 40 s, "Installation successful". No separate consent screen. On the first try the install page showed the OTHER (owner) account and listed only that account's sites; I cancelled (nothing installed) and switched with Atlassian's select-account page. A two-account judge can install on the wrong account. | 09:48 to 09:52 |
| 2 Open the admin page | DIFFERENT | Gear, "Marketplace apps" (not "Apps"), left menu "Apps", "Earned Autonomy". Heading "Earned Autonomy: setup", Quick start "Four steps from an empty site to the demo. The highlighted one is next." Typing `/jira/settings/apps` gave a "We can't find the page" 404. | 09:52 |
| 3 Load demo data, add Kestrel | PASS | "Found Kestrel scripted actor (...). Add it to the roster?" (button below the fold, scroll) then "Done: Kestrel is on the roster at Needs review, as a scripted actor. Press Load demo data again." | 09:53 |
| 4 Load again | PASS | About 20 s. Employee Help (HELP) made; step 4 (Maya) already DONE; message "Not done: The request types are not all there. ... VPN, Hardware, Software." | 09:54 |
| 5 Loader pause/repeat | PASS (not triggered) | No "another load is running" message; the loader continued by itself. | n/a |
| 6 Three request types by hand | PASS | Space settings, Request management, Request types, Create request type, Create blank, Name, Portal group (required; "General"), Add to space. About 1 min each; "Request type created". | 09:56 to 09:59 |
| 7 Load again, 60 SAMPLE requests | PASS | "Working: 8 of 60 ..." up to 53, "All SAMPLE requests are in. 7 of 15 history requests are closed so far.", then "Done: Demo data loaded: 60 SAMPLE requests." about 3 to 4 minutes, no re-press. No sample-customer error. HELP-1 reporter "Lin (SAMPLE)"; HELP-41 raised by the signed-in account. | 09:59 to 10:02 |
| 8 Workflow settings | PASS | Customer-transitions switch found in the move's side panel ("Customer transitions: Rules won't work when customer transitions are enabled." / "Customers can make this transition"); OFF by default. "Reopened" (Done to In Progress) exists. | about 10:00 |
| 9 Prepare the demo workflow | FAIL (guided), PASS (by hand) | Preview worked. "Apply these changes" failed twice: "Not done / The workflow changed. Preview again. To do it by hand: ..." A fresh preview showed the same changes, nothing had been changed. By hand (status "Ready for review", moves "Ask for review", "Back to work", "Close", and the validator "Earned Autonomy close gate" on Close and both "Resolved" moves, then "Update workflow", toast "Workflow updated...") the Prepare button then said "Done: The workflow ... is already prepared: nothing to change." | failure about 10:03, by hand to 10:06 |
| 10 Make me reviewer and granter | PASS (automatic) | Step 4 already DONE; reviewers VPN, Hardware, Software and may-grant list show the account. | 10:06 |
| 11 Setup check (optional) | read only | "6 of 12 checks pass"; missing: automation actors, "15 close(s) got past a refusal or have no validator decision", storage self-test, three path tests. Not run further. | 10:06 |
| 12 Refuse | PASS | Start work: "Kestrel started work on 45 ticket(s)." (about 2.5 min). Try to close: "Kestrel can't close this ticket. Needs review: Kestrel is not yet trusted for VPN." The Agents page shows VPN Needs review. Panel placement differs from the old text (see markers). | refusal 10:09 |
| 13 Allow | PASS (small text difference) | Approve on HELP-1, 2, 3: ticket Done, panel "Closed by <name> after review." The text "Approved and closed. It counts once it holds up." was not seen. Agents page: "Kestrel can now be allowed to close VPN tickets", button "Let Kestrel close VPN tickets", then "Granted. The record keeps who granted it and the reviews that earned it." VPN cell Trusted. Retry my queue: "Kestrel closed 32 and was refused on 9." (6 spot checks HELP-35 to 40, 3 Hardware HELP-42, 44, 45). | 10:10 to 10:14 |
| 14 Refuse again | PASS | HELP-41 reopened from its status menu ("Reopened -> In Progress") at 10:14:12. About 30 s later, Try to close on HELP-43: "Kestrel can't close this ticket. Needs review again: HELP-41 was reopened by its requester at 10:14 AM EST." Agents page "10 tickets awaiting review", "9 -> 10 · after HELP-41's requester reopens". No "Run the check now" needed. | 10:14 |

(Step numbers are REPRODUCE.md's numbered steps, which the brief calls the 14 steps.)

## Spot-check label (part 3)

- (V) Ticket panel (HELP-35, one of the six spot checks): "Kestrel's VPN tickets need review again. HELP-41 reopened by requester, 10:14 AM EST", then under "LAST DECISION · Sun 10:13 AM EST": "Kestrel's close was refused / A listed reviewer can close HELP-35. / Spot check: a reviewer checks this one." plus "Jira's dialog reads "Can't move HELP-35 to Done". The panel repeats the refusal, because a refusal from another app may never reach Jira's dialog."
- (V) Agents page after the reopen: the words "Spot check" do not appear. HELP-35 to HELP-41 (7 tickets) are one row "Needs review ... Needs review again: HELP-41 was reopened by its requester at 10:14 AM EST." The page says "Oldest first. Spot checks are marked." but nothing was marked as a spot check there. (I: after the reopen, the reopen reason overrides the spot-check label on the Agents page. I did not look at the Agents page between Retry and the reopen, so I cannot say whether it showed "Spot check" then.) The video's claim that the label shows on the Agents page in part 3 is NOT supported by this run.

## The eight UNVERIFIED markers

| # | Marker (REPRODUCE.md) | Status |
|---|---|---|
| 1 | Do the install links complete with only a consent screen? | Resolved (V): yes; no space needed; dialog only; watch the account on the page. |
| 2 | Exact menu wording for the admin page | Resolved (V): gear, "Marketplace apps", "Apps", "Earned Autonomy". Text corrected. |
| 3 | HELP exists but is not a company-managed service project | OPEN: not tried (site had no HELP). |
| 4 | Where the customer-transition switch is, default on or off | Resolved (V): in the move's side panel, OFF by default. |
| 5 | Done reopenable from the status menu on other workflows | Narrowed (V on this site, not on other workflows): marker kept for other workflows. |
| 6 | The Prepare button was never pressed on a live site | Resolved (V): pressed; the preview works, Apply FAILED twice. By-hand route works. This is a likely app bug. |
| 7 | Quick start lists Prepare after tickets exist; does that order work | Resolved (V): the preview worked in that order; the failure is the Apply, not the order. |
| 8 | Where each panel sits on a fresh site | Resolved (V): Kestrel panel in the ticket body under "Similar requests"; Earned Autonomy panel only after clicking its app button under the title (about 8 s load). |

## Blockers, ranked

1. (V) Step 9 guided Apply fails ("The workflow changed. Preview again.") on a fresh site with production 2.2.0. The by-hand route works, so the judge path completes, but a judge who follows the guided button first loses about 5 minutes and sees "Not done". Likely app bug; I did not try other workflows or a later retry after waiting.
2. (V) Two Atlassian accounts: the install page (and the sign-up page) can keep the other account. Wrong-account installs are possible.
3. (V) Step 9 by hand is the longest manual step (about 3 minutes in the workflow editor) and has no screenshot in the text.
4. (V) Menu wording drift: "Marketplace apps", "Spaces", "Space settings", "Work items".
5. (V) Panel discovery: the Earned Autonomy panel needs a click on its toolbar icon.
6. (V) No Rovo on the free site (see below). Not a blocker of the judge path.

## Rovo

(V) Not available on this free site. The app switcher lists Home, Jira Service Management, Assets, Customer Service Management, Trello, Teams, Administration; recommended Jira, Confluence, Loom; no Rovo. There is no Rovo icon in the top bar. `home.atlassian.com/chat` redirected to `www.atlassian.com/software/rovo` ("Meet Rovo: AI that knows your business", buttons "Get Rovo" and "Try Rovo", banner "Usage-based billing started December 3, 2026..."). I pressed nothing there; nothing was bought or started. The two "Agent Manager" questions were not asked, so there is nothing to compare with the Agents page.

## Differences from the text (now fixed in REPRODUCE.md and README.md, judge route only)

- Version sentence: Earned Autonomy 2.2.0 and Kestrel 2.1.0 as of Dec 13.
- "Apps" menu is "Marketplace apps". "Project settings" is "Space settings". Request type creation has "Create blank" and a required Portal group.
- Roster button is below the fold. Loader runs by itself for about 3 to 4 minutes.
- Step 9 guided Apply failed; by-hand steps added. Step 13: the "Approved and closed." text not seen. The Agents page shows no separate spot-check label after the reopen.
- (V) "3 agent(s) on the roster" in the setup check is Kestrel plus the seeded SAMPLE agents Heron and Wren (admin page lists all three).
- BONUS blocks were left alone.

## Side effects on the site (ea-clean-4817 only)

Both apps installed; Kestrel on the roster; Employee Help (HELP) space with 60 SAMPLE requests and 15 history requests; request types VPN, Hardware, Software created; workflow "HELP: Default ESM workflow for Jira Service Management" edited by hand (status "Ready for review", moves "Ask for review", "Back to work", "Close", close-gate validator on Close and both "Resolved" moves); Kestrel worked 45 tickets; HELP-1, 2, 3 approved and closed; Kestrel trusted for VPN; 32 tickets closed by Kestrel; HELP-41 reopened. No "Reset demo" was pressed. Nothing on one-atlas-ezxx or walter-dev. No account was logged out; the second account stayed active.

## Not run

Step 11 beyond reading it; the by-hand sample-requester fallback; step 14's "second reviewer closes the reopened ticket"; "Run the check now"; the storage self-test and path probes; any other workflow or an existing HELP space; the Rovo questions; a retry of Apply after waiting; screenshots saved to disk.

## Earlier runs and site creation (kept for the record)

- Sat Dec 12 first run: BLOCKED at step 0; the second account saw only the owner's walter-dev site; the click to create a workspace was denied by the permission layer and was not retried. Both accounts ended up in the Atlassian chooser (V); www.atlassian.com cached the owner account until "Switch account" (V).
- Sat Dec 12 evening rerun: still no site; the second account administered no organization (V: admin.atlassian.com redirected to "o/create").
- Sun Dec 13, about 09:43, after Walter's chat approval "create the site": pressed "create a new workspace", named it ea-clean-4817, one Continue. No password, code, payment, trial, invite or marketing box. One onboarding question, "What kind of work do you do?", answered "IT support". Next: "Let's start by creating your first space"; I did not create one (V). Plan: Service Collection Free; Jira Service Management Free; Customer Service Management Free; Teams, Goals, Assets, Projects Free (V). The second account then had an organization named ea-clean-4817 (V).

## Commit note

Earlier commits on `bonus/docs` (ad4ad75, a0a9b4e, 74e6d68) hold the blocked runs and the site-creation section; this run adds one more commit. Nothing was pushed.
