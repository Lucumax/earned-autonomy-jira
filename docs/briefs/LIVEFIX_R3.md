# Fix round 3 (small, final) after docs/reviews/CODEX_LIVEFIX_R3.md and live tests of Dec 10

Rule for this round: the result must have LESS code than before in seed.ts and kestrel/src/actions.ts. Where recovery logic keeps failing review, remove the recovery and tell the person plainly. Failing test first for each accepted item. Constraints as in LIVEFIX_R1.md.

1. **Config: ACCEPT.** Read config after (under) the revision used for the conditional write, everywhere, rebuild included; retry on mismatch.
2. **Admin first opener: ACCEPT.** Every privileged write checks committed membership inside the same conditional write; controls render from committed membership.
3. **Grant: ACCEPT, small.** First prove with a test what happens when a reopen dated before the grant arrives after it: it must remove trust. Then reread only the proposal's own tickets just before committing.
4. **Lost create (recovery and orphan): REMOVE.** No adoption by title at all. If a create has no clear answer, Load stops and says which sample title may exist twice and to check the list; Reset never touches a ticket without a recorded ID and names any unresolved slot. Delete the matching-window code.
5. **Lease: ACCEPT.** One helper checks lease time immediately before every Jira write; progress saves require ownership.
6. **Load during an unfinished Reset: ACCEPT.** Load refuses and says to finish Reset. Chunked rebuild: DECLINED (60 sample tickets; note the limit in README).
7. **Old partial history: DECLINED.** Only our own dev site ever had that state, and Reset clears it. Remove phase inference if nothing else needs it.
8. **Kestrel hand-back: REMOVE.** Kestrel reads the ticket; already its own or assigned to a person: no assign call. Unassigned: assign. No hand-back. Note in README: a person assigning in the same instant can be overwritten by the demo script; the gate still decides every close.
9. **Chart: ACCEPT.** A caption needs matching event evidence (agent, type, interval); otherwise "Now".
10. **Live, HELP-107:** a listed reviewer closed it in Jira with no Approve. The panel said "Closed by Walter Guevara after review." That is untrue. Say "Closed by X." and use "after review" only when an Approve matches this close (payload.ts:482).
11. **Live, same ticket:** the closed ticket still shows "Kestrel's close was refused. A listed reviewer can close HELP-107." as the last decision. For a closed ticket the latest fact leads; an older refusal may stay below, in the past tense, without the instruction.
12. README: update the test count, live status (docs/PROBES.md section 2 and docs/evidence/), and known limits. Plain words; no claim beyond the evidence.

Full suite, type checks, UI build, screenshots script. Log under Round 3 in docs/reviews/LIVEFIX_LOG.md. No forge CLI, no push. Report in under 250 words, with lines removed and added per file.
