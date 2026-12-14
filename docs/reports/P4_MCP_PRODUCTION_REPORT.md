# P4 MCP on production report (2026-12-13)

V = seen, I = inferred. Evidence: `docs/evidence/bonus-2026-12/mcp-production/`. Times: machine clock ET.

**Verdict: PASS.**

- **Switch (V):** production Earned Autonomy 2.2.0, one-atlas-ezxx, owner account. Disabled, enabled 11:28, left on until about 11:35:50, now **Disabled** (read back).
- **Consent (V, 11:30):** "Read, Write, and Search", one site (One-atlas-ezxx), same as Dec 12. Accepted once.
- **Tools (V):** exactly `who-can-close` and `why-refused` (no `_development` suffix). Both readOnlyHint true, destructiveHint false, idempotentHint true.
- **Calls (V, 11:30:46 to 11:33:27):** nine, all real answers, no fail-closed line. Eight answers matched the corresponding PROD1 Rovo answers word for word, and the malformed-input case was exercised only in MCP. Page roster text agrees.
- **No write (V):** Agents page identical before (11:29) and after (11:34). `forge logs -e production`: nine tool lines, no storage, decision or error line.
- **Open (I):** "Spot check: 6 fixed, labelled DEMO FIXTURE" in answers versus "about 1 in 5" on the page (as P3).
- **Frames (V):** f36_prod.jpg (in `docs/evidence/bonus-2026-12/mcp-production/`) and f37, no URL, token or email. f37 is committed as the redacted `docs/submission/video/frames_live_d9c/f37_prod_raw_1280x609_redacted.png`; the unredacted f37 is kept locally (shows a personal name or account ID). Window would not grow past 609 px of page, so a 56 px background strip was repeated to reach 1280x665 (raw files kept; f36's is in the same evidence folder).
- **Account (V):** the browser opened on the other account (no admin on one-atlas-ezxx); I used "Switch account" to the owner and switched back at the end.
- **Not run:** ticket panel comparison, non-owner caller.
- **Cleanup (V/I):** Clear OAuth done locally, server revoke returned 400 (I: grant may persist at Atlassian). Inspector stopped by pid.
