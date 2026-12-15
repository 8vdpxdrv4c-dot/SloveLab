import * as THREE from 'three';
import { addDeskAndPaper } from './desk.js';
import { placeTag } from './labels.js';
import { glowLine } from './geometry-lines.js';

const pos = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = t => THREE.MathUtils.clamp(t, 0, 1);
const paint = (color, metalness = .08, roughness = .42) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

function put(parent, geometry, material, x, y, z) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function makeAppliance() {
  const pot = new THREE.Group();
  const jade = paint(0x096967), porcelain = paint(0xfff3d9);
  const steel = paint(0xe0e5e4, .48, .29);
  const graphite = paint(0x203c42);
  const shell = (bottom, top, y, h, material) =>
    put(pot, new THREE.CylinderGeometry(top, bottom, h, 48), material, 0, y + h / 2, 0);
  shell(.338, .38, 0, .078, graphite);
  shell(.38, .394, .078, .19, jade);
  shell(.394, .431, .268, .83, porcelain);
  shell(.431, .444, 1.098, .055, steel);
  shell(.452, .434, 1.153, .107, jade);
  shell(.413, .36, 1.26, .045, porcelain);
  const handle = new THREE.CatmullRomCurve3([
    pos(-.377, 1.01, 0), pos(-.639, .976, 0), pos(-.66, .7, 0),
    pos(-.608, .425, 0), pos(-.361, .38, 0),
  ]);
  put(pot, new THREE.TubeGeometry(handle, 40, .062, 12, false), jade, 0, 0, 0);
  const grip = new THREE.CatmullRomCurve3([
    pos(-.19, 1.303, 0), pos(-.147, 1.421, 0), pos(.147, 1.421, 0), pos(.19, 1.303, 0),
  ]);
  put(pot, new THREE.TubeGeometry(grip, 28, .044, 10, false), graphite, 0, 0, 0);
  const dial = put(pot, new THREE.CylinderGeometry(.117, .117, .052, 32), jade, 0, .786, .424);
  dial.rotation.x = Math.PI / 2;
  put(pot, new THREE.TorusGeometry(.084, .012, 8, 32), steel, 0, .786, .453);
  put(pot, new THREE.SphereGeometry(.026, 16, 10), paint(0xffb641), 0, .786, .458);
  return pot;
}

// Illustrative parts: toothed rings and hexagonal collars, lying flat on the paper.
function partShape(gear) {
  const outline = new THREE.Shape();
  const count = gear ? 40 : 6;
  for (let j = 0; j < count; j++) {
    const angle = 2 * Math.PI * j / count;
    const radius = gear ? ([.162, .219, .219, .162][j % 4]) : .168;
    const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
    if (j === 0) outline.moveTo(x, z);
    else outline.lineTo(x, z);
  }
  outline.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, gear ? .074 : .065, 0, 2 * Math.PI, true);
  outline.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: gear ? .083 : .115, bevelSegments: 2, bevelThickness: .009,
    bevelSize: .008, curveSegments: 20,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

export function buildPartsSchedule({ perMachine, perDay, days }) {
  const root = new THREE.Group();
  root.name = 'parts-schedule';
  const { paper } = addDeskAndPaper(root, { paperW: 8.1, paperH: 5.7 });
  const model = new THREE.Group();
  model.position.y = paper.position.y + .014;
  root.add(model);
  const machine = makeAppliance();
  machine.position.set(-1.015, 0, -.681);
  model.add(machine);

  const tag = (parent, text, x, y, z, scale) =>
    placeTag(parent, text, pos(x, y, z), { plane: 'xz', scale, size: 140 });
  function register(name, group, ms, draw) {
    group.name = name;
    group.visible = false;
    group.userData.drawMs = ms;
    if (draw) group.userData.setDrawProgress = draw;
    model.add(group);
  }
  function caption(name, text, x, y, z, scale = .47) {
    const group = new THREE.Group();
    const label = tag(group, text, x, y, z, scale);
    register(name, group, 470, t => label.scale.setScalar(t));
  }

  const rate = perDay.map((value, i) => value / perMachine[i]);
  const daysA = days * rate[1] / (rate[0] + rate[1]);
  const allocation = [daysA, days - daysA];
  const total = daysA * rate[0];
  const start = -1.28, length = 2.85, end = start + length;
  const tracks = [.49, 1.205];
  const ink = [paint(0x007e97, .21), paint(0xe8881c, .2)];
  const track = paint(0xe8dabe, .03, .85);

  for (const [i, key] of ['A', 'B'].entries()) {
    const z = i ? -.345 : -1.092;
    const shape = partShape(i === 0);
    const pitch = i ? .396 : .6;
    const pieces = new THREE.Group();
    const items = Array.from({ length: perMachine[i] }, (_, j) => {
      const x = .744 + (j - (perMachine[i] - 1) / 2) * pitch;
      return put(pieces, shape, ink[i], x, .011, z);
    });
    tag(model, key, -.346, .014, z, .54);
    register('kit' + key, pieces, 400 + 262 * items.length, t => {
      items.forEach((piece, j) => piece.scale.setScalar(clamp(t * items.length - j)));
    });

    // Both lanes use the same scale: a day's width is proportional to the
    // number of complete sets of this part, irrespective of the raw part count.
    const lane = tracks[i];
    const pitchDay = length * rate[i] / total;
    put(model, new THREE.BoxGeometry(length + .05, .032, .48), track,
      (start + end) / 2, .016, lane);
    tag(model, key, -1.56, .014, lane, .54);
    const dailyBlock = new THREE.BoxGeometry(pitchDay - .013, .098, .405);
    function batches(name, begin, count, ms) {
      const group = new THREE.Group();
      const blocks = Array.from({ length: count }, () =>
        put(group, dailyBlock, ink[i], start, .089, lane));
      register(name, group, ms, t => {
        blocks.forEach((bar, j) => {
          const k = clamp(t * count - j);
          bar.scale.set(k, k ? 1 : 0, k ? 1 : 0);
          bar.position.x = start + (begin + j) * pitchDay + .0065 + k * (pitchDay - .013) / 2;
        });
      });
    }
    batches('one' + key, 0, 1, 730);
    batches('rest' + key, 1, allocation[i] - 1, i ? 2140 : 1400);
    caption('rate' + key, '1 天可供 ' + rate[i] + ' 台', .405, .055, lane, .426);
    const expression = i ? rate[i] + ' × (' + days + ' − x)' : rate[i] + ' × x';
    caption('expression' + key, expression + ' 台', .41, .055, lane, .415);
    caption('days' + key, allocation[i] + ' 天', .12, .158, lane);
    caption('total' + key, allocation[i] + ' 天 · ' + total + ' 台', .12, .158, lane, .44);
  }
  const finish = glowLine([pos(end + .064, .046, .215), pos(end + .064, .046, 1.485)],
    { radius: .018, color: 0x147458, progressive: true });
  register('sameTotal', finish, 850);
  model.userData.threePos = {
    kit: pos(.72, .13, -.725),
    daily: pos(start + .08, .146, tracks[1]),
    equation: pos(.15, .057, .834),
    days: pos(.89, .148, tracks[1]),
    equality: pos(end + .064, .048, .847),
  };
  root.userData.api = {
    setVisible(name, visible) {
      const object = model.getObjectByName(name);
      if (object) object.visible = !!visible;
    },
  };
  return root;
}
