import * as THREE from 'three';
import { addMatchstickFrame } from './geometry-lines.js';
import { placeLabel } from './labels.js';

export function addFoldingFlap(root, figure, { hinge, from, to, color = 0xd78d37 }, style) {
  const points = figure.userData.threePos;
  const [origin, end] = hinge.map((name) => points[name]);
  const along = end.clone().sub(origin);
  const axis = along.clone().normalize();
  const start = points[from].clone().sub(origin);
  const finish = points[to].clone().sub(origin);
  const before = start.clone().addScaledVector(axis, -start.dot(axis));
  const after = finish.clone().addScaledVector(axis, -finish.dot(axis));
  const angle = Math.atan2(axis.dot(before.clone().cross(after)), before.dot(after));
  if (start.clone().applyAxisAngle(axis, angle).distanceTo(finish) > 1e-6) {
    throw new Error(`折痕两侧的顶点 ${from}、${to} 不能由同一次转动重合`);
  }

  const flap = new THREE.Group();
  flap.name = 'folding-flap';
  flap.position.copy(origin);
  flap.userData.connectorPoint = along.clone().add(start).divideScalar(3);
  const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), along, start]);
  const material = new THREE.MeshBasicMaterial({
    color, opacity: 0.23, transparent: true, side: THREE.DoubleSide, depthWrite: false,
  });
  flap.add(new THREE.Mesh(geometry, material));

  addMatchstickFrame(flap, { start, origin: new THREE.Vector3(), end: along },
    [['start', 'origin'], ['start', 'end']], { style, jointNames: ['start'] });
  figure.add(flap);

  const labelOffset = new THREE.Vector3(-0.16, 0.18, 0);
  const opts = { scale: 0.34, size: 120, offset: labelOffset };
  const flatLabel = placeLabel(figure, from, points[from], opts);
  const raisedLabel = placeLabel(figure, to, points[to], opts);
  let progress = 0;
  let movement;

  function setProgress(value) {
    progress = THREE.MathUtils.clamp(value, 0, 1);
    flap.quaternion.setFromAxisAngle(axis, progress * angle);
    flatLabel.position.copy(points[from]).add(labelOffset);
    raisedLabel.position.copy(start).applyQuaternion(flap.quaternion).add(origin).add(labelOffset);
    flatLabel.userData.labelShift?.set(0, 0, 0);
    raisedLabel.userData.labelShift?.set(0, 0, 0);
    flatLabel.material.opacity = Number(progress === 0);
    raisedLabel.material.opacity = Number(progress > 0);
  }

  root.userData.api.setFrame = ({ fold = 0 }) => {
    movement = undefined;
    setProgress(fold);
  };
  root.userData.api.tween = ({ fold }, duration) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      movement = undefined;
      setProgress(fold);
      return;
    }
    movement = { start: progress, end: fold, duration, elapsed: 0 };
  };
  root.userData.drawing = () => !!movement;
  root.userData.animate = (dt) => {
    if (!movement) return;
    movement.elapsed += Math.min(dt, 0.1) * 1000;
    const t = Math.min(1, movement.elapsed / movement.duration);
    const ease = t * t * (3 - 2 * t);
    setProgress(THREE.MathUtils.lerp(movement.start, movement.end, ease));
    if (t === 1) movement = undefined;
  };
  setProgress(0);
}
