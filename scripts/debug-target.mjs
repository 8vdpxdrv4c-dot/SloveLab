import { existsSync, createReadStream } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
import { chromium } from 'playwright';
const ROOT = '/workspace/SolveLab';
const PORT = 8801;
const MIME = {'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.svg':'image/svg+xml'};
const server = await new Promise((res,rej)=>{const s=createServer((req,r)=>{const url=decodeURIComponent((req.url||'/').split('?')[0]); let path=join(ROOT,url==='/'?'demos/index.html':url); if(!existsSync(path)){r.writeHead(404);r.end('nf');return;} r.writeHead(200,{'Content-Type':MIME[extname(path)]||'application/octet-stream'}); createReadStream(path).pipe(r);}); s.listen(PORT,'127.0.0.1',()=>res(s)); s.on('error',rej);});
const browser = await chromium.launch({headless:true, executablePath:'/usr/bin/google-chrome', args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist']});
const page = await browser.newPage({viewport:{width:1440,height:900}});
await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../examples/gaokao-2026-II-16.json&view=demo`,{waitUntil:'networkidle'});
await page.waitForTimeout(1500);
// go to part 2 step 2
await page.evaluate(() => {
  const app = window.__JIETI_APP__ || window.app || null;
  return !!app;
});
const info = await page.evaluate(() => {
  // find app via demo player
  const demo = window.__jietiDemo || window.demoApp || null;
  // try clicking part tabs and next
  const tabs = [...document.querySelectorAll('.part-tab, #part-tabs button, button[data-part]')];
  return { tabTexts: tabs.map(t=>t.textContent.trim()), tabClasses: tabs.map(t=>t.className) };
});
console.log('tabs', info);

// click (2)
const clicked = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button, .part-tab, [role=tab]')];
  const t = buttons.find(b => /^\(2\)$/.test(b.textContent.trim()) || b.textContent.trim()==='(2)');
  if (t) { t.click(); return t.textContent.trim(); }
  return null;
});
console.log('clicked part', clicked);
await page.waitForTimeout(1200);

// click second timeline step if present
await page.evaluate(() => {
  const steps = [...document.querySelectorAll('.tl-step, .timeline-step, [data-step]')];
  if (steps[1]) steps[1].click();
  return steps.length;
});
await page.waitForTimeout(1000);

const dump = await page.evaluate(() => {
  // Access scene through canvas parent app - look for global
  const keys = Object.keys(window).filter(k => /jieti|demo|app|scene/i.test(k));
  // Try to read from module via connector SVG end position
  const svg = document.querySelector('#step-connector, svg.step-connector, .connector-svg, #connector-layer svg');
  const circles = [...document.querySelectorAll('circle')].map(c => ({cx:c.getAttribute('cx'), cy:c.getAttribute('cy'), cls:c.getAttribute('class'), r:c.getAttribute('r')}));
  const paths = [...document.querySelectorAll('path')].slice(0,5).map(p => p.getAttribute('d')?.slice(0,80));
  // board highlight
  const hi = document.querySelector('.board-line.highlight, .board-line.active, .board-live .highlight');
  // get step target from loaded data if exposed
  let dataTarget = null;
  try {
    dataTarget = window.__JIETI_DATA__?.parts?.[1]?.steps?.[1]?.target;
  } catch(e){}
  return { keys, circles: circles.slice(0,20), paths, dataTarget, svgFound: !!svg,
    connectorHtml: document.querySelector('#connector, #step-connector, .step-connector')?.outerHTML?.slice(0,200) };
});
console.log(JSON.stringify(dump, null, 2));

// deeper: instrument by importing resolve via evaluate on scene graph from three
const deep = await page.evaluate(() => {
  // Find THREE scene from canvas
  const canvas = document.querySelector('canvas');
  // Walk possible app refs on elements
  let sceneRoot = null;
  let connector = null;
  const walk = (obj, depth=0) => {
    if (!obj || depth>4) return;
    for (const k of Object.keys(obj)) {
      try {
        const v = obj[k];
        if (v && v.isScene) sceneRoot = v;
        if (v && v.resolveTarget) connector = v;
        if (v && v.target != null && v.sceneApp) connector = v;
      } catch(e){}
    }
  };
  // Check demo view element
  const view = document.querySelector('#view-demo');
  if (view) {
    for (const k of Object.keys(view)) if (k.startsWith('__')) walk(view[k]);
  }
  return { hasCanvas: !!canvas, sceneRoot: !!sceneRoot };
});
console.log('deep', deep);

// Force read JSON target from network cache / fetch
const jt = await page.evaluate(async () => {
  const r = await fetch('../examples/gaokao-2026-II-16.json');
  const j = await r.json();
  return j.parts[1].steps[1].target;
});
console.log('json target', jt);

await browser.close(); server.close();
