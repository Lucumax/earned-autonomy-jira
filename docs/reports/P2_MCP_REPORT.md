# P2 MCP probe report (2026-12-11)

V = seen, I = inferred. Evidence: `docs/evidence/bonus-2026-12/probes/7e_*`.

**Verdict 7e: FALLBACK (provisional; the call was NOT RUN).** **7b over MCP: NOT RUN.**

- **Admin (V):** Connected apps > "EA bonus probe" > TOOLS > "Expose tools to MCP-compatible apps": "Allow MCP-compatible apps to use this app's tools. Enabling this gives access to perform any action the app is capable of, on behalf of users." Per app only. Confirm dialog, then Enabled. **Now ON for EA bonus probe on one-atlas-ezxx only; left on.**
- **Endpoint (V):** `https://mcp.atlassian.com/forge/abf794ad-eeb1-450d-b899-b64399b2d1db`. Inspector 2.19.0 connected and OAuth discovery redirected to `auth.atlassian.com/consent`.
- **Consent (V):** "MCP Inspector is requesting access to EA bonus probe"; callback `http://127.0.0.1:6274/oauth/callback`; site one-atlas-ezxx; "Permissions: Read, Write, and Search". No scope or tool list. **I did not Accept**: "Write" exceeds the brief (read Jira work, probe-echo only). I: generic wording; the manifest has only `read:jira-work`.
- **Not run:** tools/list, tools/call, who the call ran as, context contents, `asUser()` over MCP, forge logs. No probe-app change.
- **walter-dev (V):** the same switch shows for Earned Autonomy (dev, 2.27.0), Disabled, although walter-dev has no Rovo. Not clicked.
- **app.rovo (V):** no `@forge/manifest` version (13.7.0 to 13.11.0-next.4, plus experimentals) allows `app.rovo`; AppSchema has no such key. CLI 14.2.0 uses 13.7.0; latest CLI 16.1.0 uses 13.10.0. No first version exists yet.
- **Edge (V/I):** the Inspector printed "Opening browser" and the default browser is Edge; whether it left an Edge page is unknown. All steps used Chrome; Edge untouched. Inspector processes stopped by pid; Chrome tabs closed.
- **Walter must do:** Accept the consent himself in Chrome (restart the Inspector with `MCP_AUTO_OPEN_ENABLED=false`, open `http://127.0.0.1:6274`, Connect), or tell the coordinator the "Read, Write, and Search" wording is acceptable so a worker finishes steps 2 and 3.

Commit: the one that contains this file (hash in the hand-back message).
