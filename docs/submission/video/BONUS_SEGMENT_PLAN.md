# Bonus segment plan (draft 9). Plan only: nothing rendered, synthesised, spent or uploaded.

## 1. Measured (V) and estimated (E)
- `earned_autonomy_d8.mp4`: 178.2 s (ffprobe), 1920x1080, 30 fps, sha256 `b4ac3008504886eb...c5fe`. Speech 164.4 s over 2,192 chars: 13.33 chars/s. Shot = speech + 0.4 s (cards 0.6 s); end card 5 s. Shot starts (from `alice_final/timings.json`) match silencedetect within 0.03 s.
- Budget to 4:55 (295 s): 116.8 s free. No trim needed; no existing line re-voiced (0 chars).

## 2. Placement
Between s15 (Leo's reopened ticket, ends 113.0 s) and "What we built". New lines are 16 to 19; old 16 to 18 become 20 to 22, unchanged.

## 3. New lines (E: 13.33 chars/s plus 0.4 s pad)
- 16, who can close VPN: 144 chars, shot 11.2 s, starts 113.0 s.
- 17, why refused: 119 chars, 9.3 s, 124.3 s.
- 18, read-only: 135 chars, 10.5 s, 133.6 s.
- 19, MCP (optional): 119 chars, 9.3 s, 144.1 s.

## 4. Frames
Existing frames: 1280x665 Chrome viewport screenshots (page only), JPEG in `frames_live`; `render.py` crops, scales up to 3x, adds chip, captions, 3% push-in, 8-frame crossfades. Capture new ones the same way, answer complete, question and whole answer in view:
- f30 to f32 (s16): Agent Manager with the question typed; the answer; the Agents page roster moments later (same numbers).
- f33 (s17): why-refused answer for a ticket with a saved refusal.
- f34, f35 (s18): write request declined (3 runs; show only if all decline, else drop) and the Agents page with person-only controls.
- f36, f37 (s19): MCP Inspector tools list and one call; crop out server URL, token, account ids.
Text at least about 28 px at 1920 (E); crops are guesses.

## 5. Render and verify (after Walter approves the spend)
1. Voice dir: copy `alice_final/sNN.wav`, rename old 16 to 18 as s20 to s22, remap `timings.json`. 2. `ONLY_LINES=16,17,18,19` with `tts_elevenlabs.py` (Alice `Xb7hH8MSUJpSbSDYk0k2`, speed 0.95). 3. Clear every `TBD_` and `placeholder`; `render.py --script d9 --voice-dir <dir>` in the worktree. 4. ffprobe at most 295 s; silencedetect starts within 0.05 s of plan; decode and read a frame at each cue and image change; d8 sha256 unchanged.

## 6. Variants (E)
- A, Rovo only: delete line 19 and shot s19 (render finds wavs by shot id, so no renaming). 209 s (3:29). Synthesise 398 chars.
- B, with MCP: 219 s (3:39). Synthesise 517 chars. Both are under the 1,000-char approval threshold.

## 7. Risks
- Rovo unverified on production: drop the segment; d8 stays. MCP alone is dev-only evidence.
- The model may paraphrase or fail closed; check the claim "same record" by eye.
- Frames from another site and date: captions and the tag use `TBD_SITE`; card s20's "Footage" and "733 tests" rows may be stale.
- MCP verified on production: line 19's second sentence changes (about 60 chars).
- On walter-dev the answers also name Heron and Wren, and Kestrel's VPN status cites HELP-166, not HELP-164.
