import { existsSync, createReadStream } from 'fs';
import { createServer } from 'http';
import { extname, join } from 'path';
import { chromium } from 'playwright';
const ROOT = '/workspace/SolveLab';
const PORT = 8803;
const MIME = {'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.svg':'image/svg+xml'};
const server = await new Promise((res,rej)=>{const s=createServer((req,r)=>{const url=decodeURIComponent((req.url||'/').split('?')[0]); let path=join(ROOT,url==='/'?'demos/index.html':url); if(!existsSync(path)){r.writeHead(404);r.end('nf');return;} r.writeHead(200,{'Content-Type':MIME[extname(path)]||'application/octet-stream'}); createReadStream(path).pipe(r);}); s.listen(PORT,'127.0.0.1',()=>res(s)); s.on('error',rej);});
const browser = await chromium.launch({headless:true, executablePath:'/usr/bin/google-chrome', args:['--use-gl=angle','--enable-webgl','--ignore-gpu-blocklist']});
const page = await browser.newPage({viewport:{width:1440,height:900}});
await page.goto(`http://127.0.0.1:${PORT}/engine/index.html?data=../examples/gaokao-2026-II-16.json&view=demo`,{waitUntil:'networkidle'});
await page.waitForTimeout(1200);
await page.evaluate(() => {
  [...document.querySelectorAll('button')].find(b => /^\(2\)$/.test(b.textContent.trim()))?.click();
});
await page.waitForTimeout(800);
await page.evaluate(() => { [...document.querySelectorAll('.tl-step')][1]?.click(); });
await page.waitForTimeout(1000);

const dump = await page.evaluate(() => {
  const demo = window.__JIETI__.demo;
  const sceneApp = window.__JIETI_SCENE;
  const root = sceneApp.root;
  const conn = demo.connector;
  const THREE = null;
  const pts = {};
  root.traverse(o => {
    if (!o.userData?.threePos) return;
    for (const [k,v] of Object.entries(o.userData.threePos)) {
      const wp = v.clone();
      o.updateWorldMatrix(true,false);
      o.localToWorld(wp);
      pts[k] = { local:[+v.x.toFixed(3),+v.y.toFixed(3),+v.z.toFixed(3)], world:[+wp.x.toFixed(3),+wp.y.toFixed(3),+wp.z.toFixed(3)] };
    }
  });
  const face = root.getObjectByName('fig-faceABC');
  let faceWorld = null, faceLocal = null;
  if (face?.userData?.connectorPoint) {
    faceLocal = [face.userData.connectorPoint.x, face.userData.connectorPoint.y, face.userData.connectorPoint.z].map(x=>+x.toFixed(3));
    const wp = face.userData.connectorPoint.clone();
    face.updateWorldMatrix(true,false);
    face.localToWorld(wp);
    faceWorld = [wp.x,wp.y,wp.z].map(x=>+x.toFixed(3));
  }
  // resolve via connector internals
  let resolved = null;
  if (conn) {
    // call resolve by setting and reading
    const t = conn.target;
    // access last world if stored
    resolved = {
      target: t,
      targetKey: conn.targetKey,
      lastWorld: conn._world ? [conn._world.x, conn._world.y, conn._world.z] : null,
      endScreen: conn._end || null,
    };
  }
  // project A,B,C,centroid to screen
  const cam = sceneApp.camera;
  const canvas = sceneApp.renderer.domElement;
  const rect = canvas.getBoundingClientRect();
  function project(w) {
    const v = { x:w[0], y:w[1], z:w[2] };
    // use three Vector3 from an object in scene
    const tmp = root.position.clone().set(w[0], w[1], w[2]);
    tmp.project(cam);
    const x = (tmp.x * 0.5 + 0.5) * rect.width + rect.left;
    const y = (-tmp.y * 0.5 + 0.5) * rect.height + rect.top;
    return { x:+x.toFixed(1), y:+y.toFixed(1), ndc:[+tmp.x.toFixed(3), +tmp.y.toFixed(3), +tmp.z.toFixed(3)] };
  }
  const A=pts.A.world, B=pts.B.world, C=pts.C.world;
  const cent = [(A[0]+B[0]+C[0])/3, (A[1]+B[1]+C[1])/3, (A[2]+B[2]+C[2])/3];
  const svg = document.querySelector('#step-connector');
  return {
    pts, faceLocal, faceWorld, faceVisible: face?.visible,
    cent: cent.map(x=>+x.toFixed(3)),
    screen: { A:project(A), B:project(B), C:project(C), cent:project(cent), face: faceWorld?project(faceWorld):null },
    svgEnd: svg?.dataset?.end,
    svgStart: svg?.dataset?.start,
    hostRect: document.querySelector('#view-demo')?.getBoundingClientRect(),
    canvasRect: { left:rect.left, top:rect.top, w:rect.width, h:rect.height },
    resolved,
    stepTarget: window.__JIETI__.data.parts[1].steps[1].target,
  };
});
console.log(JSON.stringify(dump, null, 2));
await browser.close(); server.close();
