import * as THREE from 'three';
import { placeLabel } from './labels.js';

export function makeArrow(from, to, color = 0xff6644, opts = {}) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  if (len < 1e-6) return new THREE.Group();
  const g = new THREE.Group();
  const headLen = opts.headLen ?? Math.min(0.28, len * 0.22);
  const shaftLen = Math.max(0.01, len - headLen);
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(opts.radius ?? 0.035, opts.radius ?? 0.035, shaftLen, 10),
    new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.35, emissive: color, emissiveIntensity: 0.18 })
  );
  shaft.position.y = shaftLen / 2;
  const head = new THREE.Mesh(
    new THREE.ConeGeometry(opts.headRadius ?? 0.09, headLen, 12),
    new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.3, emissive: color, emissiveIntensity: 0.22 })
  );
  head.position.y = shaftLen + headLen / 2;
  g.add(shaft, head);
  g.position.copy(from);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  if (opts.label) {
    const mid = from.clone().lerp(to, 0.62).add(opts.labelOffset || new THREE.Vector3(0.12, 0.08, 0));
    placeLabel(g.parent || g, opts.label, mid, {
      scale: opts.labelScale || 0.2,
      color: opts.labelColor || '#fff',
      style: 'force',
    });
  }
  return g;
}

export function makeLabeledArrow(from, to, label, color, opts = {}) {
  const g = new THREE.Group();
  const arrow = makeArrow(from, to, color, opts);
  g.add(arrow);
  const tip = to.clone().add(opts.labelOffset || new THREE.Vector3(0.1, 0.12, 0));
  placeLabel(g, label, tip, {
    scale: opts.labelScale || 0.2,
    color: opts.labelColor || '#ffffff',
    style: 'force',
  });
  return g;
}

export function makeDoubleArrow(a, b, colorA, colorB) {
  const g = new THREE.Group();
  g.add(makeArrow(a, b, colorA));
  g.add(makeArrow(b, a, colorB));
  return g;
}

/** Angle arc between two directions on a plane (for incline θ) */
export function makeAngleArc(origin, dirA, dirB, radius = 0.55, color = 0xff6644, label = 'θ') {
  const g = new THREE.Group();
  const a = dirA.clone().normalize();
  const b = dirB.clone().normalize();
  const ang = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
  const axis = new THREE.Vector3().crossVectors(a, b).normalize();
  if (axis.lengthSq() < 1e-6) axis.set(0, 0, 1);
  const pts = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * ang;
    const q = new THREE.Quaternion().setFromAxisAngle(axis, t);
    pts.push(origin.clone().add(a.clone().applyQuaternion(q).multiplyScalar(radius)));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color })));
  const mid = origin.clone().add(
    a.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, ang / 2)).multiplyScalar(radius * 1.25)
  );
  if (label) placeLabel(g, label, mid, { scale: 0.2, color: '#ffccaa', style: 'elegant' });
  return g;
}
