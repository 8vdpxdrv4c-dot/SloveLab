import { mkdirSync, existsSync, createReadStream } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
import { chromium } from 'playwright';
const ROOT = '/workspace/SolveLab';
const OUT = '/workspace/SolveLab-deliver/gaokao-4subjects/shots';
const PORT = 8805;
const FILES = [
  'examples/gaokao-2026-II-16.json',
  'examples/gaokao-2026-gd-bio-1.json',
  'examples/gaokao-2026-sd-chem-2.json',
  'examples/math-cube.json',
];
const MIME = {'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.ico':'image/x-icon'};
const server = await new Promise((res,rej)=>{const s=createServer((req,r)=>{const url=decodeURIComponent((req.url||'/').split('?')[0]); let path=join(ROOT,url==='/'?'demos/index.html':url); if(!existsSync(path)){r.writeHead(404);r.end('nf');return;} r.writeHead(200,{'Content-Type':MIME[extname(path)]||'application/octet-stream'}); createReadStream(path).pipe(r);}); s.listen(PORT,'127.0.0.1',()=>res(s)); s.on('error',rej);});
async function waitBoard(page){
  await page.waitForFunction(()=>{
    const live=document.querySelector('#board-body .board-live');
    if(!live||live.classList.contains('entering'))return false;
    const lines=[...live.querySelectorAll('.board-line')];
    if(!lines.length)return false;
    return lines.every(l=>{const op=parseFloat(getComputedStyle(l).opacity); return l.classList.contains('dim')?op>=0.5:op>=0.95;});
  },{timeout:5000}).catch(()=>{});
  await page.waitForTimeout(250);
}
const browser = await chromium.launch({headless:true, executablePath:'/usr/bin/google-chrome', args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist']});
for (const file of FILES){
  const id=file.split('/').pop().replace(/\.json$/,'');
  const dir=join(OUT,id); mkdirSync(dir,{recursive:true});
  console.log('==>',id);
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror', e=>console.log('PAGEERR', e.message));
  await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../${file}`,{waitUntil:'networkidle',timeout:60000});
  await page.waitForSelector('#view-demo.active.paper-preview #c3d[role=button]'); await page.waitForTimeout(500);
  await page.screenshot({path:join(dir,'00-paper.png')});
  await page.locator('#view-demo.active.paper-preview #c3d').press('Enter');
  await page.waitForSelector('#view-demo.active:not(.paper-preview)');
  await waitBoard(page);
  await page.screenshot({path:join(dir,'01-demo.png')});
  // all steps via next (crosses parts)
  let step=1;
  await page.screenshot({path:join(dir,`step-${step}.png`)});
  const next=page.locator('#btn-next-step');
  while(await next.count() && !(await next.isDisabled())){
    await next.click(); await waitBoard(page); step++;
    await page.screenshot({path:join(dir,`step-${step}.png`)});
    if(step>12) break;
  }
  // Explicit part2 for II-16: click (2) then each tl-step
  const part2Btn = await page.evaluate(() => {
    const b=[...document.querySelectorAll('button')].find(x=>/^\(2\)$/.test(x.textContent.trim()));
    if(b){b.click(); return true;} return false;
  });
  if(part2Btn){
    await waitBoard(page);
    await page.screenshot({path:join(dir,'part2.png')});
    const n = await page.locator('.tl-step').count();
    for(let i=0;i<n;i++){
      await page.locator('.tl-step').nth(i).click();
      await waitBoard(page);
      await page.screenshot({path:join(dir,`part2-step-${i+1}.png`)});
    }
  }
  await page.close();
  console.log('done', id, 'steps', step, 'part2', part2Btn);
}
await browser.close(); server.close();
console.log('ALL DONE');
