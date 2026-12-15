// Run only when the user asks to review or test generated lessons.
// Browser events are controlled for deterministic caption timing. No external TTS.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = process.env.JIETI_REVIEW_DIR || join(tmpdir(),'SolveLab-review');
await mkdir(out,{recursive:true});
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const errors=[];
try {
  const page=await browser.newPage({viewport:{width:1366,height:820}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{ if (/^https?:/.test(r.url())) errors.push(r.url()); });
  page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
  await page.addInitScript(()=>{
    window.speechSynthesis.speak = u => { window.speechEvent = u; };
  });
  const shot = name => page.screenshot({path:join(out,name+'.jpg'),quality:92});
  const progress = () => page.getByRole('progressbar', { name: '当前步骤讲解进度' })
    .evaluate(bar => parseFloat(bar.style.getPropertyValue('--played')));
  const checkProgressLayout = async () => {
    assert.ok(await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const track = rect('#sub-progress'), portrait = rect('.sub-teacher svg'), text = rect('#sub-text');
      const playback = rect('#btn-playback');
      return playback.top >= Math.max(portrait.bottom, text.bottom) &&
        playback.right < track.left && track.right >= text.right - 4 &&
        Math.abs(playback.top + playback.height / 2 - track.top - track.height / 2) < 1 &&
        track.bottom < rect('#subtitle-bar').bottom;
    }), 'Playback controls must form a row below the portrait and caption');
  };
  const checkPointer = async () => {
    await page.waitForFunction(() => {
      const svg = document.querySelector('#step-connector');
      return svg?.dataset.morph === '0' && svg.style.visibility === 'visible' &&
        svg.querySelector('.conn-dot').style.opacity === '1';
    });
    const aligned = await page.evaluate(() => {
      const tip = document.querySelector('#teacher-tip');
      const hand = document.querySelector('#teacher-grip').getScreenCTM();
      const p = new DOMPoint(tip.cx.baseVal.value, tip.cy.baseVal.value).matrixTransform(tip.getScreenCTM());
      const beam = document.querySelector('.conn-line');
      const start = beam.getPointAtLength(0), next = beam.getPointAtLength(beam.getTotalLength());
      const direction = Math.atan2(p.y - hand.f, p.x - hand.e);
      const badge = document.querySelector('#sub-badge');
      const teacher = document.querySelector('.sub-teacher');
      return parseFloat(getComputedStyle(beam).strokeWidth) <= 1.5 &&
        Math.hypot(p.x - start.x, p.y - start.y) < .5 &&
        Math.cos(direction - Math.atan2(next.y - start.y, next.x - start.x)) > .99 &&
        (badge.hidden || teacher.getBoundingClientRect().right < badge.getBoundingClientRect().left) &&
        teacher.querySelector('image').getAttribute('href').startsWith('data:image/png;base64,');
    });
    assert.ok(aligned, 'The laser must run straight from the moving pen tip to the target');
  };
  const checkActions = async () => {
    const issues = await page.locator('.demo-actions').evaluate(bar => {
      const buttons = [...bar.querySelectorAll('button')];
      const failures = buttons.filter(b => b.clientWidth === 0 || b.scrollWidth > b.clientWidth)
        .map(b => b.id);
      if (buttons.length !== 3 || bar.scrollWidth > bar.clientWidth) failures.push('action bar');
      return failures;
    });
    assert.deepEqual(issues,[], 'Blackboard controls must fit their own buttons');
  };
  const open = async (id) => {
    await page.goto(new URL('../engine/index.html?data='+id,import.meta.url).href);
    await page.waitForFunction(id=>window.__JIETI__?.data.id===id,id);
    await page.waitForFunction(()=>window.__JIETI__.demo.scene.renderer.info.render.calls>0);
  };
  const enter = async () => {
    await page.locator('#c3d').press('Enter');
    await page.waitForFunction(()=>location.hash==='#demo' && !!window.speechEvent && !window.__JIETI__.demo.scene.frameBlend);
    await page.evaluate(()=>window.__JIETI__.demo.player.pause());
  };
  const lesson = 'biology-leaf-glucose';
  await open(lesson);
  const eraser=page.locator('#eraser-download');
  const tint=()=>page.evaluate(()=>window.__JIETI__.demo.scene.root.getObjectByName('eraser-rubber').material.color.getHex());
  const original = await tint();
  await eraser.hover();
  assert.notEqual(await tint(),original);
  const [file]=await Promise.all([page.waitForEvent('download'),eraser.click()]);
  const local=join(out,'downloaded.html');
  await file.saveAs(local);
  assert.ok((await stat(local)).size>500000);
  await page.mouse.move(6,6);
  assert.equal(await tint(),original);
  assert.ok(await page.evaluate(()=>window.__JIETI__.demo.scene.preview));
  const library=await browser.newPage();
  await library.goto(pathToFileURL(local).href);
  await library.waitForSelector('#view-catalog.active .catalog-sheet');
  assert.equal(await library.locator('.catalog-item').count(),await page.evaluate(()=>Object.keys(window.__JIETI_PROBLEMS__).length));
  await library.close();
  await shot('opening');
  console.log('PASS eraser hover, click isolation and downloaded offline catalog');

  await page.locator('#c3d').press('Enter');
  await page.waitForFunction(()=>window.__JIETI__.demo.scene.paperUniforms.paperTech.value>.1);
  await page.waitForFunction(()=>location.hash==='#demo' && window.speechEvent && !window.__JIETI__.demo.scene.frameBlend);
  await page.evaluate(()=>window.__JIETI__.demo.player.pause());
  assert.equal(await page.locator('.board-step').count(),1);
  assert.equal(await page.locator('.board-live .board-line:visible').count(),0);
  const mouthActive = () => page.locator('#teacher-mouth').evaluate(m => m.getAnimations().length > 0);
  await checkProgressLayout();
  assert.equal(await progress(),0);
  assert.equal(await mouthActive(), false);
  const firstHighlight = await page.evaluate(() => {
    window.speechEvent.onstart();
    return document.querySelector('.sub-active').textContent;
  });
  assert.equal(firstHighlight, await page.evaluate(() => window.speechEvent.text.trimStart()[0]));
  assert.equal(await mouthActive(), true);
  await page.evaluate(()=>window.speechEvent.onpause());
  assert.equal(await mouthActive(), false);
  await page.evaluate(()=>window.speechEvent.onresume());
  assert.equal(await mouthActive(), true);
  await page.waitForFunction(()=>window.__JIETI__.demo.scene.root.userData.drawing());
  await page.waitForFunction(()=>!!document.querySelector('.chalk-moving:not([hidden])'));
  await page.waitForFunction(()=>!window.__JIETI__.demo.scene.root.userData.drawing());
  const count=await page.evaluate(()=>window.__JIETI__.demo._stepCues.next);
  assert.equal(count,1);
  await page.evaluate(()=>{
    const d=window.__JIETI__.demo;
    for(let i=0;i<20 && d._stepCues.next===1;i++){
      window.speechEvent.onend(); window.speechEvent.onstart();
    }
  });
  assert.equal(await page.evaluate(()=>window.__JIETI__.demo._stepCues.next),2);
  await page.waitForFunction(()=>!window.__JIETI__.demo.scene.root.userData.drawing());
  await shot('consume');
  const partial = await progress();
  assert.ok(partial > 0 && partial < 100, 'Speech should advance the current step only');
  await checkPointer();
  const pose = () => page.evaluate(() => ['teacher-arm','teacher-hand'].map(id =>
    document.getElementById(id).getAttribute('transform')));
  const raised = await pose();
  const teacher = page.getByRole('button', { name: '激光连线' });
  const portrait = await teacher.locator('svg').boundingBox();
  // The teacher's face extends above the caption. It must be clickable there too.
  await page.mouse.click(portrait.x + portrait.width * .36, portrait.y + portrait.height * .26);
  assert.equal(await teacher.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#step-connector').isVisible(), false);
  assert.equal(await page.locator('.sub-teacher svg').isVisible(), true);
  assert.deepEqual(await pose(),[null,null]);
  assert.ok(await page.evaluate(()=>window.__JIETI__.demo.teacher.phrase === window.speechEvent));
  await teacher.press('Space');
  assert.equal(await teacher.getAttribute('aria-pressed'), 'true');
  await checkPointer();
  console.log('PASS inline portrait, pointer alignment and connector toggle');
  console.log('PASS scan, first step only, speech callbacks, single-character highlight, chalk and progressive canvas');

  const camera=()=>page.evaluate(()=>{
    const {controls,camera}=window.__JIETI__.demo.scene;
    return [camera.position.distanceTo(controls.target),camera.zoom,...controls.target.toArray()];
  });
  const originalView=await camera();
  await page.mouse.move(540,305);
  await page.mouse.wheel(0,-135);
  await page.mouse.down(); await page.mouse.move(585,334,{steps:3}); await page.mouse.up();
  await page.waitForTimeout(500);
  const zoomed=await camera();
  await checkPointer();
  const turned = await pose();
  assert.ok(turned.every((part,i)=>part && part !== raised[i]), 'Both the arm and wrist should follow the target');
  assert.ok(zoomed[0]<originalView[0]);
  await page.locator('#btn-next-step').click();
  assert.equal(await progress(),0);
  assert.equal(await mouthActive(),false, 'Changing steps closes the mouth until the next voice starts');
  await page.waitForFunction(()=>!window.__JIETI__.demo.scene.transition.cam);
  const next=await camera();
  assert.ok(next.every((x,i)=>Math.abs(x-zoomed[i])<1e-5),'Step change unexpectedly changed zoom or focus');
  assert.equal(await page.locator('.board-live .board-line:visible').count(),0);
  await page.locator('#btn-replay').click();
  assert.equal(await page.locator('.board-step').count(),1);
  await page.locator('#btn-reset').click();
  assert.equal(await page.locator('.tl-step[aria-current=step]').count(),1);
  assert.ok(Math.abs((await camera())[0]-originalView[0])<1e-5);
  console.log('PASS zoom, drag, next step, replay, reset');
  await page.setViewportSize({width:1200,height:780});
  const grip = await page.locator('#board-resizer').boundingBox();
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
  await page.mouse.down();
  await page.mouse.move(1050,grip.y+grip.height/2,{steps:3});
  await page.mouse.up();
  assert.equal((await page.locator('#board-panel').boundingBox()).width,320);
  await checkActions();
  await page.locator('#btn-narrate').click();
  await checkActions();
  await page.locator('#btn-narrate').click();
  await checkActions();
  console.log('PASS minimum board width and narration controls');
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const id of ['chemistry-ammonia-equilibrium','math-road-pursuit-equation','math-skew-projection']){
    await open(id);
    const toggle=page.locator('#btn-sheet');
    await toggle.click();
    assert.ok(await page.evaluate(()=>window.__JIETI__.demo.scene.fullSheet));
    await toggle.click();
    await enter();
    await checkProgressLayout();
    await checkActions();
    const [buttonRect, panelRect] = await Promise.all([toggle.boundingBox(),page.locator('#board-panel').boundingBox()]);
    assert.ok(buttonRect && panelRect && buttonRect.y>=panelRect.y,'Sheet switch must leave the diagram clear');
    const report=await page.evaluate(()=>{
      const d=window.__JIETI__.demo;
      const body=document.getElementById('board-body');
      const problems=[];
      for(let i=0;i<d._totalSteps();i++) {
        d.goGlobal(i); d._advanceStepCues(()=>true);
        if(body.scrollWidth>body.clientWidth+1) problems.push([i,body.scrollWidth-body.clientWidth]);
      }
      return problems;
    });
    assert.deepEqual(report,[],id+' board overflows '+JSON.stringify(report));
    await page.waitForTimeout(380);
    await checkPointer();
    await shot('phone-'+id);
    await toggle.click();
    assert.ok(await page.evaluate(()=>window.__JIETI__.demo.scene.fullSheet));
    console.log('PASS portrait focus and full sheet',id);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
