// Screenshots of the built UI (local preview, engine golden path) into docs/shots/.
// Usage: npm run build && node scripts/shots.mjs [--only roster4] [--out loop1]   Serves build/ on port 8790.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
// --out loop1 writes to docs/shots/loop1 instead of docs/shots.
const sub = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : '';
const outDir = join(root, '..', '..', 'docs', 'shots', sub);
mkdirSync(outDir, { recursive: true });

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const PORT = 8790;

const jobs = [];
for (const step of ['1', '4', '5']) for (const v of ['roster', 'panel/HELP-41']) jobs.push({ view: v, step });
jobs.push({ view: 'roster', step: '2' }, { view: 'roster', step: 'j4' }, { view: 'panel/HELP-43', step: '6' }, { view: 'panel/HELP-41', step: 'payoff' });
const baseSizes = [{ w: 1440, h: 900 }, { w: 390, h: 844 }];
// 860 is about what Jira's sidebar leaves for the app frame at a 1280 px window.
const coreSizes = [{ w: 1280, h: 800 }, { w: 1000, h: 700 }, { w: 860, h: 600 }, { w: 320, h: 640 }];
const isCore = (j) => ['1', '4', '5'].includes(j.step) && (j.view === 'roster' || j.view === 'panel/HELP-41');
const themes = ['light', 'dark'];

const server = await preview({ root, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
const errors = [];
let browser;
try {
  try {
    browser = await chromium.launch();
  } catch (e) {
    console.error('default chromium launch failed:', String(e).split('\n')[0]);
    throw e;
  }
  for (const j of jobs) {
    for (const s of [...baseSizes, ...(isCore(j) ? coreSizes : [])]) {
      for (const theme of themes) {
        const name = `${j.view.replace('/', '_').toLowerCase()}_step${j.step}_${s.w}_${theme}.png`;
        if (only && !new RegExp(only).test(name)) continue;
        const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.w < 800 ? 2 : 1, colorScheme: theme });
        const page = await ctx.newPage();
        page.on('console', (m) => {
          if (m.type() === 'error') errors.push(`${name}: console error: ${m.text()}`);
        });
        page.on('pageerror', (e) => errors.push(`${name}: page error: ${e.message}`));
        await page.goto(`http://127.0.0.1:${PORT}/#/${j.view}?step=${j.step}&theme=${theme}`);
        await page.waitForSelector('[data-hook-ready="true"]', { timeout: 15000 });
        await page.waitForTimeout(250);
        const spill = await page.evaluate(() => {
          const out = [];
          for (const box of document.querySelectorAll('.tile, .agent, .rhead')) {
            const edge = box.getBoundingClientRect().right;
            for (const el of box.querySelectorAll('*')) if (el.getBoundingClientRect().right > edge + 1) out.push(`${el.className || el.tagName}: ${(el.textContent || '').slice(0, 30)}`);
          }
          return out;
        });
        if (spill.length) errors.push(`${name}: cut off in a card: ${spill.slice(0, 3).join(' | ')}`);
        await page.screenshot({ path: join(outDir, name), fullPage: true });
        console.log('saved', name);
        await ctx.close();
      }
    }
  }
} finally {
  if (browser) await browser.close();
  await server.close();
}
if (errors.length) {
  console.error(`\n${errors.length} console/page errors:\n` + errors.join('\n'));
  process.exit(1);
}
console.log('zero console errors');
