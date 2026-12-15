import * as THREE from 'three';

/**
 * 3D 步骤过渡（transition）
 * - 相机：固定用户的观察中心和半径，只对方位角和极角做缓动插值
 * - 显隐：逻辑显隐（logicalVisible）与渲染显隐分离；新出现的元素淡入，消失的元素淡出后才真正隐藏
 * - 数值状态（切片 / 物块位置 / 闸门 / 膜电位着色）：记录 setter，过渡中线性插值
 *
 * 关键点：builder 的 setVisible 会直接读写 o.visible（多图形互斥切换会读兄弟图形的 visible），
 * 所以在执行 actions 之前先把所有对象恢复成「逻辑显隐」，执行完再对比逻辑显隐的变化来决定淡入/淡出。
 */

export const TRANSITION_MS = 520;

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

const STATE_SETTERS = {
  slice: 'setSlice',
  gate: 'setGate',
  polarize: 'setPolarization',
  blockT: 'setBlockT',
  ballT: 'setBallT',
};

function matsOf(o) {
  if (!o.material) return [];
  return Array.isArray(o.material) ? o.material : [o.material];
}

export class SceneTransition {
  constructor(sceneApp) {
    this.app = sceneApp;
    this.duration = TRANSITION_MS;
    this.fades = new Map();      // object -> { k, from, to, t0, dur, delay, target }
    this.cam = null;             // camera tween
    this.states = new Map();     // key -> { from, to, t0, dur, apply }
    this.stateValues = new Map();// key -> current logical value
    this._userCounts = new Map();
    this._logical = new Map();
    this.active = false;
  }

  get root() { return this.app.root; }

  /** 场景重建后调用：清空过渡状态，记录初始逻辑显隐 */
  reset() {
    this.fades.clear();
    this.cam = null;
    this.states.clear();
    this.stateValues.clear();
    this.active = false;
  }

  // ---------- 逻辑显隐 ----------
  _restoreLogical() {
    const root = this.root;
    if (!root) return;
    root.traverse((o) => {
      if (o.userData.__logical !== undefined) o.visible = o.userData.__logical;
    });
  }

  _logicalOf(o) {
    return o.userData.__logical !== undefined ? o.userData.__logical : o.visible;
  }

  _commitLogical() {
    const out = [];
    this.root.traverse((o) => {
      const before = this._logicalOf(o);
      const after = o.visible;
      o.userData.__logical = after;
      if (before !== after) out.push({ o, before, after });
    });
    return out;
  }

  // ---------- 材质 ----------
  _ensureOwnMaterials(o) {
    o.traverse((c) => {
      if (!c.material) return;
      const own = (m) => {
        if (!m) return m;
        const n = (this._userCounts.get(m) || 0);
        let mm = m;
        if (n > 1 && !m.userData.__fadeClone) {
          mm = m.clone();
          mm.userData.__fadeClone = true;
        }
        if (mm.userData.__baseOpacity === undefined) {
          mm.userData.__baseOpacity = mm.opacity;
          mm.userData.__baseTransparent = mm.transparent;
          mm.userData.__baseDepthWrite = mm.depthWrite;
        }
        return mm;
      };
      if (Array.isArray(c.material)) c.material = c.material.map(own);
      else c.material = own(c.material);
      if (c.userData.__castShadow === undefined) c.userData.__castShadow = c.castShadow;
    });
  }

  _countMaterialUsers() {
    this._userCounts.clear();
    this.root?.traverse((c) => {
      for (const m of matsOf(c)) this._userCounts.set(m, (this._userCounts.get(m) || 0) + 1);
    });
  }

  _applyFactor(o, f) {
    for (const m of matsOf(o)) {
      if (m.userData.__baseOpacity === undefined) continue;
      if (f >= 0.999) {
        m.opacity = m.userData.__baseOpacity;
        if (m.transparent !== m.userData.__baseTransparent) { m.transparent = m.userData.__baseTransparent; m.needsUpdate = true; }
        m.depthWrite = m.userData.__baseDepthWrite;
      } else {
        if (!m.transparent) { m.transparent = true; m.needsUpdate = true; }
        m.opacity = m.userData.__baseOpacity * Math.max(0, f);
        m.depthWrite = false;
      }
    }
    if (o.userData.__castShadow !== undefined) o.castShadow = f >= 0.999 ? o.userData.__castShadow : false;
  }

  /** 把所有淡入淡出系数作用到材质上（父级系数相乘） */
  _applyAllFactors() {
    const root = this.root;
    if (!root) return;
    const walk = (o, parentF) => {
      const f = o.userData.__fadeK !== undefined ? o.userData.__fadeK : 1;
      // Draw the geometry itself. Its children inherit only the enclosing group's opacity.
      const draw = o.userData.setDrawProgress;
      if (draw && o.userData.drawProgress !== f) {
        draw(f);
        o.userData.drawProgress = f;
      }
      const eff = draw ? parentF : parentF * f;
      if (o.userData.__appliedF !== eff) {
        if (eff < 0.999 || (o.userData.__appliedF !== undefined && o.userData.__appliedF < 0.999)) this._applyFactor(o, eff);
        o.userData.__appliedF = eff;
      }
      for (const c of o.children) walk(c, eff);
    };
    walk(root, 1);
  }

  _startFade(o, target, now, delay = 0, dur = this.duration) {
    this._ensureOwnMaterials(o);
    const cur = o.userData.__fadeK !== undefined ? o.userData.__fadeK : (this._logicalPrevShown(o) ? 1 : 0);
    if (target) o.visible = true;
    this.fades.set(o, { from: cur, to: target ? 1 : 0, t0: now + delay, dur, target });
  }

  _logicalPrevShown(o) {
    // 调用时 o.visible 已被恢复为切换前的逻辑显隐
    return o.userData.__logical !== undefined ? o.userData.__logical : o.visible;
  }

  _finishFade(o, f) {
    if (f.target) {
      o.userData.__fadeK = undefined;
    } else {
      o.visible = false;
      o.userData.__fadeK = undefined;
    }
    this.fades.delete(o);
  }

  // ---------- 相机转向 ----------
  turnCamera(direction, animate) {
    const { camera, controls } = this.app;
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const to = new THREE.Spherical().setFromVector3(direction).makeSafe();
    const delta = to.theta - from.theta;
    const yaw = Math.atan2(Math.sin(delta), Math.cos(delta));
    const pitch = to.phi - from.phi;
    const angle = Math.max(Math.abs(yaw), Math.abs(pitch));
    this.cam = null;
    if (angle < 1e-6) return;

    // 大角度转向给足缓动时间，连续换步时从当前屏幕上的角度接续。
    this.cam = {
      from, yaw, pitch, t0: this.app.lessonTime(),
      dur: Math.max(this.duration, 1100 * angle / Math.PI),
    };
    if (animate) this.active = true;
    else {
      this._applyTurn(1);
      controls.update();
    }
  }

  _applyTurn(progress) {
    const { from, yaw, pitch } = this.cam;
    const { camera, controls } = this.app;
    const e = easeInOutCubic(progress);
    camera.position.setFromSphericalCoords(from.radius, from.phi + pitch * e, from.theta + yaw * e)
      .add(controls.target);
    if (progress >= 1) this.cam = null;
  }

  // ---------- 每帧 ----------
  update(now) {
    let busy = false;
    // camera
    if (this.cam) {
      const c = this.cam;
      const t = Math.min(1, Math.max(0, (now - c.t0) / c.dur));
      this._applyTurn(t);
      if (this.cam) busy = true;
    }
    // fades
    for (const [o, f] of [...this.fades]) {
      const t = Math.min(1, Math.max(0, (now - f.t0) / f.dur));
      const e = o.userData.setDrawProgress ? t : (f.target ? easeOutCubic(t) : easeInOutCubic(t));
      const k = f.from + (f.to - f.from) * e;
      o.userData.__fadeK = k;
      if (t >= 1) this._finishFade(o, f);
      else busy = true;
    }
    if (this.fades.size || this._needFactorPass) {
      this._applyAllFactors();
      this._needFactorPass = this.fades.size > 0;
    }
    // numeric states
    for (const [key, s] of [...this.states]) {
      const t = Math.min(1, Math.max(0, (now - s.t0) / s.dur));
      const e = easeInOutCubic(t);
      s.apply(s.from + (s.to - s.from) * e);
      this.stateValues.set(key, s.from + (s.to - s.from) * e);
      if (t >= 1) { s.apply(s.to); this.stateValues.set(key, s.to); this.states.delete(key); }
      else busy = true;
    }
    this.active = busy;
  }

  /** 立即结束所有过渡（例如重置） */
  finishAll() {
    for (const [o, f] of [...this.fades]) { o.userData.__fadeK = f.target ? undefined : undefined; this._finishFade(o, f); }
    for (const [, s] of [...this.states]) s.apply(s.to);
    this.states.clear();
    if (this.cam) {
      this._applyTurn(1);
      this.app.controls.update();
    }
    this._applyAllFactors();
    this.active = false;
  }

  cancelCamera() { this.cam = null; }

  /**
   * 执行一步的 actions。
   * @param {Function} runActions  实际执行 actions 的函数（内部会调用 api.setVisible 等）
   * @param {Array} actions
   * @param {object} opts { animate:boolean }
   */
  run(runActions, actions, opts = {}) {
    const animate = opts.animate !== false;
    const now = this.app.lessonTime();
    const root = this.root;
    if (!root) { runActions(actions); return; }

    // 1) 恢复逻辑显隐，让 builder 的 setVisible 在逻辑状态上工作
    this._restoreLogical();

    // 记录切换前每个对象的显示系数（用于中途打断时从当前透明度继续）
    const beforeK = new Map();
    root.traverse((o) => {
      const logical = this._logicalOf(o);
      const k = o.userData.__fadeK !== undefined ? o.userData.__fadeK : (logical ? 1 : 0);
      beforeK.set(o, { logical, k });
    });

    // 数值状态：拦截 setter
    const api = root.userData.api || {};
    const pending = [];
    const restore = [];
    if (animate) {
      for (const [key, fnName] of Object.entries(STATE_SETTERS)) {
        if (typeof api[fnName] !== 'function' || api[fnName].__wrapped) continue;
        const orig = api[fnName];
        const wrapped = (v) => {
          if (key === 'polarize') { orig.call(api, v); return; }
          if (key === 'gate') { orig.call(api, v); return; }
          pending.push({ key, v: Number(v), orig });
        };
        wrapped.__wrapped = true;
        api[fnName] = wrapped;
        restore.push(() => { api[fnName] = orig; });
      }
    }

    runActions(actions);
    restore.forEach((f) => f());

    // 2) 提交新的逻辑显隐并找出变化
    const changes = [];
    root.traverse((o) => {
      const b = beforeK.get(o) || { logical: o.visible, k: o.visible ? 1 : 0 };
      const after = o.visible;
      o.userData.__logical = after;
      changes.push({ o, before: b.logical, after, k: b.k });
    });

    if (!animate) {
      // 直接到位
      for (const f of [...this.fades.keys()]) { f.userData.__fadeK = undefined; }
      this.fades.clear();
      root.traverse((o) => { o.userData.__fadeK = undefined; o.visible = o.userData.__logical; });
      this._needFactorPass = true;
      this._applyAllFactors();
      for (const p of pending) { p.orig.call(api, p.v); this.stateValues.set(p.key, p.v); }
      this.states.clear();
      return;
    }

    this._countMaterialUsers();
    const changed = new Map(changes.filter((c) => c.before !== c.after).map((c) => [c.o, c]));
    const isDescendantOfChanged = (o) => {
      for (let p = o.parent; p && p !== root.parent; p = p.parent) if (changed.has(p)) return true;
      return false;
    };
    for (const c of changed.values()) {
      const { o, after } = c;
      if (isDescendantOfChanged(o)) {
        // 祖先也在切换：跟随祖先；但它自身的逻辑状态仍需正确
        const f = this.fades.get(o);
        if (f) { this.fades.delete(o); o.userData.__fadeK = undefined; }
        o.visible = after;
        continue;
      }
      // 若祖先当前不可见（逻辑上），无需动画
      let ancestorHidden = false;
      for (let p = o.parent; p && p !== root.parent; p = p.parent) {
        if (p.userData.__logical === false && !changed.has(p)) { ancestorHidden = true; break; }
      }
      if (ancestorHidden) {
        const f = this.fades.get(o);
        if (f) this.fades.delete(o);
        o.userData.__fadeK = undefined;
        o.visible = after;
        continue;
      }
      this._ensureOwnMaterials(o);
      const k = c.k;
      if (after) {
        o.visible = true;
        const delay = o.userData.setDrawProgress ? 0 : this.duration * 0.12;
        const dur = o.userData.drawMs ?? this.duration * 0.88;
        this.fades.set(o, { from: k, to: 1, t0: now + delay, dur, target: true });
        o.userData.__fadeK = k;
      } else {
        if (k <= 0.001) { o.visible = false; o.userData.__fadeK = undefined; this.fades.delete(o); continue; }
        o.visible = true; // 淡出期间继续渲染
        this.fades.set(o, { from: k, to: 0, t0: now, dur: this.duration * 0.7, target: false });
        o.userData.__fadeK = k;
      }
    }
    // 没有变化但仍在淡入淡出中的对象：保持
    this._needFactorPass = true;

    // 3) 数值状态插值
    for (const p of pending) {
      const cur = this.stateValues.has(p.key) ? this.stateValues.get(p.key) : null;
      if (cur == null || Math.abs(cur - p.v) < 1e-6) {
        p.orig.call(api, p.v);
        this.stateValues.set(p.key, p.v);
        this.states.delete(p.key);
      } else {
        p.orig.call(api, cur);
        this.states.set(p.key, { from: cur, to: p.v, t0: now, dur: this.duration, apply: (v) => p.orig.call(api, v) });
      }
    }
    this.active = true;
  }
}
