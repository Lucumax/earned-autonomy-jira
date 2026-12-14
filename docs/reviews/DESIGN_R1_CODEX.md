1. **P1 · Admin setup, empty site** · `admin_first_run_outline.txt`  
   Quick start highlights step 1, but the first primary button performs step 4. Put **Load demo data** inside the active step’s callout and give only that step’s action primary styling. When the loader asks for request types, show the three names and **Resume demo load** together so the judge knows where to return after creating them. [src/admin/index.tsx](/C:/Walter/AI%20Agents/.worktrees/eaj-design/src/admin/index.tsx:83)

2. **P1 · Admin setup, loader recovery** · `admin_first_run_outline.txt`  
   Step 1 promises project creation without surfacing the Kestrel prerequisite, and the fallback requester field sits near the bottom of the page. State the Kestrel prerequisite in step 1. When the loader pauses, show the existing Kestrel confirmation or roster fields inside its result. If sample customer creation fails, show the existing **Sample requester** field there, followed by **Resume demo load** after saving. [src/admin/index.tsx](/C:/Walter/AI%20Agents/.worktrees/eaj-design/src/admin/index.tsx:63)

3. **P1 · Admin setup, verification** · `admin_first_run_outline.txt`  
   Nine equally weighted “Missing” lines make routine empty-site states look like immediate blockers, and the three transition statuses appear twice. Keep **Not yet verified** visible with a **Show verification details** control. Inside, put each transition result beside the path test controls, the storage result beside its self-test button, and the remaining checks below. Show any detected validator bypass in the visible summary. [src/admin/index.tsx](/C:/Walter/AI%20Agents/.worktrees/eaj-design/src/admin/index.tsx:121)

4. **P1 · HELP-43 ticket panel, 390 px dark** · `panel_help-43_step6_390_dark.png`  
   The reviewer reaches **Approve** only after a full-width warning, a nested refusal card, and four lines explaining Jira’s dialog. Keep the refusal wording in place, render the separate trust-loss banner as a compact amber-accented line, and move the Jira-dialog explanation below the review buttons. The buttons should follow the refusal reason directly. [PanelView.tsx](/C:/Walter/AI%20Agents/.worktrees/eaj-design/static/agents-ui/src/components/PanelView.tsx:33) and [theme.css](/C:/Walter/AI%20Agents/.worktrees/eaj-design/static/agents-ui/src/theme.css:337)

5. **P1 · Agents summary, 390 px light and dark** · `roster_step5_390_light.png`, `roster_step5_390_dark.png`  
   The mobile summary drops the caveat that the 32 closes include tickets reopened since, so 32 reads like a count of tickets still closed. Show the existing `.hero-note` below **closed by Kestrel** at widths up to 520 px, at 14 px with normal wrapping. [theme.css](/C:/Walter/AI%20Agents/.worktrees/eaj-design/static/agents-ui/src/theme.css:440)

6. **P1 · Agents queue chart, 390 px light and dark** · `roster_step5_390_light.png`, `roster_step5_390_dark.png`  
   The last line of “after Kestrel retries” falls outside the chart card and nearly touches the next pill. On narrow charts, calculate the bottom inset from the last rendered caption baseline and reserve 16 px below it. The staggered three-line caption in step 5 needs a 120 px inset instead of the current 96 px. [NeedsChart.tsx](/C:/Walter/AI%20Agents/.worktrees/eaj-design/static/agents-ui/src/components/NeedsChart.tsx:35)

7. **P2 · Agents queue, 390 px dark** · `roster_step1_390_dark.png`  
   `HELP-45` breaks across two lines despite open space to its right, and the adjacent ticket links have text-height tap targets. At widths up to 800 px, let `.q-keys` span both grid columns and make `.q-link` an inline-flex target at least 44 px tall, with wrapping between ticket keys. Set `.hero-queue` to a 44 px minimum height too. [theme.css](/C:/Walter/AI%20Agents/.worktrees/eaj-design/static/agents-ui/src/theme.css:313)

8. **P2 · Agents matrix, 1280 px light** · `roster_step5_1280_light.png`  
   Twelve individually rounded, shadowed cells inside a rounded outer card make the matrix look like a generic card grid and interrupt comparison across each row. At desktop widths, remove the individual `.agent` and `.tile` shadows and radii, close the grid gaps, and use 1 px cell dividers with the existing status icons and fills. [theme.css](/C:/Walter/AI%20Agents/.worktrees/eaj-design/static/agents-ui/src/theme.css:265)

### What is already good

- At 1440 × 900, the Agents title, queue trend, and step 2 grant action fit on the first screen. The chart makes the drop from 41 to 9 easy to see.
- The bird portraits make agents quick to find, and the status words, icons, and colors stay recognizable across light and dark themes.
- HELP-41’s payoff makes both outcomes clear. Maya closed this ticket after fixing it, and Kestrel’s future VPN tickets require review.