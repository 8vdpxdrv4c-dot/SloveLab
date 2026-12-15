import * as THREE from 'three';
import { addDeskAndPaper } from './desk.js';
import { placeTag } from './labels.js';

// One metre has the same length on both legs. The motorcycle heads left, then up-left.
const W = 1000, H = 970, unit = .004;
const ink = '#183b48', motor = '#047c9c', cycle = '#cb4b22', gold = '#ffba23', cream = '#fff4d9';
const clamp = t => Math.max(0, Math.min(1, t));
const lerp = (a, b, u) => a + (b - a) * u;
const point = (x, y) => new THREE.Vector3((x - W / 2) * unit, .012, (y - H / 2) * unit);

function line(ctx, path, stroke, width, dash = []) {
  ctx.beginPath();
  for (const [x, y] of path) ctx.lineTo(x, y);
  ctx.setLineDash(dash);
  ctx.lineWidth = width;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.setLineDash([]);
}
function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}
function loop(ctx, x, y, r, color, width, progress = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, -.5 * Math.PI, (2 * progress - .5) * Math.PI);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function rider(ctx, at, powered, turn) {
  const [x, y] = at;
  const color = powered ? motor : cycle;
  const x0 = x + (powered ? 101 * turn : -105);
  const y0 = powered ? Math.max(83, y - 110 + 64 * turn) : y + 63;
  // Leader lines locate both vehicles exactly, even when the two positions coincide.
  line(ctx, [at, [x0, y0]], cream, 12);
  line(ctx, [at, [x0, y0]], color, 6);
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(turn * .33);
  ctx.scale(.91, .91);
  for (const dx of [-51, 51]) {
    dot(ctx, dx, 29, 27, cream);
    loop(ctx, dx, 29, 24, ink, powered ? 12 : 6);
    if (powered) dot(ctx, dx, 29, 12, '#9ebac0');
    else {
      for (let j = 0; j < 4; j++) {
        const a = j * Math.PI / 4, u = Math.cos(a) * 22, v = Math.sin(a) * 22;
        line(ctx, [[dx-u, 29-v], [dx+u, 29+v]], '#a19e85', 2);
      }
    }
    dot(ctx, dx, 29, 5, ink);
  }
  line(ctx, [[-51,29],[-35,-21],[-24,-22]], ink, 7);
  line(ctx, [[-35,-6],[1,29],[51,29],[20,-6],[-35,-6]], color, powered ? 14 : 7);
  line(ctx, [[1,29],[20,-12]], color, 7);
  if (powered) {
    line(ctx, [[-29,5],[-9,15],[17,14],[36,-4],[59,-9]], ink, 21);
    line(ctx, [[-21,-1],[-7,-6],[17,-4],[51,-10]], color, 22);
    line(ctx, [[31,-12],[57,-15]], ink, 11);
    dot(ctx, -42, -10, 9, gold);
    line(ctx, [[-9,28],[22,28],[58,13]], '#526774', 9);
    line(ctx, [[-15,-7],[-4,-10]], cream, 4);
  } else {
    line(ctx, [[11,-12],[29,-12]], ink, 7);
    dot(ctx, 1, 29, 9, ink);
  }
  line(ctx, [[19,-14],[-4,1],[8,27],[0,28]], ink, 11);
  line(ctx, [[17,-19],[6,-36],[-5,-40]], color, 22);
  line(ctx, [[-3,-37],[-20,-24],[-35,-24]], ink, 9);
  dot(ctx, -11, -56, 15, ink);
  dot(ctx, -16, -54, 9, '#f6be80');
  line(ctx, [[-26,-60],[-12,-66],[1,-59]], color, 12);
  line(ctx, [[-23,-64],[-13,-67]], cream, 3);
  ctx.restore();
}

export function buildRoadPursuit({ ab, bc, motorcycle, bicycle, gap, positionBars = false }) {
  const root = new THREE.Group();
  root.name = 'road-pursuit';
  root.userData.paperView = true;
  const { paper } = addDeskAndPaper(root, { paperW: 8.5, paperH: 6.2, paper: { h: 960 } });
  const diagram = new THREE.Group();
  diagram.position.y = paper.position.y + .014;
  root.add(diagram);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.lineCap = ctx.lineJoin = 'round';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(W * unit, H * unit),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: .035, depthWrite: false }));
  sheet.rotation.x = -Math.PI / 2;
  sheet.userData.ownsMap = true;
  diagram.add(sheet);

  const difference = motorcycle - bicycle, meet = ab / difference, dt = gap / difference;
  const before = meet - dt, after = meet + dt;
  const metres = 375 / ab;
  const A = [882, 478], B = [507, 478];
  function onRoad(s) {
    const d = (s - ab) * metres;
    return d <= 0 ? [B[0] - d, B[1]] : [B[0] - .6*d, B[1] - .8*d];
  }
  const C = onRoad(ab + bc);
  const flat = s => 920 - 840 * s / (ab + bc);
  const tag = (text, x, y, size = 60) => placeTag(diagram, text, point(x, y),
    { plane: 'xz', scale: size * unit / (.62 * 1.2), size: 128 });
  const show = (label, k) => label.scale.setScalar(clamp(k));
  tag('A', 920, 562, 75);
  tag('B', 521, 561, 75);
  tag('C', 103, 78, 78);
  tag(ab + ' 米', 719, 564, 55);
  tag(bc + ' 米', 129, 491, 55);
  tag('摩托车 ' + motorcycle + ' 米/分', 766, 88, 51);
  tag('自行车 ' + bicycle + ' 米/分', 766, 202, 51);

  // Reuse digit textures. All changing values remain world-space paper tags.
  const glyphs = new THREE.Group();
  const digits = Array.from('0123456789.', ch => placeTag(glyphs, ch, point(0, 0),
    { plane: 'xz', size: 128 }));
  const maps = digits.map(d => d.material.map);
  digits.forEach(d => { d.geometry.dispose(); d.material.dispose(); });
  function readout(cx) {
    const slots = Array.from({ length: 4 }, () => tag('0', cx, 683, 77));
    return (value, reveal = 1) => {
      const chars = String(value);
      const pitch = ch => ch === '.' ? 24 : 42;
      let x = cx - [...chars].reduce((n, ch) => n + pitch(ch), 0) / 2;
      slots.forEach((slot, i) => {
        const ch = chars[i];
        show(slot, ch ? reveal : 0);
        if (!ch) return;
        slot.position.x = point(x + pitch(ch) / 2, 0).x;
        slot.material.map = maps[ch === '.' ? 10 : Number(ch)];
        x += pitch(ch);
      });
    };
  }
  const writeTime = readout(193), writeGap = readout(727);
  tag('分钟', 365, 682, 61);
  tag('相距', 560, 682, 61);
  tag('米', 869, 682, 61);
  const roads = [['A',920],['B',flat(ab)],['C',80]].map(([name,x]) => tag(name, x, 913, 64));
  const middle = tag(meet + ' 分', 500, 917, 59);
  const wings = [-1, 1].map(sign => ({
    time: tag((meet + sign * dt) + ' 分', 500 + sign * 337, 917, 56),
    delta: tag(dt + ' 分', 500 + sign * 168, 779, 48),
  }));

  diagram.userData.threePos = {
    lead: point(718, 477),
    meeting: point(...onRoad(motorcycle * meet)),
    earlier: point(163, 838), later: point(837, 838),
    difference: point(795, 725),
  };

  // The equation version measures both positions from A, right to left as on the map.
  // The hatched AB segment is the initial lead, not part of the cyclist's own ride.
  const bars = positionBars && {
    x: tag('x', 193, 683, 82),
    origin: tag('A', 963, 850, 62),
    finish: tag('C', 38, 850, 62),
    motor: tag(motorcycle + 'x', 500, 795, 57),
    start: tag(String(ab), (flat(0) + flat(ab)) / 2, 906, 56),
    cycle: tag(bicycle + 'x', 360, 906, 56),
    plus: tag('+', flat(ab), 906, 54),
  };
  if (bars) {
    diagram.userData.threePos.initialLead = point((flat(0) + flat(ab)) / 2, 945);
    diagram.userData.threePos.barEnds = point(flat(motorcycle * meet), 850);
  }

  function drawPositions({ t, trace, terms, bridge, unknown }) {
    const a = flat(0), b = flat(ab), c = flat(ab + bc);
    const m = flat(motorcycle * t), v = flat(ab + bicycle * t);
    const top = 795, bottom = 906;
    show(bars.x, unknown);
    show(bars.origin, trace * 5);
    show(bars.finish, (trace - .8) * 5);
    show(bars.start, (trace - .45) * 2);
    show(bars.motor, terms);
    show(bars.cycle, terms - 1);
    show(bars.plus, terms - 1);
    bars.motor.position.x = point((a + m) / 2, top).x;
    bars.cycle.position.x = point((b + v) / 2, bottom).x;
    diagram.userData.threePos.barEnds.copy(point((m + v) / 2, 850));
    if (!trace) return;

    function strip(x0, x1, y, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x0, y - 38, x1 - x0, 76);
    }
    for (const y of [top, bottom]) strip(a, lerp(a, c, trace), y, '#79553424');
    const base = lerp(a, b, trace);
    strip(a, base, bottom, '#d48b4e');
    ctx.save();
    ctx.beginPath();
    ctx.rect(base, bottom - 38, a - base, 76);
    ctx.clip();
    for (let x = base - 75; x < a; x += 24) {
      line(ctx, [[x,bottom+38],[x+56,bottom-38]], '#fff4da60', 6);
    }
    ctx.restore();
    strip(a, m, top, motor);
    strip(b, v, bottom, cycle);
    line(ctx, [[a,top-38],[a,top-38+187*trace]], ink, 5);
    if (t <= 0) return;
    // Complete only the shorter bar. Both coloured endpoints stay at their actual positions.
    const near = Math.max(m, v), far = Math.min(m, v);
    if (bridge) strip(near, lerp(near, far, bridge), m > v ? top : bottom, gold);
    for (const [x, y, color] of [[m,top,motor],[v,bottom,cycle]]) {
      line(ctx, [[x,y-38],[x,y+38]], ink, 4);
      line(ctx, [[x,y],[x,850]], color, 5, [6,8]);
      dot(ctx, x, y, 12, cream);
      dot(ctx, x, y, 8, color);
    }
    if (far < near) line(ctx, [[near,850],[far,850]], gold, 8);
  }

  function drawMap(t, mark, remaining) {
    const s1 = motorcycle * t, s2 = ab + bicycle * t;
    const p1 = onRoad(s1), p2 = onRoad(s2);
    // Narrow parallel verges and dashed centre line are printed as a single flat layer.
    const route = [A, B, C];
    line(ctx, route, '#bb9b71', 56);
    line(ctx, route, '#fff2d2', 49);
    line(ctx, route, '#405665', 39);
    line(ctx, route, cream, 4, [17, 14]);
    for (const [x,y,angle] of [[731,478,0],[409,347,.9273]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      line(ctx, [[12,-10],[-4,0],[12,10]], cream, 6);
      ctx.restore();
    }
    for (const [y,color] of [[88, motor],[202, cycle]]) {
      line(ctx, [[578,y],[954,y]], color, 85);
      line(ctx, [[579,y-36],[936,y-36]], '#fffbdf55', 4);
    }
    for (const [x,y] of route) {
      dot(ctx, x, y, 20, ink);
      dot(ctx, x, y, 13, cream);
    }
    if (mark && Math.abs(s1 - s2) > .01) {
      const end = lerp(s1, s2, mark);
      const trace = [p1];
      if (s1 < ab && end > ab) trace.push(B);
      trace.push(onRoad(end));
      line(ctx, trace, '#9b5416', 19);
      line(ctx, trace, gold, 12);
    }
    if (remaining > 0) {
      line(ctx, [p1, onRoad(lerp(s1, ab + bc, remaining))], '#7ce6d0', 13);
    }
    rider(ctx, p1, true, clamp((s1 / ab - .55) / .45));
    rider(ctx, p2, false, 1);
    for (const [[x,y], color] of [[p1,motor],[p2,cycle]]) {
      dot(ctx, x, y, 19, cream);
      dot(ctx, x, y, 13, color);
    }
    const close = clamp(1 - Math.abs(s1 - s2) / 100);
    if (close > 0) {
      loop(ctx, ...p1, 24, motor, 9, close);
      loop(ctx, ...p1, 39, gold, 6, close);
    }
  }

  function straightRoad(t, trace) {
    const y = 836;
    const tip = lerp(920, 80, trace);
    if (trace > 0) line(ctx, [[920,y],[tip,y]], '#687473', 10);
    for (const [i,x] of [920,flat(ab),80].entries()) {
      const amount = clamp((x - tip + 40) / 40) * clamp(trace * 10);
      show(roads[i], amount);
      if (amount) line(ctx, [[x,y - 18 * amount],[x,y + 18 * amount]], ink, 7);
    }
    const m = flat(motorcycle*t), b = flat(ab + bicycle*t);
    if (trace > 0) {
      line(ctx, [[m,y],[Math.max(tip,b),y]], gold, 15);
      for (const [x,color,offset] of [[m,motor,-18],[b,cycle,18]]) {
        const k = clamp((x - tip + 44) / 44) * clamp(trace * 10);
        dot(ctx, x, y + offset, 22 * k, cream);
        dot(ctx, x, y + offset, 17 * k, color);
      }
    }
  }

  function timeAxis(t, left, right, check, pivot) {
    const y = 837;
    show(middle, pivot);
    for (const [i,k] of [left,right].entries()) {
      const sign = i ? 1 : -1, x = 500 + sign * 337 * k;
      const color = i ? motor : cycle;
      show(wings[i].delta, (k - .4) * 3);
      show(wings[i].time, (k - .74) * 4);
      if (!k) continue;
      line(ctx, [[500,y],[x,y]], color, 10);
      line(ctx, [[x - 22 * sign * k,y-14*k],[x,y],[x - 22 * sign * k,y+14*k]], color, 8);
      if (check) {
        const x0 = 500 + sign * 337;
        line(ctx, [[x0-110,954],[x0-110+220*check,954]], color, 8);
      }
    }
    dot(ctx, 500, y, 15 * pivot, ink);
    const x = 500 + (t - meet) * 337 / dt;
    dot(ctx, x, y, 26 * pivot, cream);
    dot(ctx, x, y, 20 * pivot, ink);
    dot(ctx, x, y, 12 * pivot, gold);
  }

  // Each step restores a complete starting state. Narrated cues move the same two
  // riders, the gap, and the ruler together; a new step cancels any unfinished leg.
  const start = { t: 0, trace: 0, rest: 0, axis: 0, left: 0, right: 0, check: 0,
    terms: 0, bridge: 0, unknown: 0 };
  const axis = { ...start, t: meet, trace: 1, axis: 1, pivot: 1 };
  const starts = {
    atBend: { ...start, t: ab / motorcycle, trace: 1, terms: 2 },
    fromTie: { ...start, t: meet, trace: 1, terms: 2, unknown: 1 },
    fromEarlier: { ...start, t: before, trace: 1, terms: 2, unknown: 1 },
    checkTimes: { ...start, t: after, trace: 1, terms: 2 },
    departure: start,
    firstMinute: { ...start, t: 1, trace: 1 },
    atMeeting: { ...axis, pivot: 0 },
    beforeMeeting: { ...axis, t: before, left: 1 },
    afterMeeting: { ...axis, t: after, left: 1, right: 1 },
  };
  const moves = {
    motorTerm: [{ terms: 1 }, 500],
    bicycleTerm: [{ terms: 2 }, 500],
    completeBar: [{ bridge: 1 }, 740],
    revealTime: [{ unknown: 0 }, 440],
    reviewEarlier: [{ t: before, rest: 0 }, 1650],
    reviewLater: [{ t: after }, 1650],
    unfold: [{ trace: 1 }, 1250],
    rideOne: [{ t: 1 }, 1100],
    turnAtB: [{ t: ab / motorcycle }, 1850],
    catchUp: [{ t: meet }, 2250],
    toFinish: [{ rest: 1 }, 950],
    markMeeting: [{ pivot: 1 }, 480],
    rewind: [{ t: before, left: 1 }, 1720],
    pass: [{ t: meet }, 1300],
    lead: [{ t: after, right: 1 }, 1650],
    finishCheck: [{ rest: 1 }, 700],
    bothTimes: [{ check: 1 }, 880],
  };
  let state = { ...start }, motion = null;
  function paint() {
    const { t, trace, rest, left, right, check } = state;
    ctx.clearRect(0, 0, W, H);
    drawMap(t, trace, rest);
    line(ctx, [[34,616],[966,616]], '#85694777', 3);
    loop(ctx, 54, 682, 30, ink, 6);
    const angle = Math.PI * t / 30;
    line(ctx, [[54,665],[54,682],[54+23*Math.sin(angle),682-23*Math.cos(angle)]], motor, 6);
    line(ctx, [[455,647],[455,714]], '#85694788', 4);
    diagram.userData.threePos.lead.copy(point(...onRoad(((motorcycle + bicycle) * t + ab) / 2)));
    const time = Math.round(t * 10) / 10;
    writeTime(time, 1 - state.unknown);
    writeGap(Math.round(Math.abs(ab - difference * time)));
    show(middle, 0);
    for (const side of wings) { show(side.time, 0); show(side.delta, 0); }
    roads.forEach(label => show(label, 0));
    if (bars) drawPositions(state);
    else if (state.axis) timeAxis(t, left, right, check, state.pivot);
    else straightRoad(t, trace);
    texture.needsUpdate = true;
  }
  function advance(u) {
    for (const [key,value] of Object.entries(motion.to)) state[key] = lerp(motion.from[key], value, u);
    if (u >= 1) motion = null;
    paint();
  }
  root.userData.api = {
    setVisible(name, visible) {
      if (!visible) return;
      if (starts[name]) {
        motion = null;
        state = { ...starts[name] };
        paint();
      } else if (moves[name]) {
        if (motion) advance(1);
        const [to, duration] = moves[name];
        motion = { from: { ...state }, to, duration, elapsed: 0 };
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) advance(1);
      }
    },
  };
  root.userData.drawing = () => !!motion;
  root.userData.animate = delta => {
    if (!motion) return;
    motion.elapsed += Math.min(.08, delta) * 1000;
    advance(clamp(motion.elapsed / motion.duration));
  };
  paint();
  return root;
}
