# Render notes, draft 9 (2026-12-13)

`out/earned_autonomy_d9.mp4` sha256 `9d6a015453066449e543f11a40e96b75893114531a3315bf4250b8dec4de70e1`, 226.80 s, 1920x1080, 30 fps. d8 sha256 unchanged (`b4ac3008504886eb...`).

## New lines (characters)
- 16 (175): Rovo lists each agent's VPN status: Kestrel, sample agents Heron and Wren.
- 17 (118): why HELP-42, a Hardware ticket, was refused.
- 18 (115): both tools read; asked to approve Kestrel it declines; granting stays with people.
- 19 (192): MCP test client listed and called the two tools on our production install; off by default, admin turns it on, we did for this test, then off.
Total 600.

## Voice
ElevenLabs Alice, 0.95, one synthesis, no re-take. 600 characters sent (text field; neighbouring lines go as unbilled context). Clips 14.24, 9.20, 8.95, 14.59 s; peaks -1.5 to -0.6 dBFS, no clipping; -21.2 to -21.7 LUFS, same as existing clips. Measured only, not heard.

## Checks (all PASS)
- Duration 226.8 s (limit 295); 1080p, 30 fps, audio present.
- Cue starts vs silencedetect, shots 2 to 22: max 0.014 s.
- Seven decoded new-segment frames read by eye: right frame, chip, caption, legible; no email, token or account ID.
- Old sections: frames before 113 s match d8; audio correlation 0.99997 (also after the +48.633 s shift); only the "What we built" card differs, on purpose.
- d8 sha256 same before and after.

## Notes
- MCP frames are the raw 1280x609 captures, cropped, not stretched.
- The Agents page frame has no column heading.
- Answers say "Spot check: 6 fixed"; the page says "about 1 in 5".
- The SRT is built from the real timeline; d8's drifts early by up to about 4.5 s.

## Draft 9b (after Codex review), `out/earned_autonomy_d9b.mp4`
sha256 `970bae2138c471d91c1e0d7390f3cd6d6cd125bd1b4deffe5f3ec7713a5d3e16`, 223.80 s. d9 kept for comparison.
- Line 19 re-voiced (166 chars): "MCP clients can read the same record. Access starts off. We turned it on, called both tools on our production install with a standard test client, then turned it off." Clip 11.56 s, peak -1.0 dBFS, -21.8 LUFS, no clipping. Characters sent in total: 766 (600 + 166); no other line re-voiced.
- s18 chip: "People grant trust on the Agents page and approve closes in the ticket panel."
- s19 caption (all three images): "one-atlas-ezxx · production 2.2.0 · Dec 13 2026 · Kestrel scripted · Heron, Wren sample agents"; chip unchanged. f37 now two crops (call pane, then call plus result), switches at 4.5 s and 7.8 s from the clip's pauses.
- s16 roster crop: Kestrel and Heron names plus the VPN cells only.
- Rerun checks all PASS: cue starts within 0.020 s, old-section audio correlation 0.99998, frames <= 0.4 diff, d8 sha unchanged. Contact sheet `out/contact_d9b.jpg`; SRT `out/earned_autonomy_d9b.en.srt`.

## Drafts 9c, 9d, 9e (Dec 14 2026)
- 9c: a personal surname was hidden in three shots (a visible grey bar in the Rovo reply and the MCP result, a shorter crop on the roster); the roster chip became "Agents page · Kestrel and Heron's VPN statuses". The raw captures that show the surname are kept locally and are not in this repository; `frames_live_d9c/` holds the two covered copies. Rendering drafts that use the withheld raw captures is therefore not possible from this repository alone.
- 9d: card numbers updated to 842 automated tests and build 2.3.0; the footage line keeps "production build 2.2.0, Dec 13", the build it was recorded on.
- 9e (final): card line "Rerun: fresh free site, production build 2.3.0, guided setup (Dec 14)".
- No new voice after 9b: decoded audio of 9c, 9d and 9e is identical to 9b. Final file: `earned_autonomy_d9e.mp4`, sha256 `b145ed538b24393f4043a3ca2e017e31c21158ed5822009151f666311f013c4a`, 223.80 s.
