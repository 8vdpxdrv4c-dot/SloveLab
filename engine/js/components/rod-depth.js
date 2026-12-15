import * as THREE from 'three';
import { addDeskAndPaper } from './desk.js';
import { glowLine } from './geometry-lines.js';
import { placeLabel } from './labels.js';

const v = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const limit = (t) => THREE.MathUtils.clamp(t, 0, 1);
const solid = (color, metalness = 0, roughness = .58) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

function mesh(parent, geometry, material, x, y, z = 0) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

// Removing the near wall exposes both feet on the same level wooden floor.
function makeTub(parent, height, radius, cut) {
  const wood = [0xbd7941, 0xcb8c50, 0xd1985b, 0xb37442, 0xdba263];
  const count = 16, arc = Math.PI + 2 * cut, start = Math.PI / 2 - cut;
  const angle = arc / count;
  const plankWidth = 2 * radius * Math.tan(angle / 2);
  const oak = solid(0xb87a42);
  mesh(parent, new THREE.CylinderGeometry(radius + .055, radius + .04, .12, 72), oak, 0, -.06);
  const plank = new THREE.BoxGeometry(plankWidth - .006, height, .085);
  for (let i = 0; i < count; i++) {
    const a = start + (i + .5) * angle;
    const stave = mesh(parent, plank, solid(wood[(i * 3) % wood.length]),
      radius * Math.sin(a), height / 2, radius * Math.cos(a));
    stave.rotation.y = a;
    stave.receiveShadow = true;
  }
  const band = solid(0x525151, .46, .39);
  const trim = solid(0xe1ac68, .14);
  for (const h of [.1, height - .16]) {
    const hoop = new THREE.CylinderGeometry(radius + .058, radius + .058, .11, 64, 1, true, start, arc);
    mesh(parent, hoop, band, 0, h);
    for (const a of [start, start + arc]) {
      const end = mesh(parent, new THREE.BoxGeometry(.022, .11, .108), band,
        radius * Math.sin(a), h, radius * Math.cos(a));
      end.rotation.y = a;
    }
  }
  const rim = new THREE.TorusGeometry(radius, .048, 10, 72, arc);
  rim.rotateZ(-cut);
  rim.rotateX(-Math.PI / 2);
  mesh(parent, rim, trim, 0, height);
}

/** Two upright rods in a cutaway wooden tub. One scene unit of counting is
 * shared by the two rods, including the portions above the waterline. */
export function buildRodDepth({ submerged = 6, exposed = [3, 2], totalCm = 51, depthLabel } = {}) {
  const root = new THREE.Group();
  root.name = 'rod-depth';
  addDeskAndPaper(root, { paperW: 6.2, paperH: 4.3 });
  const model = new THREE.Group();
  model.position.y = .135;
  root.add(model);
  const unit = .35, depth = submerged * unit, radius = 1.18, cut = .20;
  const xs = [-.52, .52], r = .119, front = .154;
  const heights = exposed.map(n => (submerged + n) * unit);
  const depthCm = totalCm * submerged / (2 * submerged + exposed[0] + exposed[1]);
  makeTub(model, depth + .135, radius, cut);
  const steel = solid(0x87949c, .58, .28);
  const cap = solid(0xd7e1e6, .36, .32);
  for (const [i, x] of xs.entries()) {
    const h = heights[i];
    // The wood owns the contact plane. Close only the exposed end of each rod.
    mesh(model, new THREE.CylinderGeometry(r, r, h, 36, 1, true), steel, x, h / 2);
    mesh(model, new THREE.CircleGeometry(r, 36).rotateX(-Math.PI / 2), cap, x, h);
  }

  function register(name, object, ms, draw) {
    object.name = name;
    object.visible = false;
    object.userData.drawMs = ms;
    if (draw) object.userData.setDrawProgress = draw;
    model.add(object);
  }
  function stroke(name, path, color, ms, width = .014) {
    register(name, glowLine(path, { color, radius: width, progressive: true }), ms);
  }
  function caption(name, text, point, scale = .205) {
    const group = new THREE.Group();
    const label = placeLabel(group, text, point, { scale, size: 128 });
    const full = label.scale.clone();
    register(name, group, 390, t => label.scale.copy(full).multiplyScalar(t));
  }

  // Draw only the two exposed faces. A closed extrusion adds a second floor.
  const water = new THREE.Group();
  const poolR = radius - .048, cutX = poolR * Math.cos(cut), cutZ = poolR * Math.sin(cut);
  const pool = new THREE.Shape();
  pool.absarc(0, 0, poolR, -cut, Math.PI + cut, false);
  pool.closePath();
  for (const x of xs) {
    const hole = new THREE.Path();
    hole.absarc(x, 0, r, 0, Math.PI * 2, true);
    pool.holes.push(hole);
  }
  const liquid = (opacity) => new THREE.MeshBasicMaterial({
    color: 0x19b6df, transparent: true, opacity, depthWrite: false,
  });
  const surface = mesh(water, new THREE.ShapeGeometry(pool, 40).rotateX(-Math.PI / 2),
    liquid(.48), 0, depth);
  // Tint the lower part of the cut directly, without a blue layer on the wood.
  const face = new THREE.PlaneGeometry(2 * cutX, depth);
  face.setAttribute('color', new THREE.Float32BufferAttribute([
    1, 1, 1, .30,  1, 1, 1, .30,
    1, 1, 1, .53,  1, 1, 1, .53,
  ], 4));
  const section = mesh(water, face, liquid(1), 0, depth / 2, cutZ);
  section.material.vertexColors = true;
  surface.userData.noShadow = section.userData.noShadow = true;
  register('water', water, 2060, t => {
    water.scale.y = t;
    // During fill and rewind, never draw the surface flat against the wood.
    surface.geometry.setDrawRange(0, depth * t > .006 ? Infinity : 0);
  });
  stroke('level', [v(-cutX, depth, cutZ), v(cutX, depth, cutZ)], 0x058da7, 940, .017);

  const wet = solid(0x007fb2, .18, .33);
  const dry = solid(0xff852c, .16, .36);
  const divider = new THREE.MeshBasicMaterial({ color: 0xfff6dd });
  // Keep the radius fixed while revealing a mark so it never sweeps through the rod.
  function growSleeve(part, k) {
    part.scale.set(k ? 1 : 0, k, k ? 1 : 0);
  }
  // First show thirds on one rod and quarters on the other. Subsequently
  // subdivide those long sections with additional, equally spaced rings.
  for (const [i, x] of xs.entries()) {
    const key = i === 0 ? 'left' : 'right';
    const n = exposed[i], count = submerged + n, parts = count / n;
    const sections = new THREE.Group(), blocks = [];
    for (let j = 0; j < parts; j++) {
      const h = n * unit - .018;
      const part = mesh(sections, new THREE.CylinderGeometry(r + .008, r + .008, h, 36),
        j === parts - 1 ? dry : wet, x, 0);
      const notch = j>0 ? mesh(sections, new THREE.CylinderGeometry(r+.019,r+.019,.038,36),
        divider, x, j*n*unit) : null;
      blocks.push({ part, notch, base: j * n * unit + .009, h });
    }
    register(key + 'Parts', sections, 1520, t => {
      blocks.forEach(({ part, notch, base, h }, j) => {
        const k = limit(t * parts - j);
        if (notch) growSleeve(notch, limit(5*k));
        growSleeve(part, k);
        part.position.y = base + k * h / 2;
      });
    });
    caption(key + 'Fraction', '1/' + parts, v(x * 1.68, depth + n * unit * .54, front));
    caption(key + 'Above', n + '份', v(x * 1.68, depth + n * unit * .54, front));
    caption(key + 'Count', count + '份', v(x, heights[i] + .33, .02), .225);
    for (const [suffix, first, last] of [['Wet', 1, submerged], ['Dry', submerged + 1, count]]) {
      const marks = new THREE.Group(), rings = [];
      for (let k = first; k < last; k++) {
        if (k % n === 0) continue;
        const ring = mesh(marks, new THREE.CylinderGeometry(r + .016, r + .016, .026, 36),
          divider, x, k * unit);
        rings.push(ring);
      }
      register(key + suffix, marks, suffix === 'Wet' ? 1480 : 720, t => {
        rings.forEach((ring, j) => growSleeve(ring, limit(t * rings.length - j)));
      });
    }
  }
  stroke('depthMark', [v(-.09, .018, front), v(-.19, .018, front), v(-.19, depth, front),
    v(-.09, depth, front)], 0x064b70, 1050);
  if (depthLabel) {
    const brace = model.getObjectByName('depthMark');
    const label = placeLabel(brace,depthLabel,v(.035,depth/2,front),{scale:.208,size:128});
    const full = label.scale.clone(), trace = brace.userData.setDrawProgress;
    brace.userData.setDrawProgress = t => {
      trace(t);
      label.scale.copy(full).multiplyScalar(limit(t*3-2));
    };
  }
  caption('commonCount', submerged + '份', v(.09, depth / 2, front), .195);
  caption('result', '水深 ' + depthCm + ' 厘米', v(0, .11, .83), .235);
  model.userData.threePos = {
    surface: v(0, depth, cutZ),
    leftSurface: v(xs[0], depth, front),
    rightSurface: v(xs[1], depth, front),
    depth: v(-.19, depth * .63, front),
    measure: v(-.19, .06, front),
  };
  root.userData.api = {
    setVisible(name, visible) {
      const object = model.getObjectByName(name);
      if (object) object.visible = !!visible;
    },
  };
  return root;
}
