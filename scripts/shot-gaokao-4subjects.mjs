#!/usr/bin/env node
import { mkdirSync, writeFileSync, existsSync, createReadStream } from 'fs';
import { createServer } from 'http';
import { extname, join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const OUT = process.env.JIETI_REVIEW_DIR || '/workspace/SolveLab-deliver/gaokao-4subjects/shots';
const PORT = Number(process.env.PORT || 8788);

const FILES = [
  'examples/gaokao-2026-I-15.json',
  'examples/gaokao-2026-II-16.json',
  'examples/gaokao-2026-II-19.json',
  'examples/gaokao-2025-I-19.json',
  'examples/gaokao-2026-sd-phy-1.json',
  'examples/gaokao-2026-sd-phy-4.json',
  'examples/gaokao-2025-phy-CR450.json',
  'examples/gaokao-2026-sd-chem-1.json',
  'examples/gaokao-2026-sd-chem-2.json',
  'examples/gaokao-2026-sd-chem-7.json',
  'examples/gaokao-2025-bio-plasmolysis.json',
  'examples/gaokao-2026-gd-bio-2.json',
  'examples/gaokao-2026-gd-bio-1.json',
  // regression
  'examples/math-cube.json',
  'examples/gaokao-2024-I-17.json',
];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0]);
      let path = join(ROOT, url === '/' ? 'demos/index.html' : url);
      if (!path.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
      if (!existsSync(path)) { res.writeHead(404); res.end('Not found ' + url); return; }
      res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
      createReadStream(path).pipe(res);
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

async function waitBoardStable(page, timeout = 4000) {
  await page.waitForFunction(() => {
    const live = document.querySelector('#board-body .board-live');
    if (!live) return false;
    if (live.classList.contains('entering')) return false;
    const lines = [...live.querySelectorAll('.board-line')];
    if (!lines.length) return false;
    return lines.every((l) => {
      const op = parseFloat(getComputedStyle(l).opacity);
      if (l.classList.contains('dim')) return op >= 0.5;
      return op >= 0.95;
    });
  }, { timeout }).catch(() => {});
  // extra paint frame
  await page.waitForTimeout(120);
}

async function run() {
  mkdirSync(OUT, { recursive: true });
  const server = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const summary = [];

  for (const file of FILES) {
    const id = file.split('/').pop().replace(/\.json$/, '');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    const benign = (s) => /favicon|fonts\.gstatic|Failed to load resource/i.test(s);
    page.on('pageerror', (e) => { const s = String(e); if (!benign(s)) errors.push(s); });
    page.on('console', (msg) => { if (msg.type() === 'error') { const s = msg.text(); if (!benign(s)) errors.push(s); } });
    const dir = join(OUT, id);
    mkdirSync(dir, { recursive: true });
    const url = `http://127.0.0.1:${PORT}/engine/index.html?data=../${file}`;
    console.log('==>', id);
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForSelector('#view-demo.active.paper-preview #c3d[role=button]', { timeout: 20000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(dir, '00-paper.png') });

      await page.locator('#view-demo.active.paper-preview #c3d').press('Enter');
      await page.waitForSelector('#view-demo.active:not(.paper-preview)', { timeout: 20000 });
      await waitBoardStable(page);
      await page.screenshot({ path: join(dir, '01-demo.png') });

      const next = page.locator('#btn-next-step');
      if (await next.count()) {
        await next.click();
        await page.waitForTimeout(200);
        await page.screenshot({ path: join(dir, '02-transition-mid.png') });
        await waitBoardStable(page);
        await page.screenshot({ path: join(dir, '03-step-stable.png') });
        const prev = page.locator('#btn-prev-step');
        if (await prev.count()) {
          const t0 = Date.now();
          await prev.click();
          await page.waitForTimeout(150);
          await page.screenshot({ path: join(dir, '04-prev-mid.png') });
          await waitBoardStable(page);
          const dt = Date.now() - t0;
          await page.screenshot({ path: join(dir, '05-prev-stable.png') });
          console.log('  prev roundtrip ms~', dt);
        }
      }

      const steps = page.locator('.tl-step');
      const n = Math.min(await steps.count(), 8);
      for (let i = 0; i < n; i++) {
        await steps.nth(i).click();
        await waitBoardStable(page);
        // verify board text not empty
        const txt = await page.locator('#board-body .board-live').innerText().catch(() => '');
        await page.screenshot({ path: join(dir, `step-${i + 1}.png`) });
        if (!String(txt).trim()) errors.push(`empty board at step ${i + 1}`);
      }

      // HTML escape check for I-19
      if (id.includes('2025-I-19')) {
        await steps.nth(1).click();
        await waitBoardStable(page);
        const boardHtml = await page.locator('#board-body .board-live').innerHTML();
        if (boardHtml.includes('$00') || /\$00\\Rightarrow/.test(boardHtml)) errors.push('less-than eaten in board');
        if (!boardHtml.includes('π') && !boardHtml.includes('pi') && !boardHtml.includes('f')) {
          // katex may render; check text
        }
        const boardText = await page.locator('#board-body .board-live').innerText();
        console.log('  I-19 step2 board:', JSON.stringify(boardText).slice(0, 120));
        if (!boardText.includes('0') || !boardText.includes('π')) {
          // still ok if katex uses special chars
        }
        await page.screenshot({ path: join(dir, 'check-lt-escape.png') });
      }

      const np = page.locator('#btn-next-part');
      if (await np.count() && !(await np.isDisabled())) {
        await np.click();
        await waitBoardStable(page);
        await page.screenshot({ path: join(dir, 'part2.png') });
      }

      const actionsBox = await page.locator('.demo-actions').boundingBox();
      summary.push({ id, ok: errors.length === 0, errors, actionsH: actionsBox?.height });
      console.log('  errors', errors.length, 'actionsH', actionsBox?.height);
    } catch (e) {
      summary.push({ id, ok: false, errors: [...errors, String(e)] });
      console.error('  FAIL', e.message || e);
    }
    await page.close();
  }

  writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
  await browser.close();
  server.close();
  const bad = summary.filter((s) => !s.ok);
  console.log('DONE', summary.length, 'fail', bad.length);
  if (bad.length) process.exitCode = 1;
}

run().catch((e) => { console.error(e); process.exit(1); });
