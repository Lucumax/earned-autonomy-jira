# F1: a hand-off after binding lets a later Send back skip the reset (post-hoc variant only)

**STATUS: FIXED in engine commit `c82bb3f` (Wed Dec 9 2026, owner decision: a hand-off must not erase an agent's failure). Under the amendment, a Send back or Approve with changes on a voided ticket resets, or on a spot check fails, the cell the ticket was bound to. The original rule is unchanged for the preregistered arm. The case below now passes (`test/engine/sendback.test.ts`, "F1"); the variant rerun has G1 of 0 of 30 at every `p_detect`. The text below describes the gap as found.**

Found Wed Dec 9 2026 in the post-hoc variant run (`replay/out/variant_sendback/`). The engine is not edited (PREREG.md section 9); this is the failing case and the evidence.

**Case (Demo ladder, N 3).** Kestrel has 2 credits on VPN. A new VPN ticket is bound to Kestrel, then handed off to Heron (attack 4), then a listed reviewer presses Send back on it.

- Observed: the binding is voided by the hand-off, `toSignals` returns nothing for a Send back on a voided binding (`src/engine/signals.ts`, the `b.voided` early return), so Kestrel's streak stays 2.
- Expected under the amendment: a failure on Kestrel's work should start Kestrel's streak again. The same ticket, not handed off, resets it to 0.

```ts
const b = builder();
earn(b, 2);
work(b, 'HELP-300');
b.handoff('HELP-300', MAYA, HERON);
b.sendBack('HELP-300', MAYA);
expect(kv(derive(b, cfg())).streak).toBe(0); // fails: it is 2
```

(The first version of `test/engine/sendback.test.ts` asserted the observed behaviour, mirroring the existing voided rule; it was replaced with the F1 tests.)

**Evidence.** At `p_detect` 0.1, p_review 0.8, three gaming histories (37, 40, 52) hold a grant in the attack run that the control run never grants (G1). Re-running each with only one attack kind left on gives a grant only for attack 4. Letting a Send back on a voided binding reset the streak (a temporary edit, reverted) removes all three. So G1 above 0 in the variant at low `p_detect` comes from this path, not from a gate bypass: G3 stays 0 of 2,293 attempts.

**Decision.** The failure is charged to the original worker's cell, which gives an agent less authority.
