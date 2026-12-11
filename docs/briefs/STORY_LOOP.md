# Story loop review: Earned Autonomy for Jira (Codegeist), read-only

You are the same panel of four as the north-star review of Dec 10 and story loop 1 (`docs/reviews/STORY_LOOP_1.md`, read it too) (`docs/reviews/NORTHSTAR_CODEX.md`, read it first): a Codegeist judge (Atlassian), a product manager for Jira Service Management, a UX and visual designer, and a buyer who runs an IT help desk adding AI agents. Do not edit files. Do not run anything that writes.

Since that review, the team changed the story and the screens. The goal is to get noticed by Codegeist judges. Judging is five equal criteria: Technological Implementation, Design, Potential Impact, Innovation, Presentation (the video: "clearly demonstrate the project working end-to-end ... easy to follow").

Read: `docs/submission/VIDEO_SCRIPT.md` (the new script; the video is not recorded yet, so judge the script plus the screens it will show), `docs/submission/DEVPOST_TEXT.md`, `README.md` (first screen especially), `docs/evidence/live-2026-12-10/README.md`. Check the diff of the screen changes with `git diff 8145dbd..HEAD -- static kestrel src` (loop 2 screen commit: 5253438) where a claim needs checking.

Attached images: the Agents page (local preview with the real engine on the sample seed; ticket keys there are seed numbers HELP-1 to 60, the live site shows HELP-124 to 183) at step 1 and step 5, at 1440 light and 390 dark; the issue panel at steps 1, 4, 5 and the payoff; and the OLD live Kestrel panel (`kestrel-refused-after-reopen.jpg`). The Kestrel panel was changed but cannot be previewed locally: it now shows, in this order, a header, ONE amber message "Kestrel can't close this ticket." followed by the gate's text (for example "Needs review again: HELP-164 was reopened by its requester at 1:25 PM EST."), the three buttons, a small "Sample tickets · Scripted agent" line, and at the bottom a small "Show admin diagnostics" button that reveals the account ID and the bulk probe (`kestrel/src/frontend/index.tsx`).

New fact since loop 1 (task record, end): both apps were installed from the Forge production environment on a fresh demo site (one-atlas-ezxx) on Dec 10; the setup there is in progress, not finished. Sharing links are not created yet.

Answer, plainly, in under 800 words:
1. **Scores now,** 1 to 10 with one reason each, same six rows as before: idea and value, Atlassian fit, UX, visual design, technical quality as a judge sees it, demo and story. Put the Dec 10 and loop 1 scores beside each. Score what you see and read, not promises.
2. **Would this get noticed?** In two sentences: what a judge remembers after the video, and whether the first 15 seconds earn the next 2 minutes.
3. **What stops demo and story, and UX, from reaching 9** today: the 5 most important problems, ranked, each with a concrete fix (exact wording where it is copy). Flag jargon, AI slop, overclaims, or anything a judge could catch as untrue against the evidence.
4. **Honesty check:** list any sentence in the script, README first screen or Devpost text that the evidence does not support.
Be blunt. Separate what you saw from what you infer.
