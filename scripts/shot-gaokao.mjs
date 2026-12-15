#!/usr/bin/env node
import { createServer } from 'http';
import { createReadStream, existsSync, mkdirSync, writeFileSync, readdirSync } from 'fs';
import { extname, join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const OUT = process.env.JIETI_REVIEW_DIR || '/workspace/SolveLab-review/gaokao';
const PORT = Number(process.env.PORT || 8777);
const FILE = 'examples/gaokao-2024-I-17.json';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.ttc': 'font/collection',
};

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = decodeURIComponent((req.url || '/').split('?')[0]);
      let path = join(ROOT, url === '/' ? 'demos/index.html' : url);
      if (!path.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
      if (url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (!existsSync(path)) { res.writeHead(404); res.end('Not found ' + url); return; }
      res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
      createReadStream(path).pipe(res);
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

async function run() {
  mkdirSync(OUT, { recursive: true });
  const server = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  const benign = (s) => /favicon|fonts\.gstatic|Failed to load resource/i.test(s);
  page.on('pageerror', (e) => { const s = String(e); if (!benign(s)) consoleErrors.push('pageerror:' + s); });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const s = msg.text();
      if (!benign(s)) consoleErrors.push('console:' + s);
    }
  });
  page.on('response', (res) => {
    const u = res.url();
    if (res.status() >= 400 && u.includes('127.0.0.1') && !/favicon/i.test(u)) {
      consoleErrors.push(`HTTP ${res.status()} ${u}`);
    }
  });
  await page.route('**/favicon.ico', (route) => route.fulfill({ status: 200, body: '' }));

  const paperUrl = `http://127.0.0.1:${PORT}/engine/index.html?data=../${FILE}`;
  console.log('open', paperUrl);
  await page.goto(paperUrl, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForSelector('#view-demo.active.paper-preview #c3d[role=button]', { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(OUT, '01-paper.png'), fullPage: false });

  await page.locator('#view-demo.active.paper-preview #c3d').press('Enter');
  await page.waitForSelector('#view-demo.active:not(.paper-preview)', { timeout: 15000 });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(OUT, '02-demo-enter.png'), fullPage: false });

  const steps = page.locator('.tl-step');
  let n = await steps.count();
  console.log('timeline steps part1:', n);
  for (let i = 0; i < n; i++) {
    await steps.nth(i).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: join(OUT, `03-part1-step${i + 1}.png`), fullPage: false });
  }

  await page.click('#btn-next-part');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(OUT, '04-part2-enter.png'), fullPage: false });

  n = await steps.count();
  console.log('timeline steps part2:', n);
  for (let i = 0; i < n; i++) {
    await steps.nth(i).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: join(OUT, `05-part2-step${i + 1}.png`), fullPage: false });
  }

  await page.evaluate(() => history.back());
  await page.waitForSelector('#view-demo.active.paper-preview', { timeout: 5000 });
  await page.screenshot({ path: join(OUT, '06-back-paper.png'), fullPage: false });

  writeFileSync(join(OUT, 'console-errors.json'), JSON.stringify(consoleErrors, null, 2));
  console.log('errors', consoleErrors.length, consoleErrors);
  console.log('files', readdirSync(OUT).filter(f => f.endsWith('.png')));

  await browser.close();
  server.close();
  if (consoleErrors.length) process.exitCode = 1;
}

run().catch((e) => { console.error(e); process.exit(1); });
