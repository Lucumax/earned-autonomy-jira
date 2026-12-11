# Gap hunt parts 1 and 5 (Codex, Wed Dec 9 2026, screenshots from e160455)

## PART 1 · Design review

### 1. What I could and could not open

- Opened all 40 PNGs in `docs/shots`: Roster steps 1, 2, 4, 5 and J4, HELP-41 steps 1, 4, 5 and Payoff, and HELP-43 step 6. Each had 1440×900 and 390×844 captures in both themes.
- Read SPEC §§1, 2, 5.2, 7, 8 and 15 and opened `c1_roster_hero.png` and `c2_moment_of_loss.png`.
- Unavailable: contact-sheet `index.html`, separate fold captures, other route/step combinations, widths 1920, 1536, 1366, 1280 and 320, and a live URL. Fold and fit judgments apply to the two captured viewports.

### 2. Findings

| # | Severity (P0 blocks, P1 hurts, P2 polish) | Route | Width and theme | Screenshot file | What is wrong (one sentence) | Exact fix | File type (CSS / JS-text / HTML-structure / data) | Minutes |
|---|---|---|---|---|---|---|---|---:|
| 1 | P1 | HELP-41 | Both widths, both themes | `panel_help-41_step5_1440_dark.png` | The green “Close allowed” reads as permission for the reopened ticket. | Rename “Last decision” to “Before the reopen”; use neutral styling for that historical result and retain “Trusted close.” | JS-text / CSS | 20 |
| 2 | P1 | HELP-41, HELP-43 | Both widths, both themes | `panel_help-43_step6_390_light.png` | The reviewer’s next move sits below metadata and the chart, making the validator feel like a dead end. | Put “Approve” and the two secondary actions immediately after the refusal reason, above metadata and history. | HTML-structure | 25 |
| 3 | P1 | Roster | 390, both themes | `roster_step5_390_dark.png` | The final point keeps its teal styling and loses its label, so the reopen looks like a routine uptick and the J4 plateau looks like a duplicate. | Put “HELP-41 reopened” or “New version declared” in a dedicated caption below the last point; make that point amber and keep its value. | CSS / HTML-structure | 30 |
| 4 | P1 | Roster | Both widths, both themes | `roster_step4_1440_light.png` | The roughly 146 px desktop plot and “Down from 44” comparison soften the relief of the 41-to-9 drop. | Make the desktop plot area 220 px tall and put “41 → 9 after grant” next to the current count, retaining 44 as the starting point on the chart. | CSS / JS-text | 35 |
| 5 | P1 | Roster | 390, both themes | `roster_step2_390_light.png` | The first meaningful product action, “Grant Trusted for VPN,” sits below the chart and two policy pills. | At 600 px and below, place the proposal and grant button between the counters and the chart. | HTML-structure / CSS | 20 |
| 6 | P1 | HELP-41 | Both widths, both themes | `panel_help-41_steppayoff_1440_light.png` | “Closed” and “Needs review” look like contradictory ticket statuses, while “Count it” pulls focus from Leo’s recovery. | Caption the badge “Kestrel · VPN”; place “Closed by Maya after review” beside Leo’s final reply and style “Count it” as secondary. | HTML-structure / CSS | 25 |
| 7 | P2 | HELP-41, HELP-43 | 1440, both themes | `panel_help-41_step4_1440_light.png` | The issue column ends hundreds of pixels before the panel, leaving a half-empty layout. | Keep issue context and the panel verdict side by side; make the trust history span both columns below them. | CSS / HTML-structure | 40 |
| 8 | P2 | Roster | 390, both themes | `roster_step4_390_light.png` | Twelve similarly rounded, shadowed cards give the roster a template feel and push the waiting tickets far down. | Use one card per agent with three flat, labeled status rows; keep color, icon and label in each row. | CSS / HTML-structure | 40 |
| 9 | P2 | All | 390, both themes | `roster_step1_390_light.png` | Preview controls look roughly 30 px high, and chart captions are visibly smaller than the body. | Give visible phone controls a 44 px minimum target; move step jumps into a picker and set chart captions to 14 px. | CSS / HTML-structure | 35 |

### 3. What is already good

- The step-2 proposal and separate grant action make Maya’s authority believable. Step 4 shows six VPN spot checks and three Hardware reviews still waiting.
- HELP-41 gives the failure a human consequence through Leo’s reply. HELP-43 names the same reopened ticket in its refusal and carries the story forward.
- J4 shows the scope of the reset through Kestrel’s two revoked grants and Heron’s retained VPN trust.
- The bird illustrations distinguish the agents. Words and icons carry status in both themes.

### 4. The three changes that would raise the first impression most

1. Give the opening roster a compact baseline and a named next action. The step-1 chart currently leaves more than 120 px of blank plotting space where the roster could start.
2. Match the concept roster’s immediate 41-to-9 read by pairing the drop with the grant and putting the remaining work within reach on mobile.
3. Match the loss concept’s proximity of cause and consequence. Put Leo’s reply, the loss of VPN trust, and the human review action ahead of historical decisions and metadata.

## PART 5 · First-screen misread

### 1. Files opened

Cropped these full-page files in memory to 1440×900 or 390×844. I used HELP-41 as the next route because it is the first named ticket tab. The captures force each theme, so default theme behavior was unverified.

- Roster: `roster_step1_1440_light.png`, `roster_step1_1440_dark.png`, `roster_step1_390_light.png`, `roster_step1_390_dark.png`
- HELP-41: `panel_help-41_step1_1440_light.png`, `panel_help-41_step1_1440_dark.png`, `panel_help-41_step1_390_light.png`, `panel_help-41_step1_390_dark.png`

### 2. 10-second read

**Desktop.** This looks like a Jira Service Management dashboard for desk leads who review work done by agents. I see 44 items needing attention, and I’d try Step 2 to see how the team reduces that queue.

**Phone.** This looks like a Jira Service Management preview where a desk lead checks work done by agents, and 44 items are waiting. I’d tap Step 2 because the row of numbers is the only visible clue about what to do next.

### 3. Misread table

| # | Severity (P0 false impression, P1 confusing, P2 polish) | Width and theme | Screenshot file | What is on screen (exact text or element) | What a judge would think | What it should say or show | Exact fix | File type (CSS / JS-text / HTML-structure) | Minutes |
|---|---|---|---|---|---|---|---|---|---:|
| 1 | P0 | 1440, both | `panel_help-41_step1_1440_light.png` | “Can't move HELP-41 to Done” | The workflow blocks my team from closing the ticket. | Kestrel’s attempt was refused and a listed reviewer can close it. | Headline “Kestrel’s close was refused”; put “A listed reviewer can close HELP-41” directly beneath it. | JS-text | 10 |
| 2 | P1 | Both widths, both themes | `roster_step1_390_light.png` | “NEEDS YOU, FROM THE ENGINE”, one dot, “SAMPLE” under 44 | The chart is waiting for data, or the sample label applies only to 44. | An engine-run demo using seeded Jira tickets, at its starting point. | Label the entire hero “Engine-run demo · Sample tickets”; collapse the one-point plot to “44 tickets awaiting review at start.” | JS-text / CSS | 25 |
| 3 | P1 | Both widths, both themes | `roster_step1_1440_dark.png` | “Agents” and “Trust is granted by a person” | This is an agent directory with a general trust rating. | The grant controls who can close each ticket type. | Replace the opening paragraph with “Review agent work before it closes. Grant agents close authority by ticket type.” | JS-text | 10 |

### 4. Missed or buried

- **P1 · Roster, 390, both themes · `roster_step1_390_dark.png`.** Four first-read candidates compete: preview controls, “Agents,” 44 and 0. The text is readable without zoom and shows no overlap, but the roster is below the fold and the reachable step buttons give no action cue. Promote Step 2 as “See the approvals” and put step jumps and theme controls behind “Preview controls.” **HTML-structure / CSS · 30 min.**
- **P1 · HELP-41, both widths and themes · `panel_help-41_step1_390_light.png`.** On phone, the refusal and reviewer action are below the fold; on desktop, the refusal is visible and approval still requires scrolling. Move the panel’s decision and approval above the phone’s issue metadata and above the chart at both widths. **HTML-structure · 25 min.**

### 5. The single change that would most improve the first 10 seconds

Make the opening hero a starting state with a next action: **“44 tickets awaiting review”** with **“Engine-run demo · Sample tickets”** and one prominent **“See the approvals”** button leading to Step 2.
