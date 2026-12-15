#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url);
const out = process.env.JIETI_REVIEW_DIR || join(tmpdir(), 'SolveLab-review');
const files = (await readdir(new URL('examples/', root))).filter((file) => file.endsWith('.json')).sort();
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const results = [];
const viewport = { width: 1200, height: 780 };
const screenshots = new Set(['math-skew-projection.json','chemistry-ammonia-equilibrium.json','biology-flower-cross.json']);
const homepage = 'https://3dfans.site/';
const brandLabel = 'SolveLab';

function isExamCameraView() {
  const { camera, controls, framePoints, flat } = window.__JIETI__.demo.scene;
  const offset = camera.position.clone().sub(controls.target);
  const pitch = Math.atan2(offset.y, Math.hypot(offset.x, offset.z));
  const [bottomLeft, topLeft, bottomRight, topRight] = framePoints.slice(0, 4)
    .map((corner) => corner.clone().project(camera));
  return Math.abs(pitch - (flat ? 82 : 45) * Math.PI / 180) < 1e-5
    && Math.abs(bottomLeft.y - bottomRight.y) < 1e-5 && Math.abs(topLeft.y - topRight.y) < 1e-5
    && Math.abs(bottomLeft.x + bottomRight.x - topLeft.x - topRight.x) < 1e-5
    && bottomLeft.y < topLeft.y && bottomLeft.x < bottomRight.x;
}

function paperPoint() {
  const { camera, canvas, framePoints } = window.__JIETI__.demo.scene;
  const rect = canvas.getBoundingClientRect();
  const point = framePoints[0].clone().lerp(framePoints[3], .5).project(camera);
  return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (1 - point.y) * rect.height / 2 };
}

function measureSolidLabelOrbit() {
  const view = window.__JIETI__.demo.scene;
  const { camera, controls } = view;
  const { width, height } = view.canvas.getBoundingClientRect();
  const saved = camera.position.clone(), facing = camera.quaternion.clone();
  const projected = saved.clone();
  const center = controls.target;
  const radius = saved.clone().sub(center);
  const frame = 1 / 60;
  const labels = [];
  view.root.traverseVisible(label => {
    if (label.userData.isLabel && label.material.opacity > .02 && (label.userData.reveal ?? 1) > .9) {
      labels.push(label);
    }
  });
  const offsets = new Map();
  let maxJump = 0, settled = false;
  try {
    for (let i = 0; i <= 440; i++) {
      const yaw = (i - 220) * Math.PI / 720;
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      camera.position.set(radius.x*cos + radius.z*sin, radius.y, radius.z*cos - radius.x*sin).add(center);
      camera.lookAt(center);
      view.layoutLabelsNow(frame);
      for (const label of labels) {
        const anchor = label.position.clone();
        if (label.userData.labelOffset) anchor.sub(label.userData.labelOffset);
        if (label.userData.labelShift) anchor.sub(label.userData.labelShift);
        label.parent.localToWorld(anchor).project(camera);
        const ink = label.getWorldPosition(projected).project(camera);
        const x = (ink.x - anchor.x) * width / 2;
        const y = (ink.y - anchor.y) * height / 2;
        if (offsets.has(label)) {
          const previous = offsets.get(label);
          maxJump = Math.max(maxJump, Math.hypot(x - previous.x, y - previous.y));
        }
        offsets.set(label, { x, y });
      }
    }
    for (let i = 0; i < 120; i++) {
      view.needsRender = false;
      view.layoutLabelsNow(frame);
      if (!view.needsRender) { settled = true; break; }
    }
  } finally {
    camera.position.copy(saved);
    camera.quaternion.copy(facing);
    view.requestRender();
  }
  return { count: labels.length, maxJump, settled };
}

function checkTubWater() {
  const water = window.__JIETI__.demo.scene.root.getObjectByName('water');
  const draw = water.userData.setDrawProgress;
  const original = water.userData.drawProgress ?? 1;
  try {
    for (const t of [0, .001, .25, 1, .5, 0]) {
      draw(t);
      water.updateWorldMatrix(true, true);
      const level = water.parent.userData.threePos.surface.y * t;
      const heights = [];
      water.traverseVisible(mesh => {
        if (!mesh.isMesh || !mesh.geometry.drawRange.count) return;
        const { index, attributes: { position } } = mesh.geometry;
        const toTub = water.parent.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
        const point = i => mesh.position.clone()
          .fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(toTub);
        for (let i = 0; i < (index?.count ?? position.count); i += 3) {
          const a = point(i), b = point(i+1), c = point(i+2);
          const normal = b.sub(a).cross(c.sub(a));
          if (Math.abs(normal.y) > 1e-9 && Math.hypot(normal.x,normal.z) < 1e-8) heights.push(a.y);
        }
      });
      if (heights.some(y => y < .005 || Math.abs(y - level) > 1e-5)) return false;
      if (t >= .25 && !heights.length) return false;
    }
    return true;
  } finally { draw(original); }
}

function chalkTracksInk() {
  const board = document.querySelector('#board-body');
  const chalk = board.querySelector('.chalk-moving:not([hidden])');
  if (!chalk || board.scrollTop <= 0) return false;
  for (const ink of board.querySelectorAll('.board-live .chalk-glyph.written, .board-live .katex-html')) {
    const inset = ink.style.clipPath.match(/inset\(\S+ ([\d.]+)% /);
    if (!inset || Number(inset[1]) >= 100) continue;
    const fraction = 1 - Number(inset[1]) / 100;
    const tip = new DOMMatrixReadOnly(chalk.style.transform);
    const bounds = board.getBoundingClientRect();
    const rect = ink.getBoundingClientRect();
    const x = bounds.left + board.clientLeft - board.scrollLeft + tip.e;
    const y = bounds.top + board.clientTop - board.scrollTop + tip.f;
    return Math.abs(x - rect.left - rect.width * fraction) < 1
      && Math.abs(y - rect.top - rect.height * .73) < 1;
  }
  return false;
}

async function checkNarrationHighlight(page) {
  const button = page.locator('#btn-narrate');
  const active = page.locator('#sub-text .sub-active');
  const spoken = page.locator('#sub-text .sub-spoken');
  await page.evaluate(() => {
    window.__JIETI__.demo.player.pause();
    window.testUtterances = [];
    window.speechSynthesis.speak = (utterance) => window.testUtterances.push(utterance);
  });
  await button.click();
  const firstPhrase = await page.evaluate(() => window.testUtterances[0].text);
  assert.equal(await active.textContent(), '');
  assert.equal(await active.evaluate(el => {
    window.testUtterances[0].onstart();
    return el.textContent;
  }), firstPhrase[0]);
  await page.waitForFunction(() => {
    const el = document.querySelector('.sub-active');
    return el.previousElementSibling.textContent.length > 0 && Array.from(el.textContent).length === 1;
  });
  const wordStart = await active.evaluate(el => {
    window.testUtterances[0].onboundary({ name: 'word', charIndex: 2, charLength: 2 });
    return { active: el.textContent, spoken: el.previousElementSibling.textContent };
  });
  assert.deepEqual(wordStart, { active: firstPhrase[2], spoken: firstPhrase.slice(0, 2) });
  await page.waitForFunction(() => {
    const el = document.querySelector('.sub-active');
    return el.previousElementSibling.textContent.length > 2 && Array.from(el.textContent).length === 1;
  });
  const secondStart = await active.evaluate(el => {
    window.testUtterances[0].onend();
    window.testUtterances[1].onstart();
    const phrase = window.testUtterances[1].text;
    return { active: el.textContent, spoken: el.previousElementSibling.textContent, phrase };
  });
  const secondTrimmed = secondStart.phrase.trimStart();
  const leadingSpace = secondStart.phrase.slice(0, secondStart.phrase.length - secondTrimmed.length);
  assert.equal(secondStart.spoken, firstPhrase + leadingSpace);
  assert.equal(secondStart.active, secondTrimmed[0]);
  await page.locator('#btn-next-step').click();
  await page.evaluate(() => window.testUtterances[1].onboundary({ name: 'word', charIndex: 0, charLength: 2 }));
  assert.equal(await active.textContent(), '');
  const cues = await page.evaluate(() => window.__JIETI__.demo.player.steps[1].cues);
  const shown = async (actions) => page.evaluate((targets) => {
    const { root } = window.__JIETI__.demo.scene;
    return targets.map((target) => root.getObjectByName(target).visible);
  }, actions.flatMap((action) => action.targets));
  // The first spoken phrase can itself start the first construction.
  for (const cue of cues) assert.ok((await shown(cue.actions)).every((visible) => !visible));
  await page.evaluate(() => window.testUtterances[2].onstart());
  assert.ok(await active.textContent());
  for (let index = 0; index < cues.length; index++) {
    await page.evaluate((quote) => {
      let utterance = window.testUtterances.at(-1);
      while (!utterance.text.trimStart().startsWith(quote)) {
        utterance.onstart();
        utterance.onend();
        const next = window.testUtterances.at(-1);
        if (next === utterance) throw new Error('The animation cue was not reached in the narration');
        utterance = next;
      }
      utterance.onstart();
    }, cues[index].whenSaying);
    assert.ok((await shown(cues[index].actions)).every(Boolean));
    for (const later of cues.slice(index + 1)) assert.ok((await shown(later.actions)).every((visible) => !visible));
    assert.equal(await page.locator('.board-live .board-step-number').textContent(), '第 2 步');
  }
  await button.click();
  assert.equal(await active.textContent(), '');
  assert.equal(await spoken.textContent(), '');
  await page.evaluate(() => {
    const count = window.testUtterances.length;
    window.testUtterances.at(-1).onend();
    if (window.testUtterances.length !== count) throw new Error('A canceled utterance queued more speech');
    delete window.speechSynthesis.speak;
    delete window.testUtterances;
  });
  await page.locator('#btn-reset').click();
}

async function checkPaperLens(page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const lens = page.locator('#paper-lens');
  assert.equal(await lens.isVisible(), false);
  const { x, y } = await page.evaluate(paperPoint);
  await page.mouse.move(x, y);
  await lens.waitFor({ state: 'visible' });
  await page.waitForFunction(({ x, y }) => {
    const lens = document.querySelector('#paper-lens').getBoundingClientRect();
    const handle = document.querySelector('.paper-lens-handle');
    const handleStyle = getComputedStyle(handle);
    const transform = new DOMMatrixReadOnly(handleStyle.transform);
    const centerX = lens.x + lens.width / 2;
    const centerY = lens.y + lens.height / 2;
    const grip = transform.transformPoint(new DOMPoint(0, handle.offsetHeight * 0.72));
    const gripX = centerX + parseFloat(handleStyle.transformOrigin) + grip.x;
    const gripY = centerY + grip.y;
    const sample = document.querySelector('.paper-lens-sample');
    const pixel = sample.getContext('2d').getImageData(sample.width / 2, sample.height / 2, 1, 1).data;
    return Math.abs(gripX - x) < 2 && Math.abs(gripY - y) < 2
      && getComputedStyle(document.elementFromPoint(x, y)).cursor === 'pointer'
      && pixel[3] > 0 && pixel[0] + pixel[1] + pixel[2] > 0;
  }, { x, y });
  const glass = page.locator('.paper-lens-glass');
  assert.equal(await glass.evaluate((el) => getComputedStyle(el, '::after').animationName), 'paper-lens-scan');
  await glass.evaluate((el) => {
    const scan = el.getAnimations({ subtree: true }).find((animation) => animation.animationName === 'paper-lens-scan');
    scan.pause();
    scan.currentTime = scan.effect.getTiming().duration * 0.43;
  });
  await page.screenshot({ path: join(out, 'paper-lens-chemistry.png') });
  await page.locator('#app-brand').hover();
  await lens.waitFor({ state: 'hidden' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.move(x, y);
  await lens.waitFor({ state: 'visible' });
  assert.equal(await glass.evaluate((el) => getComputedStyle(el, '::after').animationName), 'none');
  await page.mouse.click(x, y);
  await lens.waitFor({ state: 'hidden' });
}

try {
  const catalog = await browser.newPage({ viewport, reducedMotion: 'reduce' });
  let links;
  for (const entry of ['index.html', 'demos/index.html', 'engine/index.html']) {
    await catalog.goto(new URL(entry, root).href);
    const brand = catalog.locator('.catalog-brand');
    await brand.waitFor();
    assert.equal(await brand.textContent(), brandLabel);
    assert.equal(await brand.getAttribute('href'), homepage);
    links = await catalog.locator('.catalog-item').evaluateAll((items) => items.map((item) => item.href));
    assert.deepEqual(links.map((href) => `${new URL(href).searchParams.get('data')}.json`).sort(), files);
    assert.equal(await catalog.locator('.catalog-summary').textContent(), `${files.length} 道试题`);
    assert.doesNotMatch(await catalog.locator('main[aria-labelledby="catalog-title"]').innerText(), /\.json\b/i);
  }
  if (links.length) {
    const physics = catalog.locator('.catalog-index').getByRole('link', { name: '物理' });
    if (await physics.count()) {
      await physics.click();
      await catalog.waitForFunction(() => location.hash === '#catalog-physics');
    }
    const section = (await physics.count()) ? '#catalog-physics ' : '';
    await catalog.locator(`${section}.catalog-item`).first().click();
    await catalog.waitForFunction(() => !!window.__JIETI__?.demo.scene.preview);
    await catalog.getByRole('link', { name: '题库', exact: true }).click();
    await catalog.waitForSelector('#view-catalog.active .catalog-sheet');
    await catalog.evaluate(() => { document.querySelector('#view-catalog').scrollTop = 0; });
  } else {
    const errors = [];
    catalog.on('pageerror', (error) => errors.push(error.message));
    catalog.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await catalog.goto(new URL('engine/index.html?data=removed-problem#demo', root).href);
    await catalog.waitForSelector('#view-catalog.active .catalog-sheet');
    assert.equal(await catalog.locator('.catalog-heading p').textContent(), '题库暂无试题。');
    assert.deepEqual(await catalog.evaluate(() => window.__JIETI_PROBLEMS__), {});
    assert.deepEqual(errors, []);
    console.log('PASS empty catalog and removed problem link');
  }
  await catalog.screenshot({ path: join(out, 'solvelab-catalog.png') });
  await catalog.close();

  if (files.includes('math-function.json')) {
    const singleStep = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    await singleStep.goto(new URL('engine/index.html?data=math-function.json', root).href);
    await singleStep.waitForFunction(() => !!window.__JIETI__);
    await singleStep.evaluate(() => {
      const { data, demo } = window.__JIETI__;
      data.parts.splice(1);
      data.parts[0].steps.splice(1);
      delete data.parts[0].steps[0].label;
      data.exam.parts?.splice(1);
      demo.load(data, { printed: demo.printed });
    });
    await singleStep.locator('#c3d').press('Enter');
    await singleStep.waitForSelector('#view-demo:not(.paper-preview) .board-live .board-line');
    assert.equal(await singleStep.locator('.board-step').count(), 1);
    assert.equal(await singleStep.locator('.board-step-number').count(), 0);
    assert.equal(await singleStep.locator('#sub-badge').isVisible(), false);
    assert.equal(await singleStep.locator('.tl-step').textContent(), '讲解');
    await singleStep.close();
  }

  for (const href of links) {
    const id = new URL(href).searchParams.get('data');
    const file = `${id}.json`;
    const animated = id === 'math-cube';
    const page = await browser.newPage({ viewport, reducedMotion: animated ? 'no-preference' : 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', (request) => {
      if (/^https?:/i.test(request.url())) errors.push(`External request: ${request.url()}`);
    });
    const row = { id, steps: 0, errors };
    try {
      await page.goto(href);
      await page.waitForFunction(() => !!window.__JIETI__);
      assert.ok(await page.evaluate((key) => window.__JIETI__.data === window.__JIETI_PROBLEMS__[key], id));
      assert.equal(await page.locator('#app-brand').textContent(), brandLabel);
      assert.equal(await page.locator('#app-brand').getAttribute('href'), homepage);
      assert.equal(await page.locator('#board-panel').isVisible(), false);
      const deskReady = await page.evaluate(() => {
        const scene = window.__JIETI__.demo.scene;
        const paper = scene.root.getObjectByName('paper-base');
        window.introSheet = { paper, map: paper.material.map, matrix: paper.matrixWorld.clone() };
        const eraser = scene.root.getObjectByName('desk-eraser');
        const desk = scene.root.getObjectByName('desk');
        const floor = scene.root.getObjectByName('classroom-floor');
        const sun = scene.scene.getObjectByName('desk-sunlight');
        const corner = paper.worldToLocal(eraser.getWorldPosition(eraser.position.clone()));
        const sunTarget = desk.worldToLocal(sun.target.position.clone());
        const sunStrength = sun.intensity / sun.position.distanceToSquared(sun.target.position);
        const softSun = sun.isSpotLight && sun.layers.test(scene.camera.layers) && sun.penumbra >= .75
          && sunTarget.x < 0 && sunTarget.y > 0 && sunStrength > 0 && sunStrength < .65;
        const up = (surface) => surface.position.clone().set(0, 0, 1)
          .applyQuaternion(surface.getWorldQuaternion(surface.quaternion.clone()));
        const parallel = [floor, desk, paper].every((surface) => Math.abs(up(surface).y - 1) < 1e-6);
        const flatDesktop = desk.geometry.type === 'PlaneGeometry' && desk.material.side === 0
          && !scene.root.getObjectByName('desk-support');
        const skyboxLevel = Math.abs(scene.classroomCamera.getWorldDirection(paper.position.clone()).y) < 1e-6
          && scene.classroom.backgroundRotation.x === 0 && scene.classroom.backgroundRotation.z === 0;
        return scene.preview && scene.classroom.background?.image?.width === 768
          && parallel && flatDesktop && softSun && skyboxLevel && floor.position.y < desk.position.y && desk.position.y < paper.position.y
          && corner.x < -paper.geometry.parameters.width / 2 && corner.y > 0
          && !!eraser.getObjectByName('eraser-engraving');
      });
      assert.ok(deskReady, 'The preview shows the classroom, paper and upper-left eraser');
      if (animated) {
        await page.locator('#c3d').press('Enter');
        await page.waitForFunction(() => {
          const scene = window.__JIETI__?.demo.scene;
          return scene?.paperScan && scene.paperUniforms.paperTech.value > 0.4
            && scene.paperUniforms.paperScan.value > 0.15;
        }, null, { timeout: 15000 });
        assert.ok(await page.evaluate(() => window.introSheet.paper.matrixWorld.equals(window.introSheet.matrix)));
      } else if (id === 'gaokao-2026-sd-chem-7' || id === 'chemistry-ammonia-equilibrium') {
        await checkPaperLens(page);
      } else if (id === 'gaokao-2026-II-16') {
        const point = await page.evaluate(paperPoint);
        await page.mouse.move(point.x, point.y);
        await page.locator('#paper-lens').waitFor({ state: 'visible' });
        await page.mouse.click(point.x, point.y);
      } else {
        await page.locator('#c3d').press('Enter');
      }
      await page.waitForFunction(() => {
        const demo = window.__JIETI__?.demo;
        const scene = demo?.scene;
        if (location.hash !== '#demo' || !scene?.root || scene.preview || scene.renderer.info.render.calls <= 0) return false;
        demo.player.pause();
        return true;
      });
      assert.ok(await page.evaluate(() => {
        const { paper, map, matrix } = window.introSheet;
        return window.__JIETI__.demo.scene.root.getObjectByName('paper-base') === paper
          && paper.material.map === map && paper.matrixWorld.equals(matrix);
      }), 'The preview and lesson use the same paper mesh, ink and position');
      assert.equal(await page.locator('.board-step').count(), 1);
      assert.equal(await page.locator('#btn-play, #tl-range, #tl-time').count(), 0);
      assert.ok(await page.evaluate(isExamCameraView), 'The paper is level at the lesson reading angle');
      assert.ok(await page.evaluate(() => {
        const {demo,data} = window.__JIETI__;
        const types = ['road-pursuit','flower-cross','leaf-balance','ammonia-equilibrium','vertical-loop','induction-rail'];
        if (!data.scene.view && types.includes(data.scene.type) && !demo.scene.flat) return false;
        const bar = document.querySelector('#subtitle-bar').getBoundingClientRect();
        const panel = document.querySelector('#board-panel').getBoundingClientRect();
        const {framePoints,camera,canvas} = demo.scene;
        const r = canvas.getBoundingClientRect();
        return framePoints.slice(0,4).every(v=>{
          const p=v.clone().project(camera), x=r.left+r.width*(p.x+1)/2, y=r.top+r.height*(1-p.y)/2;
          return x>=0 && x<=panel.left && y>=0 && y<bar.top;
        });
      }), 'The sheet fits between toolbar, board and subtitles');
      assert.ok(await page.evaluate(() => {
        const {narrator}=window.__JIETI__.demo;
        const enabled=narrator.enabled;
        narrator.setEnabled(false);
        return !narrator.supported || enabled;
      }), 'Narration defaults to enabled on supported browsers');
      if (id === 'math-skew-lines') {
        const orbit = await page.evaluate(measureSolidLabelOrbit);
        assert.ok(orbit.count >= 8 && orbit.maxJump > 0.5 && orbit.maxJump < 4 && orbit.settled,
          'Vertex labels move continuously and settle after rotation: ' + JSON.stringify(orbit));
      }
      if (['gaokao-2026-II-16','biology-leaf-glucose','math-skew-projection'].includes(id)) {
        await page.mouse.move(310, 290);
        await page.mouse.down();
        await page.mouse.move(350, 306);
        await page.mouse.up();
        assert.equal(await page.evaluate(isExamCameraView), false);
        await page.locator('#btn-reset').dispatchEvent('click', { shiftKey: true });
        assert.ok(await page.evaluate(isExamCameraView), 'Reset restores the reading angle even during orbit damping');
      }
      assert.equal(await page.locator('.demo-actions button').count(), 3);
      assert.equal(await page.locator('#subtitle-bar .sub-teacher-controls #btn-narrate').count(), 1);
      assert.equal(await page.locator('#subtitle-bar button.sub-teacher').count(), 1);
      assert.equal(await page.getByRole('button', { name: '放回试卷' }).count(), 0);
      const sceneCheck = await page.evaluate(() => {
        const scene = window.__JIETI__.demo.scene;
        const paper = scene.root.getObjectByName('paper-base');
        const desk = scene.root.getObjectByName('desk');
        const key = scene.scene.getObjectByName('upper-left-key');
        const corners = scene.framePoints.slice(0, 4);
        const resting = corners.every((corner) => {
          const local = desk.worldToLocal(corner.clone());
          return local.z > 0
            && Math.abs(local.x) <= desk.geometry.parameters.width / 2
            && Math.abs(local.y) <= desk.geometry.parameters.height / 2;
        });
        const figure = scene.framePoints.slice(4).map((corner) => paper.worldToLocal(corner.clone()));
        const rightOfPrint = figure.length > 0 && figure.every((corner) => corner.x > -0.04 * paper.geometry.parameters.width)
          && (scene.flat ? Math.abs(figure.reduce((sum, corner) => sum + corner.y, 0)) < 1e-4
            : figure.reduce((sum, corner) => sum + corner.y, 0) < 0);
        let shadows = 0;
        let sticks = 0;
        let tags = 0;
        const joints = [];
        scene.root.traverse((object) => {
          shadows += Number(object.castShadow);
          sticks += Number(object.name === 'matchstick');
          tags += Number(!!object.userData.isTag && object.isMesh && !object.isSprite);
          if (object.userData.matchJoint) joints.push(object.position.toArray().join(','));
        });
        return { paper: paper.receiveShadow && paper.scale.x >= 1 && resting, rightOfPrint,
          key: key.isDirectionalLight && key.castShadow && key.position.x < 0 && key.position.y > 0,
          shadows, sticks, tags, joints };
      });
      assert.ok(sceneCheck.paper && sceneCheck.rightOfPrint && sceneCheck.key && sceneCheck.shadows > 0);
      if (animated || id === 'math-skew-projection') {
        assert.equal(sceneCheck.sticks, 12);
        assert.equal(sceneCheck.joints.length, 8);
        assert.equal(new Set(sceneCheck.joints).size, 8);
        assert.ok(await page.evaluate(() => window.__JIETI__.demo.printed.figure instanceof HTMLImageElement));
        assert.ok(await page.evaluate(() => {
          const { data,demo }=window.__JIETI__;
          const root=demo.scene.root;
          const lines=Object.entries(data.scene.params.constructions || {}).filter(([,spec])=>spec.dashed);
          if (!lines.length) return !!root.getObjectByName('glow-dashed');
          return lines.every(([key])=>root.getObjectByName(key)?.children.filter(o=>o.material?.isMeshBasicMaterial).length>1);
        }), 'Dashed constructions use multiple separate ink segments');
      }
      if (id === 'math-function') assert.ok(sceneCheck.tags >= 6);
      if (id === 'math-nine-point-circle' || id === 'math-junior-triangle') {
        assert.ok(await page.evaluate(() => {
          const { root } = window.__JIETI__.demo.scene;
          const paper = root.getObjectByName('paper-base');
          const figure = root.getObjectByName('figure');
          let tags = 0;
          let allFlat = true;
          figure.traverse((label) => {
            if (label.isSprite) allFlat = false;
            if (!label.userData.isTag) return;
            tags++;
            const height = label.getWorldPosition(paper.position.clone()).y - paper.position.y;
            allFlat &&= Math.abs(height - 0.012) < 1e-6 && label.quaternion.equals(paper.quaternion);
          });
          return allFlat && tags >= 5;
        }), 'Planar geometry uses 3D tags just above and parallel to the exam paper');
      }
      if (id === 'gaokao-2026-sd-chem-7') {
        const { lines, figure } = await page.evaluate(() => window.__JIETI__.demo.printed);
        assert.ok(lines.join(' ').includes('下列分子空间构型相同的一组是'));
        assert.ok(lines.join(' ').includes('CO₂') && !figure);
      }
      const parts = await page.evaluate(() => window.__JIETI__.data.parts);
      const stepCount = parts.flatMap((part) => part.steps).length;
      const boardNumbers = page.locator('.board-step-number');
      assert.deepEqual(await boardNumbers.allTextContents(), stepCount > 1 ? ['第 1 步'] : []);
      if (id === 'math-nine-point-circle' || id === 'math-skew-lines') await checkNarrationHighlight(page);
      if (animated) {
        const firstBoardStep = await page.locator('.board-step').first().elementHandle();
        const titleTop = (await page.locator('#board-title').boundingBox()).y;
        await page.locator('#btn-next-step').click();
        await page.waitForFunction(() => {
          const board = document.querySelector('#board-body');
          const current = board.children[1];
          const target = Math.min(current.offsetTop, board.scrollHeight - board.clientHeight);
          return current.getAttribute('aria-current') === 'step' && target > 0 && Math.abs(board.scrollTop - target) < 2;
        });
        assert.deepEqual(await boardNumbers.allTextContents(), ['第 1 步', '第 2 步']);
        assert.equal((await page.locator('#board-title').boundingBox()).y, titleTop);
        assert.ok(await firstBoardStep.evaluate((step) => step === document.querySelector('.board-step')
          && !step.querySelector('.chalk-pending, .chalk-glyph') && !!step.querySelector('.katex')));
        await page.waitForFunction(chalkTracksInk, null, { timeout: 4000 });
        await page.waitForFunction(() => !document.querySelector('.chalk-moving'));
        assert.ok(await page.evaluate(isExamCameraView), 'The scripted step camera keeps the 45-degree paper view');
        await page.screenshot({ path: join(out, `${id}-step-2.png`) });
        await page.locator('#board-body').evaluate((board) => { board.scrollTop = 0; });
        assert.equal(await page.locator('.board-live .board-step-number').textContent(), '第 2 步');
        await page.locator('#btn-prev-step').click();
        assert.deepEqual(await boardNumbers.allTextContents(), ['第 1 步', '第 2 步']);
        await page.locator('#btn-replay').click();
        assert.deepEqual(await boardNumbers.allTextContents(), ['第 1 步']);
        await page.waitForFunction(() => document.querySelector('.board-live')?.dataset.stepIndex === '1');
        await page.evaluate(() => window.__JIETI__.demo.player.pause());
        assert.deepEqual(await boardNumbers.allTextContents(), ['第 1 步', '第 2 步']);
        await page.locator('#btn-reset').click();
        assert.deepEqual(await boardNumbers.allTextContents(), ['第 1 步']);
        await page.locator('.tl-step').nth(2).click();
        assert.deepEqual(await boardNumbers.allTextContents(), ['第 1 步', '第 3 步']);
      }
      for (const [index, part] of parts.entries()) {
        await page.evaluate((partIndex) => {
          const demo = window.__JIETI__.demo;
          demo.player.pause();
          demo.setPart(partIndex);
        }, index);
        for (const [stepIndex, step] of part.steps.entries()) {
          await page.locator('.tl-step').nth(stepIndex).evaluate((button) => button.click());
          await page.waitForFunction((stepNo) => {
            const body = document.querySelector('.board-live');
            const caption = document.querySelector('#sub-text');
            return document.querySelector('#sub-badge')?.textContent === stepNo
              && !!body?.innerText.trim() && !!caption?.textContent.trim()
              && caption.textContent === window.__JIETI__.demo.currentNarrationText;
          }, stepCount > 1 ? String(row.steps + 1) : '');
          if (step.narration?.trim()) {
            assert.equal(await page.locator('#sub-text').textContent(), step.narration.trim());
          }
          const report = await page.evaluate(() => {
            const demo=window.__JIETI__.demo;
            demo._advanceStepCues(()=>true);
            const body=document.querySelector('#board-body');
            return {
              overflow:body.scrollWidth-body.clientWidth,
              badMath:body.querySelectorAll('.katex-error').length,
              hidden:body.querySelectorAll('.board-live .board-line[hidden]').length,
              active:document.querySelectorAll('.tl-step[aria-current=step]').length,
              text:document.querySelector('.board-live').innerText.trim().length
            };
          });
          assert.ok(report.overflow<=1 && !report.badMath && !report.hidden && report.text && report.active===1,
            'Board layout at step '+(row.steps+1)+' '+JSON.stringify(report));
          if (row.steps === 0 && ['math-rod-depth','math-rod-depth-equation'].includes(id)) {
            assert.ok(await page.evaluate(checkTubWater), 'The water must not add a second floor during filling or rewind');
          }
          row.steps++;
        }
      }
      assert.equal(await page.locator('.board-step').count(), stepCount);
      assert.deepEqual(await boardNumbers.allTextContents(),
        stepCount > 1 ? Array.from({ length: stepCount }, (_, index) => `第 ${index + 1} 步`) : []);
      if (screenshots.has(file)) {
        await page.evaluate(() => window.__JIETI__.demo.setPart(0));
        await page.locator('#btn-reset').dispatchEvent('click');
        await page.waitForFunction(() => !document.querySelector('.chalk-moving'));
        await page.screenshot({ path: join(out, `${id}-demo.png`) });
      }
      await page.evaluate(() => history.back());
      await page.waitForSelector('#view-demo.active.paper-preview');
      if (animated) {
        await page.evaluate(() => history.forward());
        await page.waitForFunction(() => location.hash === '#demo' && !document.querySelector('#view-demo').inert);
      }
    } catch (error) {
      errors.push(error.stack);
    } finally {
      await page.close();
    }
    row.ok = !errors.length && row.steps > 0;
    console.log(`${row.ok ? 'PASS' : 'FAIL'} ${id} (${row.steps} steps)`, ...errors);
    results.push(row);
  }
} finally {
  await browser.close();
  await writeFile(join(out, 'summary.json'), JSON.stringify(results, null, 2));
}
const passed = results.filter((row) => row.ok).length;
console.log(`\n${passed}/${files.length} problems passed. Results: ${out}`);
if (passed !== files.length) process.exitCode = 1;
