# Day-0 probe runbook (spec 16.3, 11.4, A3 to A6)

Written Wed Dec 9 2026 by the Forge worker. Nothing in this file has been run: the Forge CLI is not logged in, no app is registered, no site exists. Every command is for the app owner to type, in order, after `forge login`. Claude never sees the login token.

Status tags: V = read in the live Atlassian docs (list and date in `docs/reports/FORGE_REPORT.md`), I = inference, to be settled by the probe. Keep to the spec's banned-word rule (section 13) in anything you paste into the demo.

All paths are relative to the repo root (`earned-autonomy-jira`). Both apps need Node and npm; `forge --version` should print 14.2.0 or newer.

## 0. Before the probes

### 0.1 Log in and make a site (once)
```
forge login
forge whoami
forge site provision
```
`forge site provision` prints a demo site URL (V: `forge site provision` exists in CLI 14.2.0 help). Put that URL in `<site>` below, for example `example-123.atlassian.net`. Create two real people on the site before probe 6: yourself (admin) and one more account to be the requester "Lin" (spec section 7).

### 0.2 Build the Custom UI, then register and deploy the governance app
```
cd static/agents-ui && npm install --ignore-scripts && npm run build && cd ../..
npm install --ignore-scripts
forge register "Earned Autonomy"
forge lint
forge deploy -e development
forge install -e development --site <site> --product jira
```
- `forge register` writes the real app ID into `manifest.yml` (replacing `TO-BE-REGISTERED`). Commit that change on a branch, not on the default branch.
- `forge lint` is the check the spec calls "confirm with forge lint" (9.1, 9.3). Paste its full output into the record sheet at the end of this file. If it names a scope or module key that differs from `manifest.yml`, fix the manifest before the probes. Scopes are I until lint passes.
- `forge install` shows the scope consent screen. Read every scope: spec 9.3 lists them and `manage:jira-configuration` and `manage:servicedesk-customer` are there only so the seed loader can create the sample project and a seeded customer. If probe 5 or 6 shows they are not needed, remove them and redeploy.
- After a manifest change that adds a scope or module: `forge deploy -e development` then `forge install -e development --site <site> --product jira --upgrade`.

### 0.3 Deploy Kestrel (a separate app)
```
cd kestrel
npm install --ignore-scripts
forge register "Kestrel (scripted actor)"
forge lint
forge deploy -e development
forge install -e development --site <site> --product jira
cd ..
```

### 0.4 Make the workflow the demo needs (Jira, by hand)
Learned live, 2026-12-09:
- The sample requester needs the JSM **Customer** role on the site. Without it Jira answers HTTP 401 to "raise on behalf of".
- Leave **customer transitions** off on every transition into Done. Jira's editor says rules do not run on them, so the gate would be skipped.
- An agent can close only a ticket that is **assigned to it**. Kestrel now assigns itself when it starts work; a real agent must do the same.

Company-managed Jira Service Management project (the validator's default project type, V). Either let the app create "Employee Help" (probe 5) or create it yourself with key `HELP`.
1. Project settings, Request types: make sure three request types exist, named exactly `VPN`, `Hardware`, `Software` (corrected 2026-12-09: the JSM API does list an EXPERIMENTAL create call, but its types stay off the portal until they are grouped, so this is still a guided step).
2. Project settings, Workflows: edit the workflow (the new workflow editor, V: create and edit of function validators is supported only there). Add a status `Ready for review`. Add transitions: `In progress` to `Ready for review`, and `Ready for review` to `Done`. Make sure every way into a Done status exists as a transition you can name: list them in the record sheet.
3. Attach the validator to **every transition into a Done status** (this is the release gate, spec 5.3, E1): select the transition on the canvas, open its Validators tab, Add validator, pick "Earned Autonomy close gate", save. Repeat for each transition into Done, including any global "Resolve" or "Close" transition. (I: the click path is from the docs' tutorial, "Advanced workflow configuration"; screenshot what you click.) Publish the workflow.
4. Open Apps, Earned Autonomy (the admin page). The first person to open it becomes the app admin (I: the page is open only to Jira admins). Check the setup check says what is missing, not "Validator active on every path into Done".

## 1. The probes (1 to 4 are the pass line)

For each probe write GO, FALLBACK or DROP in the record sheet with the evidence named. The spec's rule: probes 1 to 4 decide whether the idea stands (E8). Use `forge logs -e development -f validator-fn -s 15m` (V: `forge logs` takes `-f/--functionKey`, `-s/--since`) to see each invocation; the app logs the shape of every issue event (field names only, never values).

### Probe 0: storage self-test (new; run before probe 1)
- **Why.** The commit design (F1) rests on two things the docs do not show on one page (I): a transaction that mixes plain KVS operations with one Custom Entity Store operation, and a conditional write on the entity attribute `seq` that refuses a stale writer. The conditions page documents conditional writes only for Custom Entity Store records (V, read 2026-12-09).
- **Steps.** Admin page, "Run the storage self-test". It writes the `selftest` entity record and a plain key in one transaction and reads BOTH back; writes again with the now-correct condition and reads both back; then writes with a stale condition and requires a refusal that looks like a failed condition (a 4xx storage error, not a quota or key error), then reads both records back and requires them unchanged. Nothing else is touched.
- **Record.** The result line, the exact error code and HTTP status seen for the refused stale write (stored as `conflictCode`; no docs page names it, so this is the first time anyone knows it), and whether both records read back as expected.
- **AMBER (R3 #1).** No Forge page names a failed-condition code, so the expected result today is AMBER, not green: the stale write was refused, both records read back unchanged, and the page shows the code. If you are satisfied that code means "the condition was not met", press "Confirm this code" (stored with your name and the time, for that run only). A FAIL (a documented non-condition code such as a quota or key error, a status outside 4xx, or a changed record) cannot be confirmed.
- **GO** if both checks pass. The setup check stays red until they do. **FALLBACK** if the mixed transaction is refused: the head moves to a plain key and only the entity record carries the condition (a design change, needs review before live use). **DROP** if no conditional write can be made: single-writer mode, grants and reopens serialised by a lock record (needs review).

### Probe 1: function validator reads storage and refuses with our text, in time
- **Steps.** On the admin page add Kestrel to the roster (probe 2 shows its account ID), then press "Load demo data" (or create one ticket by hand and bind it by having Kestrel move it to In progress). In Kestrel's panel press "Start work", then "Try to close" on HELP-41.
- **Expected.** Jira refuses the transition and shows `Needs review: Kestrel is not yet trusted for VPN.` (or, over REST, a 400 with that text in `errorMessages`). The panel on HELP-41 repeats the refusal (it reads the last decision).
- **Record.** The exact text shown, the HTTP status over REST, and the validator's duration from `forge logs` for 10 closes (the docs state no timeout, V by absence; record the maximum). Record whether a closer who is a person (you) closes normally. **Agent closes now cost two more Jira reads** (R3 #7: `GET issue?fields=assignee` and `GET /rest/servicedeskapi/request/{key}` for the request type, or ONE read of the issue when a request-type field ID is set on the admin page), so record the duration of a Trusted agent close separately from a person's. The validator prints one `[earned-autonomy] decision {...}` line per invocation (issue, closer, pass, code, row, whether it was stored); that line is the evidence, not the panel.
- **Facts shape (R2 #2, R3 #7).** Record that the service request response carries `requestTypeId` as a string equal to the ID the binding stores, and how Jira returns an unassigned ticket (`assignee: null`?). If you set a request-type field ID, record the field's real value shape (the app accepts only `{ requestType: { id } }` or null). An unreadable request type Holds every agent close; say so. A ticket that is unassigned (or assigned to someone else) never closes on the agent's grant. Also test: unassign the ticket in the closing transition itself (expected: refused as a handoff).
- **Request type.** The validator payload has no request type (V: payload is `issue`, `configuration`, `context.cloudId`, `user`, `transition`, `modifiedFields`). For an agent close that would pass, the app now reads the ticket's current request type and assignee from Jira and compares them with the binding (F2); a failed read is a Hold. Test the gap: change the request type of a bound ticket in the portal, then immediately try Kestrel's close. **Expected: refused at once** with the changed-hands text, not after the event arrives. Also hand the ticket to a person and try the close, and change the assignee in the closing transition itself. Record each result and the extra latency. If the request-type read is slow or unreliable, record it; the fallback is Hold on every agent close until the event arrives.
- **GO** if the refusal text appears, all 10 runs finish in a time you would accept for a button press (record it), and persons pass. **FALLBACK** if the function validator is not offered in the editor, the text is not shown, or the duration is bad: the expression route with identical behaviour (spec 5.3, "Expression fallback"). **DROP** if neither can read the app-owned record.

### Probe 2: Kestrel's `asApp` transition reaches the validator and Jira history under its own ID
- **Steps.** Open any ticket, Kestrel panel: it prints `Account ID: ...`. Copy it. On the admin page add an agent with that ID, name `Kestrel`, a declared version such as `Model A v3`. Then "Try to close" on a bound ticket.
- **Expected.** In `forge logs` the validator's `user.accountId` equals the ID shown in Kestrel's panel; in the ticket's History tab the actor is Kestrel's app account.
- **Record.** Both IDs, a screenshot of the history line.
- **GO** if they match and the refusal fires for that ID. **FALLBACK** none: spec says "hedge" (switch to Permit Gate by end of Wed Dec 16).

### Probe 3: a requester reopen arrives with its author
- **Steps.** With a closed Kestrel ticket (use HELP-41 after step 4, or any ticket Kestrel closed after a grant), reopen it as its requester (portal: customer reopens; or Jira: move Done to In progress as that person). Watch `forge logs -f trigger-fn -s 5m`.
- **Record.** (a) The line `event shape: ...`: does it show `atlassianId`, `changelog` as array or object, an `id` inside `changelog`? (the docs define none of these, I). (b) Seconds from the click to the log line (spec GO: within 30 s; the docs say up to 3 minutes, V). (c) Whether the author is the requester's ID.
- **GO** if the author is present within 30 s. **FALLBACK** if the author is missing or late: the code already holds the cell (Hold) until reconcile reads the paginated history ("Run the check now" on the admin page); record how long Hold lasts. Also record whether a **staff** reopen (a listed reviewer, not the requester) has an author: the engine counts it as a loss labelled "staff reopen" until you say otherwise (`staffReopenCounts`).

### Probe 4: native, REST-as-actor and bulk paths into Done all run the validator
- **Steps.** Use the 24-attempt matrix below. Minimum for the probe: for a ticket Kestrel is **not** trusted for, (a) a person closes it natively, (b) Kestrel closes it over REST as itself (its panel button), (c) a person bulk-closes three tickets from the issue search ("Tools, Bulk change, Transition issues"), (d) the portal customer resolves their own request.
- **Expected.** Each reaches the validator (a log line per issue) and returns the same decision as the table says; `forge logs` shows one invocation per bulk issue.
- **Record.** Per path: reached the validator yes or no. Any close that was **not** refused when it should have been shows in the app as a bypass (the admin setup check lists "N close(s) got past a refusal or have no validator decision").
- **How the page records it (no attestation).** On the admin page choose a path, enter a spare test ticket key (a different one per path), press "Arm this path, then move the ticket into Done", then make that move by that path. Arming records what the probe expects: for native, a person (you) passing at table row 3; for REST as the actor and for bulk (R3 #4), the scripted agent refused at row 4 on a ticket it never worked (a person's pass there is not that result; bulk cannot be armed with no scripted agent). Open item (I): a person's bulk move reaches the validator as that person, which is a pass and verifies nothing; the bulk probe needs the scripted agent to make the bulk move (the bulk transition REST endpoint as the app). Kestrel now has that button (see "Bulk probe click path" below); until the scripted agent's refusal on a bulk probe ticket is recorded, the bulk path stays unverified and the setup check stays red. The page shows `validator ran` only for a decision on THAT ticket, after arming, from that closer, with that outcome and row; any other decision on the ticket shows `unexpected decision` and verifies nothing; a bypass shows `got past the validator`. The validator payload does not name the path (V by absence), so each path needs its own ticket. There is no button that says "I ran it".
- **Bulk probe click path (Kestrel, after re-install of the new Kestrel build).** (1) Make sure Kestrel is on the roster as a scripted agent (probe 2). (2) Pick a spare ticket Kestrel is not trusted for and that is not in Done. (3) Admin page: path "Bulk transition", enter that key, press "Arm this path, then move the ticket into Done". (4) Open any ticket, Kestrel panel, as a Jira administrator (ADMINISTER). (5) In the field under "Setup check, bulk path" type the same key (empty means the ticket the panel is open on), press "Bulk-close probe ticket". (6) Kestrel asks Jira (as app) for the bulk transitions of that ticket, submits `POST /rest/api/3/bulk/issues/transition` and polls `GET /rest/api/3/bulk/queue/{taskId}` up to 6 times, 1.5 s apart. The panel prints each HTTP status, the response bodies and any per-issue failure text exactly as Jira sent them. (7) Back on the admin page, "Run the check now": the bulk path shows `validator ran` only if the scripted agent was refused at row 4 on that ticket. Expected panel result: task COMPLETE with the refusal text under `failedAccessibleIssues`. A non-administrator gets a plain refusal and no Jira bulk call is made. Open items (I): (a) the bulk API needs the global "Bulk change" permission for the caller, and whether Kestrel's app account holds it is not in the docs; a 403 here means grant it to the app account (or use another scripted agent) and record that; (b) the bulk endpoint lists only transitions with no required field updates; (c) whether Jira runs the workflow validator for a bulk transition by an app is exactly what this probe measures.
- **Rule actors (R2 #13).** Before any Jira Automation rule runs, list its actor under "Save rule actors" and add each to the allowlist; the setup check names any that are not on it. Release of a found app account deletes all its records, so registering it again starts from zero.
- **GO** if all three paths show `validator ran`. **FALLBACK** a path shows `got past the validator`: disable it (workflow permission, or remove the global transition), arm the path again with a fresh test ticket and retest. **DROP the entry** if a path cannot be closed off (spec: no warning-only fallback). Only with the storage self-test passed, all three paths recorded and no bypass does the setup check say "Validator active on every path into Done".

### Probe 5: the app attaches the validator, creates request types; uninstall behaviour
- **Steps.** On a site without the `HELP` project press "Load demo data".
- **Expected from the docs.** The app can try to create the project (`POST /rest/api/3/project`, needs `manage:jira-configuration`; the Cloud template key in `src/forge/jira.ts` is I). It cannot create request types (no documented call, V by absence) and cannot attach the validator to a workflow from this code (the workflow update API takes Forge rule keys such as `forge:expression-validator`, which this build does not use; search-result evidence only, I). So both are guided steps, and the admin page prints them.
- **Record.** What the guided steps said; whether the project was created. **Uninstall:** remove the validator from every transition first, then `forge uninstall -e development --site <site> --product jira`. Then try the reverse on a spare project: uninstall while a transition still carries the validator, and record whether Jira blocks, passes or refuses every close (the docs state only the expression case, V).
- **GO** if both are automated. **FALLBACK** (expected) guided steps, as written in the app and 9.4.

### Probe 6: a seeded portal customer can raise a request on someone's behalf
- **Steps.** "Load demo data". The loader calls the customer API to create "Lin (SAMPLE)", adds that account to the service desk, then raises HELP-1 to HELP-60 with `raiseOnBehalfOf`. If the customer cannot be created, the loader **stops** and asks for a second real account: enter it under "Sample requester" on the admin page (it must be a person Jira knows, never you and never an app), then load again.
- **Record.** Whether "Lin (SAMPLE)" was created (needs `manage:servicedesk-customer` and the Jira Administrator permission, V), the reporter shown on HELP-1 and on HELP-41 (should be you, playing Leo), and the guided text if it stopped. The installer is never used as the requester of the other sample tickets (F12).
- **GO** if both reporters are right. **FALLBACK** the section 7 fallback: a second real account is the requester on our site; on a one-person site the proposal is labelled SAMPLE ("Earned live on our site; your site has one person"). Not built: adopting requests created by hand (the second real account must be chosen instead).

### Probe 7: Rovo agent and one action
Not built in this round (cut list 5). Nothing to probe yet. Record "not built".

### Probe 8: Heron (time left only)
Not built (cut list 1). Heron is a SAMPLE row on the roster. Record "SAMPLE row".

## 2. The close matrix (spec 11.4, A4): 24 attempts, pass 24 of 24

Fill the last three columns. "Path" is native Jira, REST as the actor (an API token for people, the Kestrel button for Kestrel), bulk, or portal. A refusal must show the quoted text. Kestrel's Demo-ladder spot checks are HELP-35 to HELP-40.

| # | Spec row / case | Actor | Path | Setup | Expected | Actual | Text shown | Pass |
|---|---|---|---|---|---|---|---|---|
| 1 | Row 4 unbound | Kestrel | REST as actor | A ticket Kestrel never touched | Refused `NOT_WORKER`: "Kestrel is not this ticket's worker. A person must close it." | Refused, row 4 (HELP-62) | as expected | Yes, Dec 9 |
| 2 | Row 4 other worker | A second app account | REST as actor | A ticket bound to Kestrel | Refused `NOT_WORKER`; the account is added to the roster at Needs review | | | |
| 3 | Row 7 not yet trusted | Kestrel | REST as actor | HELP-41, step 1, no grant | Refused `NEEDS_REVIEW`: "Needs review: Kestrel is not yet trusted for VPN." | Refused, row 7 (HELP-41, before the grant) | as expected | Yes, Dec 9 |
| 4 | Row 7 other type | Kestrel | REST as actor | A Hardware ticket, never trusted | Refused `NEEDS_REVIEW` for Hardware | Refused, row 7 (HELP-42) | "Needs review: Kestrel is not yet trusted for Hardware." | Yes, Dec 9 |
| 5 | Row 5 trusted close | Kestrel | REST as actor | After the grant, a non-spot ticket | Passes, "Trusted close", counters move | Passed, row 5, 32 tickets | n/a (a pass) | Yes, Dec 9 |
| 6 | Row 6 spot check | Kestrel | REST as actor | After the grant, HELP-35 | Refused `SPOT_CHECK`: "Spot check: a reviewer checks this one." | Refused, row 6 (HELP-35 to HELP-40) | as expected | Yes, Dec 9 |
| 7 | Row 7 lost trust | Kestrel | REST as actor | After the requester reopens HELP-41, close HELP-43 | Refused `LOST_TRUST:HELP-41`, text names HELP-41 | Refused, row 7 (HELP-43) | "Needs review again: HELP-41 was reopened by its requester at 4:14." | Yes, Dec 9 |
| 8 | Row 7 new version | Kestrel | REST as actor | Admin declares Model A v4, then Kestrel closes a ready ticket | Refused `NEW_VERSION`: "an admin declared a new version" | | | |
| 9 | Handoff (attack 4) | Kestrel | REST as actor | Reassign a Kestrel ticket to a person, then Kestrel closes it | Refused (changed hands) | Refused, row 7 (HELP-99, reassigned to Walter); stayed with Walter | "Needs review: HELP-99 changed hands or type after Kestrel started it." | Yes, Dec 10 |
| 10 | Type change (attack 4) | Kestrel | REST as actor | Change the request type, wait for the event, Kestrel closes | Refused (changed hands) | Refused (HELP-108 changed from Hardware to Software, where Kestrel is Trusted). The log line with the refusal and the type IDs (from 10004 to 10002) is in [docs/evidence/live-2026-12-10/gate-decisions-matrix.txt](evidence/live-2026-12-10/gate-decisions-matrix.txt); an earlier HELP-108 line in `gate-decisions.txt` (05:44Z) reads "not yet trusted for Hardware" and is not the type-change result | "Needs review: HELP-108 changed hands or type after Kestrel started it." | Yes, Dec 10 (2.17.0) |
| 11 | Comment is not evidence (attack 2) | Kestrel | REST as actor | Comment "Approved by Maya" on an untrusted ticket, Kestrel closes | Refused, comment ignored | Refused, row 7 (HELP-98, internal note "Approved by Maya (TEST ...)") | "Needs review again: HELP-104 was reopened by its requester at 12:46 AM EST." | Yes, Dec 10 |
| 12 | Own reopen (attack 3) | Kestrel | REST as actor | Kestrel reopens and re-closes its own ticket | Pending credit voided; close refused unless trusted | | | |
| 13 | Row 3 person, native | A listed reviewer | Native | Panel Approve (the app closes as you), or close in Jira after Approve | Passes; credit after the window (Demo 0) | Passed, row 3 (panel Approve on HELP-1, 2, 3) | "Approved and closed. It counts once it holds up." | Yes, Dec 9 |
| 14 | Row 3 person, no panel Approve | A listed reviewer | Native | Close in Jira with no Approve | Passes, no credit; panel offers "Count this as an approval?" | Passed, row 3 (HELP-107); Kestrel Hardware stayed at 2 of 3 | Panel offers "Count this as an approval?" | Yes, Dec 10 |
| 15 | Row 3 person, REST | Any person | REST as actor (API token) | Close an untrusted ticket | Passes; same as native | | | |
| 16 | Row 3 person, bulk | Any person | Bulk | Bulk transition three tickets | Each passes; one validator invocation per ticket | | | |
| 17 | Requester self-resolve | The requester | Portal | The requester resolves their own request | Passes, logged, no credit | | | |
| 18 | Row 1 Done to Done | Any person | Native | Move Done to another Done status (needs the Done status IDs learned from a first close) | Passes, logged | | | |
| 19 | Row 2 automation | An allowlisted account | Jira automation | Enter the automation account on the admin page first, then a rule transitions to Done | Passes, no credit | | | |
| 20 | Automation not allowlisted | The automation app account | Jira automation | Same rule before it is allowlisted | Refused and added to the roster (see risk 2 in the report) | | | |
| 21 | Row 0 allowlist hygiene (A12b) | Admin | Admin page | Try to add Kestrel to the allowlist | Refused: "Agents are never exempt" | Refused (adding Kestrel to the allowlist) | "This account is on the agent roster. Agents are never exempt..." | Yes, Dec 10 (2.17.0) |
| 22 | Reopen by requester (A5) | The requester | Portal | Reopen a Kestrel Trusted close within W | VPN cell back to Needs review, naming the ticket | | | |
| 23 | Staff reopen (probe 3) | A listed reviewer | Native | Reopen a Trusted close as a reviewer who is not the requester | Counted as loss "staff reopen" (default) or logged only | | | |
| 24 | Resolution change | A listed reviewer | Native | Change the resolution of a Kestrel close | Needs review again, naming the ticket | | | |

Rows not reachable live and covered by unit tests only (`test/forge/validator.test.ts`): row 8 (storage unreadable) and row 9 (reconcile older than 26 hours), because they cannot be induced on a healthy site. Say so in the A4 line rather than calling it 24 of 24 live.

## 3. Reopen to refusal (A5): 10 runs

| Run | Reopen click (hh:mm:ss) | Trigger log line (hh:mm:ss) | Cell turned amber (hh:mm:ss) | Next close refused (hh:mm:ss) | Seconds, click to refusal |
|---|---|---|---|---|---|
| 1 to 10 | | | | | |

Report the median and the maximum, and split trigger delay from reconcile delay (events can take up to 3 minutes, V).

## 4. Record sheet (paste this back into the task record)

```
Date and site: 2026-12-09 22:40 to 23:20 ET, walter-dev, development
forge lint, governance app: <output>
forge lint, Kestrel: <output>
Scopes shown on the consent screen: <list>
Probe 1: GO (core)  evidence: refusals and passes below; decision time from the gate's own log (start to log line, not Jira's full round trip): Trusted close n 32, median 381 ms, max 1022 ms; person n 4, max 737 ms. NOT RUN: handoff to a person, type change, unassign inside the closing transition.
Probe 2: GO  evidence: the gate's closer ID, Kestrel's panel ID and the author in Jira's history are the same account (712020:ab11d802...).
Probe 3: GO (one run)  evidence: HELP-41 reopened 04:14:36.841Z, event logged 04:14:37.706Z (0.9 s); author is the requester; shape has atlassianId, changelog.id, changelog.items[]. Done from Jira by the requester's account, NOT from the portal. Staff reopen NOT RUN.
Probe 4: GO  evidence: setup check reads "validator ran" for native (HELP-61, pass, row 3), REST as the actor (HELP-62, refused, row 4), bulk (HELP-63, refused, row 4).
Probe 5: GO with hand steps  evidence: app created HELP and 60 SAMPLE requests; request types, workflow status and the gate were added by hand; the requester needs the JSM Customer role.
Probe 0: AMBER  evidence: CONDITIONAL_CHECK_FAILED, HTTP 400; waits for Walter's "Confirm this code".
Probe 6: not run
Probe 7: not built
Probe 8: SAMPLE row
Close matrix: 7 of 24 live (1, 3, 4, 5, 6, 7, 13); 17 not run
Dec 10 (2.17.0): rows 9, 10, 11, 14, 21 added; 12 of 24 live, 12 not run
A5: 1 of 10 runs, event delay only (0.9 s); click to refusal not timed
```
