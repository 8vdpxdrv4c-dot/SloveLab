import { mkdirSync, writeFileSync, existsSync, createReadStream } from 'fs';
import { createServer } from 'http';
import { extname, join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const ROOT = '/workspace/SolveLab';
const OUT = '/workspace/SolveLab-deliver/gaokao-4subjects/shots';
const PORT = 8815;
const FILES = [
  'examples/gaokao-2026-sd-chem-7.json',
  'examples/gaokao-2026-II-16.json',
  'examples/gaokao-2026-sd-chem-1.json',
];
const MIME = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf' };
function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0]);
      let path = join(ROOT, url === '/' ? 'demos/index.html' : url);
      if (!path.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
      if (!existsSync(path)) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
      createReadStream(path).pipe(res);
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}
async function waitBoardStable(page) {
  await page.waitForFunction(() => {
    const live = document.querySelector('#board-body .board-live');
    if (!live || live.classList.contains('entering')) return false;
    const lines = [...live.querySelectorAll('.board-line')];
    if (!lines.length) return false;
    return lines.every((l) => {
      const op = parseFloat(getComputedStyle(l).opacity);
      return l.classList.contains('dim') ? op >= 0.5 : op >= 0.95;
    });
  }, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(150);
}
const server = await startStaticServer();
const browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome', args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist'] });
for (const file of FILES) {
  const id = file.split('/').pop().replace(/\.json$/, '');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const dir = join(OUT, id); mkdirSync(dir, { recursive: true });
  console.log('==>', id);
  await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../${file}`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForSelector('#view-demo.active.paper-preview #c3d[role=button]', { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(dir, '00-paper.png') });
  await page.locator('#view-demo.active.paper-preview #c3d').press('Enter');
  await page.waitForSelector('#view-demo.active:not(.paper-preview)', { timeout: 20000 });
  await waitBoardStable(page);
  await page.screenshot({ path: join(dir, '01-demo.png') });
  const steps = page.locator('.tl-step');
  const n = Math.min(await steps.count(), 8);
  for (let i = 0; i < n; i++) {
    await steps.nth(i).click();
    await waitBoardStable(page);
    await page.screenshot({ path: join(dir, `step-${i + 1}.png`) });
  }
  // max mark step for I-19
  if (id.includes('2025-I-19') && n >= 3) {
    await steps.nth(2).click();
    await waitBoardStable(page);
    await page.screenshot({ path: join(dir, 'step-3-max.png') });
  }
  await page.close();
}
await browser.close(); server.close();
console.log('DONE');
