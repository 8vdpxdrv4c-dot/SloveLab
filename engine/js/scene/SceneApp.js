import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildScene } from '../components/builders.js';
import { easeInOutCubic, SceneTransition } from '../components/transition.js';
import { layoutLabels } from '../components/labels.js';
import { fitPaperToModel } from '../components/desk.js';
import { createPaperScan, prepareDeskShader, preparePaperShader } from '../components/paper-motion.js';
import { resolveTarget } from '../components/connector.js';

const DEFAULT_CAMERA = { position: [4.5, 3.2, 5.2], target: [0, 1, 0] };
// Keep +X parallel to the paper's horizontal edges, pointing right regardless of the supplied camera azimuth.
const PAPER_ALIGNED_SCENES = new Set(['solid-geometry', 'plane-geometry', 'analytic', 'function-graph']);
const DESK_PREVIEW_LAYER = 1;
const DESK_OBJECTS = ['desk', 'classroom-floor', 'paper-shadow', 'paper-base', 'desk-eraser'];

export class SceneApp {
  constructor(canvas) {
    this.canvas = canvas;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas, antialias: true, alpha: true,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });
    } catch (e) {
      console.warn('WebGL init failed, retrying soft', e);
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, failIfMajorPerformanceCaveat: false });
    }
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.classroom = new THREE.Scene();
    this.classroomCamera = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
    this.roomDirection = new THREE.Vector3();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
    this.camera.position.fromArray(DEFAULT_CAMERA.position);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.addEventListener('change', () => this.requestRender());
    // 用户操作优先，拖动途中到达的讲解步骤也不能抢回相机。
    this.interacting = false;
    this.controls.addEventListener('start', () => {
      this.interacting = true;
      this.transition.cancelCamera();
      this.frameBlend = null;
    });
    this.controls.addEventListener('end', () => { this.interacting = false; });
    this.controls.target.fromArray(DEFAULT_CAMERA.target);
    this.root = null;
    this.framePoints = [];
    this.preview = false;
    this.needsRender = true;
    this.transition = new SceneTransition(this);
    this._appliedOnce = false;
    this.lessonStart = performance.now();
    this.lastLessonFrame = this.lessonStart;
    this.lessonPausedAt = null;
    this.lessonPausedMs = 0;
    this._raf = 0;
    this._onResize = () => this.resize();
    this.sheetButton = document.getElementById('btn-sheet');
    this.sheetButton?.addEventListener('click', () => {
      this.fullSheet = !this.fullSheet;
      this.resetCamera(this.baseCamera);
      this.requestRender();
    });
    window.addEventListener('resize', this._onResize);
    this._setupLights();
    this.classroomReady = this.loadClassroom();
    this.resize();
    this.loop();
    window.__JIETI_SCENE = this;
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xf0f7ff, 0x79634e, 1.04);
    const key = new THREE.DirectionalLight(0xfff5e3, 1.63 * 1.2);
    key.name = 'upper-left-key';
    key.position.set(-5, 8, -3);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    key.shadow.normalBias = 0.012;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 40;
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 10;
    key.shadow.camera.bottom = -10;
    const fill = new THREE.DirectionalLight(0xe7f3ff, 0.50);
    fill.position.set(-5, 3, -2);
    const rim = new THREE.DirectionalLight(0xffffff, 0.28);
    rim.position.set(-2, 5, 7);
    const backFill = new THREE.DirectionalLight(0xeef4ff, 0.42);
    backFill.name = 'back-fill';
    backFill.position.set(-key.position.x, key.position.y * 0.55, -key.position.z);
    const ambient = new THREE.AmbientLight(0xfffdf8, 0.46);
    this.deskSun = new THREE.SpotLight(0xffebc5, 0, 0, .42, .82);
    this.deskSun.name = 'desk-sunlight';
    this.scene.add(hemi, key, fill, rim, backFill, ambient, this.deskSun, this.deskSun.target);
    for (const light of this.scene.children) light.layers.enable(DESK_PREVIEW_LAYER);
  }

  positionDeskSun(desk) {
    if (!desk) { this.deskSun.intensity = 0; return; }
    const { width, height } = desk.geometry.parameters;
    const span = Math.min(width * desk.scale.x, height * desk.scale.y);
    const target = desk.localToWorld(new THREE.Vector3(-width * .30, height * .24, 0));
    const offset = new THREE.Vector3(-.30, .21, .79).multiplyScalar(span).applyQuaternion(desk.quaternion);
    this.deskSun.target.position.copy(target);
    this.deskSun.position.copy(target).add(offset);
    // Compensate for distance falloff so different desk sizes get the same gentle highlight.
    this.deskSun.intensity = .32 * offset.lengthSq();
  }

  async loadClassroom() {
    try {
      const texture = await new THREE.TextureLoader().loadAsync(window.__JIETI_CLASSROOM__ || './assets/classroom-skybox.webp');
      texture.mapping = THREE.EquirectangularReflectionMapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      this.classroom.background = texture;
      this.classroom.backgroundIntensity = .88;
      this.requestRender();
    } catch (error) {
      console.warn('Classroom background unavailable', error);
    }
  }

  requestRender() { this.needsRender = true; }

  setDeskPreview(preview, animate = false) {
    const { view, zoom } = this.camera;
    this.frameBlend = animate && view?.enabled ? {
      start: this.lessonTime(), w: view.fullWidth, h: view.fullHeight,
      from: [zoom, view.offsetX, view.offsetY], to: null,
    } : null;
    this.preview = preview;
    this.fullSheet = false;
    this.camera.layers.set(preview ? DESK_PREVIEW_LAYER : 0);
    this.controls.enabled = !preview;
    this.fitSceneFrame();
    this.requestRender();
  }

  /** 在镜头和演示更新后，按模型投影计算空间标签的字号和位置。 */
  layoutLabelsNow(deltaTime) {
    try {
      const size = this.renderer.getSize(new THREE.Vector2());
      const moving = layoutLabels(this.root, this.camera, size.x, size.y, this.visibleWidth(size.x),
        this.framePoints, deltaTime);
      if (moving) this.requestRender();
    } catch (e) { /* 标注避让失败不影响渲染 */ }
  }

  /** 黑板左侧可见区域宽度（黑板隐藏或窄屏上下布局时等于画布宽） */
  visibleWidth(w) {
    const panel = document.getElementById('board-panel');
    if (!panel || window.innerWidth <= 960) return w;
    const pr = panel.getBoundingClientRect();
    const cr = this.canvas.getBoundingClientRect();
    if (!pr.width || !cr.width) return w;
    const v = pr.left - cr.left;
    return v > w * 0.3 ? Math.min(w, v) : w;
  }

  resize() {
    const parent = this.canvas.parentElement || this.canvas;
    const w = parent.clientWidth || 800;
    const h = parent.clientHeight || 600;
    this.renderer.setSize(w, h, false);
    this.classroomCamera.aspect = w / h;
    this.classroomCamera.updateProjectionMatrix();
    this.fitSceneFrame();
    this.requestRender();
  }

  /** Frame the sheet and model together in the usable area beside the blackboard. */
  fitSceneFrame() {
    this.requestRender();
    let points = this.preview ? this.previewFramePoints : this.lessonFramePoints;
    if (!points?.length) return;
    const phone = matchMedia('(max-width:600px) and (orientation:portrait)').matches;
    const focused = phone && !this.fullSheet;
    if (this.sheetButton) this.sheetButton.textContent = focused ? '看全卷' : this.preview ? '看题目' : '放大图';
    this.root.getObjectByName('paper-base')?.userData.printLayout?.(this.preview && !focused);
    if (focused) {
      // Crop the same sheet to its question or diagram, without changing the world axes.
      const [bl,tl,br,tr] = this.framePoints;
      const boundary = [bl.clone().lerp(br,.46),tl.clone().lerp(tr,.46)];
      points = this.preview ? [bl,tl,...boundary] : [...boundary,br,tr,...this.framePoints.slice(4)];
      if (this.flat && !this.preview && this.framePoints.length > 4) points = this.framePoints.slice(4);
    }
    if (this.paperUniforms) this.paperUniforms.diagramOnly.value = !this.preview && focused ? 1 : 0;
    const { x: w, y: h } = this.renderer.getSize(new THREE.Vector2());
    const canvas = this.canvas.getBoundingClientRect();
    const brand = document.getElementById('app-brand')?.getBoundingClientRect();
    const status = document.getElementById('status-bar')?.getBoundingClientRect();
    const subtitle = document.getElementById('subtitle-bar')?.getBoundingClientRect();
    const panel = document.getElementById('board-panel')?.getBoundingClientRect();
    const viewWidth = this.visibleWidth(w);
    const top = Math.max(0, brand?.height ? brand.bottom - canvas.top : 0,
      status?.height ? status.bottom - canvas.top : 0) + (phone && !this.flat && !this.preview ? 42 : 0);
    const panelTop = window.innerWidth <= 960 && panel?.height ? panel.top - canvas.top : h;
    const subtitleTop = subtitle?.height ? subtitle.top - canvas.top : h;
    const bottom = Math.max(top + 70, Math.min(h, panelTop, subtitleTop));

    this.camera.updateMatrixWorld();
    const focal = h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const projected = new THREE.Box2();
    const point = new THREE.Vector3();
    const pixel = new THREE.Vector2();
    for (const corner of points) {
      point.copy(corner).applyMatrix4(this.camera.matrixWorldInverse);
      if (point.z >= -this.camera.near) continue;
      projected.expandByPoint(pixel.set(point.x / -point.z * focal, point.y / point.z * focal));
    }
    if (projected.isEmpty()) return;
    const size = projected.getSize(new THREE.Vector2());
    const center = projected.getCenter(new THREE.Vector2());
    const margin = focused ? 5 : Math.min(14, viewWidth * 0.025);
    const zoom = Math.min(focused ? 4 : 2, (viewWidth - margin * 2) / Math.max(1, size.x),
      (bottom - top - margin * 2) / Math.max(1, size.y));
    const showRoom = this.preview && w > 960;
    const framedZoom = showRoom ? zoom * .85 : zoom;
    const centerY = (top + bottom) / 2 + (showRoom ? h * .034 : 0);
    const pose = [framedZoom, w / 2 + center.x * framedZoom - viewWidth / 2, h / 2 + center.y * framedZoom - centerY];
    if (this.frameBlend?.w === w && this.frameBlend.h === h) {
      this.frameBlend.to = pose;
    } else {
      this.frameBlend = null;
      this.writeCameraFrame(w, h, pose);
    }
  }

  writeCameraFrame(w, h, [zoom, x, y]) {
    this.camera.zoom = zoom;
    this.camera.setViewOffset(w, h, x, y, w, h);
  }

  load(sceneCfg = {}, printedQuestion) {
    this.frameBlend = null;
    if (this.root) {
      this.scene.remove(this.root);
      this.root.traverse((o) => {
        if (o.geometry) o.geometry.dispose?.();
        if (o.userData.ownsMap) o.material.map?.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
          else o.material.dispose?.();
        }
      });
    }
    this.root = buildScene(sceneCfg);
    const position = sceneCfg.camera?.position || DEFAULT_CAMERA.position;
    const target = sceneCfg.camera?.target || DEFAULT_CAMERA.target;
    this.baseCamera = { position, target };
    const kind = sceneCfg.type || this.root.name;
    this.flat = sceneCfg.view ? sceneCfg.view === 'paper' :
      !!this.root.userData.paperView || (PAPER_ALIGNED_SCENES.has(kind) && kind !== 'solid-geometry');
    this.root.userData.paperView = this.flat;
    const heading = this.flat || PAPER_ALIGNED_SCENES.has(kind)
      ? 0 : Math.atan2(position[0] - target[0], position[2] - target[2]);
    // A steep reading angle keeps squares square. Keep true depth for spatial lessons.
    const pitch = THREE.MathUtils.degToRad(this.flat ? 82 : 45);
    this.paperViewDirection = new THREE.Vector3(Math.sin(heading), Math.tan(pitch), Math.cos(heading)).normalize();
    this.framePoints = fitPaperToModel(this.root, heading, printedQuestion);
    const desk = this.root.getObjectByName('desk');
    this.positionDeskSun(desk);
    if (desk) prepareDeskShader(desk);
    const paper = this.root.getObjectByName('paper-base');
    for (const name of DESK_OBJECTS) {
      this.root.getObjectByName(name)?.traverse((object) => object.layers.enable(DESK_PREVIEW_LAYER));
    }
    const eraser = this.root.getObjectByName('desk-eraser');
    const eraserCorners = [];
    if (eraser) {
      const { min, max } = new THREE.Box3().setFromObject(eraser);
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        eraserCorners.push(new THREE.Vector3(x, y, z));
      }
    }
    this.previewFramePoints = [...this.framePoints.slice(0, 4), ...eraserCorners];
    this.lessonFramePoints = [...this.framePoints, ...eraserCorners];
    this.paperCenter = paper?.getWorldPosition(new THREE.Vector3());
    this.paperRight = new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading));
    this.paperUniforms = paper ? preparePaperShader(paper) : null;
    // Facing the front of the classroom only changes yaw; its floor shares the world's up axis.
    this.classroom.backgroundRotation.set(0, heading + 1.85, 0);
    this.scene.add(this.root);
    this.resetCamera(sceneCfg.camera);
    this.transition.reset();
    this._appliedOnce = false;
    this.resize();
    this.warmup();
    return this.root;
  }

  scanDeskPaper() {
    if (!this.paperUniforms) return Promise.resolve();
    const update = createPaperScan(this.paperUniforms);
    return new Promise((resolve) => { this.paperScan = { update, resolve }; });
  }

  /**
   * 预编译着色器：把场景里所有材质（含当前隐藏的辅助线 / 平面 / 透明与不透明两种变体）提前编译，
   * 避免第一次换步、新元素出现时因着色器编译而卡顿（此前约 0.17–0.3 秒）。
   */
  warmup() {
    if (!this.root) return;
    const mats = new Set();
    const visibility = [];
    this.root.traverse((o) => {
      visibility.push([o, o.visible]);
      o.visible = true;
      if (!o.material) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) mats.add(m);
    });
    const opaque = [...mats].filter((material) => !material.transparent);
    const mask = this.camera.layers.mask;
    try {
      this.camera.layers.enable(0);
      this.renderer.compile(this.scene, this.camera);
      for (const material of opaque) { material.transparent = true; material.needsUpdate = true; }
      this.renderer.compile(this.scene, this.camera);
    } catch (e) {
      console.warn('shader warmup skipped', e);
    } finally {
      this.camera.layers.mask = mask;
      for (const material of opaque) { material.transparent = false; material.needsUpdate = true; }
      for (const [object, visible] of visibility) object.visible = visible;
    }
  }

  // 初次取景和主动重置才按纸面范围确定距离、缩放和画面偏移。
  resetCamera(cam, focus) {
    this.transition.cancelCamera();
    this.frameBlend = null;
    const { camera, controls } = this;
    const target = new THREE.Vector3().fromArray(cam?.target || DEFAULT_CAMERA.target);
    const direction = this.paperViewDirection;
    let distance = new THREE.Vector3().fromArray(cam?.position || DEFAULT_CAMERA.position).distanceTo(target);
    // Reduce keystoning on short camera presets. Fitting the sheet compensates for the longer lens.
    if (this.framePoints.length >= 4) {
      const width = this.framePoints[0].distanceTo(this.framePoints[2]);
      distance = Math.max(distance, width * (this.flat ? 1.28 : 1.55));
    }
    const pointOfInterest = resolveTarget(this.root, focus);
    if (!this.flat && pointOfInterest) target.lerp(pointOfInterest, 0.38);
    if (this.flat && this.paperCenter) target.copy(this.paperCenter);
    if (this.paperCenter) {
      // Center the optical axis across the sheet so both sides recede symmetrically.
      target.addScaledVector(this.paperRight, this.paperRight.dot(this.paperCenter) - this.paperRight.dot(target));
    }
    let front = 0;
    const relative = new THREE.Vector3();
    for (const point of this.framePoints) front = Math.max(front, relative.subVectors(point, target).dot(direction));

    this.clearControlInertia();
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(direction, Math.max(distance, front + 1.6));
    controls.update();
    this.fitSceneFrame();
  }

  // 清除 OrbitControls 的拖动惯性，从屏幕上当前这一帧开始转动。
  clearControlInertia() {
    const { camera, controls } = this;
    const damping = controls.enableDamping;
    const position = camera.position.clone();
    const target = controls.target.clone();
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damping;
    camera.position.copy(position);
    controls.target.copy(target);
    controls.update();
  }

  turnStepCamera(action, animate) {
    if (this.interacting) return;
    this.clearControlInertia();
    // 旧题的 pos 和 lookAt 只用于求方向。用户的观察中心、距离和镜头缩放都保留。
    const direction = this.paperViewDirection.clone();
    if (action?.pos || action?.lookAt) {
      direction.fromArray(action.pos || this.baseCamera.position)
        .sub(new THREE.Vector3().fromArray(action.lookAt || this.baseCamera.target));
      if (direction.lengthSq() < 1e-12) direction.copy(this.paperViewDirection);
    }
    this.transition.turnCamera(direction, animate);
  }

  /** 直接执行 actions（不做过渡），供过渡模块回调 */
  _runActions(actions = []) {
    if (!this.root) return;
    const api = this.root.userData.api || {};
    for (const act of actions) {
      if (act.op === 'frame') {
        api.setFrame?.(act.state);
      } else if (act.op === 'tween') {
        api.tween?.(act.to, act.ms);
      } else if (act.op === 'show' || act.op === 'hide') {
        for (const t of act.targets || []) api.setVisible?.(t, act.op === 'show');
      } else if (act.op === 'visible') {
        api.setVisible?.(act.target, !!act.value);
      } else if (act.op === 'slice' && api.setSlice) {
        api.setSlice(act.d ?? 0);
      } else if (act.op === 'gate' && api.setGate) {
        api.setGate(!!act.open);
      } else if (act.op === 'polarize' && api.setPolarization) {
        api.setPolarization(act.mode);
      } else if (act.op === 'blockT' && api.setBlockT) {
        api.setBlockT(act.t);
      } else if (act.op === 'ballT' && api.setBallT) {
        api.setBallT(act.t);
      } else if (act.op === 'toggle') {
        for (const [k, v] of Object.entries(act.map || {})) api.setVisible?.(k, v);
      }
    }
  }

  /**
   * 首次应用时完成取景。后续步骤的构件动画和相机转向单独控制，
   * 普通步内动作只更新构件，不干扰相机。
   */
  applyActions(actions = [], opts = {}) {
    if (!this.root) return;
    this.requestRender();
    const initial = !this._appliedOnce;
    const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animate = opts.animate !== false && !initial && motion;
    this._appliedOnce = true;
    const stepActions = [...actions, ...this.toggleActions(opts.toggles)];
    this.transition.run((acts) => this._runActions(acts), stepActions, { animate });
    const cameraAction = actions.findLast((action) => action.op === 'camera');
    if (!cameraAction && opts.autoCamera === false) return;
    if (initial) {
      this.resetCamera(this.baseCamera, cameraAction?.focus ?? opts.focus);
    } else {
      // 重播会立即恢复板书和构件，但镜头仍从用户当前视角平滑转动。
      this.turnStepCamera(cameraAction, motion);
    }
  }

  /** 是否仍在步骤过渡中 */
  get transitioning() { return this.transition.active; }

  toggleActions(toggles = {}) {
    return Object.entries(toggles || {}).map(([key, value]) => key === 'sliceD'
      ? { op: 'slice', d: value } : { op: 'visible', target: key, value });
  }

  setToggles(toggles = {}, opts = {}) {
    if (!this.root?.userData.api) return;
    this.requestRender();
    // 控件开关：用户手动操作时直接切换；步骤里的 toggles 跟随步骤过渡
    this.transition.run((acts) => this._runActions(acts), this.toggleActions(toggles), { animate: !!opts.animate && this._appliedOnce });
  }

  renderClassroom() {
    const direction = this.camera.getWorldDirection(this.roomDirection);
    direction.y = 0;
    if (direction.lengthSq() > 1e-8) this.classroomCamera.lookAt(direction);
    this.renderer.clear();
    if (this.classroom.background) {
      this.renderer.render(this.classroom, this.classroomCamera);
      this.renderer.clearDepth();
    }
  }

  get lessonPaused() { return this.lessonPausedAt !== null; }

  lessonTime = (now = performance.now()) => (this.lessonPausedAt ?? now) - this.lessonPausedMs;

  setLessonPaused(pause) {
    if (pause === this.lessonPaused) return;
    const now = performance.now();
    if (pause) this.lessonPausedAt = now;
    else {
      this.lessonPausedMs += now - this.lessonPausedAt;
      this.lessonPausedAt = null;
    }
    this.requestRender();
  }

  loop = () => {
    this._raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const frameDt = (now - (this.lastFrameTime ?? now)) / 1000;
    this.lastFrameTime = now;
    const lessonNow = this.lessonTime(now);
    const dt = (lessonNow - this.lastLessonFrame) / 1000;
    this.lastLessonFrame = lessonNow;
    if (!this.canvas.closest('.view')?.classList.contains('active')) return;
    // Still frames need no GPU work. Custom continuous simulations may omit drawing().
    const hooks = this.root?.userData;
    const moving = !this.preview && (this.interacting || (!this.lessonPaused &&
      (this.transition.active || this.transition.cam || this.frameBlend ||
        (hooks?.animate && (hooks.drawing?.() ?? true)))));
    if (!this.needsRender && !this.paperScan && !moving) return;
    this.needsRender = false;
    if (!this.lessonPaused) this.transition.update(lessonNow);
    this.controls.update();
    if (this.paperScan?.update(now)) {
      const { resolve } = this.paperScan;
      this.paperScan = null;
      resolve();
    }
    const frame = this.frameBlend;
    if (!this.lessonPaused && frame?.to) {
      const t = Math.min(1, Math.max(0, (lessonNow - frame.start) / 500));
      const easing = easeInOutCubic(t);
      this.writeCameraFrame(frame.w, frame.h, frame.to.map((value, index) => THREE.MathUtils.lerp(frame.from[index], value, easing)));
      if (t === 1) this.frameBlend = null;
    }
    if (!this.preview && !this.lessonPaused && hooks?.animate) {
      try { hooks.animate(dt, (lessonNow - this.lessonStart) / 1000); } catch (_) {}
    }
    if (!this.preview) this.layoutLabelsNow(frameDt);
    this.renderClassroom();
    this.renderer.render(this.scene, this.camera);
    this.afterRender?.();
  };

  dispose() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    this.controls.dispose();
    this.classroom.background?.dispose?.();
    this.renderer.dispose();
  }
}
