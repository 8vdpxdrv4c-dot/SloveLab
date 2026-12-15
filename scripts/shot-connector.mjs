#!/usr/bin/env node
/** 步骤连线截图：试卷页、高考题两问各步、各学科当前步、拖动相机前后。 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

const OUT = process.env.JIETI_REVIEW_DIR || '/workspace/SolveLab-review/connector';
const PORT = Number(process.env.PORT || 8799);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'] });
const errors = [];
async function open(file, view) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => errors.push(`${file}: ${e}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(`${file}: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../examples/${file}.json${view ? '&view=demo' : ''}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  return page;
}
async function demo(page) {
  if (!(await page.locator('#view-demo.active:not(.paper-preview)').count())) {
    await page.locator('#view-demo.active.paper-preview #c3d').press('Enter');
    await page.waitForSelector('#view-demo.active:not(.paper-preview)');
  }
  await page.waitForFunction(() => window.__JIETI__?.demo?.scene);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__JIETI__.demo.player.pause());
}
async function goto(page, part, step) {
  await page.evaluate((p) => { const d = window.__JIETI__.demo; d.setPart(p); d.player.pause(); }, part);
  await page.waitForTimeout(400);
  await page.locator('.tl-step').nth(step).click();
  await page.waitForTimeout(1400);
}

// 高考题
let page = await open('gaokao-2024-I-17', false);
await page.screenshot({ path: join(OUT, '01-paper.png') });
await demo(page);
for (let i = 0; i < 4; i++) { await goto(page, 0, i); await page.screenshot({ path: join(OUT, `02-part1-step${i + 1}.png`) }); }
for (let i = 0; i < 4; i++) { await goto(page, 1, i); await page.screenshot({ path: join(OUT, `03-part2-step${i + 1}.png`) }); }
// 拖动相机
await goto(page, 0, 2);
await page.screenshot({ path: join(OUT, '10-camera-before-drag.png') });
await page.mouse.move(400, 420); await page.mouse.down();
for (let i = 1; i <= 20; i++) { await page.mouse.move(400 + i * 9, 420 + i * 2); await page.waitForTimeout(20); }
await page.mouse.up(); await page.waitForTimeout(1200);
await page.screenshot({ path: join(OUT, '11-camera-after-drag.png') });
await page.click('#btn-reset-cam'); await page.waitForTimeout(800);
await page.click('#btn-connector'); await page.waitForTimeout(400);
await page.screenshot({ path: join(OUT, '12-connector-off.png') });
await page.close();

const picks = [
  ['math-cube', 0, 2, '20-math-cube-part1-step3'],
  ['math-cube', 1, 1, '21-math-cube-part2-area'],
  ['physics-incline', 0, 1, '22-physics-incline-forces'],
  ['physics-circuit', 1, 0, '23-physics-circuit-U'],
  ['chem-electrolysis', 0, 1, '24-chem-electrolysis-half'],
  ['bio-action-potential', 0, 2, '25-bio-action-potential-dual'],
  ['bio-genetics', 1, 0, '26-bio-genetics-square'],
];
for (const [f, p, s, name] of picks) {
  page = await open(f, true);
  await demo(page);
  await goto(page, p, s);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  await page.close();
}
writeFileSync(join(OUT, 'console-errors.json'), JSON.stringify(errors, null, 2));
console.log('errors', errors.length, errors);
await browser.close();
