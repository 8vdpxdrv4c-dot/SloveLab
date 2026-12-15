import { mkdirSync, existsSync, createReadStream } from 'fs';
import { createServer } from 'http';
import { extname, join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
const ROOT = '/workspace/SolveLab';
const OUT = '/workspace/SolveLab-deliver/gaokao-4subjects/shots';
const PORT = 8797;
const FILES = [
  'examples/gaokao-2026-sd-phy-4.json',
  'examples/gaokao-2026-sd-phy-1.json',
  'examples/gaokao-2026-II-16.json',
  'examples/gaokao-2025-I-19.json',
  'examples/gaokao-2026-II-19.json',
  'examples/gaokao-2025-bio-plasmolysis.json',
];
const MIME = {'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf'};
const server = await new Promise((res,rej)=>{const s=createServer((req,r)=>{const url=decodeURIComponent((req.url||'/').split('?')[0]); let path=join(ROOT,url==='/'?'demos/index.html':url); if(!existsSync(path)){r.writeHead(404);r.end('nf');return;} r.writeHead(200,{'Content-Type':MIME[extname(path)]||'application/octet-stream'}); createReadStream(path).pipe(r);}); s.listen(PORT,'127.0.0.1',()=>res(s)); s.on('error',rej);});
async function waitBoard(page){await page.waitForFunction(()=>{const live=document.querySelector('#board-body .board-live'); if(!live||live.classList.contains('entering'))return false; const lines=[...live.querySelectorAll('.board-line')]; if(!lines.length)return false; return lines.every(l=>{const op=parseFloat(getComputedStyle(l).opacity); return l.classList.contains('dim')?op>=0.5:op>=0.95;});},{timeout:4000}).catch(()=>{}); await page.waitForTimeout(150);}
const browser = await chromium.launch({headless:true, executablePath:'/usr/bin/google-chrome', args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist']});
for (const file of FILES){
  const id=file.split('/').pop().replace(/\.json$/,'');
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const dir=join(OUT,id); mkdirSync(dir,{recursive:true});
  console.log('==>',id);
  await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../${file}`,{waitUntil:'networkidle',timeout:60000});
  await page.waitForSelector('#view-demo.active.paper-preview #c3d[role=button]'); await page.waitForTimeout(500);
  await page.screenshot({path:join(dir,'00-paper.png')});
  await page.locator('#view-demo.active.paper-preview #c3d').press('Enter'); await page.waitForSelector('#view-demo.active:not(.paper-preview)'); await waitBoard(page);
  await page.screenshot({path:join(dir,'01-demo.png')});
  // step through
  const next=page.locator('#btn-next-step');
  let step=1;
  await page.screenshot({path:join(dir,`step-${step}.png`)});
  while(await next.count() && !(await next.isDisabled())){
    await next.click(); await waitBoard(page); step++;
    await page.screenshot({path:join(dir,`step-${step}.png`)});
    if(step>8) break;
  }
  // part2 if tabs
  const tabs=page.locator('.part-tab, [data-part], .exam-parts button, #part-tabs button');
  if(await tabs.count()>1){
    await tabs.nth(1).click(); await waitBoard(page);
    await page.screenshot({path:join(dir,'part2.png')});
  }
  await page.close();
}
await browser.close(); server.close();
console.log('DONE');
