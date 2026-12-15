import { mkdirSync, createReadStream, existsSync } from 'fs';
import { createServer } from 'http';
import { extname, join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
const ROOT = '/workspace/SolveLab';
const OUT = '/workspace/SolveLab-deliver/gaokao-4subjects/shots/gaokao-2025-I-17';
const PORT = 8789;
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf'};
const server = await new Promise((res, rej) => {
  const s = createServer((req, r) => {
    const u = decodeURIComponent((req.url||'/').split('?')[0]);
    let path = join(ROOT, u==='/'?'demos/index.html':u);
    if (!existsSync(path)) { r.writeHead(404); r.end('nf'); return; }
    r.writeHead(200, {'Content-Type': MIME[extname(path)]||'application/octet-stream'});
    createReadStream(path).pipe(r);
  });
  s.listen(PORT, '127.0.0.1', () => res(s));
  s.on('error', rej);
});
const browser = await chromium.launch({ headless:true, executablePath:'/usr/bin/google-chrome', args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport:{ width:1440, height:900 } });
await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../examples/gaokao-2025-I-17.json`, { waitUntil:'networkidle' });
await page.locator('#view-demo.active.paper-preview #c3d').press('Enter'); await page.waitForSelector('#view-demo.active:not(.paper-preview)'); await page.waitForTimeout(1500);
await page.screenshot({ path: join(OUT, '01-demo.png') });
const steps = page.locator('.tl-step'); const n = await steps.count();
for (let i=0;i<n;i++){ await steps.nth(i).click(); await page.waitForTimeout(900); await page.screenshot({ path: join(OUT, `step-${i+1}.png`) }); }
await page.click('#btn-next-part'); await page.waitForTimeout(1200); await page.screenshot({ path: join(OUT, 'part2.png') });
await browser.close(); server.close(); console.log('reshot ok');
