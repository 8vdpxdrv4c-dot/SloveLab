import * as THREE from 'three';
import { fitSolidLabels } from './solid-labels.js';

const cache = new Map();
export const LABEL_BOOST = 1.5;

export function loadLabelFont() {
  return document.fonts.load('italic 400 60px KaTeX_Math', 'ABCxyz').catch(() => {});
}

function labelTexture(text, opts) {
  const size = opts.size || 96;
  const onPaper = opts.plane === 'xz';
  const key = JSON.stringify([text, size, onPaper]);
  let map = cache.get(key);
  if (!map) {
    const canvas = document.createElement('canvas');
    // Rasterize the small glyph texture on the CPU before its WebGL upload.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const fontPx = Math.floor(size * 0.62);
    const font = onPaper
      ? `600 ${fontPx}px "Arial", "Microsoft YaHei", sans-serif`
      : `italic 400 ${fontPx}px KaTeX_Math, "Noto Serif SC", "Microsoft YaHei", serif`;
    ctx.font = font;
    canvas.width = Math.max(Math.ceil(size * 0.65), Math.ceil(ctx.measureText(text).width + size * 0.32));
    canvas.height = size;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (onPaper) {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#fffefa';
      ctx.lineWidth = fontPx * .11;
      ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
    }
    ctx.fillStyle = onPaper ? '#152934' : '#fff';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    map = new THREE.CanvasTexture(canvas);
    if (!onPaper) {
      // Measure ink, not the padded texture. Use a common cap height for A, P, A₁, etc.
      const m = ctx.measureText(text), ref = ctx.measureText('M');
      map.userData.ink = {
        cap: ref.actualBoundingBoxAscent + ref.actualBoundingBoxDescent || fontPx * .7,
        w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight || m.width,
        h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || fontPx,
        x: .5 + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / (2 * canvas.width),
        y: .5 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / (2 * canvas.height),
      };
    }
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;
    cache.set(key, map);
  }
  return map;
}

function setLabelOutline(material) {
  material.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.labelPixelRatio = { value: renderer.getPixelRatio() };
    shader.fragmentShader = 'uniform float labelPixelRatio;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      float fill = texture2D(map, vMapUv).a;
      vec2 dx = dFdx(vMapUv) * labelPixelRatio;
      vec2 dy = dFdy(vMapUv) * labelPixelRatio;
      float outline = fill;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.78539816;
        outline = max(outline, texture2D(map, vMapUv + cos(a) * dx + sin(a) * dy).a);
      }
      float ink = fill / max(outline, 0.0001);
      diffuseColor.rgb = mix(vec3(0.0529, 0.0194, 0.0086), vec3(1.0), ink);
      // Strengthen partially covered outline pixels on small glyphs.
      float smallGlyph = smoothstep(0.016, 0.04, length(dFdy(vMapUv)) * labelPixelRatio);
      diffuseColor.a *= min(1.0, outline * (1.0 + smallGlyph * 0.55));
    `);
  };
}

/** Screen-facing labels for vertices and free-floating annotations. */
export function makeTextSprite(text, opts = {}) {
  const map = labelTexture(text, opts);
  const mat = new THREE.SpriteMaterial({
    map,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    sizeAttenuation: false,
  });
  setLabelOutline(mat);
  const spr = new THREE.Sprite(mat);
  const raw = opts.scale != null ? opts.scale : 0.32;
  // Preserve the original scale for non-geometry annotations. Solid labels use
  // a fresh screen-space measurement on each rendered frame.
  const scale = (raw > 0.12 ? raw * 0.145 : raw) * LABEL_BOOST;
  const aspect = map.image.width / map.image.height;
  spr.scale.set(scale * aspect, scale, 1);
  spr.userData.isLabel = true;
  spr.userData.labelScale = raw;
  spr.userData.labelOffset = opts.offset?.clone();
  spr.renderOrder = 10;
  return spr;
}

/** World-space tag. Its orientation and anchor are fixed to the diagram. */
export function placeTag(group, text, pos, opts = {}) {
  const map = labelTexture(text, opts);
  const h = (opts.scale ?? 0.26) * 1.2;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, alphaTest: 0.015 });
  if (opts.plane !== 'xz') setLabelOutline(material);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(h * map.image.width / map.image.height, h), material);
  tag.position.copy(pos);
  if (opts.offset) tag.position.add(opts.offset);
  if (opts.plane === 'xz') tag.rotation.x = -Math.PI / 2;
  tag.userData.isTag = true;
  tag.userData.noShadow = true;
  tag.renderOrder = 9;
  group.add(tag);
  return tag;
}

export function placeLabel(group, text, pos, opts = {}) {
  const spr = makeTextSprite(text, opts);
  spr.position.copy(pos);
  if (opts?.offset) spr.position.add(opts.offset);
  group.add(spr);
  return spr;
}

/* ===== 屏幕空间标注避让 =====
 * 只在屏幕上挪动标注精灵本身，不改场景物体和连线落点。
 * 每帧先撤销上一帧的偏移再重新计算，避免累积漂移。 */
const _wp = new THREE.Vector3();
const _vp = new THREE.Vector3();
const _ndc = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _origin = new THREE.Vector3();

function isShown(o) {
  for (let p = o; p; p = p.parent) {
    if (!p.visible) return false;
  }
  return true;
}

export function layoutLabels(root, camera, width, height, visibleWidth, framePoints, deltaTime = 1 / 60) {
  if (!root || !camera || !width || !height) return;
  const sprites = [];
  root.traverse((o) => { if (o.userData?.isLabel) sprites.push(o); });
  if (!sprites.length) return;
  // 撤销上一帧偏移
  for (const o of sprites) {
    const sh = o.userData.labelShift;
    if (sh) { o.position.sub(sh); sh.set(0, 0, 0); }
  }
  root.updateMatrixWorld(true);
  camera.updateMatrixWorld();

  const proj5 = camera.projectionMatrix.elements[5];
  const proj0 = camera.projectionMatrix.elements[0];
  const items = [];
  for (const o of sprites) {
    if (!isShown(o)) continue;
    if (o.material && o.material.opacity <= 0.02) continue;
    o.getWorldPosition(_wp);
    _vp.copy(_wp).applyMatrix4(camera.matrixWorldInverse);
    if (_vp.z >= 0) continue;
    _ndc.copy(_wp).project(camera);
    const depth = -_vp.z;
    const sx = (_ndc.x * 0.5 + 0.5) * width;
    const sy = (-_ndc.y * 0.5 + 0.5) * height;
    // 文字只占画布高度的约 62%，按字形范围算重叠更贴近视觉
    const hpx = proj5 * o.scale.y * height / 2;
    const wpx = proj5 * o.scale.x * height / 2;
    items.push({ o, sx, sy, depth, w: wpx * 0.96, h: hpx * 0.7, fw: wpx, fh: hpx, dx: 0, dy: 0 });
  }
  let moving = false;
  if (root.name === 'solid-geometry' || root.userData.solidLabels) {
    moving = fitSolidLabels(root, camera, width, height, visibleWidth, framePoints, items, deltaTime);
  } else {
    separateLabels(items, width, height, visibleWidth);
  }
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  for (const it of items) {
    if (Math.abs(it.dx) < 0.3 && Math.abs(it.dy) < 0.3) continue;
    const vx = it.dx * 2 / width * it.depth / proj0;
    const vy = -it.dy * 2 / height * it.depth / proj5;
    _delta.copy(_right).multiplyScalar(vx).addScaledVector(_up, vy);
    const o = it.o;
    if (o.parent) {
      _inv.copy(o.parent.matrixWorld).invert();
      _origin.set(0, 0, 0).applyMatrix4(_inv);
      _delta.applyMatrix4(_inv).sub(_origin);
    }
    o.position.add(_delta);
    if (!o.userData.labelShift) o.userData.labelShift = new THREE.Vector3();
    o.userData.labelShift.copy(_delta);
  }
  return moving;
}

function separateLabels(items, width, height, visibleWidth) {
  const gap = 3;
  for (let iter = 0; iter < 12; iter++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const ax = a.sx + a.dx, ay = a.sy + a.dy;
        const bx = b.sx + b.dx, by = b.sy + b.dy;
        const ox = (a.w + b.w) / 2 + gap - Math.abs(ax - bx);
        const oy = (a.h + b.h) / 2 + gap - Math.abs(ay - by);
        if (ox > 0 && oy > 0) {
          moved = true;
          if (oy <= ox) {
            const s = oy / 2 + 0.5;
            const dir = ay === by ? (i % 2 ? 1 : -1) : (ay < by ? -1 : 1);
            a.dy += dir * s; b.dy -= dir * s;
          } else {
            const s = ox / 2 + 0.5;
            const dir = ax === bx ? (i % 2 ? 1 : -1) : (ax < bx ? -1 : 1);
            a.dx += dir * s; b.dx -= dir * s;
          }
        }
      }
    }
    if (!moved) break;
  }
  // 夹回画面内（按整张精灵画布算）
  const m = 6;
  for (const it of items) {
    let x = it.sx + it.dx, y = it.sy + it.dy;
    const hw = Math.min(it.fw / 2, width / 2 - m), hh = Math.min(it.fh / 2, height / 2 - m);
    if (x - hw < m) x = m + hw;
    const rightEdge = (visibleWidth && visibleWidth < width ? visibleWidth : width) - m;
    if (x + hw > rightEdge) x = rightEdge - hw;
    if (y - hh < m) y = m + hh;
    if (y + hh > height - m) y = height - m - hh;
    it.dx = x - it.sx; it.dy = y - it.sy;
  }
}
