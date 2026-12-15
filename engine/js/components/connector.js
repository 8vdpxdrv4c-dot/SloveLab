import * as THREE from 'three';

/**
 * 步骤连线（step connector）
 * 从字幕栏老师的激光笔尖指向试卷上当前目标的屏幕投影。
 * 换步时平滑移动光点，手臂和手腕随目标转动。
 *
 * 步骤字段 `target`（别名 `focus`）写法见 references/schema.md。
 */

const _v = new THREE.Vector3();
const _box = new THREE.Box3();

function shown(o) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** 收集场景中所有「命名顶点表」（立体几何 / 平面几何） */
function pointTables(root) {
  const out = [];
  root.traverse((o) => {
    if (o.userData && o.userData.threePos) out.push(o);
  });
  return out;
}

function namedPoint(root, name, figure) {
  const tables = pointTables(root);
  let cands = tables.filter((t) => t.userData.threePos[name]);
  if (figure) cands = cands.filter((t) => t.name === figure);
  if (!cands.length) return null;
  const vis = cands.find((t) => shown(t));
  const t = vis || cands[0];
  t.updateWorldMatrix(true, false);
  return t.localToWorld(t.userData.threePos[name].clone());
}

function bookPoint(root, bp, figure) {
  const p = root.userData.api?.bookToThree?.(bp) ?? (bp.length === 2
    ? new THREE.Vector3(bp[0], 0.06, bp[1])
    : new THREE.Vector3(bp[0], bp[2], bp[1]));
  let host = null;
  if (figure) host = root.getObjectByName(figure);
  if (!host) host = pointTables(root).find((t) => shown(t)) || pointTables(root)[0] || root;
  host.updateWorldMatrix(true, false);
  return host.localToWorld(p);
}

function objectCenter(root, name) {
  const o = root.getObjectByName(name);
  if (!o) return null;
  o.updateWorldMatrix(true, true);
  // 面心/显式锚点优先：三角形面的 AABB 中心常落在面外
  for (let p = o; p; p = p.parent) {
    if (p.userData?.connectorPoint) {
      return p.localToWorld(p.userData.connectorPoint.clone());
    }
  }
  // 包围盒忽略文字标签（sprite），避免中心被标签偏移
  _box.makeEmpty();
  o.traverse((c) => {
    if (c.userData?.isLabel || c.userData?.isTag) return;
    if (!(c.isMesh || c.isLine || c.isPoints)) return;
    if (!c.geometry) return;
    if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
    const b = c.geometry.boundingBox.clone().applyMatrix4(c.matrixWorld);
    _box.union(b);
  });
  if (_box.isEmpty()) return o.getWorldPosition(new THREE.Vector3());
  return _box.getCenter(new THREE.Vector3());
}

function centroid(list) {
  const pts = list.filter(Boolean);
  if (!pts.length) return null;
  return pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
}

/** 把 target 描述解析成世界坐标；无法解析返回 null */
export function resolveTarget(root, target) {
  if (!root || target == null || target === false || target === 'none') return null;
  let t = target;
  if (typeof t === 'string') {
    // "A" / "figP2:A" / "@circumsphere"
    if (t.startsWith('@')) t = { object: t.slice(1) };
    else if (t.includes(':')) { const [f, n] = t.split(':'); t = { point: n, figure: f }; }
    else t = { point: t };
  }
  if (Array.isArray(t)) t = { points: t };
  const fig = t.figure;
  let p = null;
  if (t.point != null) {
    p = namedPoint(root, t.point, fig);
    if (!p) p = objectCenter(root, t.point); // 退化：当作对象名
  } else if (t.edge || t.mid) {
    const [a, b] = t.edge || t.mid;
    p = centroid([namedPoint(root, a, fig), namedPoint(root, b, fig)]);
  } else if (t.face || t.points) {
    const names = t.face || t.points;
    const pts = names.map((n) => namedPoint(root, n, fig)).filter(Boolean);
    p = centroid(pts);
    // 三角面：取「底边中点 → 最高顶点」40% 处再沿法向抬起，避免贴边/贴纸面
    if (p && pts.length >= 3) {
      const top = pts.reduce((a, q) => (q.y > a.y ? q : a), pts[0]);
      const others = pts.filter((q) => q !== top);
      if (others.length >= 2) {
        const midBase = others[0].clone().add(others[1]).multiplyScalar(0.5);
        p = midBase.lerp(top, 0.42);
      } else {
        p.lerp(top, 0.35);
      }
      const e1 = pts[1].clone().sub(pts[0]);
      const e2 = pts[2].clone().sub(pts[0]);
      const nrm = e1.cross(e2);
      if (nrm.lengthSq() > 1e-8) {
        nrm.normalize();
        if (nrm.y < 0) nrm.negate();
        p.addScaledVector(nrm, 0.22);
      }
    }
  } else if (t.object != null) {
    p = objectCenter(root, t.object);
  } else if (t.world) {
    p = root.localToWorld(new THREE.Vector3().fromArray(t.world));
  } else if (t.book) {
    p = bookPoint(root, t.book, fig);
  }
  if (p && t.offset) p.add(new THREE.Vector3().fromArray(t.offset));
  return p;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export class StepConnector {
  constructor({ sceneApp, host, teacher }) {
    this.sceneApp = sceneApp;
    this.host = host || document.body;
    this.enabled = true;
    this.target = null;
    this.targetKey = '';
    this.step = null;
    this.drawStart = 0;
    this.drawMs = 380;
    this.visible = false;
    this.alpha = 0;          // 整体不透明度（淡入 / 淡出）
    this.alphaTarget = 0;
    this.morph = null;
    this.morphMs = 850;
    this._lastE = null;
    this.caption = this.host.querySelector('#subtitle-bar');
    this.toggleButton = this.caption.querySelector('#btn-connector');
    this.teacher = teacher;
    this._lastNow = 0;
    this._build();
    this._raf = requestAnimationFrame(this._tick);
  }

  _build() {
    const svg = el('svg', { id: 'step-connector', class: 'step-connector', 'aria-hidden': 'true' });
    this.glow = el('path', { class: 'conn-glow', fill: 'none' });
    this.line = el('path', { class: 'conn-line', fill: 'none' });
    this.startDot = el('circle', { class: 'conn-start', r: 1.6 });
    this.ring = el('circle', { class: 'conn-ring', r: 7 });
    this.dot = el('circle', { class: 'conn-dot', r: 2.8 });
    svg.append(this.glow, this.line, this.startDot, this.ring, this.dot);
    this.svg = svg;
    this.host.appendChild(svg);
    this._setShown(false);
  }

  setEnabled(on) {
    this.enabled = !!on;
    this.toggleButton.setAttribute('aria-pressed', String(this.enabled));
    this.toggleButton.title = this.enabled ? '点击老师关闭激光连线' : '点击老师开启激光连线';
    this.svg.classList.toggle('off', !this.enabled);
    if (this.enabled) {
      this.drawStart = this.sceneApp.lessonTime();
    } else {
      // A quick re-enable must not show the previous beam against the resting pen.
      this.morph = null;
      this.alpha = 0;
      this._setShown(false);
      this.svg.style.visibility = 'hidden';
      this.teacher.rest();
    }
  }

  toggle() { this.setEnabled(!this.enabled); return this.enabled; }

  /**
   * 切换到某一步（step.target / step.focus）。
   * animate=true 且上一条连线可见时，让终点从上一步的位置平滑移动到新目标。
   * 新步骤没有目标时淡出；之前没有连线时按原方式描画出来。
   */
  setStep(step, opts = {}) {
    this.step = step || null;
    const t = step ? (step.target !== undefined ? step.target : step.focus) : null;
    const key = JSON.stringify(t ?? null);
    const changed = key !== this.targetKey || step !== this._lastStep;
    this.target = t ?? null;
    if (changed) {
      this.targetKey = key;
      const hasTarget = !(t == null || t === false || t === 'none');
      if (opts.animate && this.visible && this.alpha > 0.5 && this._lastE && hasTarget) {
        this.morph = { t0: this.sceneApp.lessonTime(), fromE: { ...this._lastE } };
      } else if (hasTarget) {
        this.morph = null;
        this.drawStart = this.sceneApp.lessonTime();
      }
    }
    this._lastStep = step;
  }

  _setShown(v) {
    this.alphaTarget = v ? 1 : 0;
    if (!v && this.alpha <= 0.001) this.visible = false;
  }

  _applyAlpha(now) {
    const dt = Math.min(100, Math.max(0, now - (this._lastNow || now)));
    this._lastNow = now;
    const rate = dt / 320; // ~0.32s 淡入淡出
    if (this.alpha < this.alphaTarget) this.alpha = Math.min(this.alphaTarget, this.alpha + rate);
    else if (this.alpha > this.alphaTarget) this.alpha = Math.max(this.alphaTarget, this.alpha - rate);
    this.svg.style.opacity = this.alpha.toFixed(3);
    const v = this.alpha > 0.001;
    if (v !== this.visible || this.svg.style.visibility !== (v ? 'visible' : 'hidden')) {
      this.svg.style.visibility = v ? 'visible' : 'hidden';
    }
    this.visible = this.alphaTarget > 0 ? true : (this.alpha > 0.001 ? this.visible : false);
    return v;
  }

  _project(world) {
    const cam = this.sceneApp.camera;
    const canvas = this.sceneApp.canvas;
    _v.copy(world).project(cam);
    const behind = _v.z > 1;
    const r = canvas.getBoundingClientRect();
    return {
      x: r.left + (_v.x * 0.5 + 0.5) * r.width,
      y: r.top + (-_v.y * 0.5 + 0.5) * r.height,
      behind,
      rect: r,
    };
  }

  _tick = (time) => {
    this._raf = requestAnimationFrame(this._tick);
    const now = this.sceneApp.lessonTime(time);
    try { this._update(now); } catch (e) { /* never break render loop */ }
    try { this._applyAlpha(now); } catch (e) { /* ignore */ }
  };

  _update(now) {
    const demoActive = document.querySelector('#view-demo.active:not(.paper-preview)');
    const root = this.sceneApp.root;
    if (!this.enabled || !demoActive || !root || this.target == null || this.target === false) {
      this._setShown(false);
      return;
    }
    const world = resolveTarget(root, this.target);
    if (!world) { this._setShown(false); return; }
    const E = this._project(world);
    if (E.behind) { this._setShown(false); return; }

    // 终点若落到字幕/时间轴区域或画布之外，收回到可见区边缘（仍指向目标方向）
    const sub = this.caption.getBoundingClientRect();
    const maxY = sub.top - 14;
    const minY = E.rect.top + 14;
    let ex = Math.max(E.rect.left + 14, Math.min(sub.right, E.rect.right - 14, E.x));
    let ey = Math.max(minY, Math.min(maxY, E.y));
    const clamped = Math.abs(ex - E.x) > 0.5 || Math.abs(ey - E.y) > 0.5;

    // Interpolate the target first. The start always follows the current tip.
    let morphing = false;
    if (this.morph) {
      const u = Math.min(1, Math.max(0, (now - this.morph.t0) / this.morphMs));
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      ex = this.morph.fromE.x + (ex - this.morph.fromE.x) * e;
      ey = this.morph.fromE.y + (ey - this.morph.fromE.y) * e;
      morphing = u < 1;
      if (u >= 1) this.morph = null;
    }

    const S = this.teacher.aim(ex, ey, now);
    if (!S) { this._setShown(false); return; }
    const t = this.teacher.reduced.matches ? 1 : Math.min(1, Math.max(0, (now - this.drawStart) / this.drawMs));
    const ease = 1 - Math.pow(1 - t, 2.2);
    const d = `M ${S.x} ${S.y} L ${S.x + (ex - S.x)*ease} ${S.y + (ey - S.y)*ease}`;
    this.glow.setAttribute('d', d);
    this.line.setAttribute('d', d);
    const tipShown = ease > 0.97;
    this.svg.dataset.morph = morphing ? '1' : '0';
    this._lastE = { x: ex, y: ey };
    this.dot.style.opacity = tipShown ? '1' : '0';
    this.ring.style.opacity = tipShown ? (clamped ? '0.35' : '0.8') : '0';
    this.startDot.style.opacity = '1';

    this.startDot.setAttribute('cx', S.x); this.startDot.setAttribute('cy', S.y);
    for (const c of [this.dot, this.ring]) { c.setAttribute('cx', ex); c.setAttribute('cy', ey); }
    this.svg.dataset.end = `${ex.toFixed(1)},${ey.toFixed(1)}`;
    this.svg.dataset.start = `${S.x.toFixed(1)},${S.y.toFixed(1)}`;
    this._setShown(true);
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    this.svg.remove();
  }
}
