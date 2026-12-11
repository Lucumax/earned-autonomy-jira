## 1. North star

**Agents earn the right to close one kind of Jira ticket at a time, and a customer reopen sends that work back to human review.**

**Saw.** On the development site, Kestrel’s VPN close was refused, three approvals and a human grant cleared the way for 32 closes, and a requester reopen caused the next refusal to name HELP-104. The queue went from 41 to 9, then back to 10. The run used sample tickets and a scripted actor. [Live evidence](<C:/Walter/AI Agents/Lucumax/earned-autonomy-jira/docs/evidence/live-2026-12-10/README.md>)

**Judgment.** The build delivers the idea. The script gives away the second refusal before showing the first, then spends 42 seconds on version admin, scrolling tests, and replay. By minute two, Leo’s still locked out. Open on his comment, show refuse → grant → allow → reopen → refuse in order, then let Maya fix his ticket.

## 2. Scores now and in 12 days

| Dimension | Now and why | Reach and one change |
|---|---|---|
| Idea and value | **8** — It makes review workload adjustable by ticket type. | **9** — Get one desk lead to quantify the review burden on a real queue. |
| Atlassian fit | **8** — A Forge validator changes what can close inside JSM. Rovo is absent. | **9** — Prove a requester’s portal reopen changes the next Jira decision. |
| UX | **6** — The next action competes with status and history. | **8** — Put the verdict and next action first in the issue panel. |
| Visual design | **7** — The roster scans well, but the impact story breaks across screens. | **8** — Fit the queue drop and reopen marker in one Jira viewport. |
| Technical quality | **7** — The live gate has evidence, but a fresh judge install is unproven. | **9** — Have an unfamiliar admin reproduce the sequence from production links. |
| Demo and story | **6** — The rewind and technical detour bury the payoff. | **9** — Record one chronological Jira walkthrough. |

## 3. Would I install it?

**Pilot on a copy of one high-volume queue.** The buying reason is giving reviewers time back while retaining a way to restore review when a customer is still stuck. The strongest objection is whether the savings justify changing a live workflow. The stricter replay still reviews **83–90 of every 100 tickets**, and the 41-to-9 drop comes from a scripted scenario. The pitch has the right pain. Lead with time spent checking routine work and measure reviewer minutes in the pilot. [Benchmark](<C:/Walter/AI Agents/Lucumax/earned-autonomy-jira/BENCHMARK.md>)

## 4. Five screen fixes, ranked

1. **Live refusal is buried.** The account ID and bulk probe dominate HELP-106, and the reason appears twice. Lead with one amber message: “Kestrel can’t close this VPN ticket. The requester reopened HELP-104.” Link the ticket and show who can close this one.
2. **The headline metric overclaims.** “Reviews you no longer do” counts successful agent closes even after a reopen. Use “9 tickets awaiting review” with a “View queue” action, and make “32 closed by Kestrel” secondary.
3. **The chart smooths over the reversal.** Replace the curve with labelled steps and show **41 → 9 → 10**, marking the reopen in amber. Keep the numbers and cause visible together.
4. **The mobile panel mixes ticket status with agent permission.** “Closed,” “Needs review,” and “Count it” appear together after Maya fixes the ticket by hand. Put the verdict first, label the permission “Future VPN tickets require review,” and tuck approval credit behind an explicit confirmation that the agent’s fix held up.
5. **The roster makes viewers decode fixtures.** Keep Kestrel’s VPN and Hardware cells side by side. Replace “Demo ladder,” “held up,” and “grant close authority” with “3 approvals required in this demo” and “Let Kestrel close VPN tickets.” The rule codes and “5.3 row 5” read like a developer tool. The copy problem is internal jargon.

## 5. Cut for judges

Cut the test-runner montage, admin version walkthrough, sample Heron/Wren rows, repeated badges, and preview controls. Hide probe inputs and account IDs behind admin diagnostics. Keep the replay in the write-up and skip Rovo. Show “Sample tickets · Scripted agent” once where viewers can read it.

## 6. Next 12 days, ordered by points gained per hour

1. **2h — Fix claims and narration.** Reconcile the README with the live run. Say “once Jira processes the reopen,” call the six spot checks fixed for the demo, and drop “People are never blocked.”
2. **6–8h — Prove judge installation.** Start this dependency today. Get production sharing approval, then have a fresh admin install both apps and complete the sequence by Dec 18.
3. **4–6h — Fix the two screens used in the video.** Make the refusal and queue change legible at recording size. Recheck Grant feedback after the recorded ten-second wait.
4. **2h — Get buyer evidence.** Ask one help-desk lead for weekly review volume, minutes per review, and what would earn a pilot.
5. **12–16h — Finish live verification and record the frozen build.** Finish the open matrix cases, including version change, and time ten portal reopen-to-refusal runs. The record currently shows **12 of 24** matrix cases and one event-delay measurement. Leave Dec 22 for submission buffer. [Probes](<C:/Walter/AI Agents/Lucumax/earned-autonomy-jira/docs/PROBES.md>) · [Task record](<C:/Walter/AI Agents/Lucumax/earned-autonomy-jira/docs/TASK_RECORD.md>)