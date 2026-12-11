// Checks that a state-changing button shows a busy state at once (LIVEFIX R2 G4): "Granting...", disabled, aria-busy.
// Usage: npm run build && node scripts/busy-check.mjs   Serves build/ on port 8791. The preview takes 1.5 s per action (?slow=1500).
import { chromium } from 'playwright';
import { preview } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8791;
const server = await preview({ root, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
let browser;
const problems = [];
try {
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.goto(`http://127.0.0.1:${PORT}/#/roster?step=2&slow=1500`);
  await page.waitForSelector('[data-hook-ready="true"]', { timeout: 15000 });
  const btn = page.getByRole('button', { name: /^Grant Trusted for/ });
  await btn.first().click();
  await page.waitForTimeout(150);
  const busy = page.getByRole('button', { name: 'Granting...' });
  if ((await busy.count()) !== 1) problems.push('no "Granting..." button 150 ms after the click');
  else {
    if (!(await busy.isDisabled())) problems.push('the busy button is not disabled');
    if ((await busy.getAttribute('aria-busy')) !== 'true') problems.push('the busy button has no aria-busy="true"');
  }
  await page.waitForTimeout(2200);
  if ((await page.getByRole('button', { name: 'Granting...' }).count()) !== 0) problems.push('the busy state did not clear');
  console.log(problems.length === 0 ? 'busy state: OK' : 'busy state: FAILED\n' + problems.join('\n'));
} finally {
  await browser?.close();
  await server.close();
}
process.exit(problems.length === 0 ? 0 : 1);
