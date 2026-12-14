# P3 MCP report (2026-12-12)

V = seen, I = inferred. Evidence: `docs/evidence/bonus-2026-12/mcp/`. Results taken on development 2.28.0 (commit 2f0e5c3).

**Verdict: GO for `rovo:mcp`**, with one open item.

- **Probe app (V):** consent "Read, Write, and Search" (one site) accepted. One tool, `probe-echo_development`. Context has no account ID; `principal.accountId` is present; `asUser()` read 200. Switch turned back OFF (screenshot).
- **Principal is the consenting user (I):** the probe could not prove it without a new scope. The real app answered every call, never "I cannot read the record right now.", so its principal-equals-`myself` check passed (I: from the A13 design, code not re-read).
- **Earned Autonomy (V):** switch enabled for this app only and left ON; consent identical in shape (Walter-dev only), accepted. `tools/list`: exactly `who-can-close_development` and `why-refused_development`, read-only by description.
- **who-can-close (V):** VPN, Hardware, Software match the Agents page; unknown type returns the known types.
- **why-refused (V):** HELP-159 and HELP-193 give the A13 dated wording; HELP-147 gives "No refusal is available..."; HELP-1 and HELP-99999 give "You can't see that ticket."; malformed input gives "Tell me a ticket key."
- **No write (V):** Agents page counts, statuses and text identical before and after; forge logs show ten tool lines, no storage, write or error line.
- **Open (I):** the VPN answer says Heron has "Spot check: 6 fixed, labelled DEMO FIXTURE" (page: "about 1 in 5"), and HELP-159's text says "a reviewer checks this one". Check boundary 7 and B.5: could the asker see both in Jira?
- **Not run:** step D (no fixture), a comparison with the ticket panel (it is the Kestrel actor with write buttons; I did not click them), a non-owner caller.
- **Account note (V):** the owner (admin of both orgs) was the account with the teal avatar; the other account has no access to one-atlas-ezxx.
- **Changes (V):** probe switch OFF; Earned Autonomy (development) switch ON; two Inspector grants (stored tokens went with the closed tab; Inspector processes stopped). No production, Kestrel, push or probe deploy.
