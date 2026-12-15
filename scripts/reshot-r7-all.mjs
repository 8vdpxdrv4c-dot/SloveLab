import { mkdirSync, existsSync, createReadStream, copyFileSync } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
import { chromium } from 'playwright';

const ROOT = '/workspace/SolveLab';
const OUT = '/workspace/SolveLab-deliver/gaokao-4subjects/shots';
const PORT = 8898;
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
  'examples/math-cube.json',
  'examples/gaokao-2024-I-17.json'
];
const MIME = {
  '.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8',
  '.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.ico':'image/x-icon'
};
const server = await new Promise((res,rej)=>{
  const s=createServer((req,r)=>{
    const url=decodeURIComponent((req.url||'/').split('?')[0]);
    let path=join(ROOT,url==='/'?'demos/index.html':url);
    if(!existsSync(path)){r.writeHead(404);r.end('nf '+url);return;}
    r.writeHead(200,{'Content-Type':MIME[extname(path)]||'application/octet-stream'});
    createReadStream(path).pipe(r);
  });
  s.listen(PORT,'127.0.0.1',()=>res(s));
  s.on('error',rej);
});

async function waitBoard(page){
  await page.waitForFunction(()=>{
    const live=document.querySelector('#board-body .board-live');
    if(!live||live.classList.contains('entering'))return false;
    const lines=[...live.querySelectorAll('.board-line')];
    if(!lines.length)return false;
    return lines.every(l=>{
      const op=parseFloat(getComputedStyle(l).opacity);
      return l.classList.contains('dim')?op>=0.5:op>=0.95;
    });
  },{timeout:5000}).catch(()=>{});
  await page.waitForTimeout(200);
}

const browser = await chromium.launch({
  headless:true,
  executablePath:'/usr/bin/google-chrome',
  args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist']
});

for (const file of FILES){
  const id=file.split('/').pop().replace(/\.json$/,'');
  const dir=join(OUT,id); mkdirSync(dir,{recursive:true});
  console.log('==>',id);
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror', e=>console.log('PAGEERR', id, e.message));
  page.on('console', m=>{ if(m.type()==='error') console.log('CONERR', id, m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../${file}`,{waitUntil:'networkidle',timeout:60000});
  await page.waitForSelector('#view-demo.active.paper-preview #c3d[role=button]'); await page.waitForTimeout(600);
  await page.screenshot({path:join(dir,'00-paper.png')});
  await page.locator('#view-demo.active.paper-preview #c3d').press('Enter');
  await page.waitForSelector('#view-demo.active:not(.paper-preview)');
  await waitBoard(page);
  // ensure connector on
  const conn=page.locator('#btn-connector, button:has-text("连线")');
  if(await conn.count()){
    const pressed=await conn.first().evaluate(el=>el.classList.contains('active')||el.getAttribute('aria-pressed')==='true').catch(()=>true);
    if(!pressed) await conn.first().click();
  }
  await page.waitForTimeout(300);
  await page.screenshot({path:join(dir,'01-demo.png')});

  // walk steps via next
  let step=1;
  await page.screenshot({path:join(dir,`step-${step}.png`)});
  const next=page.locator('#btn-next-step');
  while(await next.count() && !(await next.isDisabled())){
    await next.click(); await waitBoard(page); step++;
    await page.screenshot({path:join(dir,`step-${step}.png`)});
    if(step>10) break;
  }

  // part2 for II-16
  const tabs=page.locator('.part-tab, #part-tabs button, .exam-parts button');
  const tabCount=await tabs.count();
  if(tabCount>1){
    await tabs.nth(1).click(); await waitBoard(page);
    await page.screenshot({path:join(dir,'part2.png')});
    // walk part2 steps
    let p2=1;
    await page.screenshot({path:join(dir,`part2-step-${p2}.png`)});
    // go to first if needed - already at first of part2
    while(await next.count() && !(await next.isDisabled())){
      // stop if we would leave part2? next can cross parts - check active tab
      await next.click(); await waitBoard(page);
      const activeIdx=await page.evaluate(()=>{
        const bs=[...document.querySelectorAll('.part-tab, #part-tabs button, .exam-parts button')];
        return bs.findIndex(b=>b.classList.contains('active')||b.getAttribute('aria-selected')==='true');
      });
      if(activeIdx===0) break; // crossed back/forward unexpectedly
      p2++;
      await page.screenshot({path:join(dir,`part2-step-${p2}.png`)});
      if(p2>6) break;
    }
  }
  await page.close();
  console.log('done', id, 'steps', step);
}
await browser.close(); server.close();
console.log('ALL DONE');
