import * as THREE from 'three';
import { addDeskAndPaper } from './desk.js';
import { placeTag } from './labels.js';
import { createAcrylicPen } from './acrylic-lines.js';

export const clamp01 = x => Math.min(1, Math.max(0, x));
const mix = (a,b,t) => a + (b-a)*t;

// One canvas for the ink, one paper coordinate system for ink, anchored tags and connectors.
export function paperStage({ name, initial, anchors, draw, width = 1000, height = 970 }) {
  const root = new THREE.Group();
  root.name = name;
  root.userData.paperView = true;
  const { paper } = addDeskAndPaper(root, { paperW: 8.5, paperH: 6.2, paper: { h: 960 } });
  const panel = new THREE.Group();
  panel.position.y = paper.position.y + .016;
  root.add(panel);
  const unit = 4 / width;
  const point = (x,y) => new THREE.Vector3((x - width/2)*unit, .014, (y - height/2)*unit);
  const table = panel.userData.threePos = {};
  for (const [key, pos] of Object.entries(anchors)) table[key] = point(...pos);

  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width*unit, height*unit),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, alphaTest: .02 }));
  plane.rotation.x = -Math.PI / 2;
  plane.userData.ownsMap = true;
  panel.add(plane);

  const tags = new Map();
  function tag(id, text, x, y, size = 55, amount = 1) {
    if (amount <= 0) return;
    const key = id + '/' + text;
    if (!tags.has(key)) {
      tags.set(key, placeTag(panel, text, point(x,y), { plane: 'xz', size: 128, scale: unit*size/(.62*1.2) }));
    }
    const label = tags.get(key);
    label.position.copy(point(x,y));
    label.scale.setScalar(clamp01(amount));
  }

  // Consume actual path length so that long and short segments share one pen speed.
  function path(vertices, color, weight, progress = 1, dash = []) {
    if (progress <= 0 || vertices.length < 2) return;
    let left = Infinity;
    if (progress < 1) {
      left = 0;
      for (let i = 1; i < vertices.length; i++) {
        const [x,y] = vertices[i], [a,b] = vertices[i-1];
        left += Math.hypot(x-a,y-b) * progress;
      }
    }
    ctx.beginPath();
    ctx.moveTo(...vertices[0]);
    for (let i = 1; i < vertices.length && left > 0; i++) {
      const [x,y] = vertices[i], [a,b] = vertices[i-1];
      const d = Math.hypot(x-a,y-b);
      if (left < d) ctx.lineTo(mix(a,x,left/d), mix(b,y,left/d));
      else ctx.lineTo(x,y);
      left -= d;
    }
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function dot(x,y,r,color,progress = 1) {
    if (progress <= 0) return;
    ctx.beginPath(); ctx.arc(x,y,r*progress,0,2*Math.PI);
    ctx.fillStyle = color; ctx.fill();
  }
  function arrow(a, b, color, progress = 1, weight = 11) {
    const dx = (b[0]-a[0])*progress, dy = (b[1]-a[1])*progress;
    const distance = Math.hypot(dx,dy);
    if (distance < .5) return;
    const head = Math.min(weight*3.4, distance*.44);
    ctx.save();
    ctx.translate(...a); ctx.rotate(Math.atan2(dy,dx));
    ctx.fillStyle = color;
    ctx.fillRect(0,-weight/2,distance-head*.75,weight);
    ctx.beginPath();ctx.moveTo(distance,0);ctx.lineTo(distance-head,-head*.54);
    ctx.lineTo(distance-head,head*.54);ctx.closePath();ctx.fill();
    ctx.restore();
  }
  const pen = { ctx, tag, path, dot, arrow, acrylic: createAcrylicPen(ctx), anchor(id,x,y) {
    (table[id] ||= new THREE.Vector3()).copy(point(x,y));
  } };
  let state = { ...initial };
  const queue = [];
  function paint() {
    for (const label of tags.values()) label.scale.setScalar(0);
    ctx.clearRect(0,0,width,height);
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    draw(pen, state);
    ctx.restore();
    texture.needsUpdate = true;
  }
  root.userData.api = {
    setFrame(values) {
      queue.length = 0;
      state = { ...initial, ...values };
      paint();
    },
    tween(to, ms) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        Object.assign(state, to);
        paint();
        return;
      }
      queue.push({ to, duration: Math.max(1,ms), elapsed: 0 });
    },
  };
  root.userData.drawing = () => queue.length > 0;
  root.userData.animate = dt => {
    const move = queue[0];
    if (!move) return;
    move.from ||= { ...state };
    move.elapsed += Math.min(.1,dt)*1000;
    const t = clamp01(move.elapsed / move.duration);
    for (const [key,end] of Object.entries(move.to)) state[key] = mix(move.from[key] ?? 0,end,t);
    if (t >= 1) queue.shift();
    paint();
  };
  paint();
  return root;
}
