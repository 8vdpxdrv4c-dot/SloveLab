import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const placements = new WeakMap();
const settleDistance = 0.35;
const directions = Array.from({ length: 16 }, (_, i) => {
  const angle = i * Math.PI / 8;
  return [Math.cos(angle), Math.sin(angle)];
});

// A segment intersects the padded text box if the projections overlap on X,
// Y and the normal to the segment. This also works for point markers (a == b).
function crosses({ a, b, radius }, x, y, hw, hh) {
  hw += radius;
  hh += radius;
  if (Math.abs(a.x + b.x - 2*x) > 2*hw + Math.abs(b.x-a.x) ||
      Math.abs(a.y + b.y - 2*y) > 2*hh + Math.abs(b.y-a.y)) return false;
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs((x-a.x)*dy - (y-a.y)*dx) <= hw*Math.abs(dy) + hh*Math.abs(dx);
}

function choosePosition(item, previous, obstacles, placed, bounds, width, height) {
  const { anchor, hw, hh, sx, sy } = item;
  // Existing offsets suggest a direction, not a fixed distance in model units.
  let ux = sx - anchor.x, uy = sy - anchor.y;
  const length = Math.hypot(ux, uy) || 1;
  ux = ux / length + (anchor.x - bounds.cx) / bounds.span;
  uy = uy / length + (anchor.y - bounds.cy) / bounds.span;
  let best = Infinity;
  for (const extra of [0, 7, 15]) {
    for (const [dx, dy] of directions) {
      const reach = Math.abs(dx)*hw + Math.abs(dy)*hh + item.clearance + extra;
      const x = clamp(anchor.x + reach*dx, hw+4, width-hw-4);
      const y = clamp(anchor.y + reach*dy, hh+4, height-hh-4);
      let cost = extra*.16 - 2*(ux*dx + uy*dy);
      // A small advantage for the current position prevents nearly equal slots
      // from taking turns as the camera crosses their boundary.
      if (previous) {
        const movement = Math.hypot(x - anchor.x - previous.x, y - anchor.y - previous.y);
        cost += Math.min(5, movement * 0.15);
      }
      if (cost >= best) continue;
      for (const other of placed) {
        if (Math.abs(other.x-x) < other.hw+hw+3 && Math.abs(other.y-y) < other.hh+hh+3) cost += 100;
      }
      for (const segment of obstacles) {
        if (cost >= best) break;
        if (crosses(segment, x, y, hw, hh)) cost += segment.a === segment.b ? 36 : 10;
      }
      if (cost < best) {
        best = cost;
        item.x = x;
        item.y = y;
      }
    }
  }
}

function movePosition(item, previous, width, height, dt) {
  const { o, anchor, hw, hh, sx, sy } = item;
  const targetX = item.x - anchor.x;
  const targetY = item.y - anchor.y;
  if (previous) {
    const remaining = Math.hypot(targetX - previous.x, targetY - previous.y);
    if (remaining > settleDistance) {
      const t = Math.min(1 - Math.exp(-20 * dt), 210 * dt / remaining);
      // Dampen the offset only. The projected anchor itself follows the mesh immediately.
      item.x = clamp(anchor.x + THREE.MathUtils.lerp(previous.x, targetX, t), hw+4, width-hw-4);
      item.y = clamp(anchor.y + THREE.MathUtils.lerp(previous.y, targetY, t), hh+4, height-hh-4);
    }
  }
  const offset = previous || {};
  offset.x = item.x - anchor.x;
  offset.y = item.y - anchor.y;
  placements.set(o, offset);
  item.dx = item.x - sx;
  item.dy = item.y - sy;
  return Math.hypot(targetX - offset.x, targetY - offset.y) > settleDistance;
}

/** Measure only the solid. The desk, paper, earlier label sizes and off-screen
 * construction helpers must not contribute to its apparent size. */
export function fitSolidLabels(root, camera, width, height, visibleWidth, framePoints, items, deltaTime) {
  const focal = camera.projectionMatrix.elements[5] * height / 2;
  const viewport = visibleWidth || width;
  const bounds = new THREE.Box2();
  const obstacles = [];
  const point = new THREE.Vector3();
  function pixel(world) {
    point.copy(world).applyMatrix4(camera.matrixWorldInverse);
    if (point.z >= -camera.near) return null;
    const unit = focal / -point.z;
    point.applyMatrix4(camera.projectionMatrix);
    return { x: (1 + point.x)*width/2, y: (1 - point.y)*height/2, unit };
  }

  root.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.material.opacity <= .02) return;
    const shape = mesh.geometry, p = shape.parameters;
    const stick = mesh.name === 'matchstick';
    const line = shape.type === 'CylinderGeometry' && !mesh.material.isShaderMaterial;
    if (stick || line) {
      const a = pixel(point.set(0, -p.height/2, 0).applyMatrix4(mesh.matrixWorld));
      const b = pixel(point.set(0, p.height/2, 0).applyMatrix4(mesh.matrixWorld));
      if (!a || !b || (a.x === b.x && a.y === b.y)) return;
      if (stick) bounds.expandByPoint(a).expandByPoint(b);
      const radius = (stick ? p.width/2 : p.radiusTop) * mesh.matrixWorld.getMaxScaleOnAxis();
      obstacles.push({ a, b, radius: (a.unit+b.unit)*radius/2 + 1 });
    } else if (shape.type === 'SphereGeometry' && !mesh.material.wireframe) {
      const a = pixel(point.setFromMatrixPosition(mesh.matrixWorld));
      if (!a) return;
      const radius = p.radius * mesh.matrixWorld.getMaxScaleOnAxis() * a.unit;
      if (mesh.userData.matchJoint) bounds.expandByPoint(a);
      obstacles.push({ a, b: a, radius: radius + 1 });
    }
  });
  // The first four framing points belong to the paper, the rest to the model.
  if (bounds.isEmpty()) for (const corner of framePoints?.slice(4) || []) {
    const p = pixel(corner);
    if (p) bounds.expandByPoint(p);
  }
  if (bounds.isEmpty()) return;
  const { min, max } = bounds;
  const span = Math.max(max.x-min.x, max.y-min.y, 1);
  const frame = { cx: (min.x+max.x)/2, cy: (min.y+max.y)/2, span };
  const capHeight = Math.min(clamp(span * .055, 11, 23), Math.max(8, span * .085));
  const placed = [];
  const dt = clamp(deltaTime, 0, 1 / 30);
  let moving = false;
  for (const item of items) {
    const { o } = item;
    const { ink } = o.material.map.userData;
    if (!ink) continue;
    const parent = o.parent.matrixWorld;
    const anchor = point.copy(o.position);
    if (o.userData.labelOffset) anchor.sub(o.userData.labelOffset);
    item.anchor = pixel(anchor.applyMatrix4(parent));
    if (!item.anchor) continue;

    // Work in CSS pixels. Undo camera zoom and parent scales exactly once, then
    // apply the reveal fraction, independently of the preceding frame's size.
    const hint = clamp(o.userData.labelScale / .34, .84, 1);
    // Descenders and subscripts can extend well beyond the height of a capital.
    const px = Math.min(capHeight * hint / ink.cap, 24 / ink.h,
      Math.max(40, span*.28) / ink.w, viewport*.36 / ink.w);
    const scale = px * (o.userData.reveal ?? 1) / focal;
    const image = o.material.map.image;
    o.scale.x = image.width * scale / (point.setFromMatrixColumn(parent, 0).length() || 1);
    o.scale.y = image.height * scale / (point.setFromMatrixColumn(parent, 1).length() || 1);
    o.center.set(ink.x, ink.y);
    if (!scale) continue;
    item.hw = ink.w*px/2 + 1;
    item.hh = ink.h*px/2 + 1;
    item.clearance = 4;
    for (const { a, b, radius } of obstacles) {
      if (a === b && Math.hypot(a.x-item.anchor.x, a.y-item.anchor.y) < 1) {
        item.clearance = Math.max(item.clearance, radius + 2);
      }
    }
    const previous = placements.get(o);
    choosePosition(item, previous, obstacles, placed, frame, viewport, height);
    if (movePosition(item, previous, viewport, height, dt)) moving = true;
    placed.push(item);
  }
  return moving;
}
