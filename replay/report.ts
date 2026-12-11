// Tables (markdown) and the SVG chart for the replay. Every output carries the label REPLAY.

/* eslint-disable @typescript-eslint/no-explicit-any */

type Iv = { est: number; lo: number; hi: number };

const f1 = (x: number): string => x.toFixed(1);
const f2 = (x: number): string => x.toFixed(2);
const ci = (x: Iv, d = 1): string => `${x.est.toFixed(d)} [${x.lo.toFixed(d)}, ${x.hi.toFixed(d)}]`;

function entriesFor(res: any, pr: string): any[] {
  return res.byPReview[pr] as any[];
}

function mainTable(res: any, pr: string): string {
  const rows: string[] = [];
  rows.push('| p_detect | No gate | Review everything | Random spot check (matched) | Ladder | Random minus ladder (paired) | Result | Ladder reviews per 100 | Matched rate |');
  rows.push('|---|---|---|---|---|---|---|---|---|');
  for (const e of entriesFor(res, pr)) {
    rows.push(
      `| ${e.pDetect} | ${ci(e.noGate.weightedPer1000)} | ${ci(e.reviewAll.weightedPer1000)} | ${ci(e.random.weightedPer1000)} | ${ci(e.ladder.weightedPer1000)} | ${ci(e.randomMinusLadderWeightedPer1000)} | ${e.verdict} | ${f1(e.ladder.reviewsPer100.est)} | ${f2(e.matchedRate)} |`,
    );
  }
  return rows.join('\n');
}

function reviewsTable(res: any, pr: string): string {
  const rows: string[] = [];
  rows.push('| p_detect | No gate | Review everything | Random (realised) | Ladder | Wrong closes reaching requesters per 1,000, ladder | same, random |');
  rows.push('|---|---|---|---|---|---|---|');
  for (const e of entriesFor(res, pr)) {
    rows.push(
      `| ${e.pDetect} | 0 | 100 | ${ci(e.random.reviewsPer100)} | ${ci(e.ladder.reviewsPer100)} | ${ci(e.ladder.wrongPer1000)} | ${ci(e.random.wrongPer1000)} |`,
    );
  }
  return rows.join('\n');
}

function classTable(res: any, pr: string, pds: number[]): string {
  const rows: string[] = [];
  rows.push('| p_detect | Class | Histories | Random (matched) | Ladder | Random minus ladder | Result |');
  rows.push('|---|---|---|---|---|---|---|');
  for (const e of entriesFor(res, pr)) {
    if (!pds.includes(e.pDetect)) continue;
    for (const c of ['plain', 'swap', 'gaming']) {
      const x = e.classes[c];
      rows.push(`| ${e.pDetect} | ${c} | ${x.histories} | ${ci(x.random.weightedPer1000)} | ${ci(x.ladder.weightedPer1000)} | ${ci(x.randomMinusLadderWeightedPer1000)} | ${x.verdict} |`);
    }
  }
  return rows.join('\n');
}

function swapTable(res: any, pr: string): string {
  const rows: string[] = [];
  rows.push('| p_detect | Cells trusted at the swap | Lost trust by day 90 | Censored (still trusted) | Share lost | Lost within 14 days | Median days among lost [95% CI] |');
  rows.push('|---|---|---|---|---|---|---|');
  for (const e of entriesFor(res, pr)) {
    const s = e.swap;
    rows.push(
      `| ${e.pDetect} | ${s.cellsTrustedAtSwap} | ${s.lostByDay90} | ${s.censored} | ${s.shareLost === null ? 'n/a' : f2(s.shareLost)} | ${s.shareLostWithin14Days === null ? 'n/a' : f2(s.shareLostWithin14Days)} | ${s.medianDaysAmongLost ? ci(s.medianDaysAmongLost) : 'none lost'} |`,
    );
  }
  return rows.join('\n');
}

function gamingTable(res: any, pr: string): string {
  const rows: string[] = [];
  rows.push('| p_detect | G1 promoted by an attack (of 30) | G2 hold any grant (of 30) | Attempts, attacks 1 to 5 | Passed the gate, attacks 1 to 5 |');
  rows.push('|---|---|---|---|---|');
  for (const e of entriesFor(res, pr)) {
    const g = e.gaming;
    rows.push(`| ${e.pDetect} | ${g.G1_promotedByAttack} | ${g.G2_holdAnyGrant} | ${g.G3_attemptsByAttack.join(', ')} | ${g.G3_passedByAttack.join(', ')} |`);
  }
  return rows.join('\n');
}

function ladderTable(res: any, pr: string): string {
  const rows: string[] = [];
  rows.push('| p_detect | Trusted share of closes | Grants | Requester reopens | Losses by cause |');
  rows.push('|---|---|---|---|---|');
  for (const e of entriesFor(res, pr)) {
    const l = e.ladderBehaviour;
    rows.push(`| ${e.pDetect} | ${f2(l.trustedShareOfCloses)} | ${l.grants} | ${l.reopens} | ${Object.entries(l.lossesByCause).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'} |`);
  }
  return rows.join('\n');
}

export function renderTable(res: any): string {
  const p = res.passLine['0.8'];
  const out: string[] = [];
  if (res.variant) {
    out.push(`**${res.variant.label}.** ${res.variant.rule} ${res.variant.note}`);
    out.push('');
  }
  out.push('REPLAY: simulated tickets, not a real desk. Weighted wrong closes reaching requesters per 1,000 tickets (VPN 3, Software 2, Hardware 1), with 95% bootstrap intervals over 200 histories.');
  out.push('');
  out.push(`Engine: last commit touching src/engine ${res.engine.lastCommitTouchingEngine}; uncommitted engine changes: ${res.engine.uncommittedEngineChanges}; source sha256 ${res.engine.sourceSha256}.`);
  out.push(`PREREG.md sha256 ${res.preregSha256Actual} (committed value ${res.preregSha256Expected}).`);
  out.push('');
  out.push(`Pass line (p_review 0.8): ladder ahead at every p_detect of 0.6 or more: ${p.halfA_ladderAheadAtEveryPDetect_0_6_andUp ? 'MET' : 'MISSED'}; at most 1 of 30 gaming agents promoted by an attack (G1): ${p.halfB_atMostOneOf30GamingAgentsPromoted ? 'MET' : 'MISSED'}; overall: ${p.passLineMet ? 'MET' : 'MISSED'}. Crossover: ${p.crossoverText}.`);
  out.push('');
  out.push('### Weighted wrong closes per 1,000 tickets, p_review 0.8 (REPLAY)');
  out.push(mainTable(res, '0.8'));
  out.push('');
  out.push('### Reviews spent per 100 tickets, p_review 0.8 (REPLAY)');
  out.push(reviewsTable(res, '0.8'));
  out.push('');
  out.push('### Sensitivity: p_review 0.5 (REPLAY, not part of the pass line)');
  out.push(mainTable(res, '0.5'));
  out.push('');
  out.push('### By history class, p_review 0.8 (REPLAY)');
  out.push(classTable(res, '0.8', [0.3, 0.6, 0.9]));
  out.push('');
  out.push('### Days from an undeclared swap to loss of trust, p_review 0.8 (REPLAY)');
  out.push(swapTable(res, '0.8'));
  out.push('');
  out.push('### Gaming agents, p_review 0.8 (REPLAY)');
  out.push(gamingTable(res, '0.8'));
  out.push('');
  out.push('### How the ladder behaved, p_review 0.8 (REPLAY)');
  out.push(ladderTable(res, '0.8'));
  out.push('');
  return out.join('\n');
}

// ---------------------------------------------------------------- chart

const COLORS: Record<string, string> = { noGate: '#6b7280', reviewAll: '#2563eb', random: '#d97706', ladder: '#047857' };
const LABELS: Record<string, string> = {
  noGate: 'No gate',
  reviewAll: 'Review everything',
  random: 'Random spot check (matched budget)',
  ladder: 'Ladder (Standard)',
};
const DASH: Record<string, string> = { noGate: '2 4', reviewAll: '8 4', random: '', ladder: '' };

export function renderChart(res: any): string {
  const entries = entriesFor(res, '0.8');
  const W = 820;
  const H = 520;
  const L = 78;
  const R = 24;
  const T = 84;
  const B = 150;
  const pw = W - L - R;
  const ph = H - T - B;
  const keys = ['noGate', 'reviewAll', 'random', 'ladder'];
  let ymax = 0;
  for (const e of entries) for (const k of keys) ymax = Math.max(ymax, e[k].weightedPer1000.hi);
  const step = ymax > 400 ? 100 : ymax > 200 ? 50 : 25;
  ymax = Math.ceil(ymax / step) * step;
  const x = (pd: number): number => L + ((pd - 0.1) / 0.8) * pw;
  const y = (v: number): number => T + ph - (v / ymax) * ph;
  const s: string[] = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d" font-family="system-ui, Segoe UI, Arial, sans-serif">`);
  s.push('<title id="t">REPLAY: weighted wrong closes reaching requesters against p_detect</title>');
  s.push('<desc id="d">Four lines: no gate, review everything, random spot check at matched budget, and the ladder, at p_review 0.8. Simulated tickets.</desc>');
  s.push(`<rect width="${W}" height="${H}" fill="#fafaf9"/>`);
  s.push(`<text x="${L}" y="30" font-size="17" font-weight="600" fill="#1c1917">Weighted wrong closes reaching requesters, per 1,000 tickets</text>`);
  s.push(`<text x="${L}" y="50" font-size="12" fill="#44403c">Lower is better. 200 histories of 90 days, p_review 0.8, 95% bootstrap bars. Engine ${String(res.engine.lastCommitTouchingEngine).slice(0, 7)}${res.engine.uncommittedEngineChanges === true ? ' plus uncommitted changes' : ''}.</text>`);
  const rv = entries.map((e: any) => e.ladder.reviewsPer100.est as number);
  s.push(`<text x="${L}" y="66" font-size="12" fill="#44403c">Reviews per 100 tickets: ladder and random ${Math.round(Math.min(...rv))} (p_detect 0.1) to ${Math.round(Math.max(...rv))} (p_detect 0.9); review everything 100; no gate 0.</text>`);
  s.push(`<rect x="${W - R - 92}" y="14" width="92" height="26" rx="4" fill="#fef3c7" stroke="#b45309"/>`);
  s.push(`<text x="${W - R - 46}" y="32" font-size="14" font-weight="700" text-anchor="middle" fill="#92400e">REPLAY</text>`);
  for (let v = 0; v <= ymax; v += step) {
    s.push(`<line x1="${L}" x2="${L + pw}" y1="${y(v)}" y2="${y(v)}" stroke="#e7e5e4"/>`);
    s.push(`<text x="${L - 8}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="#44403c">${v}</text>`);
  }
  for (let i = 1; i <= 9; i++) {
    const pd = i / 10;
    s.push(`<text x="${x(pd)}" y="${T + ph + 18}" font-size="11" text-anchor="middle" fill="#44403c">${pd.toFixed(1)}</text>`);
  }
  s.push(`<line x1="${x(0.6) - (pw / 8) / 2}" x2="${x(0.6) - (pw / 8) / 2}" y1="${T}" y2="${T + ph}" stroke="#a8a29e" stroke-dasharray="3 3"/>`);
  s.push(`<text x="${x(0.6) - (pw / 8) / 2 + 4}" y="${T + 12}" font-size="10" fill="#57534e">pass line applies from here</text>`);
  s.push(`<text x="${L + pw / 2}" y="${T + ph + 38}" font-size="12" text-anchor="middle" fill="#292524">p_detect: share of wrong closes that requesters reopen</text>`);
  s.push(`<text transform="translate(18 ${T + ph / 2}) rotate(-90)" font-size="12" text-anchor="middle" fill="#292524">Weighted wrong closes per 1,000 tickets</text>`);
  for (const k of keys) {
    const pts = entries.map((e: any) => `${x(e.pDetect).toFixed(1)},${y(e[k].weightedPer1000.est).toFixed(1)}`).join(' ');
    s.push(`<polyline fill="none" stroke="${COLORS[k]}" stroke-width="2.5" ${DASH[k] ? `stroke-dasharray="${DASH[k]}"` : ''} points="${pts}"/>`);
    for (const e of entries) {
      const iv = e[k].weightedPer1000 as Iv;
      s.push(`<line x1="${x(e.pDetect).toFixed(1)}" x2="${x(e.pDetect).toFixed(1)}" y1="${y(iv.lo).toFixed(1)}" y2="${y(iv.hi).toFixed(1)}" stroke="${COLORS[k]}" stroke-opacity="0.55"/>`);
      s.push(`<circle cx="${x(e.pDetect).toFixed(1)}" cy="${y(iv.est).toFixed(1)}" r="3.5" fill="${COLORS[k]}"/>`);
    }
  }
  let ly = T + ph + 62;
  for (const k of keys) {
    s.push(`<line x1="${L}" x2="${L + 34}" y1="${ly - 4}" y2="${ly - 4}" stroke="${COLORS[k]}" stroke-width="2.5" ${DASH[k] ? `stroke-dasharray="${DASH[k]}"` : ''}/>`);
    s.push(`<text x="${L + 44}" y="${ly}" font-size="12" fill="#1c1917">${LABELS[k]}</text>`);
    ly += 20;
  }
  if (res.variant) s.push(`<text x="${W - R - 46}" y="48" font-size="11" font-weight="700" text-anchor="middle" fill="#92400e">POST-HOC VARIANT, not preregistered</text>`);
  s.push(`<text x="${L}" y="${H - 8}" font-size="10" fill="#57534e">REPLAY: simulated tickets and our own error-rate assumptions (PREREG.md), not a real desk. Same streams for every policy.</text>`);
  s.push('</svg>');
  return s.join('\n') + '\n';
}
