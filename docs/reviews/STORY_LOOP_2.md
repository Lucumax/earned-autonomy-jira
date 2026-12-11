## 1. Scores now

| Dimension | Dec 10 | Loop 1 | Now | Reason |
|---|---:|---:|---:|---|
| Idea and value | 8 | 8 | **8** | A help desk can give an agent room to handle routine work by ticket type. The savings still come from a scripted queue and simulations. |
| Atlassian fit | 8 | 8 | **8** | A Forge validator changes what can close inside JSM. The saved requester reopen happened in Jira. The customer portal path still needs proof. |
| UX | 6 | 7 | **8** | The payoff now separates Maya’s close from Kestrel’s future permissions and removes the approval-credit prompt. The reopened ticket still leads with **Approve**. |
| Visual design | 7 | 8 | **8** | The stepped chart and amber reopen marker read quickly on desktop. On mobile, the long sample roster buries the queue. |
| Technical quality as a judge sees it | 7 | 7 | **8** | The saved Jira run proves the second refusal, and both production apps installed on a fresh site. Setup is incomplete and sharing links are pending. |
| Demo and story | 6 | 8 | **8** | Leo gives the story a beginning and an ending. The saved live run stops at the second refusal. |

I saw the new roster and issue panel in preview, the old Kestrel panel in Jira, and the revised Kestrel panel in source. The task record documents the owner’s fresh-site install. [Live run](docs/evidence/live-2026-12-10/README.md) · [Task record](docs/TASK_RECORD.md)

## 2. Would this get noticed?

A judge will remember that Leo reopened one VPN ticket and Jira used that ticket to explain why Kestrel couldn’t close a different one. Yes, the first 15 seconds earn the next two minutes on paper, provided the recording makes the first refusal readable at video size.

## 3. What keeps demo and UX below 9, ranked

1. **The ending needs a live take.** Record the current build with separate requester and reviewer accounts. Show Leo reopening HELP-164, the amber refusal on HELP-166 naming HELP-164, and Maya closing HELP-164 after the staged repair. Let “I’m in. Thanks.” land on screen before the end card.
2. **The reopened ticket invites the wrong click.** Step 5 still makes **Approve** primary after Leo says he’s locked out. Make **Close after fixing** primary for that case, with no approval credit. Replace “Kestrel lost Trusted for VPN” with “Kestrel’s VPN tickets need review again.”
3. **A judge would hit a setup wall.** The fresh install reached an admin screen with ten “Missing” lines and a hand-pasted Kestrel account ID. Find Kestrel automatically, show the next setup step, then have a fresh admin complete the run from the sharing links.
4. **The video asks viewers to hunt for the evidence.** Crop to the chart and Kestrel’s VPN and Hardware cells. At nine, show “6 fixed spot checks + 3 Hardware tickets.” In the product, make grouped ticket rows expandable. The current range links only open the endpoints.
5. **The voiceover slips into product jargon.** Open with “Leo needs VPN on his first day. Kestrel, our scripted agent, tries to close his ticket.” Replace “a person on the granter list” with “Maya is authorized to let Kestrel close VPN tickets.” Drop “Check less, on evidence.” It reads like filler.

## 4. Honesty check

- **Script.** “The help desk’s AI agent” conflicts with the scripted-actor disclosure. “Maya checks three” shows approvals of sample tickets. “Maya fixes it herself” and Leo’s reply are staged beats awaiting capture. HELP-164/166 are the next recording’s keys. The saved Dec 10 run used HELP-104/106.
- **README and Devpost.** The headline says permission goes away “when a customer reopens one.” Use “When Jira processes a requester’s reopen of an agent-closed ticket within 30 days, that ticket type returns to review.” Devpost’s 0.9 seconds measured event arrival in one run. Time to visible refusal is still unmeasured.
- **README.** “Every path into Done” outruns the native, REST and bulk checks on the configured workflow. The install row needs the owner-run production install, unfinished setup and pending links. The lead image still points to loop 1. Label it as preview or replace it with a current Jira capture.
- **Devpost.** “Most desks end up at one of two extremes” lacks buyer evidence. “A person checks its work” promises more than the gate observes. “The same events, configuration and stored state give the same answer” also needs evaluation time and current Jira inputs. “The demo runs the same way each time” should say “Kestrel follows a fixed script.” The install placeholder still says production deployment is needed.