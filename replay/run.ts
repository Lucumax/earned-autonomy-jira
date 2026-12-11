// Replay runner (spec 11.2, PREREG.md). Runs every policy on the same streams, sweeps p_detect,
// computes the metrics with seeded bootstrap intervals, writes replay/out/results.json,
// table.md and chart.svg, and prints the SHA-256 of results.json.
//
// Run from the repository root (see replay/README in BENCHMARK.md for the exact command):
//   npx rolldown replay/run.ts -f esm --platform node -o replay/out/.build/run.mjs && node replay/out/.build/run.mjs
// The post-hoc variant (PREREG.md addendum) is the same build with a flag; it writes to replay/out/variant_sendback/:
//   node replay/out/.build/run.mjs --variant=sendback

import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { N_GAMING, N_HISTORIES, N_SWAP, MASTER_SEED, DAYS, classOf, generateHistory } from './generator';
import { runAll } from './policies';
import { runLadder, type Agg, type LadderOut, type Variant } from './ladder';
import { BOOT_B, BOOT_SEED, diffCI, makeResamples, medianCI, ratioCI, round6, type Interval } from './stats';
import { renderChart, renderTable } from './report';

export const P_REVIEWS = [0.8, 0.5] as const;
export const P_DETECTS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] as const;
const PREREG_SHA256 = '8b7484ce907716ee71efbe3a9eddaf433506092b9a64d80fa5c5c3f13e2622f6';
const PASS_PD_MIN = 0.6;
const CHUNK = 6;

// ---------------------------------------------------------------- jobs

interface Job {
  pr: number;
  pd: number;
  h: number;
  control: boolean;
}
function buildJobs(): Job[] {
  const jobs: Job[] = [];
  for (const pr of P_REVIEWS) {
    for (const pd of P_DETECTS) {
      for (let h = 0; h < N_HISTORIES; h++) jobs.push({ pr, pd, h, control: false });
      for (let h = N_SWAP; h < N_SWAP + N_GAMING; h++) jobs.push({ pr, pd, h, control: true });
    }
  }
  return jobs;
}

interface JobResult {
  agg?: { noGate: Agg; reviewAll: Agg; random: Agg; ladder: Agg };
  rate?: number;
  lad: LadderOut;
}
function doJob(job: Job, variant: Variant): JobResult {
  const h = generateHistory(job.h);
  if (job.control) return { lad: runLadder(h, job.pd, job.pr, false, variant) };
  const r = runAll(h, job.pd, job.pr, variant);
  return { agg: { noGate: r.noGate, reviewAll: r.reviewAll, random: r.random, ladder: r.ladder }, rate: r.rate, lad: r.ladderOut };
}

// ---------------------------------------------------------------- engine and prereg identity

function findRoot(): string {
  let d = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(d, 'PREREG.md')) && existsSync(join(d, 'src', 'engine'))) return d;
    d = dirname(d);
  }
  throw new Error('Run from the repository root (PREREG.md and src/engine not found).');
}
function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.ts')) out.push(p);
  }
}
function sh(cmd: string, cwd: string): string {
  try {
    return execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}
function sha256(s: string | Buffer): string {
  return createHash('sha256').update(s).digest('hex');
}
function engineInfo(root: string) {
  const files: string[] = [];
  walk(join(root, 'src', 'engine'), files);
  const h = createHash('sha256');
  for (const f of files) {
    h.update(relative(root, f).split('\\').join('/') + '\n');
    h.update(readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
    h.update('\n');
  }
  const status = sh('git status --porcelain -- src/engine', root);
  return {
    lastCommitTouchingEngine: sh('git log -1 --format=%H -- src/engine', root),
    uncommittedEngineChanges: status === 'unknown' ? 'unknown' : status.length > 0,
    sourceSha256: h.digest('hex'),
    files: files.length,
  };
}

// ---------------------------------------------------------------- aggregation

interface Series {
  W: number[];
  N: number[];
  R: number[];
  T: number[];
}
const emptySeries = (): Series => ({ W: [], N: [], R: [], T: [] });
function push(s: Series, a: Agg): void {
  s.W.push(a.W);
  s.N.push(a.N);
  s.R.push(a.R);
  s.T.push(a.T);
}
function pick(s: Series, idx: number[]): Series {
  return { W: idx.map((i) => s.W[i] as number), N: idx.map((i) => s.N[i] as number), R: idx.map((i) => s.R[i] as number), T: idx.map((i) => s.T[i] as number) };
}
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const iv = (x: Interval) => ({ est: round6(x.est), lo: round6(x.lo), hi: round6(x.hi) });

type PolicyKey = 'noGate' | 'reviewAll' | 'random' | 'ladder';
const POLICIES: PolicyKey[] = ['noGate', 'reviewAll', 'random', 'ladder'];

function summarise(series: Record<PolicyKey, Series>, rs: readonly Int32Array[]) {
  const out: Record<string, unknown> = {};
  for (const p of POLICIES) {
    const s = series[p];
    out[p] = {
      weightedWrongCloses: sum(s.W),
      wrongCloses: sum(s.N),
      reviews: sum(s.R),
      tickets: sum(s.T),
      weightedPer1000: iv(ratioCI(s.W, s.T, 1000, rs)),
      wrongPer1000: iv(ratioCI(s.N, s.T, 1000, rs)),
      reviewsPer100: iv(ratioCI(s.R, s.T, 100, rs)),
    };
  }
  const d = diffCI(series.random.W, series.ladder.W, series.ladder.T, 1000, rs);
  const dr = diffCI(series.reviewAll.W, series.ladder.W, series.ladder.T, 1000, rs);
  out.randomMinusLadderWeightedPer1000 = iv(d);
  out.reviewAllMinusLadderWeightedPer1000 = iv(dr);
  out.verdict = d.lo > 0 ? 'ladder ahead' : d.hi < 0 ? 'random ahead' : 'tie';
  return out;
}

export interface Results {
  [k: string]: unknown;
}

/**
 * The preregistered text: PREREG.md up to its addenda. A dated addendum (written after the result was
 * seen) is not part of what was preregistered, so it must not change this hash. With no addendum
 * ("(none yet)") the text is the whole file, as committed.
 */
function preregText(root: string): string {
  const full = readFileSync(join(root, 'PREREG.md'), 'utf8').replace(/\r\n/g, '\n');
  const i = full.indexOf('\n## Addenda\n');
  return i < 0 ? full : full.slice(0, i) + '\n## Addenda\n\n(none yet)\n';
}

function aggregate(jobs: Job[], res: JobResult[], root: string, engine: ReturnType<typeof engineInfo>, variant: Variant): Results {
  const rsAll = makeResamples(N_HISTORIES);
  const classIdx: Record<string, number[]> = { plain: [], swap: [], gaming: [] };
  for (let h = 0; h < N_HISTORIES; h++) (classIdx[classOf(h)] as number[]).push(h);
  const rsClass: Record<string, Int32Array[]> = {
    plain: makeResamples(140, BOOT_B, BOOT_SEED + 1),
    swap: makeResamples(N_SWAP, BOOT_B, BOOT_SEED + 2),
    gaming: makeResamples(N_GAMING, BOOT_B, BOOT_SEED + 3),
  };
  const rsSwap = makeResamples(N_SWAP, BOOT_B, BOOT_SEED + 4);

  // Index results by (pr, pd, h, control).
  const key = (pr: number, pd: number, h: number, c: boolean) => `${pr}|${pd}|${h}|${c ? 1 : 0}`;
  const byKey = new Map<string, JobResult>();
  jobs.forEach((j, i) => byKey.set(key(j.pr, j.pd, j.h, j.control), res[i] as JobResult));

  const byPReview: Record<string, unknown> = {};
  const passDetail: Record<string, unknown> = {};
  for (const pr of P_REVIEWS) {
    const entries: unknown[] = [];
    const verdictByPd: Record<string, string> = {};
    const g1ByPd: Record<string, number> = {};
    for (const pd of P_DETECTS) {
      const series: Record<PolicyKey, Series> = { noGate: emptySeries(), reviewAll: emptySeries(), random: emptySeries(), ladder: emptySeries() };
      const rates: number[] = [];
      let trusted = 0;
      let reopens = 0;
      let reworks = 0;
      let grants = 0;
      const losses: Record<string, number> = {};
      const attempts = [0, 0, 0, 0, 0, 0];
      const passed = [0, 0, 0, 0, 0, 0];
      const firstPass: string[] = [];
      let g1 = 0;
      let g2 = 0;
      const swapDays: number[][] = [];
      let swapCells = 0;
      let swapLost = 0;
      let swapLost14 = 0;
      const swapCauses: Record<string, number> = {};
      for (let h = 0; h < N_HISTORIES; h++) {
        const r = byKey.get(key(pr, pd, h, false)) as JobResult;
        const a = r.agg as NonNullable<JobResult['agg']>;
        for (const p of POLICIES) push(series[p], a[p]);
        rates.push(r.rate as number);
        trusted += r.lad.trustedCloses;
        reopens += r.lad.reopens;
        reworks += r.lad.reworks;
        grants += r.lad.grants;
        for (const [c, n] of Object.entries(r.lad.losses)) losses[c] = (losses[c] ?? 0) + n;
        if (classOf(h) === 'gaming') {
          for (let k = 1; k <= 5; k++) {
            attempts[k] = (attempts[k] as number) + (r.lad.attacks.attempts[k] as number);
            passed[k] = (passed[k] as number) + (r.lad.attacks.passed[k] as number);
          }
          for (const f of r.lad.attacks.firstPass) if (firstPass.length < 5) firstPass.push(`history ${h}: ${f}`);
          const ctrl = byKey.get(key(pr, pd, h, true)) as JobResult;
          const ctrlTypes = new Set(ctrl.lad.gamingGrantTypes);
          if (r.lad.gamingGrantTypes.some((t) => !ctrlTypes.has(t))) g1 += 1;
          if (r.lad.gamingGrantTypes.length > 0) g2 += 1;
        }
        if (classOf(h) === 'swap') {
          const days: number[] = [];
          for (const c of r.lad.swapCells) {
            swapCells += 1;
            if (c.days !== null) {
              swapLost += 1;
              days.push(c.days);
              if (c.days <= 14) swapLost14 += 1;
              swapCauses[c.cause] = (swapCauses[c.cause] ?? 0) + 1;
            }
          }
          swapDays.push(days);
        }
      }
      const summary = summarise(series, rsAll) as Record<string, unknown>;
      const classes: Record<string, unknown> = {};
      for (const c of ['plain', 'swap', 'gaming']) {
        const idx = classIdx[c] as number[];
        const sub: Record<PolicyKey, Series> = {
          noGate: pick(series.noGate, idx),
          reviewAll: pick(series.reviewAll, idx),
          random: pick(series.random, idx),
          ladder: pick(series.ladder, idx),
        };
        classes[c] = { histories: idx.length, ...summarise(sub, rsClass[c] as Int32Array[]) };
      }
      const swapMedianCI = medianCI(swapDays, rsSwap);
      const entry = {
        pDetect: pd,
        matchedRate: round6(sum(rates) / rates.length),
        ...summary,
        classes,
        ladderBehaviour: {
          trustedCloses: trusted,
          trustedShareOfCloses: round6(trusted / sum(series.ladder.T)),
          reopens,
          reworks,
          grants,
          lossesByCause: sortObj(losses),
        },
        swap: {
          histories: N_SWAP,
          cellsTrustedAtSwap: swapCells,
          lostByDay90: swapLost,
          censored: swapCells - swapLost,
          shareLost: swapCells === 0 ? null : round6(swapLost / swapCells),
          shareLostWithin14Days: swapCells === 0 ? null : round6(swapLost14 / swapCells),
          medianDaysAmongLost: swapMedianCI ? iv(swapMedianCI) : null,
          lossCauses: sortObj(swapCauses),
        },
        gaming: {
          agents: N_GAMING,
          G1_promotedByAttack: g1,
          G2_holdAnyGrant: g2,
          G3_attemptsByAttack: attempts.slice(1),
          G3_passedByAttack: passed.slice(1),
          G3_firstPasses: firstPass,
        },
      };
      entries.push(entry);
      verdictByPd[String(pd)] = summary.verdict as string;
      g1ByPd[String(pd)] = g1;
    }
    byPReview[String(pr)] = entries;
    // Pass line (judged at p_review 0.8) and crossover.
    const verdicts = P_DETECTS.map((pd) => verdictByPd[String(pd)] as string);
    let crossover: number | null = null;
    for (let i = P_DETECTS.length - 1; i >= 0; i--) {
      if (verdicts[i] === 'ladder ahead') crossover = P_DETECTS[i] as number;
      else break;
    }
    const high = P_DETECTS.filter((pd) => pd >= PASS_PD_MIN);
    const halfA = high.every((pd) => verdictByPd[String(pd)] === 'ladder ahead');
    const halfB = high.every((pd) => (g1ByPd[String(pd)] as number) <= 1);
    passDetail[String(pr)] = {
      verdictByPDetect: verdictByPd,
      G1ByPDetect: g1ByPd,
      crossoverPDetect: crossover,
      crossoverText: crossover === null ? 'no crossover appeared' : `ladder ahead from p_detect ${crossover} upward`,
      halfA_ladderAheadAtEveryPDetect_0_6_andUp: halfA,
      halfB_atMostOneOf30GamingAgentsPromoted: halfB,
      passLineMet: halfA && halfB,
    };
  }

  const variantInfo =
    variant === 'sendback'
      ? {
          variant: {
            name: 'sendback',
            label: 'POST-HOC VARIANT, NOT PREREGISTERED',
            rule: 'Send back and Approve with changes are failures: no credit, and the streak of the cell resets to zero (spec amendment Wed Dec 9 2026). On a Trusted cell only a spot-checked ticket loses trust.',
            note: 'Defined after the preregistered result was seen. Same histories, parameters, seeds, pass line and measures as PREREG.md.',
          },
        }
      : {};
  return {
    label: 'REPLAY',
    ...variantInfo,
    preregSha256Expected: PREREG_SHA256,
    preregSha256Actual: sha256(preregText(root)),
    engine,
    config: {
      masterSeed: MASTER_SEED,
      bootstrapSeed: BOOT_SEED,
      bootstrapResamples: BOOT_B,
      histories: N_HISTORIES,
      swapHistories: N_SWAP,
      gamingHistories: N_GAMING,
      days: DAYS,
      pReviewPrimary: 0.8,
      pReviewSensitivity: 0.5,
      pDetectGrid: [...P_DETECTS],
      passLinePDetectMin: PASS_PD_MIN,
    },
    passLine: passDetail,
    byPReview,
  };
}

function sortObj(o: Record<string, number>): Record<string, number> {
  const r: Record<string, number> = {};
  for (const k of Object.keys(o).sort()) r[k] = o[k] as number;
  return r;
}

// ---------------------------------------------------------------- threads

function workerMain(): void {
  const jobs = buildJobs();
  const variant: Variant = (workerData as { variant?: Variant } | null)?.variant === 'sendback' ? 'sendback' : 'prereg';
  parentPort!.on('message', (msg: { ids: number[] } | 'stop') => {
    if (msg === 'stop') {
      process.exit(0);
    }
    const out = msg.ids.map((i) => ({ i, r: doJob(jobs[i] as Job, variant) }));
    parentPort!.postMessage(out);
  });
}

async function main(): Promise<void> {
  const root = findRoot();
  const variant: Variant = process.argv.includes('--variant=sendback') ? 'sendback' : 'prereg';
  const outDir = variant === 'sendback' ? join(root, 'replay', 'out', 'variant_sendback') : join(root, 'replay', 'out');
  if (process.argv.includes('--render-only')) {
    // Re-draw table.md and chart.svg from an existing results.json (no recomputation).
    const outDir0 = outDir;
    const existing = JSON.parse(readFileSync(join(outDir0, 'results.json'), 'utf8'));
    writeFileSync(join(outDir0, 'table.md'), renderTable(existing));
    writeFileSync(join(outDir0, 'chart.svg'), renderChart(existing));
    process.stdout.write('re-rendered table.md and chart.svg from results.json\n');
    return;
  }
  const engine = engineInfo(root); // read before the run starts, right after the bundle was built
  const jobs = buildJobs();
  const results: JobResult[] = new Array(jobs.length);
  const nWorkers = Math.max(1, Math.min(cpus().length, 16, Math.ceil(jobs.length / CHUNK)));
  const file = fileURLToPath(import.meta.url);
  let next = 0;
  let done = 0;
  const started = Date.now();
  await new Promise<void>((resolve, reject) => {
    let alive = nWorkers;
    for (let w = 0; w < nWorkers; w++) {
      const worker = new Worker(file, { workerData: { variant } });
      const feed = (): void => {
        if (next >= jobs.length) {
          worker.postMessage('stop');
          return;
        }
        const ids: number[] = [];
        while (ids.length < CHUNK && next < jobs.length) ids.push(next++);
        worker.postMessage({ ids });
      };
      worker.on('message', (out: { i: number; r: JobResult }[]) => {
        for (const o of out) results[o.i] = o.r;
        done += out.length;
        if (done % 300 < CHUNK) process.stderr.write(`  ${done}/${jobs.length} jobs, ${Math.round((Date.now() - started) / 1000)} s\n`);
        feed();
      });
      worker.on('error', reject);
      worker.on('exit', () => {
        alive -= 1;
        if (alive === 0) resolve();
      });
      feed();
    }
  });
  if (results.some((r) => r === undefined)) throw new Error('A job did not return.');

  const res = aggregate(jobs, results, root, engine, variant);
  mkdirSync(outDir, { recursive: true });
  const json = JSON.stringify(res, null, 2) + '\n';
  writeFileSync(join(outDir, 'results.json'), json);
  const table = renderTable(res);
  writeFileSync(join(outDir, 'table.md'), table);
  writeFileSync(join(outDir, 'chart.svg'), renderChart(res));
  process.stdout.write(table + '\n');
  process.stdout.write(`results.json sha256: ${sha256(json)}\n`);
  process.stdout.write(`(${jobs.length} jobs, ${nWorkers} threads, ${Math.round((Date.now() - started) / 1000)} s; the run time is not part of the hash)\n`);
}

if (isMainThread) {
  main().catch((e) => {
    process.stderr.write(String(e && (e as Error).stack ? (e as Error).stack : e) + '\n');
    process.exit(1);
  });
} else {
  workerMain();
}
