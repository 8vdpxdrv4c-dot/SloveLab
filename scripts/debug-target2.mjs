import { existsSync, createReadStream } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
import { chromium } from 'playwright';
const ROOT = '/workspace/SolveLab';
const PORT = 8802;
const MIME = {'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.svg':'image/svg+xml'};
const server = await new Promise((res,rej)=>{const s=createServer((req,r)=>{const url=decodeURIComponent((req.url||'/').split('?')[0]); let path=join(ROOT,url==='/'?'demos/index.html':url); if(!existsSync(path)){r.writeHead(404);r.end('nf');return;} r.writeHead(200,{'Content-Type':MIME[extname(path)]||'application/octet-stream'}); createReadStream(path).pipe(r);}); s.listen(PORT,'127.0.0.1',()=>res(s)); s.on('error',rej);});
const browser = await chromium.launch({headless:true, executablePath:'/usr/bin/google-chrome', args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist']});
const page = await browser.newPage({viewport:{width:1440,height:900}});
await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../examples/gaokao-2026-II-16.json&view=demo`,{waitUntil:'networkidle'});
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button, .part-tab, [role=tab]')];
  const t = buttons.find(b => /^\(2\)$/.test(b.textContent.trim()));
  if (t) t.click();
});
await page.waitForTimeout(900);
// go to step 2 of part2 via next or timeline
await page.evaluate(() => {
  const steps = [...document.querySelectorAll('.tl-step')];
  if (steps[1]) steps[1].click();
});
await page.waitForTimeout(900);

const dump = await page.evaluate(() => {
  const J = window.__JIETI__;
  const S = window.__JIETI_SCENE;
  const out = { Jkeys: J && Object.keys(J), Skeys: S && Object.keys(S) };
  // try find content root and connector
  const sceneApp = J?.sceneApp || J?.demo?.sceneApp || S?.app || S;
  out.sceneAppType = sceneApp && sceneApp.constructor && sceneApp.constructor.name;
  const root = sceneApp?.content || sceneApp?.root || sceneApp?.model || S?.contentRoot || S?.root;
  out.hasRoot = !!root;
  out.rootName = root?.name;

  // Find figure threePos
  const tables = [];
  if (root) root.traverse(o => { if (o.userData?.threePos) tables.push({ name:o.name, keys:Object.keys(o.userData.threePos), pos:o.position.toArray(), world:o.getWorldPosition(new (window.THREE||Object)()).toArray?.() }); });
  // THREE may not be on window
  out.tables = [];
  if (root) {
    root.traverse(o => {
      if (!o.userData?.threePos) return;
      const pts = {};
      for (const [k,v] of Object.entries(o.userData.threePos)) {
        const wp = v.clone();
        o.localToWorld(wp);
        pts[k] = { local:[v.x,v.y,v.z], world:[wp.x,wp.y,wp.z] };
      }
      out.tables.push({ name:o.name, pts });
    });
  }

  // connector target
  const conn = J?.connector || J?.demo?.connector || J?.player?.connector;
  out.connTarget = conn?.target;
  out.connEnabled = conn?.enabled;

  // project face centroid manually if we have camera
  const cam = sceneApp?.camera || S?.camera;
  out.hasCam = !!cam;
  if (out.tables[0] && cam) {
    const pts = out.tables[0].pts;
    const A=pts.A.world, B=pts.B.world, C=pts.C.world;
    const c = [(A[0]+B[0]+C[0])/3, (A[1]+B[1]+C[1])/3, (A[2]+B[2]+C[2])/3];
    out.faceCentroidWorld = c;
    // also B world
    out.Bworld = B;
    // screen project using three Vector3 if available via sceneApp
    const THREE = J?.THREE || window.THREE;
    out.hasTHREE = !!THREE;
  }

  // faceABC connectorPoint
  let face = null;
  if (root) face = root.getObjectByName('fig-faceABC');
  out.faceFound = !!face;
  if (face) {
    out.faceConn = face.userData.connectorPoint && [face.userData.connectorPoint.x, face.userData.connectorPoint.y, face.userData.connectorPoint.z];
    const wp = face.getWorldPosition ? face.getWorldPosition(face.position.clone().set(0,0,0)) : null;
  }

  // SVG end
  const svg = document.querySelector('#step-connector');
  out.svgEnd = svg?.dataset?.end;
  out.subtitle = document.querySelector('.subtitle, #subtitle, .cap-text')?.textContent;

  // dump J structure shallow
  if (J) {
    out.Jdetail = {};
    for (const k of Object.keys(J)) {
      const v = J[k];
      out.Jdetail[k] = v && typeof v === 'object' ? (v.constructor?.name || typeof v) : typeof v;
    }
  }
  return out;
});
console.log(JSON.stringify(dump, null, 2));
await browser.close(); server.close();
