import * as THREE from 'three';
import { brassMaterial, glassPlane, glowingSolid, chalkLine } from './materials.js';
import { placeLabel, placeTag } from './labels.js';
import { makeArrow, makeLabeledArrow, makeAngleArc } from './arrows.js';
import { addDeskAndPaper, brassTube } from './desk.js';
import {
  addAuxiliaryLines, addMatchstickEdges, addMatchstickFrame, geometryGlowLine, glowLine,
  matchstickClearance, matchstickWoodMaterial, resolveGeometryLineStyle, revealBehindEdge,
} from './geometry-lines.js';
import { buildRodDepth } from './rod-depth.js';
import { buildPartsSchedule } from './parts-schedule.js';
import { buildSuccessiveDiscount } from './successive-discount.js';
import { buildRoadPursuit } from './road-pursuit.js';
import { buildVerticalLoop, buildInductionRail } from './physics-lessons.js';
import { buildFlowerCross } from './flower-cross.js';
import { buildLeafBalance } from './leaf-balance.js';
import { buildAmmoniaEquilibrium } from './ammonia-equilibrium.js';
import { buildAlloyHydrogen } from './alloy-hydrogen.js';
import { addFoldingFlap } from './geometry-fold.js';
import { buildGuidedSketch } from './guided-sketch.js';
import { buildAlgorithmTrace } from './algorithm-trace.js';
import { buildSebsParaffin } from './sebs-paraffin.js';

/** Book +X goes right, +Y recedes toward the top of the sheet, +Z rises off it. */
export function bookToThree(p, map = 'y-up-from-z') {
  if (map === 'raw') return new THREE.Vector3(p[0], p[1], p[2]);
  return new THREE.Vector3(p[0], p[2] ?? 0, -p[1]);
}

const cubeEdges = [
  ['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'A'],
  ['A1', 'B1'], ['B1', 'C1'], ['C1', 'D1'], ['D1', 'A1'],
  ['A', 'A1'], ['B', 'B1'], ['C', 'C1'], ['D', 'D1'],
];

function rightAnglePath({ at, from, to, size = 0.22 }, points) {
  const origin = points[at];
  const first = points[from];
  const second = points[to];
  if (!origin || !first || !second) return [];
  const u = first.clone().sub(origin).normalize().multiplyScalar(size);
  const v = second.clone().sub(origin).normalize().multiplyScalar(size);
  const corner = origin.clone().add(u).add(v);
  return [origin.clone().add(u), corner, origin.clone().add(v)];
}

function addRightAngleMarks(group, marks, points, style) {
  for (const mark of marks || []) {
    const path = rightAnglePath(mark, points);
    if (path.length) group.add(geometryGlowLine(path, { color: mark.color, radius: 0.012 }, style));
  }
}

function addConstructionPoint(group, spec, position) {
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(spec.radius ?? 0.035, 18, 12),
    new THREE.MeshBasicMaterial({ color: spec.color ?? 0xd84416 }),
  );
  marker.position.copy(position);
  group.add(marker);
  const label = placeLabel(group, spec.point, position, {
    scale: spec.labelScale ?? 0.32, offset: bookToThree(spec.offset ?? [0.1, 0, 0.1]),
  });
  return (progress) => {
    marker.scale.setScalar(progress);
    label.userData.reveal = progress;
  };
}

function constructionPoint(spec, points) {
  const group = new THREE.Group();
  group.userData.setDrawProgress = addConstructionPoint(group, spec, points[spec.point]);
  return group;
}

function constructionArcPath({ at, from, to, size }, points) {
  const center = points[at];
  const start = points[from].clone().sub(center);
  const end = points[to].clone().sub(center);
  const axis = new THREE.Vector3().crossVectors(start, end).normalize();
  const angle = start.angleTo(end);
  start.setLength(size ?? start.length());
  return Array.from({ length: 17 }, (_, i) =>
    start.clone().applyAxisAngle(axis, angle * i / 16).add(center));
}

// Draw a segment to a point on a guide, then move that endpoint along the guide.
function constructionSweep(spec, points, style) {
  const { from, along: [a, b], point, range = [0, 1] } = spec.sweep;
  const group = new THREE.Group();
  const origin = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const segment = geometryGlowLine([origin, up], spec, style);
  const marker = new THREE.Group();
  const revealMarker = addConstructionPoint(marker, { ...spec, point, radius: spec.pointRadius }, origin);
  const position = points[point];
  const direction = new THREE.Vector3();
  segment.position.copy(points[from]);
  group.add(segment, marker);

  group.userData.setDrawProgress = (progress) => {
    const draw = THREE.MathUtils.smoothstep(progress, 0.08, 0.31);
    const travel = THREE.MathUtils.smoothstep(progress, 0.31, 1);
    const offset = THREE.MathUtils.lerp(range[0], range[1], travel);
    position.lerpVectors(points[a], points[b], offset);
    direction.subVectors(position, segment.position);
    const length = direction.length();
    segment.quaternion.setFromUnitVectors(up, direction.normalize());
    segment.scale.y = Math.max(1e-6, draw * length);
    marker.position.copy(position);
    revealMarker(Math.min(1, progress / 0.08));
  };
  return group;
}

// Sweep from the first edge toward the far edge or the tip of a triangle.
function constructionFace(spec, points) {
  const [a, b, c, d = c] = spec.face.map((key) => points[key]);
  const geometry = new THREE.BufferGeometry().setFromPoints([a, b, c, d]);
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeBoundingSphere();
  const face = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: spec.color ?? 0x0e9bc0, transparent: true, opacity: spec.opacity ?? 0.2,
    side: THREE.DoubleSide, depthWrite: false,
  }));
  const edge = new THREE.Vector3();
  face.userData.setDrawProgress = (progress) => {
    const position = geometry.getAttribute('position');
    edge.lerpVectors(b, c, progress);
    position.setXYZ(2, edge.x, edge.y, edge.z);
    edge.lerpVectors(a, d, progress);
    position.setXYZ(3, edge.x, edge.y, edge.z);
    position.needsUpdate = true;
  };
  return face;
}

function constructionArrow(spec, points) {
  const [from, to] = spec.arrow.map((key) => points[key]);
  const group = new THREE.Group();
  const arrow = makeArrow(from, to, spec.color, {
    radius: spec.radius ?? 0.018, headRadius: 0.052, headLen: 0.14,
  });
  const offset = bookToThree(spec.offset ?? [0.1, 0, 0.1]);
  const label = placeLabel(group, spec.label, from, { scale: spec.labelScale ?? 0.26, offset });
  group.add(arrow);
  group.userData.connectorPoint = from.clone().lerp(to, 0.55);
  group.userData.setDrawProgress = (progress) => {
    arrow.scale.y = progress;
    label.position.lerpVectors(from, to, progress).add(offset);
    label.userData.labelShift?.set(0, 0, 0);
    label.userData.reveal = progress;
  };
  return group;
}

function addConstructions(group, specs, points, style) {
  for (const [name, spec] of Object.entries(specs || {})) {
    let object;
    if (spec.point) object = constructionPoint(spec, points);
    else if (spec.face) object = constructionFace(spec, points);
    else if (spec.arrow) object = constructionArrow(spec, points);
    else if (spec.sweep) object = constructionSweep(spec, points, style);
    else if (spec.slide) {
      // Translate an already constructed segment without changing length or direction.
      const [a, b, c, d] = spec.slide.map(key => points[key]);
      const shift = c.clone().sub(a);
      if (b.clone().add(shift).distanceTo(d) > 1e-7) throw new Error(name + ' 的两端平移量不一致');
      object = geometryGlowLine([a, b], spec, style);
      object.userData.setDrawProgress = t => object.position.copy(shift).multiplyScalar(t);
    }
    else {
      const path = spec.rightAngle
        ? rightAnglePath(spec.rightAngle, points)
        : spec.arc ? constructionArcPath(spec.arc, points) : spec.path.map((key) => points[key]);
      object = geometryGlowLine(path, { ...spec, progressive: true }, style);
    }
    object.name = name;
    object.visible = false;
    object.userData.drawMs = spec.drawMs ?? 850;
    group.add(object);
  }
}

function addRightCone(wire, points, { apex, center, rim }, style) {
  const base = points[center];
  const radius = base.distanceTo(points[rim]);
  const height = points[apex].y - base.y;
  const surface = new THREE.Mesh(
    new THREE.ConeGeometry(radius, height, 96, 1, true),
    glowingSolid({ color: 0xbf905a, opacity: 0.24, glow: 1.18, side: THREE.FrontSide }),
  );
  surface.name = 'cone-shell';
  surface.position.copy(base);
  surface.position.y += height / 2;
  const circle = new THREE.Mesh(
    new THREE.TorusGeometry(radius, style.radius * 0.7, 10, 96),
    matchstickWoodMaterial(style),
  );
  circle.rotation.x = -Math.PI / 2;
  circle.position.copy(base);
  wire.add(surface, circle);
}

/** Build one solid from book coordinates. */
function buildOnePolyFigure(fig, namePrefix, paperY, { matchstick, auxiliary }) {
  const g = new THREE.Group();
  g.name = namePrefix;
  const nodes = { ...(fig.vertices || {}) };
  const edges = fig.edges || [];
  const threePos = {};
  for (const [name, bp] of Object.entries(nodes)) {
    threePos[name] = bookToThree(bp);
  }

  // Compute centroid for centering
  const all = Object.values(threePos);
  const center = all.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(all.length, 1));
  const baseY = Math.max(fig.cone ? paperY + 0.045 : 0.04, paperY + matchstickClearance(matchstick) + 0.012);
  const shift = new THREE.Vector3(-center.x, baseY - Math.min(...all.map((p) => p.y)), -center.z);
  g.position.copy(shift);

  const wire = new THREE.Group();
  wire.name = `${namePrefix}-wire`;

  const pointGroup = new THREE.Group();
  pointGroup.name = `${namePrefix}-points`;
  const labelGroup = new THREE.Group();
  labelGroup.name = `${namePrefix}-labels`;
  const connected = addMatchstickFrame(wire, threePos, edges, {
    style: matchstick, joints: pointGroup, pointName: (name) => `pt-${namePrefix}-${name}`,
    highlighted: fig.highlightPoints,
  });
  if (fig.cone) addRightCone(wire, threePos, fig.cone, matchstick);
  g.add(wire, pointGroup, labelGroup);
  const matPt = new THREE.MeshStandardMaterial({ color: 0xb77847, roughness: 0.8 });
  for (const [name, p] of Object.entries(threePos)) {
    if (name === fig.fold?.from || name === fig.fold?.to) continue;
    if (!connected.has(name)) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 12), matPt.clone());
      s.position.copy(p);
      s.name = `pt-${namePrefix}-${name}`;
      pointGroup.add(s);
    }
    const outward = p.clone().sub(center).normalize().multiplyScalar(0.30);
    outward.y += 0.14;
    if (p.y < center.y * 0.5 + 0.2) outward.y += 0.16;
    placeLabel(labelGroup, name, p, {
      offset: outward,
      scale: 0.34,
      size: 120,
      color: '#fffef5',
      style: 'elegant',
      outline: 'rgba(10,5,0,0.98)',
    });
  }

  // Highlight points
  const special = new THREE.Group();
  special.name = `${namePrefix}-special`;
  for (const name of (fig.highlightPoints || [])) {
    if (!threePos[name] || connected.has(name)) continue;
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 18, 18),
      brassMaterial({ color: 0xff8c2a, emissive: 0x5a2000, emissiveIntensity: 0.35 })
    );
    s.position.copy(threePos[name]);
    special.add(s);
  }
  g.add(special);

  // Named face planes: fig.planes = { planePBC: ['P','B','C'], ... }
  for (const [planeName, pts] of Object.entries(fig.planes || {})) {
    const planeGroup = new THREE.Group();
    planeGroup.name = `${namePrefix}-${planeName}`;
    planeGroup.visible = false;
    const v = pts.map((n) => threePos[n]).filter(Boolean);
    if (v.length >= 3) {
      const positions = [];
      const c = v.reduce((acc, p) => acc.add(p.clone()), new THREE.Vector3()).multiplyScalar(1 / v.length);
      for (let i = 0; i < v.length; i++) {
        const a = v[i], b = v[(i + 1) % v.length];
        positions.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      const color = fig.planeColors?.[planeName] ?? 0xf0c14b;
      const opac = fig.planeOpacity?.[planeName] ?? fig.planeOpacity ?? 0.55;
      planeGroup.add(new THREE.Mesh(geo, glassPlane(color, opac)));
      for (let i = 0; i < v.length; i++) {
        const next = (i + 1) % v.length;
        if (!edges.some(([a, b]) => (threePos[a] === v[i] && threePos[b] === v[next])
          || (threePos[b] === v[i] && threePos[a] === v[next]))) {
          planeGroup.add(geometryGlowLine([v[i], v[next]], { color: 0x087f99 }, auxiliary));
        }
      }
      // 面锚点：底边中点→最高点 42% + 法向抬起
      const topV = v.reduce((a, p) => (p.y > a.y ? p : a), v[0]);
      const othersV = v.filter((p) => p !== topV);
      let cp = c.clone();
      if (othersV.length >= 2) {
        cp = othersV[0].clone().add(othersV[1]).multiplyScalar(0.5).lerp(topV, 0.42);
      } else {
        cp.lerp(topV, 0.35);
      }
      const e1 = v[1].clone().sub(v[0]);
      const e2 = v[2].clone().sub(v[0]);
      const nrm = e1.cross(e2);
      if (nrm.lengthSq() > 1e-8) {
        nrm.normalize();
        if (nrm.y < 0) nrm.negate();
        cp.addScaledVector(nrm, 0.22);
      }
      planeGroup.userData.connectorPoint = cp;
    }
    g.add(planeGroup);
  }

  // Default single plane from fig.plane.points
  if (fig.plane?.points) {
    const planeGroup = new THREE.Group();
    planeGroup.name = `${namePrefix}-plane`;
    planeGroup.visible = false;
    const v = fig.plane.points.map((n) => threePos[n]).filter(Boolean);
    if (v.length >= 3) {
      const positions = [];
      const c = v.reduce((acc, p) => acc.add(p.clone()), new THREE.Vector3()).multiplyScalar(1 / v.length);
      for (let i = 0; i < v.length; i++) {
        const a = v[i], b = v[(i + 1) % v.length];
        positions.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      const opac0 = fig.planeOpacity?.plane ?? fig.planeOpacity ?? 0.52;
      planeGroup.add(new THREE.Mesh(geo, glassPlane(0xf0c14b, opac0)));
      for (let i = 0; i < v.length; i++) {
        planeGroup.add(geometryGlowLine([v[i], v[(i + 1) % v.length]], { color: 0x087f99 }, auxiliary));
      }
      const topV0 = v.reduce((a, p) => (p.y > a.y ? p : a), v[0]);
      const othersV0 = v.filter((p) => p !== topV0);
      let cp0 = c.clone();
      if (othersV0.length >= 2) {
        cp0 = othersV0[0].clone().add(othersV0[1]).multiplyScalar(0.5).lerp(topV0, 0.42);
      } else {
        cp0.lerp(topV0, 0.35);
      }
      const e10 = v[1].clone().sub(v[0]);
      const e20 = v[2].clone().sub(v[0]);
      const nrm0 = e10.cross(e20);
      if (nrm0.lengthSq() > 1e-8) {
        nrm0.normalize();
        if (nrm0.y < 0) nrm0.negate();
        cp0.addScaledVector(nrm0, 0.22);
      }
      planeGroup.userData.connectorPoint = cp0;
    }
    g.add(planeGroup);
  }

  // Aux lines
  const aux = new THREE.Group();
  aux.name = `${namePrefix}-aux`;
  aux.visible = false;
  addAuxiliaryLines(aux, fig.auxLines, threePos, auxiliary);
  g.add(aux);

  // Right-angle marks at named corners: fig.rightAngles = [{ at:'A', from:'D', to:'B' }, ...]
  const marks = new THREE.Group();
  marks.name = `${namePrefix}-marks`;
  marks.visible = false;
  addRightAngleMarks(marks, fig.rightAngles, threePos, auxiliary);
  g.add(marks);

  // Length labels: [{a,b,text,pos:[x,y,z]|book absolute, offset, along, outward, lift, scale}]
  // pos 优先；否则沿棱取点后按棱的水平法向外推（竖棱不走向顶点）
  const lenG = new THREE.Group();
  lenG.name = 'lengths';
  if (fig.lengthLabelsVisible === false || fig.hideLengthLabels) lenG.visible = false;
  const centroid = new THREE.Vector3();
  const vertsArr = Object.values(threePos);
  if (vertsArr.length) {
    for (const p of vertsArr) centroid.add(p);
    centroid.multiplyScalar(1 / vertsArr.length);
  }
  for (const L of (fig.lengthLabels || [])) {
    let anchor;
    if (Array.isArray(L.pos) && L.pos.length >= 3) {
      anchor = bookToThree(L.pos);
    } else {
      const p0 = threePos[L.a], p1 = threePos[L.b];
      if (!p0 || !p1) continue;
      const along = (L.along != null) ? L.along : 0.5;
      anchor = p0.clone().lerp(p1, along);
    }
    let off;
    if (Array.isArray(L.threeOffset) && L.threeOffset.length >= 3) {
      // 直接三维偏移（已是 three 坐标），不再叠加自动外推
      off = new THREE.Vector3(L.threeOffset[0], L.threeOffset[1], L.threeOffset[2]);
    } else {
      const p0 = threePos[L.a], p1 = threePos[L.b];
      const dir = (p0 && p1) ? p1.clone().sub(p0) : new THREE.Vector3(1, 0, 0);
      let perp = new THREE.Vector3(-dir.z, 0, dir.x);
      if (perp.lengthSq() < 1e-6) {
        perp = anchor.clone().sub(centroid); perp.y = 0;
        if (perp.lengthSq() < 1e-6) perp.set(1, 0, 0);
      }
      // 竖棱：强制水平推开，避免抬向顶点
      const isVert = Math.abs(dir.y) > Math.abs(dir.x) + Math.abs(dir.z);
      perp.normalize().multiplyScalar((L.outward != null) ? L.outward : (isVert ? 1.6 : 1.2));
      const lift = (L.lift != null) ? L.lift : (isVert ? 0.05 : 0.22);
      off = new THREE.Vector3(perp.x, lift, perp.z);
      if (Array.isArray(L.offset) && L.offset.length >= 3) {
        off.add(bookToThree(L.offset));
      }
    }
    // 无沿棱锚点时，用 mid
    if (!anchor && threePos[L.a] && threePos[L.b]) {
      anchor = threePos[L.a].clone().lerp(threePos[L.b], 0.5);
    }
    placeLabel(lenG, L.text, anchor, {
      offset: off,
      scale: L.scale || 0.14,
      size: 90,
      color: L.color || '#ffe9a8',
      style: 'elegant',
      outline: 'rgba(10,5,0,0.95)',
    });
  }
  // 短名 lengths 供 toggles / target
  lenG.name = 'lengths';
  g.add(lenG);

  for (const [name, coord] of Object.entries(fig.points || {})) threePos[name] = bookToThree(coord);
  addConstructions(g, fig.constructions, threePos, auxiliary);
  g.userData.threePos = threePos;
  g.userData.nodes = nodes;
  return g;
}

/** Multi-figure or single custom polyhedron solid geometry (keeps cube path intact). */
function buildPolyhedronSolid(params = {}) {
  const root = new THREE.Group();
  root.name = 'solid-geometry';

  addDeskAndPaper(root, {
    paperW: 7.2, paperH: 5.2, paperX: 0.2, paperZ: 0.25,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '数学 · 立体几何',
      lines: ['四棱锥 P-ABCD，PA⊥底面 ABCD', 'PA=AC=2，BC=1，AB=√3'],
      diagram: 'pyramid',
    }, params.paper || {}),
  });

  const figures = params.figures || {
    solid: {
      vertices: params.vertices,
      edges: params.edges,
      planes: params.planes,
      plane: params.plane,
      planeColors: params.planeColors,
      auxLines: params.auxLines,
      highlightPoints: params.highlightPoints,
      rightAngles: params.rightAngles,
      lengthLabels: params.lengthLabels,
      points: params.points,
      constructions: params.constructions,
      fold: params.fold,
      cone: params.cone,
    },
  };

  const active = params.activeFigure || Object.keys(figures)[0];
  const paperY = root.getObjectByName('paper-base').position.y;
  const activeStyle = resolveGeometryLineStyle(params, figures[active]);
  for (const [name, fig] of Object.entries(figures)) {
    const style = name === active ? activeStyle : resolveGeometryLineStyle(params, fig);
    const g = buildOnePolyFigure(fig, name, paperY, style);
    g.visible = (name === active);
    root.add(g);
  }

  root.userData.api = {
    bookToThree,
    setVisible(name, v) {
      // Figure switch: showing one figure hides siblings that are also figures
      if (figures[name]) {
        for (const key of Object.keys(figures)) {
          const o = root.getObjectByName(key);
          if (!o) continue;
          if (key === name) o.visible = !!v;
          else if (v) o.visible = false; // exclusive switch when showing
        }
        return;
      }
      const o = root.getObjectByName(name);
      if (o) o.visible = !!v;
    },
    setSlice() {},
  };
  if (figures[active]?.fold) {
    const figure = root.getObjectByName(active);
    addFoldingFlap(root, figure, figures[active].fold, activeStyle.matchstick);
  }
  return root;
}

/** Solid geometry: matchstick cube + named points + plane/sphere/section */
export function buildSolidGeometry(params = {}) {
  if (params.figures || (params.vertices && params.edges)) {
    return buildPolyhedronSolid(params);
  }
  const root = new THREE.Group();
  root.name = 'solid-geometry';
  const { matchstick, auxiliary } = resolveGeometryLineStyle(params);
  const a = params.edge ?? 2;
  const half = a / 2;

  const nodes = {
    A: [0, 0, 0], B: [a, 0, 0], C: [a, a, 0], D: [0, a, 0],
    A1: [0, 0, a], B1: [a, 0, a], C1: [a, a, a], D1: [0, a, a],
  };
  if (params.points) Object.assign(nodes, params.points);

  addDeskAndPaper(root, {
    paperW: a * 3.2, paperH: a * 2.4, paperX: 0.35, paperZ: 0.35,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '数学（理科）· 立体几何',
      lines: ['18. 正方体 ABCD-A₁B₁C₁D₁，棱长为 2，', 'E、F、G 分别为 AB、BC、AA₁ 中点。', '(1) 证 DB₁⊥平面 EFG  (2) 截面面积  (3) 外接球半径'],
      diagram: 'cube',
    }, params.paper || {}),
  });

  const gCube = new THREE.Group();
  gCube.name = 'cube';
  const center = bookToThree([half, half, half]);
  const paperY = root.getObjectByName('paper-base').position.y;
  const baseY = Math.max(0.04, paperY + matchstickClearance(matchstick) + 0.012);
  gCube.position.set(-center.x, baseY, -center.z);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(a, a, a),
    glowingSolid({ color: 0xc9a227, opacity: 0.12, glow: 0.86, faceEdges: 0.62 }),
  );
  box.name = 'cube-shell';
  box.position.copy(center);
  gCube.add(box);

  const wire = new THREE.Group();
  wire.name = 'wire';
  const labelGroup = new THREE.Group();
  labelGroup.name = 'labels';
  const pointGroup = new THREE.Group();
  pointGroup.name = 'points';
  const sectionPts = new THREE.Group();
  sectionPts.name = 'sectionPts';
  sectionPts.visible = false;
  const matPt = new THREE.MeshStandardMaterial({ color: 0xb77847, roughness: 0.8 });
  const sectionNames = new Set((params.section?.points || []).filter((n) => !['E','F','G'].includes(n)));

  const threePos = Object.fromEntries(Object.entries(nodes).map(([name, p]) => [name, bookToThree(p)]));
  const highlightPoints = params.highlightPoints || ['E', 'F', 'G'];
  const corners = addMatchstickFrame(wire, threePos, cubeEdges, {
    style: matchstick, joints: pointGroup, highlighted: highlightPoints,
  });
  const constructedPoints = new Set(Object.values(params.constructions || {}).map((item) => item.point));
  for (const [name, p] of Object.entries(threePos)) {
    if (constructedPoints.has(name)) continue;
    const isCorner = corners.has(name);
    const isSectionExtra = sectionNames.has(name);
    const group = isSectionExtra ? sectionPts : pointGroup;
    if (!isCorner) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 16), matPt.clone());
      s.position.copy(p);
      s.name = `pt-${name}`;
      group.add(s);
    }
    const outward = p.clone().sub(center).normalize().multiplyScalar(0.28);
    outward.y += 0.12;
    // Lift bottom-face labels (A,B,C,D) so subtitle bar doesn't cover them
    if (p.y < half * 0.35) outward.y += 0.18;
    outward.multiplyScalar(Math.min(1, half));
    const labelOpts = {
      offset: outward,
      scale: params.labelScale ?? (isCorner ? 0.34 : 0.30),
      size: 120,
      color: '#fffef5',
      style: 'elegant',
      outline: 'rgba(10,5,0,0.98)',
    };
    if (isSectionExtra) {
      placeLabel(sectionPts, name.replace('1', '₁'), p, labelOpts);
    } else {
      placeLabel(labelGroup, name.replace('1', '₁'), p, labelOpts);
    }
  }
  gCube.add(wire, pointGroup, labelGroup, sectionPts);
  addConstructions(gCube, params.constructions, threePos, auxiliary);
  // With a front-on 45° camera the cube centre projects onto the top front edge.
  for (const [name,spec] of Object.entries(params.constructions || {})) {
    if (!spec.point || threePos[spec.point].distanceToSquared(center) > 1e-9) continue;
    const front = wire.children.find(o=>o.userData.ends?.join('-') === 'A1-B1');
    const marker = gCube.getObjectByName(name)?.children[0];
    if (front && marker) revealBehindEdge(front,marker);
  }
  gCube.userData.threePos = threePos; // 步骤连线：按顶点名定位

  const special = new THREE.Group();
  special.name = 'special-points';
  for (const name of highlightPoints) {
    if (!nodes[name] || corners.has(name)) continue;
    const p = bookToThree(nodes[name]);
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 18, 18),
      brassMaterial({ color: 0xff8c2a, emissive: 0x5a2000, emissiveIntensity: 0.35 })
    );
    s.position.copy(p);
    s.name = `hl-${name}`;
    special.add(s);
  }
  gCube.add(special);

  const planeGroup = new THREE.Group();
  planeGroup.name = 'plane';
  planeGroup.visible = false;
  if (params.plane?.points) {
    const v = params.plane.points.map((n) => bookToThree(nodes[n] || n));
    if (v.length >= 3) {
      const poly = params.section?.points?.map((n) => bookToThree(nodes[n] || n)) || v;
      const positions = [];
      const c = poly.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / poly.length);
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        positions.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, glassPlane(0xf0c14b, 0.28));
      mesh.name = 'section-mesh';
      planeGroup.add(mesh);
      for (let i = 0; i < poly.length; i++) {
        planeGroup.add(geometryGlowLine([poly[i], poly[(i + 1) % poly.length]], { color: 0x087f99 }, auxiliary));
      }
    }
  }
  gCube.add(planeGroup);

  const aux = new THREE.Group();
  aux.name = 'aux';
  aux.visible = false;
  addAuxiliaryLines(aux, params.auxLines, threePos, auxiliary);
  gCube.add(aux);

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry((Math.sqrt(3) / 2) * a, 48, 32),
    glowingSolid({ color: 0x88ccff, opacity: 0.19, glow: 1.05, roughness: 0.28 }),
  );
  sphere.position.copy(center);
  sphere.name = 'circumsphere';
  sphere.visible = false;
  gCube.add(sphere);

  const slice = new THREE.Mesh(
    new THREE.PlaneGeometry(a * 1.4, a * 1.4),
    glassPlane(0x66aaff, 0.22)
  );
  slice.rotation.x = -Math.PI / 2;
  slice.position.copy(center);
  slice.name = 'slice';
  slice.visible = false;
  gCube.add(slice);

  root.add(gCube);

  root.userData.api = {
    bookToThree,
    setVisible(name, v) {
      const o = root.getObjectByName(name);
      if (o) o.visible = !!v;
      // 截面步同时显示交点 P/Q/R
      if (name === 'plane') {
        const sp = root.getObjectByName('sectionPts');
        if (sp) sp.visible = !!v;
      }
    },
    setSlice(d) {
      const o = root.getObjectByName('slice');
      if (o) { o.visible = true; o.position.y = (params.edge ?? 2) * 0.5 + d; }
    },
    threePos,
    nodes,
  };
  return root;
}

/** Inclined plane + block + force arrows + angle mark */
export function buildIncline(params = {}) {
  const root = new THREE.Group();
  root.name = 'incline';
  const angle = ((params.angleDeg ?? 30) * Math.PI) / 180;
  const L = params.length ?? 4;

  addDeskAndPaper(root, {
    paperW: 6.5, paperH: 4.5, paperX: 1.4,
    paper: {
      org: '高中物理阶段测验', title: '物理 · 牛顿运动定律',
      lines: ['12. 物块置于倾角 θ=30° 的固定斜面上，μ=0.1。', '(1) 受力示意图  (2) 加速度  (3) 2s 内位移'],
      diagram: 'incline',
    },
  });

  const g = new THREE.Group();
  g.name = 'ramp';

  const ramp = new THREE.Mesh(
    new THREE.BoxGeometry(L, 0.1, 1.3),
    new THREE.MeshStandardMaterial({ color: 0x6b7c93, metalness: 0.25, roughness: 0.5 })
  );
  ramp.rotation.z = angle;
  ramp.position.set((L / 2) * Math.cos(angle), (L / 2) * Math.sin(angle) + 0.05, 0);
  addMatchstickEdges(ramp, 0.021);
  g.add(ramp);

  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(L * 1.15, 0.08, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x4a5568, roughness: 0.75 })
  );
  ground.position.set(L * 0.48, 0.04, 0);
  g.add(ground);

  // angle mark at the wedge tip (right side where ground meets ramp)
  const angleMark = new THREE.Group();
  angleMark.name = 'angleMark';
  const origin = new THREE.Vector3(L * Math.cos(angle), 0.08, 0);
  // along ground leftward and along ramp up-left
  const alongGround = new THREE.Vector3(-1, 0, 0);
  const alongRamp = new THREE.Vector3(-Math.cos(angle), Math.sin(angle), 0);
  // place arc near left base for visibility
  const tip = new THREE.Vector3(0.15, 0.08, 0);
  angleMark.add(makeAngleArc(tip, new THREE.Vector3(1, 0, 0), new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0), 0.65, 0xff6644, 'θ'));
  // draw small wedge outline
  const wedgePts = [
    new THREE.Vector3(0, 0.08, 0),
    new THREE.Vector3(L * Math.cos(angle), 0.08, 0),
    new THREE.Vector3(0, L * Math.sin(angle) + 0.08, 0),
  ];
  for (let i = 0; i < wedgePts.length; i++) {
    angleMark.add(glowLine([wedgePts[i], wedgePts[(i + 1) % wedgePts.length]], { color: 0x197eae, radius: 0.012 }));
  }
  g.add(angleMark);

  const block = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.4, 0.45),
    brassMaterial({ color: 0xe8a838 })
  );
  addMatchstickEdges(block, 0.017);
  const t0 = params.blockT ?? 0.55;
  block.position.set(t0 * L * Math.cos(angle), t0 * L * Math.sin(angle) + 0.32, 0);
  block.rotation.z = angle;
  block.name = 'block';
  g.add(block);

  const forces = new THREE.Group();
  forces.name = 'forces';
  forces.visible = false;

  const rebuildForces = () => {
    while (forces.children.length) forces.remove(forces.children[0]);
    const bp = block.position.clone();
    // G (mg) down
    forces.add(makeLabeledArrow(
      bp.clone(), bp.clone().add(new THREE.Vector3(0, -1.15, 0)),
      'G', 0x60a5fa, { labelColor: '#93c5fd' }
    ));
    // N normal
    const nDir = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0).multiplyScalar(1.0);
    forces.add(makeLabeledArrow(bp.clone(), bp.clone().add(nDir), 'N', 0x34d399, { labelColor: '#6ee7b7' }));
    // f friction UP the plane (opposes sliding down)
    const fDir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).multiplyScalar(0.85);
    forces.add(makeLabeledArrow(bp.clone(), bp.clone().add(fDir), 'f', 0xf87171, { labelColor: '#fca5a5' }));
    // decomposed mg components (optional group)
    const decomp = new THREE.Group();
    decomp.name = 'decomp';
    const gx = new THREE.Vector3(-Math.cos(angle), -Math.sin(angle), 0).multiplyScalar(0.9); // G∥ down the plane
    const gy = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0).multiplyScalar(-0.75); // G⊥ into plane
    decomp.add(makeLabeledArrow(bp.clone(), bp.clone().add(gx), 'G∥', 0x93c5fd, { labelScale: 0.16, radius: 0.025, headRadius: 0.07 }));
    decomp.add(makeLabeledArrow(bp.clone(), bp.clone().add(gy), 'G⊥', 0x7dd3fc, { labelScale: 0.16, radius: 0.025, headRadius: 0.07 }));
    decomp.visible = false;
    forces.add(decomp);
  };
  rebuildForces();
  g.add(forces);

  const motion = new THREE.Group();
  motion.name = 'motion';
  motion.visible = false;
  g.add(motion);

  root.add(g);
  root.userData.api = {
    setVisible(name, v) {
      const o = root.getObjectByName(name);
      if (o) o.visible = !!v;
    },
    setBlockT(t) {
      const b = root.getObjectByName('block');
      if (!b) return;
      b.position.set(t * L * Math.cos(angle), t * L * Math.sin(angle) + 0.32, 0);
      rebuildForces();
    },
  };
  root.userData.animate = (dt, t) => {
    // gentle shimmer on angle mark nothing heavy
  };
  return root;
}

/** Projectile / parabola on paper */
export function buildProjectile(params = {}) {
  const root = new THREE.Group();
  root.name = 'projectile';
  addDeskAndPaper(root, {
    paperW: 6, paperH: 4,
    paper: { org: '高中物理', title: '平抛 / 斜抛', lines: ['轨迹与速度分解'], diagram: 'incline' },
  });
  const v0 = params.v0 ?? 10;
  const ang = ((params.angleDeg ?? 45) * Math.PI) / 180;
  const g = params.g ?? 10;
  const pts = [];
  for (let t = 0; t <= 2.2; t += 0.05) {
    const x = v0 * Math.cos(ang) * t;
    const y = v0 * Math.sin(ang) * t - 0.5 * g * t * t;
    if (y < -0.05) break;
    pts.push(new THREE.Vector3(x * 0.35, y * 0.35 + 0.05, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 64, 0.03, 8, false),
    brassMaterial({ color: 0x60a5fa, metalness: 0.4, roughness: 0.35, emissive: 0x1e3a5f, emissiveIntensity: 0.25 })
  );
  tube.name = 'trajectory';
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 20), brassMaterial({ color: 0xf59e0b }));
  ball.name = 'ball';
  ball.position.copy(pts[0] || new THREE.Vector3());
  const axes = new THREE.Group();
  axes.name = 'axes';
  axes.add(makeArrow(new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(3.2, 0.05, 0), 0x94a3b8, { radius: 0.02, headRadius: 0.06, headLen: 0.15 }));
  axes.add(makeArrow(new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 2.2, 0), 0x94a3b8, { radius: 0.02, headRadius: 0.06, headLen: 0.15 }));
  placeTag(axes, 'x', new THREE.Vector3(3.3, 0.15, 0), { scale: 0.18 });
  placeTag(axes, 'y', new THREE.Vector3(0.15, 2.3, 0), { scale: 0.18 });
  root.add(axes, tube, ball);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
    setBallT(u) {
      const p = curve.getPoint(Math.max(0, Math.min(1, u)));
      ball.position.copy(p);
    },
    pts,
  };
  return root;
}

/** Ball-stick molecule */
export function buildMolecule(params = {}) {
  const root = new THREE.Group();
  root.name = 'molecule';
  addDeskAndPaper(root, {
    paperW: 5.6, paperH: 4.0, paperY: -0.75,
    paper: Object.assign({ org: '高中化学', title: '分子结构', lines: params.paperLines || ['球棍模型'], diagram: 'electrolysis' }, params.paper || {}),
  });
  const atoms = params.atoms || [
    { id: 'C', el: 'C', pos: [0, 0.6, 0], color: 0x444444 },
    { id: 'O1', el: 'O', pos: [-0.95, 1.2, 0], color: 0xff3333 },
    { id: 'O2', el: 'O', pos: [0.95, 1.2, 0], color: 0xff3333 },
    { id: 'O3', el: 'O', pos: [0, -0.2, 0.95], color: 0xff3333 },
    { id: 'H1', el: 'H', pos: [-0.2, -0.2, -1.0], color: 0xeeeeee },
    { id: 'H2', el: 'H', pos: [0.85, -0.15, -0.55], color: 0xeeeeee },
  ];
  const bonds = params.bonds || [['C', 'O1'], ['C', 'O2'], ['C', 'O3'], ['O3', 'H1'], ['C', 'H2']];
  const map = {};
  const ag = new THREE.Group(); ag.name = 'atoms';
  for (const a of atoms) {
    const r = a.el === 'H' ? 0.18 : a.el === 'C' ? 0.32 : 0.28;
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(r, 24, 24),
      new THREE.MeshStandardMaterial({ color: a.color, metalness: 0.25, roughness: 0.35 })
    );
    m.position.fromArray(a.pos);
    m.name = a.id;
    ag.add(m);
    placeLabel(ag, a.el, m.position.clone().add(new THREE.Vector3(0, r + 0.12, 0)), { scale: 0.16, color: '#fff' });
    map[a.id] = m.position.clone();
  }
  const bg = new THREE.Group(); bg.name = 'bonds';
  for (const [u, v] of bonds) {
    if (!map[u] || !map[v]) continue;
    bg.add(brassTube(map[u], map[v], 0.055, 0xcccccc));
  }
  root.add(bg, ag);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** Realistic phospholipid bilayer cross-section + channel + AP curve on paper */
export function buildMembrane(params = {}) {
  const root = new THREE.Group();
  root.name = 'membrane';

  // Paper under the model (not buried below desk)
  addDeskAndPaper(root, {
    paperW: 8.2, paperH: 5.8, paperY: 0.01,
    paper: Object.assign({
      org: '普通高中学业水平考试', title: '生物学 · 神经调节',
      lines: ['18. 动作电位与离子双驱动力', '静息约 -70mV；去极化·复极化；化学/电驱动力'],
      diagram: 'ap',
    }, params.paper || {}),
  });

  const lift = 1.65; // stand model above paper
  const mem = new THREE.Group(); mem.name = 'membrane-body'; mem.position.y = lift;
  const bilayer = new THREE.Group(); bilayer.name = 'bilayer';

  const n = 18;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.28;
    if (Math.abs(x) < 0.35) continue;
    const headMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, metalness: 0.15, roughness: 0.45 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.05, roughness: 0.55 });
    const h1 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), headMat);
    h1.position.set(x, 0.55, 0);
    const h2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), headMat.clone());
    h2.position.set(x, -0.55, 0);
    const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 0.42, 8), tailMat);
    t1.position.set(x, 0.28, 0);
    const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 0.42, 8), tailMat.clone());
    t2.position.set(x, -0.28, 0);
    bilayer.add(h1, h2, t1, t2);
  }
  for (let z of [-0.35, 0.35]) {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.28;
      if (Math.abs(x) < 0.35) continue;
      const headMat = new THREE.MeshStandardMaterial({ color: 0x6d28d9, metalness: 0.1, roughness: 0.5 });
      const h1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), headMat);
      h1.position.set(x, 0.55, z);
      const h2 = h1.clone(); h2.position.y = -0.55;
      bilayer.add(h1, h2);
    }
  }
  mem.add(bilayer);

  const channel = new THREE.Group();
  channel.name = 'channel';
  const pore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 1.35, 20, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: 0x2dd4bf, transparent: true, opacity: 0.75, side: THREE.DoubleSide,
      metalness: 0.25, roughness: 0.35, emissive: 0x0f766e, emissiveIntensity: 0.2,
    })
  );
  const ringT = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.08, 10, 24), new THREE.MeshStandardMaterial({ color: 0x14b8a6, metalness: 0.3, roughness: 0.4 }));
  ringT.rotation.x = Math.PI / 2; ringT.position.y = 0.55;
  const ringB = ringT.clone(); ringB.position.y = -0.55;
  channel.add(pore, ringT, ringB);
  placeLabel(channel, 'Na⁺通道', new THREE.Vector3(1.35, 0.35, 0.55), { scale: 0.18, color: '#99f6e4' });
  mem.add(channel);

  const ions = new THREE.Group(); ions.name = 'ions';
  const ionMeshes = [];
  const mkIon = (label, color, pos, drift) => {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 14, 14),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 })
    );
    s.position.copy(pos);
    s.userData.drift = drift || new THREE.Vector3();
    s.userData.base = pos.clone();
    ions.add(s);
    ionMeshes.push(s);
    placeLabel(ions, label, pos.clone().add(new THREE.Vector3(0.2, 0.14, 0)), { scale: 0.18, color: '#fff' });
  };
  // Extracellular Na+ clearly above membrane
  for (let i = 0; i < 8; i++) mkIon('Na⁺', 0x38bdf8, new THREE.Vector3((i % 4) * 0.7 - 1.4, 1.55 + (i % 3) * 0.28, ((i >> 2) * 0.55) - 0.25), new THREE.Vector3(0, -0.18, 0));
  // Intracellular K+ below
  for (let i = 0; i < 7; i++) mkIon('K⁺', 0xf472b6, new THREE.Vector3((i % 4) * 0.65 - 1.2, -1.55 - (i % 2) * 0.28, ((i >> 2) * 0.5) - 0.15), new THREE.Vector3(0, 0.14, 0));

  placeLabel(mem, '膜外 高Na⁺', new THREE.Vector3(-3.15, 1.6, 0), { scale: 0.22, color: '#ddd6fe' });
  placeLabel(mem, '膜内 高K⁺', new THREE.Vector3(-3.15, -1.6, 0), { scale: 0.22, color: '#fbcfe8' });

  const gates = new THREE.Group(); gates.name = 'gates';
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.45), brassMaterial({ color: 0xf59e0b }));
  flap.position.set(0.38, 0.15, 0); flap.name = 'gate-flap';
  gates.add(flap);
  mem.add(gates);

  // Driving forces — compact arrows + short labels (not giant banners)
  const forces = new THREE.Group(); forces.name = 'driveForces';
  forces.visible = false; // shown on demand / depolarize steps
  forces.add(makeLabeledArrow(
    new THREE.Vector3(1.35, 1.35, 0.45), new THREE.Vector3(1.35, 0.25, 0.45),
    '浓度差', 0xfbbf24, { labelScale: 0.16, labelColor: '#fde68a', labelOffset: new THREE.Vector3(0.28, 0.02, 0), radius: 0.028, headRadius: 0.07, headLen: 0.18 }
  ));
  forces.add(makeLabeledArrow(
    new THREE.Vector3(1.85, 1.35, -0.25), new THREE.Vector3(1.85, 0.25, -0.25),
    '电位差', 0x38bdf8, { labelScale: 0.16, labelColor: '#bae6fd', labelOffset: new THREE.Vector3(0.28, 0.02, 0), radius: 0.028, headRadius: 0.07, headLen: 0.18 }
  ));
  mem.add(forces);

  // Subtle AP curve on paper — small labels only
  const curveG = new THREE.Group();
  curveG.name = 'apCurve';
  const apPts = [];
  for (let i = 0; i <= 60; i++) {
    const u = i / 60;
    let v = -0.7;
    if (u > 0.25 && u < 0.4) v = -0.7 + (u - 0.25) / 0.15 * 1.5;
    else if (u >= 0.4 && u < 0.5) v = 0.8 - (u - 0.4) / 0.1 * 0.3;
    else if (u >= 0.5 && u < 0.7) v = 0.5 - (u - 0.5) / 0.2 * 1.4;
    else if (u >= 0.7) v = -0.7;
    apPts.push(new THREE.Vector3(-3.2 + u * 2.4, 0.04, 2.0 - v * 0.35));
  }
  const apCurve = new THREE.CatmullRomCurve3(apPts);
  curveG.add(new THREE.Mesh(
    new THREE.TubeGeometry(apCurve, 80, 0.014, 6, false),
    new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.6 })
  ));
  curveG.add(brassTube(new THREE.Vector3(-3.2, 0.035, 2.0), new THREE.Vector3(-0.7, 0.035, 2.0), 0.008, 0x888888));
  placeTag(curveG, 'Vm', new THREE.Vector3(-0.55, 0.1, 2.0), { plane: 'xz', scale: 0.14, color: '#444' });
  placeTag(curveG, 'AP', new THREE.Vector3(-2.0, 0.1, 2.35), { plane: 'xz', scale: 0.14, color: '#555' });

  root.add(mem, ions, curveG);
  ions.position.y = lift;

  let gateOpen = false;
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
    setGate(open) {
      gateOpen = !!open;
      const f = root.getObjectByName('gate-flap');
      if (f) f.rotation.z = open ? -1.0 : 0.2;
    },
    setPolarization(mode) {
      bilayer.traverse((o) => {
        if (o.isMesh && o.material && o.material.emissive) {
          o.material.emissive.set(mode === 'depolarize' ? 0x22c55e : mode === 'repolarize' ? 0x3b82f6 : 0x000000);
          o.material.emissiveIntensity = mode ? 0.25 : 0;
        }
      });
    },
  };
  root.userData.animate = (dt, t) => {
    for (const s of ionMeshes) {
      if (!gateOpen) {
        s.position.x = s.userData.base.x + Math.sin(t + s.id) * 0.03;
        continue;
      }
      s.position.addScaledVector(s.userData.drift, dt);
      if (s.position.y < -1.7) s.position.copy(s.userData.base);
      if (s.position.y > 1.7) s.position.copy(s.userData.base);
    }
  };
  return root;
}

function addPlaneOverlay(figure, name, layer, points, tagY, style) {
  const group = new THREE.Group();
  group.name = name;
  const color = layer.color ?? 0x126c9e;
  for (const [key, { label = key, offset = [0.12, -0.22] }] of Object.entries(layer.points || {})) {
    const position = points[key];
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.059, 12, 8), new THREE.MeshBasicMaterial({ color }));
    marker.name = `pt-${key}`;
    marker.position.copy(position);
    marker.position.y += 0.024;
    group.add(marker);
    const anchor = new THREE.Vector3(position.x + offset[0], tagY, position.z - offset[1]);
    placeTag(group, label, anchor, { plane: 'xz', scale: 0.46 });
  }
  addAuxiliaryLines(group, layer.lines, points, style);
  for (const circle of layer.circles || []) {
    const center = points[circle.center];
    const through = points[circle.through];
    if (!center || !through || center.equals(through)) continue;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(center.distanceTo(through), 0.024, 10, 96),
      new THREE.MeshBasicMaterial({ color: circle.color ?? color }),
    );
    ring.position.copy(center);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
  }
  addRightAngleMarks(group, layer.rightAngles, points, style);
  figure.add(group);
}

/** Plane geometry flat on paper (not standing in air) */
export function buildPlaneGeometry(params = {}) {
  const root = new THREE.Group();
  root.name = 'plane-geometry';
  const { matchstick, auxiliary } = resolveGeometryLineStyle(params);
  addDeskAndPaper(root, {
    paperW: 5.5, paperH: 4.0,
    paper: Object.assign({
      org: '七年级数学练习卷', title: '数学 · 三角形',
      lines: ['10. △ABC 中 ∠A=50°，AB=AC，D 在 BC 上', '∠BAD=20°，求角'],
      diagram: 'triangle',
    }, params.paper || {}),
  });

  const fig = new THREE.Group(); fig.name = 'figure';
  const paperY = root.getObjectByName('paper-base').position.y;
  const tagY = paperY + 0.012;
  const lineY = Math.max(0.06, paperY + matchstickClearance(matchstick) + 0.006);
  const verts = (params.vertices || { A: [0, 0], B: [3, 0], C: [1.2, 2.2] });
  const toPlane = ([x, y]) => new THREE.Vector3(x - 1.2, lineY, 0.6 - y);
  const map = Object.fromEntries(Object.entries(verts).map(([name, point]) => [name, toPlane(point)]));
  const overlays = Object.entries(params.overlays || {});
  for (const [, layer] of overlays) {
    for (const [name, point] of Object.entries(layer.points || {})) map[name] = toPlane(point.at);
  }
  const polygon = (params.polygon || []).filter((name) => map[name]);
  const outline = polygon.length === 2 ? [polygon]
    : polygon.map((name, i) => [name, polygon[(i + 1) % polygon.length]]);
  const connected = addMatchstickFrame(fig, map, [...outline, ...(params.segments || [])], { style: matchstick });
  if (polygon.length) {
    const pts = polygon.map((n) => map[n]);
    // fill
    if (pts.length >= 3) {
      const geo = new THREE.BufferGeometry();
      const c = pts.reduce((a, p) => a.add(p.clone()), new THREE.Vector3()).multiplyScalar(1 / pts.length);
      const pos = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        pos.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      fig.add(new THREE.Mesh(geo, glassPlane(0xf0c14b, 0.18)));
    }
  }
  const vertexNames = Object.keys(verts);
  const center = vertexNames.reduce((sum, name) => sum.add(map[name]), new THREE.Vector3())
    .multiplyScalar(1 / Math.max(1, vertexNames.length));
  for (const name of vertexNames) {
    const p = map[name];
    if (!connected.has(name)) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), new THREE.MeshStandardMaterial({ color: 0xb77847, roughness: 0.8 }));
      s.position.copy(p);
      fig.add(s);
    }
    const offset = p.clone().sub(center).normalize().multiplyScalar(0.26);
    offset.y = tagY - p.y;
    placeTag(fig, name, p, { plane: 'xz', offset, scale: 0.46 });
  }
  const aux = new THREE.Group(); aux.name = 'aux'; aux.visible = false;
  addAuxiliaryLines(aux, params.auxLines, map, auxiliary);
  // ∠BAD = 20° mark strictly between AB and AD (not CAD)
  if (verts.A && verts.B && verts.D) {
    const ang = makeAngleArc(map.A, map.B.clone().sub(map.A), map.D.clone().sub(map.A), 0.38, 0xff6644, '');
    ang.name = 'angle-BAD';
    fig.add(ang);
    const dirAB = map.B.clone().sub(map.A).normalize();
    const dirAD = map.D.clone().sub(map.A).normalize();
    const mid = dirAB.add(dirAD).normalize().multiplyScalar(0.55);
    placeTag(fig, '20°', map.A.clone().add(mid), {
      plane: 'xz', offset: new THREE.Vector3(0, tagY - map.A.y, 0), scale: 0.27,
    });
  }
  fig.add(aux);
  for (const [name, layer] of overlays) addPlaneOverlay(fig, name, layer, map, tagY, auxiliary);
  fig.userData.threePos = map; // 步骤连线：按顶点名定位
  fig.position.set(-0.2, 0, 0.2);
  root.add(fig);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** Electrolysis with rising bubbles + ion drift */
export function buildElectrolysis(params = {}) {
  const root = new THREE.Group();
  root.name = 'electrolysis';
  addDeskAndPaper(root, {
    paperW: 5.5, paperH: 4,
    paper: {
      org: '高中化学单元检测', title: '化学 · 电解原理',
      lines: ['15. 惰性电极电解稀硫酸（电解水）', '阳极 O₂ · 阴极 H₂'],
      diagram: 'electrolysis',
    },
  });

  const beaker = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 2.3, 48, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.22, side: THREE.DoubleSide, roughness: 0.08 })
  );
  beaker.position.y = 1.2;
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(1.08, 1.08, 1.65, 48),
    new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32, roughness: 0.15, depthWrite: false })
  );
  water.position.y = 0.95; water.name = 'solution';

  const anode = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.42), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 }));
  anode.position.set(0.55, 1.35, 0); anode.name = 'anode';
  const cathode = anode.clone(); cathode.position.x = -0.55; cathode.name = 'cathode';
  placeLabel(root, '阳极(+)', anode.position.clone().add(new THREE.Vector3(0.4, 0.95, 0)), { scale: 0.18, color: '#fecaca' });
  placeLabel(root, '阴极(-)', cathode.position.clone().add(new THREE.Vector3(-0.5, 0.95, 0)), { scale: 0.18, color: '#bfdbfe' });

  const bubbles = new THREE.Group(); bubbles.name = 'bubbles'; bubbles.visible = false;
  const bubbleMeshes = [];
  for (let i = 0; i < 48; i++) {
    const side = i % 2 ? 0.55 : -0.55;
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.04 + Math.random() * 0.05, 8, 8),
      new THREE.MeshStandardMaterial({
        color: side > 0 ? 0xffe4e6 : 0xe0f2fe,
        transparent: true, opacity: 0.75, metalness: 0.1, roughness: 0.3,
      })
    );
    b.userData.baseX = side + (Math.random() - 0.5) * 0.18;
    b.userData.z = (Math.random() - 0.5) * 0.2;
    b.userData.y = 0.4 + Math.random() * 1.4;
    b.userData.speed = 0.35 + Math.random() * 0.55;
    b.position.set(b.userData.baseX, b.userData.y, b.userData.z);
    bubbles.add(b);
    bubbleMeshes.push(b);
  }

  const ions = new THREE.Group(); ions.name = 'ions'; ions.visible = false;
  const ionMeshes = [];
  for (let i = 0; i < 14; i++) {
    const isH = i % 2 === 0;
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 10, 10),
      new THREE.MeshStandardMaterial({
        color: isH ? 0xfbbf24 : 0x22d3ee,
        emissive: isH ? 0xf59e0b : 0x0891b2,
        emissiveIntensity: 0.35,
      })
    );
    s.userData.isH = isH;
    s.position.set((Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 1.2, (Math.random() - 0.5) * 0.5);
    ions.add(s);
    ionMeshes.push(s);
  }
  placeLabel(ions, 'H⁺ → 阴极', new THREE.Vector3(-0.9, 2.15, 0), { scale: 0.16, color: '#fde68a' });
  placeLabel(ions, '氧化端 · O₂', new THREE.Vector3(0.9, 2.15, 0), { scale: 0.16, color: '#fecaca' });

  root.add(beaker, water, anode, cathode, bubbles, ions);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  root.userData.animate = (dt, t) => {
    if (bubbles.visible) {
      for (const b of bubbleMeshes) {
        b.position.y += b.userData.speed * dt;
        b.position.x = b.userData.baseX + Math.sin(t * 4 + b.userData.y) * 0.03;
        if (b.position.y > 2.1) b.position.y = 0.45;
      }
    }
    if (ions.visible) {
      for (const s of ionMeshes) {
        // H+ toward cathode (-x), others toward anode (+x)
        s.position.x += (s.userData.isH ? -0.25 : 0.2) * dt;
        s.position.y += Math.sin(t * 3 + s.position.x) * 0.15 * dt;
        if (s.userData.isH && s.position.x < -0.7) s.position.x = 0.7;
        if (!s.userData.isH && s.position.x > 0.7) s.position.x = -0.7;
      }
    }
  };
  return root;
}

/** Function graph laid flat on paper (XZ), facing camera from above */
export function buildFunctionGraph(params = {}) {
  const root = new THREE.Group();
  root.name = 'function-graph';
  addDeskAndPaper(root, {
    paperW: 6.2, paperH: 4.6,
    paper: Object.assign({
      org: '高中数学', title: '函数图像',
      lines: params.hideEq ? [] : [params.eq || 'y = x²', '平移变换'],
      diagram: params.hideEq ? 'none' : 'function',
      quiet: !!params.hideEq,
    }, params.paper || {}),
  });
  // Flat on paper: math-x → world-x, math-y → world -z, y≈0.06
  const y0 = 0.07;
  const axes = new THREE.Group(); axes.name = 'axes';
  axes.add(makeArrow(new THREE.Vector3(-2.6, y0, 0), new THREE.Vector3(2.8, y0, 0), 0x475569, { radius: 0.018, headRadius: 0.05, headLen: 0.12 }));
  axes.add(makeArrow(new THREE.Vector3(0, y0, 1.8), new THREE.Vector3(0, y0, -2.4), 0x475569, { radius: 0.018, headRadius: 0.05, headLen: 0.12 }));
  placeTag(axes, 'x', new THREE.Vector3(2.95, y0 + 0.08, 0), { plane: 'xz', scale: 0.32, color: '#1e293b' });
  placeTag(axes, 'y', new THREE.Vector3(0.28, y0 + 0.08, -2.55), { plane: 'xz', scale: 0.32, color: '#1e293b' });
  // ticks — larger, offset so they don't sit on the curve/labels
  for (let i = -2; i <= 2; i++) {
    if (!i) continue;
    axes.add(brassTube(new THREE.Vector3(i, y0, -0.1), new THREE.Vector3(i, y0, 0.1), 0.014, 0x64748b));
    placeTag(axes, String(i), new THREE.Vector3(i, y0 + 0.06, 0.35), { plane: 'xz', scale: 0.22, color: '#334155' });
  }

  const fn = params.fn || 'quad';
  const pts = [];
  const x0 = params.x0 ?? -2.2, x1 = params.x1 ?? 2.2;
  const yScale = params.yScale ?? 1;
  for (let i = 0; i <= 120; i++) {
    const x = x0 + ((x1 - x0) * i) / 120;
    let y = 0;
    if (fn === 'sin') y = Math.sin(x * 1.4) * 0.9 + 1.0;
    else if (fn === 'line') y = 0.45 * x + 1.0;
    else if (fn === 'coscombo') {
      // f(x)=5cos x - cos 5x，缩放到可见高度
      y = (5 * Math.cos(x) - Math.cos(5 * x)) * (yScale || 0.18);
    } else y = 0.35 * x * x;
    pts.push(new THREE.Vector3(x, y0 + 0.01, -y));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const curveMesh = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 100, 0.03, 8, false),
    brassMaterial({ color: 0xc9a227, emissive: 0x5a3a00, emissiveIntensity: 0.25 })
  );
  curveMesh.name = 'curve';
  // 方程标签：放到纸面左上角外侧，短文本、小字号，避免压曲线/最值
  const eqText = params.eqShort || params.eq || 'y=x²';
  const eqPos = params.eqPos
    ? new THREE.Vector3(...params.eqPos)
    : (fn === 'coscombo'
      ? new THREE.Vector3(-2.85, y0 + 0.14, -2.85)
      : new THREE.Vector3(-2.7, y0 + 0.14, -2.6));
  if (!params.hideEq) {
    placeTag(root, eqText, eqPos, { plane: 'xz', scale: params.eqScale || (fn === 'coscombo' ? 0.17 : 0.2), color: '#78350f' });
  }

  const draw = new THREE.Group(); draw.name = 'drawHead';
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), brassMaterial({ color: 0xff6644 }));
  head.name = 'tracer';
  draw.add(head);

  const transform = new THREE.Group(); transform.name = 'transform'; transform.visible = false;
  const pts2 = pts.map((p) => new THREE.Vector3(p.x + 0.8, p.y, p.z - 0.4));
  const curve2 = new THREE.CatmullRomCurve3(pts2);
  transform.add(new THREE.Mesh(
    new THREE.TubeGeometry(curve2, 80, 0.024, 8, false),
    brassMaterial({ color: 0x2563eb, emissive: 0x1e3a5f, emissiveIntensity: 0.2 })
  ));
  placeTag(transform, '平移后', new THREE.Vector3(2.0, y0 + 0.1, -2.0), { plane: 'xz', scale: 0.24, color: '#1d4ed8' });

  // 最值标记点（如 π/6）
  const maxMark = new THREE.Group(); maxMark.name = 'maxMark'; maxMark.visible = false;
  if (params.maxPoint) {
    const [mx, my] = params.maxPoint;
    // maxPoint[1] 为函数原值；coscombo 时与曲线同样乘 yScale
    const yPlot = fn === 'coscombo' ? my * (params.yScale || 0.18) : my;
    const mp = new THREE.Vector3(mx, y0 + 0.02, -yPlot);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 14), brassMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.35 }));
    ball.position.copy(mp); maxMark.add(ball);
    const maxOff = params.maxLabelOffset || [0.85, 0.18, -0.55];
    placeTag(maxMark, params.maxLabel || '最大值', mp.clone().add(new THREE.Vector3(maxOff[0], maxOff[1], maxOff[2])), { plane: 'xz', scale: params.maxLabelScale || 0.22, color: '#fecaca' });
  }

  root.add(axes, curveMesh, draw, transform, maxMark);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
    setBallT(u) {
      const p = curve.getPoint(Math.max(0, Math.min(1, u)));
      head.position.copy(p);
    },
  };
  root.userData.animate = () => {};
  return root;
}

/** Series circuit with textbook-style components */
export function buildCircuit(params = {}) {
  const root = new THREE.Group();
  root.name = 'circuit';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.4,
    paper: Object.assign({
      org: '高中物理', title: '电路分析',
      lines: ['闭合电路欧姆定律', '电源 · 电阻 · 电流表 · 开关'],
      diagram: 'circuit',
    }, params.paper || {}),
  });
  const board = new THREE.Group(); board.name = 'board';
  const y = 0.1;
  const nodes = {
    a: new THREE.Vector3(-1.9, y, 1.05),
    b: new THREE.Vector3(1.9, y, 1.05),
    c: new THREE.Vector3(1.9, y, -1.05),
    d: new THREE.Vector3(-1.9, y, -1.05),
  };
  const wires = new THREE.Group(); wires.name = 'wires';
  [[nodes.a, nodes.b], [nodes.b, nodes.c], [nodes.c, nodes.d], [nodes.d, nodes.a]].forEach(([p, q]) => {
    wires.add(brassTube(p, q, 0.028, 0xa1a1aa));
  });
  board.add(wires);

  // Battery: long/short plate style on left
  const bat = new THREE.Group(); bat.name = 'battery';
  const midL = nodes.d.clone().lerp(nodes.a, 0.5);
  const longP = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.02), new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.6, roughness: 0.25 }));
  longP.position.copy(midL).add(new THREE.Vector3(0.08, 0.28, -0.06));
  const shortP = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.02), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 }));
  shortP.position.copy(midL).add(new THREE.Vector3(0.08, 0.18, 0.06));
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.55, 16), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.4, roughness: 0.4 }));
  body.position.copy(midL).add(new THREE.Vector3(0.08, 0.28, 0));
  bat.add(body, longP, shortP);
  placeLabel(bat, 'E', midL.clone().add(new THREE.Vector3(-0.45, 0.45, 0)), { scale: 0.28, color: '#fde68a' });
  placeLabel(bat, '+', midL.clone().add(new THREE.Vector3(0.35, 0.55, -0.15)), { scale: 0.22, color: '#fecaca' });
  placeLabel(bat, '−', midL.clone().add(new THREE.Vector3(0.35, 0.55, 0.2)), { scale: 0.22, color: '#bfdbfe' });
  board.add(bat);

  // Resistor: banded cylinder
  const resG = new THREE.Group(); resG.name = 'resistor';
  const res = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.95, 16),
    new THREE.MeshStandardMaterial({ color: 0xd6b28a, roughness: 0.55 })
  );
  res.rotation.x = Math.PI / 2;
  const midR = nodes.b.clone().lerp(nodes.c, 0.5);
  res.position.copy(midR).add(new THREE.Vector3(0, 0.18, 0));
  resG.add(res);
  [0xff0000, 0xfbbf24, 0xea580c, 0x222222].forEach((col, i) => {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, 0.06, 16),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })
    );
    band.rotation.x = Math.PI / 2;
    band.position.copy(res.position).add(new THREE.Vector3(0, 0, -0.28 + i * 0.18));
    resG.add(band);
  });
  placeLabel(resG, 'R', midR.clone().add(new THREE.Vector3(0.45, 0.4, 0)), { scale: 0.28, color: '#fdba74' });
  board.add(resG);

  // Ammeter with dial, needle, scale
  const amG = new THREE.Group(); amG.name = 'ammeter';
  const midT = nodes.a.clone().lerp(nodes.b, 0.5);
  const dial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 0.1, 32),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.15, roughness: 0.35 })
  );
  dial.position.copy(midT).add(new THREE.Vector3(0, 0.2, 0));
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.035, 10, 32),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.copy(dial.position).add(new THREE.Vector3(0, 0.06, 0));
  // needle
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.02, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.4, roughness: 0.3 })
  );
  needle.position.copy(dial.position).add(new THREE.Vector3(0.06, 0.08, -0.05));
  needle.rotation.y = 0.45;
  amG.add(dial, rim, needle);
  placeTag(amG, 'A', dial.position.clone().add(new THREE.Vector3(0, 0.22, 0.05)), { plane: 'xz', scale: 0.30, color: '#0f172a' });
  placeTag(amG, '0', dial.position.clone().add(new THREE.Vector3(-0.28, 0.18, 0.12)), { plane: 'xz', scale: 0.16, color: '#334155' });
  placeTag(amG, '3', dial.position.clone().add(new THREE.Vector3(0.28, 0.18, 0.12)), { plane: 'xz', scale: 0.16, color: '#334155' });
  board.add(amG);

  // Switch
  const sw = new THREE.Group(); sw.name = 'switch';
  const midB = nodes.c.clone().lerp(nodes.d, 0.5);
  const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 12), brassMaterial({ color: 0xf0c14b }));
  pivot.position.copy(midB).add(new THREE.Vector3(-0.25, 0.12, 0));
  const contact = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 12), brassMaterial({ color: 0xf0c14b }));
  contact.position.copy(midB).add(new THREE.Vector3(0.25, 0.12, 0));
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.08), brassMaterial({ color: 0xf0c14b }));
  lever.position.copy(midB).add(new THREE.Vector3(0, 0.18, 0));
  lever.name = 'switch-lever';
  sw.add(pivot, contact, lever);
  placeLabel(sw, 'S', midB.clone().add(new THREE.Vector3(0, 0.4, 0.25)), { scale: 0.26, color: '#fde68a' });
  board.add(sw);

  const current = new THREE.Group(); current.name = 'current'; current.visible = false;
  const path = [nodes.a, nodes.b, nodes.c, nodes.d, nodes.a];
  const particles = [];
  for (let i = 0; i < 16; i++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.5 }));
    p.userData.u = i / 16;
    current.add(p);
    particles.push(p);
  }
  board.add(current);

  root.add(board);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
    setGate(open) {
      const l = root.getObjectByName('switch-lever');
      if (l) l.rotation.y = open ? 0 : 0.55;
    },
  };
  root.userData.animate = (dt) => {
    if (!current.visible) return;
    for (const p of particles) {
      p.userData.u = (p.userData.u + dt * 0.25) % 1;
      const u = p.userData.u * 4;
      const i = Math.floor(u);
      const f = u - i;
      p.position.lerpVectors(path[i], path[i + 1], f);
      p.position.y = 0.22;
    }
  };
  return root;
}

/** Optics: convex lens with correct image & three special rays (u=30,f=10 → v=15) */
export function buildOptics(params = {}) {
  const root = new THREE.Group();
  root.name = 'optics';
  addDeskAndPaper(root, {
    paperW: 7.2, paperH: 4.2,
    paper: Object.assign({
      org: '高中物理', title: '光学 · 凸透镜成像',
      lines: ['f=10cm，u=30cm ⇒ v=15cm', '倒立、缩小、实像'],
      diagram: 'optics',
    }, params.paper || {}),
  });
  // Compact scale so object/lens/image all fit: 1 unit = 15 cm
  const unit = 15;
  const f = (params.f ?? 10) / unit;
  const u = (params.u ?? 30) / unit;
  const v = 1 / (1 / f - 1 / u);
  const hObj = 1.55;
  const hImg = -hObj * (v / u); // true ratio |m|=1/2

  const g = new THREE.Group(); g.name = 'bench';
  const yAxis = 0.08;
  g.add(brassTube(new THREE.Vector3(-u - 0.6, yAxis, 0), new THREE.Vector3(v + 0.8, yAxis, 0), 0.015, 0x64748b));

  // Lens (vertical)
  const lens = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 32, 24),
    new THREE.MeshPhysicalMaterial({
      color: 0xbfdbfe, transparent: true, opacity: 0.4, roughness: 0.05, metalness: 0.05, side: THREE.DoubleSide,
    })
  );
  lens.scale.set(0.14, 1, 0.5);
  lens.position.set(0, yAxis + 1.1, 0);
  lens.name = 'lens';
  g.add(lens);
  g.add(brassTube(new THREE.Vector3(0, yAxis, 0), new THREE.Vector3(0, yAxis + 0.35, 0), 0.04, 0x64748b));

  // Object arrow
  const obj = makeLabeledArrow(
    new THREE.Vector3(-u, yAxis, 0), new THREE.Vector3(-u, yAxis + hObj, 0),
    '物', 0xc9a227, { labelColor: '#fde68a', labelScale: 0.24, labelOffset: new THREE.Vector3(-0.25, 0.05, 0), radius: 0.04, headRadius: 0.1, headLen: 0.2 }
  );
  obj.name = 'object';
  g.add(obj);

  // Image arrow — thicker so half-height still readable; label glued to tip
  const imgG = new THREE.Group(); imgG.name = 'image'; imgG.visible = false;
  imgG.add(makeLabeledArrow(
    new THREE.Vector3(v, yAxis, 0), new THREE.Vector3(v, yAxis + hImg, 0),
    '像', 0x3b82f6, { labelColor: '#dbeafe', labelScale: 0.26, labelOffset: new THREE.Vector3(0.42, 0.25, 0.05), radius: 0.055, headRadius: 0.13, headLen: 0.24 }
  ));
  g.add(imgG);

  // Three special rays converging at image tip
  const rays = new THREE.Group(); rays.name = 'rays'; rays.visible = false;
  const tip = new THREE.Vector3(-u, yAxis + hObj, 0);
  const imgTip = new THREE.Vector3(v, yAxis + hImg, 0);
  rays.add(glowLine([tip, new THREE.Vector3(0, tip.y, 0), imgTip], { color: 0xd98c16, radius: 0.014 }));
  rays.add(glowLine([tip, imgTip], { color: 0xce416a, radius: 0.014 }));
  const F = new THREE.Vector3(-f, yAxis, 0);
  const dir = F.clone().sub(tip);
  const tHit = (0 - tip.x) / dir.x;
  const hit = tip.clone().add(dir.multiplyScalar(tHit));
  rays.add(glowLine([tip, hit, new THREE.Vector3(v + 0.5, hit.y, 0)], { color: 0x159877, radius: 0.014 }));
  const meet = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x60a5fa, emissive: 0x1d4ed8, emissiveIntensity: 0.45 })
  );
  meet.position.copy(imgTip);
  rays.add(meet);
  g.add(rays);

  placeTag(g, 'F', new THREE.Vector3(-f, yAxis + 0.25, 0.2), { scale: 0.2, color: '#fda4af' });
  placeTag(g, "F'", new THREE.Vector3(f, yAxis + 0.25, 0.2), { scale: 0.2, color: '#fda4af' });
  placeTag(g, 'O', new THREE.Vector3(0.18, yAxis + 0.22, 0.2), { scale: 0.18, color: '#e2e8f0' });
  placeTag(g, `u=${params.u ?? 30}cm`, new THREE.Vector3(-u / 2, yAxis + 0.18, 0.4), { scale: 0.18, color: '#fde68a' });
  placeTag(g, `v=${(v * unit).toFixed(0)}cm`, new THREE.Vector3(v / 2, yAxis + 0.18, 0.4), { scale: 0.18, color: '#93c5fd' });

  root.add(g);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** Analytic geometry flat on paper, facing camera */
export function buildAnalytic(params = {}) {
  const root = new THREE.Group();
  root.name = 'analytic';
  addDeskAndPaper(root, {
    paperW: 6.0, paperH: 4.6,
    paper: Object.assign({
      org: '高中数学', title: '解析几何',
      lines: [params.eq || 'x²+y²=4', '圆与直线'],
      diagram: 'analytic',
    }, params.paper || {}),
  });
  const y0 = 0.07;
  // Display scale: math r=2 → world radius
  const rMath = params.rMath ?? 2;
  const scale = params.scale ?? 0.85;
  const r = rMath * scale;
  const axes = new THREE.Group(); axes.name = 'axes';
  axes.add(makeArrow(new THREE.Vector3(-r - 0.6, y0, 0), new THREE.Vector3(r + 0.7, y0, 0), 0x475569, { radius: 0.016, headRadius: 0.05, headLen: 0.12 }));
  axes.add(makeArrow(new THREE.Vector3(0, y0, r + 0.5), new THREE.Vector3(0, y0, -r - 0.6), 0x475569, { radius: 0.016, headRadius: 0.05, headLen: 0.12 }));
  placeTag(axes, 'x', new THREE.Vector3(r + 0.85, y0 + 0.08, 0), { plane: 'xz', scale: 0.24, color: '#1e293b' });
  placeTag(axes, 'y', new THREE.Vector3(0.2, y0 + 0.08, -r - 0.7), { plane: 'xz', scale: 0.24, color: '#1e293b' });

  const circle = new THREE.Mesh(
    new THREE.TorusGeometry(r, 0.035, 10, 64),
    new THREE.MeshStandardMaterial({ color: 0xe1ab70, roughness: 0.83 })
  );
  circle.rotation.x = Math.PI / 2;
  circle.position.y = y0 + 0.01;
  circle.name = 'circle';

  // x²+y²=rMath² ∩ x−y+1=0 → y=x+1
  // 2x²+2x+1=rMath² → x = (-1±√(2*rMath²-1))/2
  const disc = 2 * rMath * rMath - 1;
  const sq = Math.sqrt(disc);
  const xA = (-1 + sq) / 2, yA = xA + 1;
  const xB = (-1 - sq) / 2, yB = xB + 1;
  // math (x,y) → three (x*scale, y0, -y*scale)
  const toWorld = (mx, my) => new THREE.Vector3(mx * scale, y0 + 0.03, -my * scale);

  const lineG = new THREE.Group(); lineG.name = 'line'; lineG.visible = false;
  // line through A,B extended
  const A = toWorld(xA, yA);
  const B = toWorld(xB, yB);
  const dir = B.clone().sub(A).normalize();
  lineG.add(brassTube(A.clone().addScaledVector(dir, -0.9), B.clone().addScaledVector(dir, 0.9), 0.025, 0x2563eb));

  // perpendicular from O to line (foot H)
  // line x - y + 1 = 0 → foot from (0,0): t = -c/(a²+b²)= -1/2 → H(-0.5, 0.5)
  const H = toWorld(-0.5, 0.5);
  const O = toWorld(0, 0);
  const distG = new THREE.Group(); distG.name = 'distance'; distG.visible = false;
  distG.add(glowLine([O, H], { dashed: true, color: 0xc34a22 }));
  placeTag(distG, 'd', H.clone().lerp(O, 0.5).add(new THREE.Vector3(0.15, 0.08, 0.1)), { plane: 'xz', scale: 0.2, color: '#fdba74' });

  const points = new THREE.Group(); points.name = 'points';
  const oMesh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), brassMaterial({ color: 0xff8c2a }));
  oMesh.position.copy(O); points.add(oMesh);
  placeTag(points, 'O', O.clone().add(new THREE.Vector3(0.16, 0.1, -0.1)), { plane: 'xz',
    scale: 0.26, size: 110, color: '#fff7ed', outline: 'rgba(20,10,0,0.95)',
  });
  // A,B only meaningful with the line — separate group, default hidden until toggled with points+line
  for (const [name, p] of [['A', A], ['B', B]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), brassMaterial({ color: 0xff8c2a }));
    s.position.copy(p);
    points.add(s);
    placeTag(points, name, p.clone().add(new THREE.Vector3(0.18, 0.12, -0.12)), { plane: 'xz',
      scale: 0.26, size: 110, color: '#fff7ed', outline: 'rgba(20,10,0,0.95)',
    });
  }

  root.add(axes, circle, lineG, distG, points);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** Stats chart */
export function buildStats(params = {}) {
  const root = new THREE.Group();
  root.name = 'stats';
  addDeskAndPaper(root, {
    paperW: 5.8, paperH: 4,
    paper: Object.assign({
      org: '高中数学', title: '统计图表',
      lines: ['频数分布直方图 / 柱状图'],
      diagram: 'stats',
    }, params.paper || {}),
  });
  const chart = new THREE.Group(); chart.name = 'chart';
  const values = params.values || [3, 5, 8, 6, 4];
  const colors = [0xf0c14b, 0x60a5fa, 0x34d399, 0xf472b6, 0xa78bfa];
  values.forEach((v, i) => {
    const h = v * 0.28;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, h, 0.45),
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], metalness: 0.2, roughness: 0.45 })
    );
    bar.position.set((i - 2) * 0.7, h / 2 + 0.05, 0);
    chart.add(bar);
  });
  root.add(chart);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** Genetics Punnett square — Chinese labels, no overlap */
export function buildGenetics(params = {}) {
  const root = new THREE.Group();
  root.name = 'genetics';
  addDeskAndPaper(root, {
    paperW: 5.8, paperH: 4.2,
    paper: Object.assign({
      org: '高中生物', title: '遗传规律',
      lines: ['基因分离定律 · 测交', '用棋盘法写出子代'],
      diagram: 'genetics',
    }, params.paper || {}),
  });
  const g = new THREE.Group(); g.name = 'punnett';
  const cell = 0.9;
  for (let i = 0; i <= 2; i++) {
    g.add(brassTube(new THREE.Vector3(-cell, 0.06, -cell + i * cell), new THREE.Vector3(cell, 0.06, -cell + i * cell), 0.02, 0xa78bfa));
    g.add(brassTube(new THREE.Vector3(-cell + i * cell, 0.06, -cell), new THREE.Vector3(-cell + i * cell, 0.06, cell), 0.02, 0xa78bfa));
  }
  // Column headers (top) = parent Aa gametes; row headers (left) = parent aa gametes
  placeTag(g, 'A', new THREE.Vector3(-0.45, 0.2, -1.35), { plane: 'xz', scale: 0.26, color: '#ddd6fe' });
  placeTag(g, 'a', new THREE.Vector3(0.45, 0.2, -1.35), { plane: 'xz', scale: 0.26, color: '#ddd6fe' });
  placeTag(g, 'a', new THREE.Vector3(-1.4, 0.2, -0.45), { plane: 'xz', scale: 0.26, color: '#fbcfe8' });
  placeTag(g, 'a', new THREE.Vector3(-1.4, 0.2, 0.45), { plane: 'xz', scale: 0.26, color: '#fbcfe8' });

  // Aa x aa → Aa, aa, Aa, aa  — genotype labels ABOVE spheres, inside cells (not as row headers)
  const cells = [
    [-0.45, -0.45, 'Aa'], [0.45, -0.45, 'aa'],
    [-0.45, 0.45, 'Aa'], [0.45, 0.45, 'aa'],
  ];
  const result = new THREE.Group(); result.name = 'result';
  for (const [x, z, t] of cells) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 14, 14),
      new THREE.MeshStandardMaterial({
        color: t === 'Aa' ? 0x34d399 : 0xf472b6,
        emissive: t === 'Aa' ? 0x065f46 : 0x9d174d,
        emissiveIntensity: 0.25,
      })
    );
    s.position.set(x, 0.16, z);
    result.add(s);
    placeLabel(result, t, new THREE.Vector3(x, 0.48, z), {
      scale: 0.22, color: t === 'Aa' ? '#bbf7d0' : '#fbcfe8',
    });
  }
  result.visible = false;
  g.add(result);

  const ratio = new THREE.Group(); ratio.name = 'ratio'; ratio.visible = false;
  placeLabel(ratio, 'Aa : aa = 1 : 1', new THREE.Vector3(0, 0.45, 1.45), { scale: 0.30, color: '#fde68a' });
  g.add(ratio);

  root.add(g);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** Motion / force–time graphs on paper (物理图像题) */
export function buildMotionGraph(params = {}) {
  const root = new THREE.Group();
  root.name = 'motion-graph';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.6, paperX: 0.15, paperZ: 0.2,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '物理 · 运动图像',
      lines: params.paperLines || ['根据 F–t / a–t 分析 v–t'],
      diagram: 'function',
    }, params.paper || {}),
  });

  const board = new THREE.Group();
  board.name = 'graphBoard';
  // 竖立图板：世界 Y 为图像纵坐标，避免贴在桌面上「看起来像一条横线」
  board.position.set(-0.15, 0.35, -0.15);
  board.rotation.x = 0; // keep upright in Y

  const W = params.width || 4.2;
  const H = params.height || 2.6;
  // axes
  const axisMat = chalkLine(0xf5e6a3);
  // X → world X；图像纵轴 → world Y（竖立）
  const xAxis = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.02), new THREE.Vector3(W, 0, 0.02)]);
  const yAxis = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.02), new THREE.Vector3(0, H, 0.02)]);
  board.add(new THREE.Line(xAxis, axisMat));
  board.add(new THREE.Line(yAxis, axisMat));
  // 不透明底板：避免竖立图线在透视下“穿进桌面/负半轴”
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 0.6, H + 0.7),
    new THREE.MeshStandardMaterial({ color: 0x3d2b1f, roughness: 0.85, metalness: 0.05, transparent: true, opacity: 0.55 })
  );
  back.position.set(W / 2, H / 2, -0.04);
  board.add(back);
  board.add(brassTube(new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(W, 0, 0.03), 0.018, 0xf5e6a3));
  board.add(brassTube(new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(0, H, 0.03), 0.018, 0xf5e6a3));
  placeTag(board, params.xLabel || 't / s', new THREE.Vector3(W + 0.3, -0.05, 0.08), { scale: 0.3, color: '#fde68a' });
  placeTag(board, params.yLabel || 'F / N', new THREE.Vector3(-0.4, H + 0.15, 0.08), { scale: 0.3, color: '#fde68a' });

  // grid
  const grid = new THREE.Group(); grid.name = 'grid';
  const gridMat = new THREE.LineBasicMaterial({ color: 0x8b7355, transparent: true, opacity: 0.35 });
  for (let i = 1; i <= 4; i++) {
    const y = (H / 4) * i;
    const g1 = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, y, 0.01), new THREE.Vector3(W, y, 0.01)]);
    grid.add(new THREE.Line(g1, gridMat));
  }
  for (let i = 1; i <= 4; i++) {
    const x = (W / 4) * i;
    const g2 = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0, 0.01), new THREE.Vector3(x, H, 0.01)]);
    grid.add(new THREE.Line(g2, gridMat));
  }
  board.add(grid);

  const xMin = params.xMin ?? 0, xMax = params.xMax ?? 4;
  const yMin = params.yMin ?? -2, yMax = params.yMax ?? 2;
  const mapX = (x) => {
    const t = (x - xMin) / (xMax - xMin);
    return Math.max(0, Math.min(1, t)) * W;
  };
  const mapY = (y) => {
    const t = (y - yMin) / (yMax - yMin);
    return Math.max(0, Math.min(1, t)) * H;
  };
  // numeric ticks
  const xTicks = params.xTicks || [xMin, (xMin + xMax) / 2, xMax];
  const yTicks = params.yTicks || [yMin, 0, yMax].filter((v, i, a) => a.indexOf(v) === i);
  for (const xv of xTicks) {
    const x = mapX(xv);
    board.add(brassTube(new THREE.Vector3(x, -0.06, 0.03), new THREE.Vector3(x, 0.06, 0.03), 0.012, 0xd6c48a));
    placeTag(board, String(xv), new THREE.Vector3(x, -0.32, 0.08), { scale: 0.22, color: '#fef3c7' });
  }
  for (const yv of yTicks) {
    const y = mapY(yv);
    board.add(brassTube(new THREE.Vector3(-0.06, y, 0.03), new THREE.Vector3(0.06, y, 0.03), 0.012, 0xd6c48a));
    placeTag(board, String(yv), new THREE.Vector3(-0.42, y, 0.08), { scale: 0.22, color: '#fef3c7' });
  }

  // zero line if y crosses 0
  if (yMin < 0 && yMax > 0) {
    const y0 = mapY(0);
    const zero = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, y0, 0.015), new THREE.Vector3(W, y0, 0.015)]);
    board.add(new THREE.Line(zero, new THREE.LineBasicMaterial({ color: 0xc4a574, transparent: true, opacity: 0.7 })));
  }

  for (const curve of (params.curves || [])) {
    const g = new THREE.Group();
    g.name = curve.name || 'curve';
    g.visible = curve.visible !== false;
    const pts = (curve.points || []).map(([x, y]) => {
      const yy = Math.max(yMin, Math.min(yMax, y));
      // 终点贴轴时抬高一点，避免管径一半落到“负速度”
      const yPlot = mapY(yy) + (yy <= yMin + 1e-9 ? 0.02 : 0);
      return new THREE.Vector3(mapX(x), yPlot, 0.05);
    });
    if (pts.length >= 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const col = curve.color ?? 0x3b82f6;
      g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col, linewidth: 2 })));
      // tube for visibility — keep radius modest so end doesn't look like negative v
      for (let i = 0; i < pts.length - 1; i++) g.add(brassTube(pts[i], pts[i + 1], 0.014, col));
      for (const p of pts) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.25 }));
        s.position.copy(p); g.add(s);
      }
      // 明确停在终点（匀减速到 v=0）
      const last = pts[pts.length - 1];
      const stop = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xb45309, emissiveIntensity: 0.35 }));
      stop.position.copy(last); g.add(stop);
    }
    if (curve.label) {
      const last = pts[pts.length - 1] || new THREE.Vector3(W * 0.5, 0.08, H * 0.5);
      placeTag(g, curve.label, last.clone().add(new THREE.Vector3(0.2, 0.25, 0.1)), { scale: 0.22, color: '#e0f2fe' });
    }
    board.add(g);
  }

  // option markers A/B/C/D as small cards if provided
  for (const opt of (params.options || [])) {
    const g = new THREE.Group();
    g.name = opt.name || opt.id;
    g.visible = !!opt.visible;
    const pts = (opt.points || []).map(([x, y]) => new THREE.Vector3(mapX(x), mapY(y), 0.06));
    const col = opt.color ?? 0xf0c14b;
    for (let i = 0; i < pts.length - 1; i++) g.add(brassTube(pts[i], pts[i + 1], 0.016, col));
    if (opt.label) placeTag(g, opt.label, new THREE.Vector3(mapX(opt.labelAt?.[0] ?? 0), mapY(opt.labelAt?.[1] ?? 0) + 0.15, 0.1), { scale: 0.24, color: '#fff7ed' });
    board.add(g);
  }

  root.add(board);
  root.userData.api = {
    setVisible(name, v) {
      const o = root.getObjectByName(name);
      if (o) o.visible = !!v;
    },
  };
  return root;
}

/** Galvanic / primary cell schematic (原电池 / 植入电池) */
export function buildGalvanic(params = {}) {
  const root = new THREE.Group();
  root.name = 'galvanic';
  addDeskAndPaper(root, {
    paperW: 6.2, paperH: 4.4,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '化学 · 电化学',
      lines: params.paperLines || ['原电池工作原理示意图'],
      diagram: 'circuit',
    }, params.paper || {}),
  });

  const cell = new THREE.Group(); cell.name = 'cell';
  // beaker
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.35, 1.8, 32, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.22, roughness: 0.05, side: THREE.DoubleSide })
  );
  glass.position.set(0, 1.0, 0); cell.add(glass);
  const sol = new THREE.Mesh(
    new THREE.CylinderGeometry(1.28, 1.28, 1.1, 32),
    new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, roughness: 0.2 })
  );
  sol.position.set(0, 0.65, 0); sol.name = 'solution'; cell.add(sol);

  const mkElectrode = (x, color, name, label) => {
    const g = new THREE.Group(); g.name = name;
    const rod = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.5, 0.35),
      new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.35, emissive: color, emissiveIntensity: 0.15 })
    );
    rod.position.set(x, 1.05, 0); g.add(rod);
    placeLabel(g, label, new THREE.Vector3(x, 2.0, 0), { scale: 0.22, color: '#fef3c7' });
    return g;
  };
  cell.add(mkElectrode(-0.7, 0xf59e0b, 'anode', params.anodeLabel || 'b 负极'));
  cell.add(mkElectrode(0.7, 0x60a5fa, 'cathode', params.cathodeLabel || 'a 正极'));

  // electron path
  const ePath = new THREE.Group(); ePath.name = 'electrons'; ePath.visible = false;
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.5 })
    );
    s.position.set(-0.7 + i * 0.28, 1.95, 0);
    s.userData.phase = i / 6;
    ePath.add(s);
  }
  placeLabel(ePath, 'e⁻', new THREE.Vector3(0, 2.25, 0), { scale: 0.2, color: '#fde68a' });
  cell.add(ePath);

  const ions = new THREE.Group(); ions.name = 'ions'; ions.visible = false;
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x059669, emissiveIntensity: 0.3 })
    );
    s.position.set(-0.6 + i * 0.3, 0.55, 0.2 * ((i % 2) ? 1 : -1));
    ions.add(s);
  }
  placeLabel(ions, params.ionLabel || 'Na⁺', new THREE.Vector3(0, 0.35, 0.7), { scale: 0.2, color: '#bbf7d0' });
  cell.add(ions);

  const rxn = new THREE.Group(); rxn.name = 'reaction'; rxn.visible = false;
  placeLabel(rxn, params.reactionLabel || '葡萄糖 → 葡萄糖酸', new THREE.Vector3(0, 0.2, -1.5), { scale: 0.22, color: '#fecdd3' });
  cell.add(rxn);

  root.add(cell);
  root.userData.animate = (dt) => {
    ePath.children.forEach((c, i) => {
      if (!c.isMesh) return;
      c.userData.phase = (c.userData.phase + dt * 0.35) % 1;
      c.position.x = -0.7 + c.userData.phase * 1.4;
    });
  };
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** Pedigree chart (遗传系谱图) */
export function buildPedigree(params = {}) {
  const root = new THREE.Group();
  root.name = 'pedigree';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.6,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '生物 · 遗传系谱',
      lines: params.paperLines || ['家族系谱图分析'],
      diagram: 'genetics',
    }, params.paper || {}),
  });

  const g = new THREE.Group(); g.name = 'tree';
  g.position.set(0.15, 0.05, 0.1);
  g.scale.setScalar(params.scale || 1.35);
  const people = params.people || [
    { id: 'I1', gen: 1, slot: 0, sex: 'M', affected: false, label: 'Ⅰ1' },
    { id: 'I2', gen: 1, slot: 1, sex: 'F', affected: false, label: 'Ⅰ2' },
    { id: 'II1', gen: 2, slot: 0, sex: 'M', affected: false, label: 'Ⅱ1' },
    { id: 'II2', gen: 2, slot: 1, sex: 'F', affected: true, label: 'Ⅱ2' },
    { id: 'III5', gen: 3, slot: 1, sex: 'F', affected: false, label: 'Ⅲ5', highlight: true },
  ];
  const unions = params.unions || [['I1', 'I2']];
  const pos = {};
  const xGap = 1.1, yGap = 1.15;
  for (const p of people) {
    const x = (p.slot - 1.2) * xGap;
    const z = (p.gen - 2) * yGap;
    pos[p.id] = new THREE.Vector3(x, 0.12, z);
  }
  // union / parent lines
  const lineCol = 0xa78bfa;
  for (const [a, b] of unions) {
    if (!pos[a] || !pos[b]) continue;
    g.add(brassTube(pos[a], pos[b], 0.015, lineCol));
  }
  for (const link of (params.links || [])) {
    const [parent, child] = link;
    if (!pos[parent] || !pos[child]) continue;
    const mid = pos[parent].clone().lerp(pos[child], 0.5);
    mid.y = 0.12;
    g.add(brassTube(pos[parent].clone().setY(0.12), new THREE.Vector3(pos[parent].x, 0.12, mid.z), 0.012, lineCol));
    g.add(brassTube(new THREE.Vector3(pos[parent].x, 0.12, mid.z), new THREE.Vector3(pos[child].x, 0.12, mid.z), 0.012, lineCol));
    g.add(brassTube(new THREE.Vector3(pos[child].x, 0.12, mid.z), pos[child].clone().setY(0.12), 0.012, lineCol));
  }
  const nodes = new THREE.Group(); nodes.name = 'nodes';
  for (const p of people) {
    const col = p.affected ? 0xf472b6 : (p.highlight ? 0xf0c14b : 0xc4b5fd);
    let mesh;
    if (p.sex === 'F') {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.2 }));
    } else {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.34), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.2 }));
    }
    mesh.position.copy(pos[p.id]);
    mesh.name = `node-${p.id}`;
    nodes.add(mesh);
    placeLabel(nodes, p.label || p.id, pos[p.id].clone().add(new THREE.Vector3(0, 0.28, 0)), { scale: 0.2, color: '#f5f3ff' });
  }
  g.add(nodes);

  // 注释与嵌合示意放到系谱下方空白，避免压在节点上
  const note = new THREE.Group(); note.name = 'note'; note.visible = false;
  placeLabel(note, params.note || 'X 染色体随机失活 → 嵌合表达', new THREE.Vector3(0.2, 0.55, 2.55), { scale: 0.2, color: '#fde68a' });
  g.add(note);

  const cells = new THREE.Group(); cells.name = 'mosaic'; cells.visible = false;
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 12),
      new THREE.MeshStandardMaterial({ color: i < 2 ? 0x34d399 : 0xf472b6, emissiveIntensity: 0.2, emissive: i < 2 ? 0x059669 : 0x9d174d })
    );
    s.position.set(-1.1 + i * 0.55, 0.22, 2.35);
    cells.add(s);
  }
  placeLabel(cells, 'G : g ≈ 1 : 1', new THREE.Vector3(1.35, 0.5, 2.35), { scale: 0.18, color: '#e9d5ff' });
  g.add(cells);

  root.add(g);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}




/** 植物细胞整体示意（质壁分离等）：细胞壁 + 细胞膜 + 液泡，避免「一片膜」 */
export function buildPlantCell(params = {}) {
  const root = new THREE.Group();
  root.name = 'plant-cell';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.6,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '生物 · 植物细胞剖面',
      lines: params.paperLines || ['质壁分离剖面示意'],
      diagram: 'none',
    }, params.paper || {}),
  });

  // 教科书式剖面：躺在纸面（XZ），略抬高。外=细胞壁环，内=原生质层+中央大液泡
  const cell = new THREE.Group(); cell.name = 'cell'; cell.position.set(0, 0.1, 0);

  const wall = new THREE.Group(); wall.name = 'wall';
  // 外轮廓：圆角矩形厚壁（用缩放圆环 + 角）
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, metalness: 0.08, roughness: 0.5 });
  const outer = new THREE.Mesh(
    new THREE.TorusGeometry(1.55, 0.11, 12, 64),
    wallMat
  );
  outer.rotation.x = Math.PI / 2;
  outer.scale.set(1.35, 1.0, 1);
  wall.add(outer);
  // 壁厚度感：内侧浅色环
  const innerWall = new THREE.Mesh(
    new THREE.TorusGeometry(1.38, 0.045, 10, 64),
    new THREE.MeshStandardMaterial({ color: 0xa3e635, metalness: 0.05, roughness: 0.55 })
  );
  innerWall.rotation.x = Math.PI / 2;
  innerWall.scale.set(1.35, 1.0, 1);
  wall.add(innerWall);
  placeLabel(wall, '细胞壁', new THREE.Vector3(0, 0.42, -1.95), { scale: 0.19, color: '#bbf7d0' });
  cell.add(wall);

  // 原生质层：贴壁的扁椭球壳
  const membrane = new THREE.Group(); membrane.name = 'membrane';
  const protoMat = new THREE.MeshPhysicalMaterial({
    color: 0xa78bfa, transparent: true, opacity: 0.38, roughness: 0.35,
    metalness: 0.05, side: THREE.DoubleSide, depthWrite: false,
  });
  const proto = new THREE.Mesh(new THREE.SphereGeometry(1.25, 36, 24), protoMat);
  proto.name = 'protoplast';
  proto.scale.set(1.32, 0.16, 0.98);
  membrane.add(proto);
  const memEdge = new THREE.Mesh(
    new THREE.TorusGeometry(1.22, 0.03, 8, 48),
    new THREE.MeshStandardMaterial({ color: 0x7c3aed, metalness: 0.2, roughness: 0.4 })
  );
  memEdge.rotation.x = Math.PI / 2;
  memEdge.scale.set(1.32, 0.98, 1);
  membrane.add(memEdge);
  placeLabel(membrane, '原生质层', new THREE.Vector3(2.05, 0.38, 0.35), { scale: 0.16, color: '#ddd6fe' });
  cell.add(membrane);

  // 中央大液泡：占原生质层绝大部分（剖面主视觉）
  const vacuole = new THREE.Mesh(
    new THREE.SphereGeometry(1.0, 36, 24),
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.55, roughness: 0.12,
      transmission: 0.15, thickness: 0.35,
    })
  );
  vacuole.name = 'vacuole';
  vacuole.scale.set(1.15, 0.14, 0.85);
  vacuole.position.set(0.08, 0.06, 0.04);
  cell.add(vacuole);
  placeLabel(cell, '中央大液泡', new THREE.Vector3(0.05, 0.4, 1.05), { scale: 0.17, color: '#bae6fd' });

  // 细胞核：嵌在原生质层与液泡之间的细胞质带
  const nucleus = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 16, 14),
    new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0x9d174d, emissiveIntensity: 0.28 })
  );
  nucleus.name = 'nucleus';
  nucleus.position.set(-1.15, 0.1, -0.55);
  cell.add(nucleus);
  placeLabel(cell, '细胞核', new THREE.Vector3(-1.7, 0.36, -0.85), { scale: 0.15, color: '#fbcfe8' });

  const gap = new THREE.Group(); gap.name = 'plasmolysis'; gap.visible = false;
  // 间隙：壁与原生质层之间的浅色环带
  const gapRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.48, 0.08, 10, 48),
    new THREE.MeshPhysicalMaterial({
      color: 0xfef3c7, transparent: true, opacity: 0.35, roughness: 0.45, side: THREE.DoubleSide,
    })
  );
  gapRing.rotation.x = Math.PI / 2;
  gapRing.scale.set(1.28, 0.95, 1);
  gap.add(gapRing);
  placeLabel(gap, '质壁分离间隙', new THREE.Vector3(1.85, 0.42, -1.15), { scale: 0.16, color: '#fde68a' });
  cell.add(gap);

  const arrows = new THREE.Group(); arrows.name = 'waterFlow'; arrows.visible = false;
  arrows.add(makeLabeledArrow(
    new THREE.Vector3(0.35, 0.12, 0), new THREE.Vector3(2.15, 0.12, 0.55),
    'H₂O 外流', 0x38bdf8, {
      labelScale: 0.16, labelColor: '#bae6fd', labelOffset: new THREE.Vector3(0, 0.2, 0),
      radius: 0.022, headRadius: 0.055, headLen: 0.14,
    }
  ));
  cell.add(arrows);

  const setNormal = () => {
    membrane.scale.set(1, 1, 1);
    membrane.position.set(0, 0, 0);
    vacuole.scale.set(1.15, 0.14, 0.85);
    vacuole.position.set(0.08, 0.06, 0.04);
    nucleus.position.set(-1.15, 0.1, -0.55);
  };
  const setPlasmolysis = () => {
    // 原生质层整体收缩，与细胞壁之间出现明显间隙
    membrane.scale.set(0.62, 1, 0.62);
    membrane.position.set(0.1, 0, 0.06);
    vacuole.scale.set(0.72, 0.12, 0.55);
    vacuole.position.set(0.12, 0.06, 0.06);
    nucleus.position.set(-0.55, 0.1, -0.28);
  };
  setNormal();

  root.add(cell);
  root.userData.api = {
    setVisible(name, v) {
      const o = root.getObjectByName(name);
      if (o) o.visible = !!v;
      if (name === 'plasmolysis' && v) setPlasmolysis();
      if (name === 'plasmolysis' && !v) setNormal();
    },
  };
  return root;
}

/** 反应能量曲线 / 焓变示意（反应原理） */
export function buildEnergyProfile(params = {}) {
  const root = new THREE.Group();
  root.name = 'energy-profile';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.6,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '化学 · 反应历程',
      lines: params.paperLines || ['反应进程与能量变化'],
      diagram: 'function',
    }, params.paper || {}),
  });
  // 竖立：X=反应进程，Y=能量，避免贴在纸面上
  const board = new THREE.Group(); board.name = 'profileBoard';
  board.position.set(-0.1, 1.25, -0.05);
  const W = params.width || 4.2;
  const H = params.height || 2.6;
  board.add(brassTube(new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(W, 0, 0.03), 0.016, 0xf5e6a3));
  board.add(brassTube(new THREE.Vector3(0, 0, 0.03), new THREE.Vector3(0, H, 0.03), 0.016, 0xf5e6a3));
  placeTag(board, '反应进程', new THREE.Vector3(W + 0.15, 0.2, 0.08), { scale: 0.28, color: '#fde68a' });
  placeTag(board, 'E', new THREE.Vector3(-0.4, H + 0.18, 0.08), { scale: 0.34, color: '#fde68a' });

  const eR = params.eReact ?? 0.7, eTS = params.eTS ?? 2.0, eP = params.eProd ?? 0.45;
  const maxE = Math.max(eR, eTS, eP, 0.01);
  const mapE = (e) => (e / maxE) * (H * 0.85) + 0.15;
  const pts = [
    new THREE.Vector3(0.35, mapE(eR), 0.05),
    new THREE.Vector3(1.1, mapE(eR), 0.05),
    new THREE.Vector3(2.05, mapE(eTS), 0.05),
    new THREE.Vector3(3.15, mapE(eP), 0.05),
    new THREE.Vector3(3.85, mapE(eP), 0.05),
  ];
  const curve = new THREE.Group(); curve.name = 'curve';
  for (let i = 0; i < pts.length - 1; i++) curve.add(brassTube(pts[i], pts[i + 1], 0.022, 0x34d399));
  for (const p of [pts[0], pts[2], pts[4]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x065f46, emissiveIntensity: 0.3 }));
    s.position.copy(p); curve.add(s);
  }
  board.add(curve);
  placeTag(board, '反应物', new THREE.Vector3(0.7, mapE(eR) + 0.35, 0.1), { scale: 0.26, color: '#bbf7d0' });
  placeTag(board, '过渡态', new THREE.Vector3(2.05, mapE(eTS) + 0.4, 0.1), { scale: 0.26, color: '#fde68a' });
  placeTag(board, '生成物', new THREE.Vector3(3.4, mapE(eP) + 0.35, 0.1), { scale: 0.26, color: '#93c5fd' });

  const ea = new THREE.Group(); ea.name = 'Ea'; ea.visible = false;
  ea.add(glowLine([new THREE.Vector3(1.15, mapE(eR), 0.06), new THREE.Vector3(1.15, mapE(eTS), 0.06)], {
    dashed: true, color: 0xcc692f, radius: 0.012,
  }));
  placeTag(ea, 'Ea', new THREE.Vector3(1.45, (mapE(eR) + mapE(eTS)) / 2, 0.1), { scale: 0.22, color: '#fdba74' });
  board.add(ea);
  const dh = new THREE.Group(); dh.name = 'deltaH'; dh.visible = false;
  dh.add(glowLine([new THREE.Vector3(3.55, mapE(eR), 0.06), new THREE.Vector3(3.55, mapE(eP), 0.06)], {
    dashed: true, color: 0x2178bf, radius: 0.012,
  }));
  placeTag(dh, 'ΔH', new THREE.Vector3(3.85, (mapE(eR) + mapE(eP)) / 2, 0.1), { scale: 0.22, color: '#93c5fd' });
  board.add(dh);
  root.add(board);
  root.userData.api = { setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; } };
  return root;
}

/** 简单晶体/晶胞示意（物质结构） */
export function buildCrystal(params = {}) {
  const root = new THREE.Group();
  root.name = 'crystal';
  addDeskAndPaper(root, {
    paperW: 6.0, paperH: 4.4,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '化学 · 物质结构',
      lines: params.paperLines || ['晶胞结构示意'],
      diagram: 'cube',
    }, params.paper || {}),
  });
  const cell = new THREE.Group(); cell.name = 'unitCell'; cell.position.set(0, 1.2, 0);
  const a = params.a || 1.6;
  const corners = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
    const p = new THREE.Vector3((i - 0.5) * a, (j - 0.5) * a, (k - 0.5) * a);
    corners.push(p);
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), new THREE.MeshStandardMaterial({ color: 0xf0c14b, metalness: 0.4, roughness: 0.35, emissive: 0x5a3a00, emissiveIntensity: 0.2 }));
    s.position.copy(p); cell.add(s);
  }
  const edges = [[0,1],[0,2],[0,4],[1,3],[1,5],[2,3],[2,6],[3,7],[4,5],[4,6],[5,7],[6,7]];
  addMatchstickFrame(cell, corners, edges, { radius: 0.028, joints: null });
  const center = new THREE.Group(); center.name = 'bodyCenter'; center.visible = !!params.showCenter;
  const c = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), new THREE.MeshStandardMaterial({ color: 0x60a5fa, metalness: 0.35, roughness: 0.3, emissive: 0x1e3a8a, emissiveIntensity: 0.25 }));
  center.add(c);
  placeLabel(center, params.centerLabel || '体心', new THREE.Vector3(0.35, 0.35, 0), { scale: 0.18, color: '#bfdbfe' });
  cell.add(center);
  placeLabel(cell, params.cellLabel || '晶胞', new THREE.Vector3(0, a * 0.7, 0), { scale: 0.22, color: '#fde68a' });
  root.add(cell);
  root.userData.api = { setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; } };
  return root;
}

/** 半透膜渗透装置（漏斗+烧杯） */
export function buildOsmosis(params = {}) {
  const root = new THREE.Group();
  root.name = 'osmosis';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.6,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '生物 · 渗透作用',
      lines: params.paperLines || ['半透膜 · 水分子与蔗糖'],
      diagram: 'ap',
    }, params.paper || {}),
  });
  const rig = new THREE.Group(); rig.name = 'apparatus'; rig.position.set(0, 0.15, 0);

  // 烧杯
  const beaker = new THREE.Mesh(
    new THREE.CylinderGeometry(1.45, 1.45, 1.5, 32, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.22, side: THREE.DoubleSide, roughness: 0.1 })
  );
  beaker.position.set(0, 0.85, 0); beaker.name = 'beaker'; rig.add(beaker);
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(1.38, 1.38, 0.85, 32),
    new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.35, roughness: 0.15 })
  );
  water.position.set(0, 0.55, 0); water.name = 'outsideWater'; rig.add(water);
  placeLabel(rig, '清水', new THREE.Vector3(-1.85, 0.7, 0), { scale: 0.2, color: '#e0f2fe' });

  // 漏斗颈
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 2.2, 16),
    new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.35, roughness: 0.1 })
  );
  neck.position.set(0, 2.2, 0); neck.name = 'funnelNeck'; rig.add(neck);
  // 漏斗口（倒锥）
  const mouth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.22, 0.7, 20, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.3, side: THREE.DoubleSide })
  );
  mouth.position.set(0, 3.4, 0); rig.add(mouth);

  // 半透膜（漏斗底部）
  const membrane = new THREE.Mesh(
    new THREE.CircleGeometry(0.7, 24),
    new THREE.MeshStandardMaterial({ color: 0xf0c14b, transparent: true, opacity: 0.55, side: THREE.DoubleSide, emissive: 0x92400e, emissiveIntensity: 0.2 })
  );
  membrane.rotation.x = -Math.PI / 2;
  membrane.position.set(0, 1.35, 0);
  membrane.name = 'membrane';
  rig.add(membrane);
  placeLabel(rig, '半透膜(玻璃纸)', new THREE.Vector3(1.55, 1.35, 0.3), { scale: 0.18, color: '#fde68a' });

  // 漏斗内蔗糖溶液
  const sucrose = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 1.35, 12),
    new THREE.MeshPhysicalMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55, roughness: 0.2 })
  );
  sucrose.position.set(0, 2.05, 0); sucrose.name = 'sucrose';
  rig.add(sucrose);
  placeLabel(rig, '蔗糖溶液', new THREE.Vector3(0.85, 2.5, 0), { scale: 0.18, color: '#fde68a' });

  // 水分子示意
  const h2o = new THREE.Group(); h2o.name = 'waterMol';
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.3 }));
    const ang = (i / 8) * Math.PI * 2;
    s.position.set(Math.cos(ang) * 1.05, 0.55 + (i % 3) * 0.12, Math.sin(ang) * 1.05);
    h2o.add(s);
  }
  placeLabel(h2o, 'H₂O', new THREE.Vector3(-1.7, 0.35, 0.8), { scale: 0.17, color: '#bae6fd' });
  rig.add(h2o);

  // 蔗糖分子（只在膜内侧）
  const sucMol = new THREE.Group(); sucMol.name = 'sucroseMol';
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.25 }));
    s.position.set((i - 2) * 0.12, 1.7 + (i % 2) * 0.15, (i % 3 - 1) * 0.1);
    sucMol.add(s);
  }
  placeLabel(sucMol, '蔗糖(不能透过)', new THREE.Vector3(1.1, 1.85, 0.35), { scale: 0.16, color: '#fdba74' });
  rig.add(sucMol);

  const arrows = new THREE.Group(); arrows.name = 'flow'; arrows.visible = false;
  arrows.add(makeLabeledArrow(
    new THREE.Vector3(-1.1, 0.7, 0), new THREE.Vector3(-0.15, 1.25, 0),
    '水分子进入', 0x38bdf8, { labelScale: 0.16, labelColor: '#bae6fd', labelOffset: new THREE.Vector3(-0.55, 0.15, 0), radius: 0.022, headRadius: 0.05, headLen: 0.14 }
  ));
  rig.add(arrows);

  const level = new THREE.Group(); level.name = 'levelUp'; level.visible = false;
  placeLabel(level, '液面升高', new THREE.Vector3(0.55, 3.55, 0), { scale: 0.2, color: '#86efac' });
  const high = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.55, 12),
    new THREE.MeshPhysicalMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 })
  );
  high.position.set(0, 2.95, 0); level.add(high);
  rig.add(level);

  root.add(rig);
  root.userData.api = { setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; } };
  return root;
}

/** DNA 双链示意 + 碱基异常键 */
export function buildDna(params = {}) {
  const root = new THREE.Group();
  root.name = 'dna';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.6,
    paper: Object.assign({
      org: '普通高等学校招生全国统一考试',
      title: '生物 · DNA 结构',
      lines: params.paperLines || ['紫外线导致碱基异常化学键'],
      diagram: 'ap',
    }, params.paper || {}),
  });
  const dna = new THREE.Group(); dna.name = 'helix'; dna.position.set(0, 0.2, 0);
  const n = params.basePairs || 8;
  const pairs = new THREE.Group(); pairs.name = 'pairs';
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = 0.45 + t * 2.6;
    const ang = t * Math.PI * 2.2;
    const r = 0.85;
    const pL = new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r);
    const pR = new THREE.Vector3(Math.cos(ang + Math.PI) * r, y, Math.sin(ang + Math.PI) * r);
    // backbone spheres
    const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), new THREE.MeshStandardMaterial({ color: 0x60a5fa, metalness: 0.2, roughness: 0.4 }));
    c1.position.copy(pL); pairs.add(c1);
    const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), new THREE.MeshStandardMaterial({ color: 0x34d399, metalness: 0.2, roughness: 0.4 }));
    c2.position.copy(pR); pairs.add(c2);
    // base pair bar
    const isDamage = i === Math.floor(n / 2);
    const col = isDamage ? 0xef4444 : 0xf0c14b;
    pairs.add(brassTube(pL, pR, isDamage ? 0.035 : 0.018, col));
    if (isDamage) {
      const mid = pL.clone().lerp(pR, 0.5);
      placeLabel(pairs, '异常化学键', mid.clone().add(new THREE.Vector3(0.55, 0.2, 0.2)), { scale: 0.18, color: '#fecaca' });
      const mark = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.45 }));
      mark.position.copy(mid); mark.name = 'damage'; pairs.add(mark);
    }
  }
  dna.add(pairs);
  placeLabel(dna, '碱基', new THREE.Vector3(1.55, 1.6, 0), { scale: 0.2, color: '#fde68a' });
  placeLabel(dna, '磷酸-糖骨架', new THREE.Vector3(-1.8, 2.8, 0), { scale: 0.17, color: '#bfdbfe' });
  const uv = new THREE.Group(); uv.name = 'uv'; uv.visible = false;
  placeLabel(uv, '紫外线 UV', new THREE.Vector3(0, 3.35, 0), { scale: 0.22, color: '#fbbf24' });
  for (let i = 0; i < 5; i++) {
    uv.add(brassTube(new THREE.Vector3(-1.2 + i * 0.15, 3.1, 0.8), new THREE.Vector3(-0.4 + i * 0.1, 1.8, 0.1), 0.01, 0xfbbf24));
  }
  dna.add(uv);
  root.add(dna);
  root.userData.api = { setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; } };
  return root;
}

/** 天体轨道示意：中心天体 + 椭圆/圆轨道 + 卫星，无化学键 */
export function buildOrbit(params = {}) {
  const root = new THREE.Group();
  root.name = 'orbit';
  addDeskAndPaper(root, {
    paperW: 6.8, paperH: 4.6, paperY: -0.55,
    paper: Object.assign({
      org: '高中物理', title: '万有引力 · 轨道',
      lines: params.paperLines || ['开普勒第三定律', 'T² ∝ r³/M'],
      diagram: 'none',
    }, params.paper || {}),
  });

  const systems = params.systems || [
    {
      id: 'sunEarth',
      center: { id: 'Sun', label: '太阳', pos: [-2.0, 1.05, 0], radius: 0.42, color: 0xfbbf24 },
      satellite: { id: 'Earth', label: '地球', radius: 0.16, color: 0x3b82f6 },
      a: 1.15, e: 0.08, phase: 0.15,
    },
    {
      id: 'nepTri',
      center: { id: 'Nep', label: '海王星', pos: [1.55, 1.05, 0], radius: 0.32, color: 0x6366f1 },
      satellite: { id: 'Tri', label: '海卫二', radius: 0.1, color: 0xe2e8f0 },
      a: 0.72, e: 0.05, phase: 0.55,
    },
  ];

  const bodies = new THREE.Group(); bodies.name = 'bodies';
  const orbits = new THREE.Group(); orbits.name = 'orbits';
  const axesG = new THREE.Group(); axesG.name = 'semiAxes';

  for (const sys of systems) {
    const c = sys.center;
    const cp = new THREE.Vector3(...(c.pos || [0, 1, 0]));
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(c.radius || 0.3, 28, 24),
      new THREE.MeshStandardMaterial({
        color: c.color || 0xfbbf24, metalness: 0.2, roughness: 0.35,
        emissive: c.color || 0xfbbf24, emissiveIntensity: 0.18,
      })
    );
    ball.name = c.id || 'center';
    ball.position.copy(cp);
    bodies.add(ball);
    placeLabel(bodies, c.label || c.id, cp.clone().add(new THREE.Vector3(0, (c.radius || 0.3) + 0.28, 0)), {
      scale: 0.2, color: '#fff7ed',
    });

    const a = sys.a || 1.0;
    const e = sys.e || 0;
    const b = a * Math.sqrt(Math.max(0.05, 1 - e * e));
    // 椭圆轨道（XZ 平面略抬）
    const curvePts = [];
    for (let i = 0; i <= 64; i++) {
      const th = (i / 64) * Math.PI * 2;
      const x = a * Math.cos(th);
      const z = b * Math.sin(th);
      curvePts.push(new THREE.Vector3(cp.x + x, cp.y, cp.z + z));
    }
    const orbitCurve = new THREE.CatmullRomCurve3(curvePts, true);
    const orbitMesh = new THREE.Mesh(
      new THREE.TubeGeometry(orbitCurve, 64, 0.018, 6, true),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.15, roughness: 0.55, transparent: true, opacity: 0.85 })
    );
    orbitMesh.name = (sys.id || c.id) + '-orbit';
    orbits.add(orbitMesh);

    // 卫星位置
    const phase = sys.phase ?? 0.2;
    const th = phase * Math.PI * 2;
    const sat = sys.satellite || {};
    const sp = new THREE.Vector3(cp.x + a * Math.cos(th), cp.y, cp.z + b * Math.sin(th));
    const satMesh = new THREE.Mesh(
      new THREE.SphereGeometry(sat.radius || 0.12, 20, 18),
      new THREE.MeshStandardMaterial({ color: sat.color || 0xe2e8f0, metalness: 0.25, roughness: 0.4 })
    );
    satMesh.name = sat.id || 'sat';
    satMesh.position.copy(sp);
    bodies.add(satMesh);
    placeLabel(bodies, sat.label || sat.id, sp.clone().add(new THREE.Vector3(0.15, (sat.radius || 0.12) + 0.22, 0.1)), {
      scale: 0.17, color: '#e2e8f0',
    });

    // 半长轴：短箭头（非化学键粗管），从中心指向轨道
    const aEnd = new THREE.Vector3(cp.x + a * 0.92, cp.y + 0.02, cp.z);
    const aStart = cp.clone().add(new THREE.Vector3((c.radius || 0.3) + 0.08, 0.02, 0));
    const axis = makeArrow(aStart, aEnd, 0xfbbf24, { radius: 0.012, headRadius: 0.04, headLen: 0.12 });
    axis.name = (sys.id || c.id) + '-a';
    axesG.add(axis);
    const aLabel = sys.aLabel || 'a';
    placeLabel(axesG, aLabel, aStart.clone().lerp(aEnd, 0.55).add(new THREE.Vector3(0, 0.32, 0.15)), {
      scale: 0.17, color: '#fde68a',
    });
  }

  root.add(orbits, axesG, bodies);
  root.userData.api = {
    setVisible(name, v) {
      const o = root.getObjectByName(name);
      if (o) o.visible = !!v;
    },
  };
  return root;
}

/** 核反应示意：核素球 + 质量数/电荷数标签，反应前后分开，粒子用箭头离开，无化学键 */
export function buildNuclear(params = {}) {
  const root = new THREE.Group();
  root.name = 'nuclear';
  addDeskAndPaper(root, {
    paperW: 6.4, paperH: 4.2, paperY: -0.55,
    paper: Object.assign({
      org: '高中物理', title: '原子核 · 核反应',
      lines: params.paperLines || ['质量数守恒', '电荷数守恒'],
      diagram: 'none',
    }, params.paper || {}),
  });

  const nuclei = params.nuclei || [
    { id: 'Pa231', label: 'Pa', A: '231', Z: '91', pos: [-2.1, 1.15, 0], color: 0xf59e0b, radius: 0.38 },
    { id: 'Pa232', label: 'Pa', A: '232', Z: '91', pos: [0.05, 1.15, 0], color: 0x3b82f6, radius: 0.4 },
    { id: 'U232', label: 'U', A: '232', Z: '92', pos: [2.15, 1.15, 0], color: 0x22c55e, radius: 0.4 },
  ];
  const particles = params.particles || [
    { id: 'n', label: '¹₀n', pos: [-1.05, 1.85, 0.15], color: 0x60a5fa, radius: 0.14, from: [-1.55, 1.45, 0], to: [-0.55, 1.75, 0.1] },
    { id: 'e', label: '⁰₋₁e', pos: [1.15, 0.35, 0.55], color: 0xf472b6, radius: 0.12, from: [1.55, 0.85, 0.15], to: [1.15, 0.35, 0.55] },
  ];

  const nucG = new THREE.Group(); nucG.name = 'nuclei';
  for (const n of nuclei) {
    const p = new THREE.Vector3(...n.pos);
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(n.radius || 0.35, 28, 24),
      new THREE.MeshStandardMaterial({
        color: n.color || 0xf59e0b, metalness: 0.3, roughness: 0.35,
        emissive: n.color || 0xf59e0b, emissiveIntensity: 0.12,
      })
    );
    m.name = n.id;
    m.position.copy(p);
    nucG.add(m);
    // 质量数(上) 电荷数(下) + 元素符号
    placeLabel(nucG, `${n.A}`, p.clone().add(new THREE.Vector3(-0.28, (n.radius || 0.35) + 0.32, 0)), { scale: 0.16, color: '#fef3c7' });
    placeLabel(nucG, `${n.Z}`, p.clone().add(new THREE.Vector3(-0.28, -((n.radius || 0.35) + 0.22), 0)), { scale: 0.16, color: '#e2e8f0' });
    placeLabel(nucG, n.label, p.clone().add(new THREE.Vector3(0.22, 0.05, 0)), { scale: 0.22, color: '#fff' });
  }

  const partG = new THREE.Group(); partG.name = 'particles';
  for (const q of particles) {
    const p = new THREE.Vector3(...q.pos);
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(q.radius || 0.12, 16, 14),
      new THREE.MeshStandardMaterial({
        color: q.color || 0x60a5fa, metalness: 0.25, roughness: 0.4,
        emissive: q.color || 0x60a5fa, emissiveIntensity: 0.2,
      })
    );
    m.name = q.id;
    m.position.copy(p);
    partG.add(m);
    placeLabel(partG, q.label || q.id, p.clone().add(new THREE.Vector3(0.2, 0.22, 0)), { scale: 0.18, color: '#fde68a' });
    // 粒子旁短锥头示意方向，无长杆
    if (q.from && q.to) {
      const f = new THREE.Vector3(...q.from);
      const tt = new THREE.Vector3(...q.to);
      const dir = tt.clone().sub(f);
      if (dir.lengthSq() > 1e-8) {
        dir.normalize();
        const tip = tt.clone().add(dir.clone().multiplyScalar(0.28));
        const base = tt.clone().add(dir.clone().multiplyScalar(0.02));
        partG.add(makeArrow(base, tip, q.color || 0x60a5fa, {
          radius: 0.01, headRadius: 0.055, headLen: 0.16,
        }));
      }
    }
  }

  // 反应箭头（过程示意，非化学键）
  const process = new THREE.Group(); process.name = 'process';
  // 仅用文字箭头，避免圆柱「键」感
  placeLabel(process, '＋n →', new THREE.Vector3(-1.05, 1.55, 0), { scale: 0.2, color: '#93c5fd' });
  placeLabel(process, '→ ＋e⁻', new THREE.Vector3(1.1, 1.55, 0), { scale: 0.2, color: '#f9a8d4' });

  root.add(process, nucG, partG);
  // 便于 target 命中
  const nAlias = root.getObjectByName('n');
  const eAlias = root.getObjectByName('e');
  if (nAlias) nAlias.name = 'n';
  if (eAlias) eAlias.name = 'e';

  root.userData.api = {
    setVisible(name, v) {
      const o = root.getObjectByName(name);
      if (o) o.visible = !!v;
      // 步骤别名
      if (name === 'stepN') {
        if (nAlias) nAlias.visible = !!v;
      }
      if (name === 'stepE') {
        if (eAlias) eAlias.visible = !!v;
      }
    },
  };
  return root;
}

/** 生态文明 / 概念对照示意（四块卡片，无化学键） */
export function buildEcology(params = {}) {
  const root = new THREE.Group();
  root.name = 'ecology';
  addDeskAndPaper(root, {
    paperW: 7.2, paperH: 4.8, paperY: -0.45,
    paper: Object.assign({
      org: '高中生物', title: '生物与环境',
      lines: params.paperLines || ['生态文明建设', '选错误项'],
      diagram: 'none',
    }, params.paper || {}),
  });

  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.08, 3.2),
    new THREE.MeshStandardMaterial({ color: 0x6b8f4e, roughness: 0.85, metalness: 0.05 })
  );
  ground.position.set(0, 0.02, 0.15);
  ground.name = 'ground';
  root.add(ground);

  const mkTree = (h = 0.55, trunk = 0x8b5a2b, leaf = 0x22c55e) => {
    const g = new THREE.Group();
    const t = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.055, h * 0.45, 8),
      new THREE.MeshStandardMaterial({ color: trunk, roughness: 0.9 })
    );
    t.position.y = h * 0.22;
    const foliage = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, h * 0.7, 8),
      new THREE.MeshStandardMaterial({ color: leaf, roughness: 0.7 })
    );
    foliage.position.y = h * 0.55;
    g.add(t, foliage);
    return g;
  };

  const mkPad = (color) => new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.58, 0.06, 20),
    new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1 })
  );

  // A: 法典 / 保护标志
  const law = new THREE.Group(); law.name = 'law'; law.position.set(-2.4, 0.08, 0.2);
  law.add(mkPad(0x334155));
  const book = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.55, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, metalness: 0.2, roughness: 0.45 })
  );
  book.position.set(-0.12, 0.35, 0); law.add(book);
  const shield = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.2, 0.08, 6),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.55, roughness: 0.35 })
  );
  shield.rotation.x = Math.PI / 2; shield.position.set(0.22, 0.38, 0.05); law.add(shield);
  placeLabel(law, 'A 法典保护', new THREE.Vector3(0, 0.95, 0.15), { scale: 0.15, color: '#e2e8f0' });
  law.userData.connectorPoint = new THREE.Vector3(0, 0.42, 0);

  // B: 国家公园 / 树林
  const park = new THREE.Group(); park.name = 'park'; park.position.set(-0.8, 0.08, 0.15);
  park.add(mkPad(0x365314));
  const hill = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.85 })
  );
  hill.position.y = 0.02; park.add(hill);
  const t1 = mkTree(0.7, 0x7c4a1a, 0x16a34a); t1.position.set(-0.18, 0.05, 0.05); park.add(t1);
  const t2 = mkTree(0.55, 0x7c4a1a, 0x22c55e); t2.position.set(0.2, 0.05, -0.08); park.add(t2);
  const t3 = mkTree(0.48, 0x7c4a1a, 0x15803d); t3.position.set(0.05, 0.05, 0.2); park.add(t3);
  placeLabel(park, 'B 国家公园', new THREE.Vector3(0, 1.05, 0.15), { scale: 0.15, color: '#dcfce7' });
  park.userData.connectorPoint = new THREE.Vector3(0, 0.45, 0);

  // C: 退耕还林坡地
  const forest = new THREE.Group(); forest.name = 'forest'; forest.position.set(0.85, 0.08, 0.2);
  forest.add(mkPad(0x713f12));
  const slope = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.12, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.9 })
  );
  slope.rotation.z = -0.32; slope.position.set(0.05, 0.18, 0); forest.add(slope);
  for (const [x, z, h] of [[-0.25, 0.1, 0.42], [-0.05, -0.12, 0.5], [0.2, 0.08, 0.58], [0.35, -0.1, 0.46]]) {
    const tr = mkTree(h, 0x92400e, 0x65a30d);
    tr.position.set(x, 0.12 + (x + 0.25) * 0.35, z);
    forest.add(tr);
  }
  placeLabel(forest, 'C 退耕还林', new THREE.Vector3(0, 1.0, 0.15), { scale: 0.15, color: '#fef9c3' });
  forest.userData.connectorPoint = new THREE.Vector3(0, 0.4, 0);

  // D: 绿色生活 → 生态足迹减小（大足迹→小足迹）
  const foot = new THREE.Group(); foot.name = 'foot'; foot.position.set(2.45, 0.08, 0.2);
  foot.add(mkPad(0x7f1d1d));
  const big = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xf87171, transparent: true, opacity: 0.55, roughness: 0.6 })
  );
  big.scale.set(1.15, 0.35, 0.7); big.position.set(-0.18, 0.06, 0); foot.add(big);
  const small = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.55 })
  );
  small.scale.set(1.1, 0.35, 0.7); small.position.set(0.22, 0.05, 0); foot.add(small);
  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x14532d, emissiveIntensity: 0.25 })
  );
  leaf.scale.set(1.4, 0.45, 0.8); leaf.position.set(0.05, 0.42, 0.05); foot.add(leaf);
  foot.add(makeArrow(new THREE.Vector3(-0.05, 0.55, 0.15), new THREE.Vector3(0.25, 0.25, 0.15), 0x86efac, { radius: 0.02, headRadius: 0.05, headLen: 0.1 }));
  placeLabel(foot, '足迹↓', new THREE.Vector3(0.28, 0.62, 0.2), { scale: 0.13, color: '#bbf7d0' });
  placeLabel(foot, 'D 应减小足迹', new THREE.Vector3(0, 1.05, 0.15), { scale: 0.14, color: '#fecaca' });
  placeLabel(foot, '错误↑', new THREE.Vector3(0, 1.28, 0.15), { scale: 0.13, color: '#fca5a5' });
  foot.userData.connectorPoint = new THREE.Vector3(0, 0.35, 0);

  const cards = new THREE.Group(); cards.name = 'cards';
  cards.add(law, park, forest, foot);
  const mark = new THREE.Group(); mark.name = 'wrongMark'; mark.visible = false;
  placeLabel(mark, 'D 方向错误：应减小足迹', new THREE.Vector3(2.45, 1.55, 0.4), { scale: 0.17, color: '#fecaca' });
  root.add(cards, mark);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

/** 化学品使用情境对照（生活应用正误，非球棍主场景） */
export function buildChemUsage(params = {}) {
  const root = new THREE.Group();
  root.name = 'chem-usage';
  addDeskAndPaper(root, {
    paperW: 7.4, paperH: 4.8, paperY: -0.45,
    paper: Object.assign({
      org: '高中化学', title: '化学与生活',
      lines: params.paperLines || ['化学品使用正误', '选不当项'],
      diagram: 'none',
    }, params.paper || {}),
  });

  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(7.0, 0.08, 3.3),
    new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9 })
  );
  ground.position.set(0, 0.02, 0.1);
  root.add(ground);

  const mkBase = (color) => new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.08, 1.2),
    new THREE.MeshStandardMaterial({ color, roughness: 0.75 })
  );

  // A 活性炭吸附甲醛：小房子 + 黑炭粒 + 甲醛分子被吸入
  const carbon = new THREE.Group(); carbon.name = 'carbon'; carbon.position.set(-2.55, 0.08, 0.15);
  carbon.add(mkBase(0x44403c));
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.5, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.7 })
  );
  wall.position.set(-0.15, 0.33, 0); carbon.add(wall);
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 0.32, 4),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 })
  );
  roof.rotation.y = Math.PI / 4; roof.position.set(-0.15, 0.72, 0); carbon.add(roof);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.28, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x78716c })
  );
  door.position.set(-0.15, 0.22, 0.28); carbon.add(door);
  for (const [x, y, z] of [[0.35, 0.2, 0.15], [0.48, 0.18, -0.05], [0.38, 0.3, -0.12], [0.52, 0.26, 0.1], [0.42, 0.22, 0.22]]) {
    const pellet = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.95 })
    );
    pellet.position.set(x, y, z); carbon.add(pellet);
  }
  const hcho = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.75 })
  );
  hcho.position.set(0.2, 0.58, 0.25); carbon.add(hcho);
  carbon.add(makeArrow(new THREE.Vector3(0.2, 0.58, 0.25), new THREE.Vector3(0.4, 0.28, 0.08), 0xfde68a, { radius: 0.014, headRadius: 0.035, headLen: 0.07 }));
  placeLabel(carbon, 'A 活性炭·合理', new THREE.Vector3(0, 1.05, 0.25), { scale: 0.13, color: '#bbf7d0' });
  carbon.userData.connectorPoint = new THREE.Vector3(0.1, 0.4, 0.1);

  // B 聚乳酸替代聚乙烯：绿色袋 vs 白色袋
  const pla = new THREE.Group(); pla.name = 'pla'; pla.position.set(-0.85, 0.08, 0.15);
  pla.add(mkBase(0x365314));
  const bagOk = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.55, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.4, metalness: 0.08 })
  );
  bagOk.position.set(-0.28, 0.4, 0); pla.add(bagOk);
  const handle1 = new THREE.Mesh(
    new THREE.TorusGeometry(0.1, 0.02, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x22c55e })
  );
  handle1.rotation.x = Math.PI / 2; handle1.position.set(-0.28, 0.7, 0); pla.add(handle1);
  const bagBad = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.55, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.55, transparent: true, opacity: 0.75 })
  );
  bagBad.position.set(0.3, 0.4, 0); pla.add(bagBad);
  const handle2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.1, 0.02, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xa8a29e })
  );
  handle2.rotation.x = Math.PI / 2; handle2.position.set(0.3, 0.7, 0); pla.add(handle2);
  placeLabel(pla, 'PLA', new THREE.Vector3(-0.28, 0.9, 0.12), { scale: 0.17, color: '#dcfce7' });
  placeLabel(pla, 'PE', new THREE.Vector3(0.3, 0.9, 0.12), { scale: 0.17, color: '#a8a29e' });
  pla.add(makeArrow(new THREE.Vector3(0.12, 0.55, 0.18), new THREE.Vector3(-0.08, 0.55, 0.18), 0x86efac, { radius: 0.014, headRadius: 0.035, headLen: 0.07 }));
  placeLabel(pla, 'B 聚乳酸·合理', new THREE.Vector3(0, 1.15, 0.25), { scale: 0.13, color: '#bbf7d0' });
  pla.userData.connectorPoint = new THREE.Vector3(-0.1, 0.45, 0);

  // C 葡萄酒加适量 SO2
  const wine = new THREE.Group(); wine.name = 'wine'; wine.position.set(0.85, 0.08, 0.15);
  wine.add(mkBase(0x4c1d95));
  const bottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.15, 0.6, 18),
    new THREE.MeshStandardMaterial({ color: 0x4c1d95, metalness: 0.3, roughness: 0.3, transparent: true, opacity: 0.88 })
  );
  bottle.position.set(-0.18, 0.4, 0); wine.add(bottle);
  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.35, 16),
    new THREE.MeshStandardMaterial({ color: 0x7f1d1d, transparent: true, opacity: 0.7 })
  );
  liquid.position.set(-0.18, 0.28, 0); wine.add(liquid);
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.09, 0.2, 12),
    new THREE.MeshStandardMaterial({ color: 0x3f1a5c, metalness: 0.25, roughness: 0.35 })
  );
  neck.position.set(-0.18, 0.78, 0); wine.add(neck);
  const cork = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.06, 10),
    new THREE.MeshStandardMaterial({ color: 0xd6a36a })
  );
  cork.position.set(-0.18, 0.9, 0); wine.add(cork);
  const so2 = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 14, 14),
    new THREE.MeshStandardMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.5 })
  );
  so2.position.set(0.32, 0.42, 0); wine.add(so2);
  placeLabel(wine, '适量SO₂', new THREE.Vector3(0.32, 0.72, 0.12), { scale: 0.17, color: '#dbeafe' });
  placeLabel(wine, 'C 抗氧化·合理', new THREE.Vector3(0, 1.15, 0.25), { scale: 0.13, color: '#bbf7d0' });
  wine.userData.connectorPoint = new THREE.Vector3(0, 0.45, 0);

  // D 腌制火腿大量 NaNO2（不当）
  const ham = new THREE.Group(); ham.name = 'ham'; ham.position.set(2.55, 0.08, 0.15);
  ham.add(mkBase(0x7f1d1d));
  const meat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.38, 0.26, 18),
    new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.65 })
  );
  meat.position.set(-0.2, 0.22, 0); meat.rotation.z = 0.12; ham.add(meat);
  const fat = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.05, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0xfecdd3, roughness: 0.7 })
  );
  fat.rotation.x = Math.PI / 2; fat.position.set(-0.2, 0.3, 0); ham.add(fat);
  for (const [x, y, z, r] of [[0.28, 0.2, 0.12, 0.09], [0.42, 0.26, -0.05, 0.11], [0.32, 0.34, 0.1, 0.08], [0.48, 0.18, 0.14, 0.07], [0.25, 0.28, -0.14, 0.1], [0.4, 0.38, 0.02, 0.07]]) {
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(r, 0),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x64748b, emissiveIntensity: 0.2, roughness: 0.28 })
    );
    crystal.position.set(x, y, z); ham.add(crystal);
  }
  const mol = new THREE.Group(); mol.name = 'nano2'; mol.position.set(0.12, 0.62, 0.28); mol.scale.setScalar(0.5);
  const na = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
  na.position.set(-0.35, 0, 0); mol.add(na);
  const nAt = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), new THREE.MeshStandardMaterial({ color: 0x3b82f6 }));
  mol.add(nAt);
  const o1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
  o1.position.set(0.28, 0.18, 0); mol.add(o1);
  const o2 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
  o2.position.set(0.28, -0.18, 0); mol.add(o2);
  mol.add(brassTube(na.position, nAt.position, 0.03, 0xcccccc));
  mol.add(brassTube(nAt.position, o1.position, 0.03, 0xcccccc));
  mol.add(brassTube(nAt.position, o2.position, 0.03, 0xcccccc));
  ham.add(mol);
  placeLabel(ham, '大量 NaNO₂', new THREE.Vector3(0.28, 0.95, 0.12), { scale: 0.17, color: '#fecaca' });
  placeLabel(ham, 'D 过量·不当', new THREE.Vector3(0, 1.2, 0.25), { scale: 0.13, color: '#fca5a5' });
  ham.userData.connectorPoint = new THREE.Vector3(0.15, 0.4, 0);

  const scenes = new THREE.Group(); scenes.name = 'scenes';
  scenes.add(carbon, pla, wine, ham);
  const mark = new THREE.Group(); mark.name = 'wrongMark'; mark.visible = false;
  placeLabel(mark, '过量有害 → 选 D', new THREE.Vector3(2.55, 1.55, 0.4), { scale: 0.15, color: '#fecaca' });
  root.add(scenes, mark);
  root.userData.api = {
    setVisible(name, v) { const o = root.getObjectByName(name); if (o) o.visible = !!v; },
  };
  return root;
}

export const BUILDERS = {
  'sebs-paraffin': buildSebsParaffin,
  'algorithm-trace': buildAlgorithmTrace,
  'guided-sketch': buildGuidedSketch,
  'flower-cross': buildFlowerCross,
  'leaf-balance': buildLeafBalance,
  'ammonia-equilibrium': buildAmmoniaEquilibrium,
  'alloy-hydrogen': buildAlloyHydrogen,
  'vertical-loop': buildVerticalLoop,
  'induction-rail': buildInductionRail,
  'road-pursuit': buildRoadPursuit,
  'parts-schedule': buildPartsSchedule,
  'successive-discount': buildSuccessiveDiscount,
  'rod-depth': buildRodDepth,
  'solid-geometry': buildSolidGeometry,
  incline: buildIncline,
  projectile: buildProjectile,
  molecule: buildMolecule,
  orbit: buildOrbit,
  nuclear: buildNuclear,
  membrane: buildMembrane,
  'plane-geometry': buildPlaneGeometry,
  electrolysis: buildElectrolysis,
  galvanic: buildGalvanic,
  'function-graph': buildFunctionGraph,
  'motion-graph': buildMotionGraph,
  circuit: buildCircuit,
  optics: buildOptics,
  analytic: buildAnalytic,
  stats: buildStats,
  genetics: buildGenetics,
  pedigree: buildPedigree,
  'plant-cell': buildPlantCell,
  'energy-profile': buildEnergyProfile,
  crystal: buildCrystal,
  osmosis: buildOsmosis,
  dna: buildDna,
  ecology: buildEcology,
  'chem-usage': buildChemUsage,
};

export function buildScene(sceneCfg = {}) {
  const type = sceneCfg.type || 'solid-geometry';
  const fn = BUILDERS[type] || buildSolidGeometry;
  return fn(sceneCfg.params || {});
}
