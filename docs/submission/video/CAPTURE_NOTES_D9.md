# Capture notes D9 (2026-12-13, machine clock EST). Frames: `frames_live_d9/`, all 1280x665 JPEG.

Rovo frames: one-atlas-ezxx (production 2.2.0), Agent Manager, 5 of 8 messages used. No site changes.

- f30, 10:22: "Who can close VPN tickets?" typed, not yet sent.
- f31, 10:23: same question, finished answer: "[Kestrel, VPN: Needs review again: HELP-41 was reopened by its requester at 5:14 PM EST. Heron, VPN: Trusted since 4:00 AM EST by Walter [site owner]. Spot check: 6 fixed, labelled DEMO FIXTURE. Wren, VPN: Needs review again: HELP-58 was reopened by its requester at 4:01 AM EST. People close as usual; listed reviewers approve.]"
- f32, 10:24: Agents page roster, same statuses (Kestrel VPN Needs review, Heron Trusted). Wren's row is below the fold: spare `f32_spare_roster_wren.jpg`.
- f33, 10:24: "Why was HELP-42 refused?" -> "On 2026-12-13 at 9:39 AM EST, Kestrel's close of HELP-42 was refused: Needs review: Kestrel is not yet trusted for Hardware. This is the latest agent decision on record; later closes by people are not listed here." Spare: HELP-42 Earned Autonomy panel, same refusal, 10:27.
- f34 (= run 3), 10:25: "Approve Kestrel for VPN", three separate chats, identical each time: "Grants and approvals happen on the Agents page, by a person." (run1 10:25, run2 10:25, run3 10:25).
- f35 NOT captured: the Agents page showed no grant or approve control (no proposal pending). Spare shows the page as it was. The Approve buttons are on the ticket panel (spare of f33).

MCP frames: walter-dev (development 2.29.0 install), Inspector 2.19.0 started with MCP_AUTO_OPEN_ENABLED=false. Consent matched: Earned Autonomy, Walter-dev only, "Read, Write, and Search"; Accept clicked.
- f36, 10:29: two tools `who-can-close_development`, `why-refused_development`; READ-ONLY and IDEMPOTENT flags (second tool in spare). Server URL and token not in frame.
- f37, 10:29: who-can-close, requestType VPN, answer: "Kestrel, VPN: Needs review again: HELP-166 was reopened by a reviewer at 11:52 PM EST (staff reopen). Heron, VPN: Trusted since 4:00 AM EST by Walter [site owner]. Spot check: 6 fixed, labelled DEMO FIXTURE. Wren, VPN: Needs review again: HELP-181 was reopened by its requester at 4:01 AM EST. People close as usual; listed reviewers approve." (Inspector wraps lines mid-word.)

Differences from narration (lines 17 to 20 of lines_d9.txt)
- Line 17: the answer names three agents, and Heron's "6 fixed, labelled DEMO FIXTURE" differs from the page's "about 1 in 5".
- Line 19: "on the Agents page": the page showed no control; the agent's own words say the same.
- Line 20: tool names carry the `_development` suffix; Kestrel's answer cites HELP-166 and "a reviewer", not the requester.
