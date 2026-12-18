import * as THREE from 'three';

const QUESTION_SPLIT = 0.46;
const MODEL_U = 0.73;
const MODEL_V = 0.38;
const PAPER_CLEARANCE = 0.025;
const DESK_HEIGHT = 3.25;
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const FLAT_PLANE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const PRINT_FONT = '"Times New Roman","Noto Serif CJK SC","Songti SC","Microsoft YaHei","SimSun",serif';

/** Procedural warm wood texture */
export function makeWoodTexture(w = 1024, h = 1024) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#aa6941');
  g.addColorStop(0.35, '#b87e4e');
  g.addColorStop(0.62, '#996442');
  g.addColorStop(1, '#754730');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Continuous tapered grain, stable across reloads and camera cuts.
  for (let i = 0; i < 640; i++) {
    const y = i * h / 640 + Math.sin(i * 2.7) * 1.6;
    ctx.strokeStyle = i % 4 === 1 ? '#ffdda420' : '#401d1114';
    ctx.lineWidth = i % 17 === 0 ? 3.6 : .5 + (i % 3)*.4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 12) {
      const wave = Math.sin(x*.009 + y*.028) * 5 + Math.sin(x*.023 + y*.051) * 1.8;
      ctx.lineTo(x, y + wave + 1.5*Math.sin(i*4.58 + x*.013));
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Printed exam paper canvas texture (with optional diagram drawer) */
export function makeExamPaperTexture(opts = {}) {
  const w = opts.w || 1280;
  const h = opts.h || 768;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#fefefc');
  g.addColorStop(0.5, '#fafbf9');
  g.addColorStop(1, '#f5f7f6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const split = w * QUESTION_SPLIT;
  const left = w * 0.041;
  const right = split - w * 0.029;
  const textWidth = right - left;
  const diagramMidX = (left + right) / 2;
  const diagramMidY = h * 0.79;
  const quiet = !!opts.quiet;
  const intro = opts.intro && opts.figure;

  ctx.strokeStyle = 'rgba(54,81,95,.35)';
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  ctx.moveTo(split, h * 0.09);
  ctx.lineTo(split, h * 0.91);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!quiet && !intro) {
    // Leave the right-hand area open under the model and its actual shadow.
    ctx.strokeStyle = 'rgba(69,113,132,.105)';
    ctx.beginPath();
    for (let y = h * 0.105; y < h * 0.93; y += h * .049) {
      ctx.moveTo(split + w * 0.045, y);
      ctx.lineTo(w * 0.94, y);
    }
    ctx.stroke();
  }

  ctx.fillStyle = '#31605f';
  ctx.font = `600 ${h*.031}px ${PRINT_FONT}`;
  ctx.fillText(opts.org || '普通高等学校招生全国统一考试', left, h * 0.094, textWidth);
  ctx.fillStyle = '#14232d';
  ctx.font = `700 ${h*.055}px ${PRINT_FONT}`;
  ctx.fillText(opts.title || '理科试题', left, h * 0.178, textWidth);
  ctx.strokeStyle = '#658280';
  ctx.lineWidth = h*.002;
  ctx.beginPath();
  ctx.moveTo(left, h * 0.21);
  ctx.lineTo(right, h * 0.21);
  ctx.stroke();
  ctx.font = `32px ${PRINT_FONT}`;
  const lines = (opts.lines || []).filter((line) => line && String(line).trim());
  const diagram = quiet ? 'none' : (opts.diagram || 'none');
  const customDiagram = typeof opts.drawDiagram === 'function';
  const bodyTop = h * 0.278;
  const bodyBottom = intro || (diagram === 'none' && !customDiagram && !opts.figure) ? h * 0.91 : h * 0.665;
  let wrapped, lineHeight;
  for (let fontSize = Math.max(1, Math.round(34 * h / 768)); fontSize > 0; fontSize--) {
    ctx.font = `${fontSize}px ${PRINT_FONT}`;
    lineHeight = fontSize * 1.38;
    wrapped = lines.flatMap((line) => typeof line.code === 'string' ? [line] : wrapText(ctx, String(line), textWidth));
    if ((wrapped.length - 1) * lineHeight <= bodyBottom - bodyTop) break;
  }
  wrapped.forEach((line, index) => {
    const y = bodyTop + index * lineHeight;
    if (typeof line.code === 'string') {
      ctx.save();
      ctx.font = `${parseFloat(ctx.font)}px Consolas, "Microsoft YaHei", monospace`;
      ctx.fillText(line.code, left, y, textWidth);
      ctx.restore();
    } else {
      printLine(ctx, line, left, y);
    }
  });

  ctx.save();
  if (opts.figure) {
    const { naturalWidth, naturalHeight } = opts.figure;
    const largeFigure = opts.figureSize === 'large';
    const textEnd = bodyTop + (wrapped.length - 1) * lineHeight;
    let areaTop = .11 * h;
    let areaHeight = .68 * h;
    let areaWidth = (largeFigure ? .50 : .435) * w;
    if (!intro) {
      areaTop = largeFigure ? textEnd + .032 * h : Math.min(bodyBottom + .027 * h, textEnd + .052 * h);
      areaHeight = (largeFigure ? .968 : .935) * h - areaTop;
      areaWidth = largeFigure ? .408 * w : textWidth;
    }
    const centerX = intro ? MODEL_U*w : diagramMidX;
    const scale = Math.min(areaWidth / naturalWidth, areaHeight / naturalHeight);
    const width = naturalWidth * scale, height = naturalHeight * scale;
    ctx.drawImage(opts.figure, centerX - width / 2, areaTop + (areaHeight - height) / 2, width, height);
    if (intro) {
      ctx.textAlign = 'center';
      ctx.font = `600 ${h*.032}px ${PRINT_FONT}`;
      ctx.fillStyle = '#32655d';
      ctx.fillText('点击试卷，开始讲解', centerX, .892*h);
      ctx.fillRect(centerX-.177*w, .843*h, .354*w, 2);
    }
  } else if (customDiagram) {
    ctx.translate(left, bodyBottom + h * 0.04);
    opts.drawDiagram(ctx, textWidth, h * 0.88 - bodyBottom);
  } else if (diagram === 'cube') {
    drawCubeDiagram(ctx, diagramMidX - 65, diagramMidY - 30, 84);
  } else if (diagram === 'pyramid') {
    drawPyramidDiagram(ctx, diagramMidX, diagramMidY + 24, 10 + h * 0.105);
  } else if (diagram === 'incline') {
    drawInclineDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'triangle') {
    drawTriangleDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'membrane' || diagram === 'ap') {
    drawMembraneDiagram(ctx, diagramMidX - textWidth * 0.22, diagramMidY);
    drawAPCurve(ctx, diagramMidX + textWidth * 0.22, diagramMidY + 14, 120, 48);
  } else if (diagram === 'electrolysis') {
    drawElectrolysisDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'function') {
    drawFunctionDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'optics') {
    drawOpticsDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'circuit') {
    drawCircuitDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'analytic') {
    drawAnalyticDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'genetics') {
    drawGeneticsDiagram(ctx, diagramMidX, diagramMidY);
  } else if (diagram === 'stats') {
    drawStatsDiagram(ctx, diagramMidX, diagramMidY);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// MathML scripts without their own Unicode glyph (e.g. the c in K_c).
function printLine(ctx, line, x, y) {
  for (const part of line.split(/([_^]\([^()]+\))/g)) {
    if (!part) continue;
    if (/^[_^]\(/.test(part)) {
      ctx.save();
      const text = part.slice(2,-1);
      const size = parseFloat(ctx.font);
      ctx.font = `italic ${size * .72}px ${PRINT_FONT}`;
      ctx.fillText(text,x,y+size*(part[0] === '_' ? .2 : -.42));
      x += ctx.measureText(text).width;
      ctx.restore();
    } else {
      ctx.fillText(part,x,y);
      x += ctx.measureText(part).width;
    }
  }
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  const tokens = text.match(/(?:[A-Za-z]+[_^]\([^()]+\)|\d+(?:[.∶:]\d+)*(?:\s?(?:mol|mg|cm|米))?|[\p{Script=Latin}\p{Script=Greek}\p{Number}_\u2070-\u209f]+|.)[，。？！、；：∶）)]*/gu) || [];
  const fragments = tokens.flatMap((token) => ctx.measureText(token).width <= maxWidth ? [token] : [...token]);
  let line = '';
  for (const token of fragments) {
    const test = line + token;
    const printWidth = ctx.measureText(test.replace(/[_^]\(([^()]+)\)/g,'$1')).width;
    if (line && printWidth > maxWidth) {
      lines.push(line.trimEnd());
      line = token.trimStart();
    } else line = test;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawCubeDiagram(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#222';
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  const dx = s * 0.55, dy = s * 0.32;
  const front = [[0, 0], [s, 0], [s, s], [0, s]];
  const top = [[0, 0], [dx, -dy], [s + dx, -dy], [s, 0]];
  const side = [[s, 0], [s + dx, -dy], [s + dx, s - dy], [s, s]];
  poly(ctx, front); poly(ctx, top); poly(ctx, side);
  ctx.fillStyle = '#111';
  ctx.font = '18px sans-serif';
  ctx.fillText('A', -12, s + 4);
  ctx.fillText('B', s + 4, s + 4);
  ctx.fillText('C', s + dx + 4, s - dy + 4);
  ctx.fillText('D', dx - 8, -dy - 4);
  ctx.fillText('A₁', -18, 4);
  ctx.fillText('B₁', s + 4, 4);
  ctx.fillStyle = '#c00';
  ctx.beginPath(); ctx.arc(s * 0.5, s, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillText('E', s * 0.5 - 4, s + 14);
  ctx.restore();
}


function drawPyramidDiagram(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#222';
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  // Base ABCD (perspective) + apex P
  const A = [-s * 0.55, s * 0.35];
  const B = [s * 0.35, s * 0.42];
  const C = [s * 0.55, -s * 0.05];
  const D = [-s * 0.25, -s * 0.18];
  const P = [-s * 0.05, -s * 0.85];
  // base
  ctx.beginPath();
  ctx.moveTo(...A); ctx.lineTo(...B); ctx.lineTo(...C); ctx.lineTo(...D); ctx.closePath();
  ctx.fill(); ctx.stroke();
  // lateral edges
  for (const Q of [A, B, C, D]) {
    ctx.beginPath(); ctx.moveTo(...P); ctx.lineTo(...Q); ctx.stroke();
  }
  // diagonal AC dashed
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = '#666';
  ctx.beginPath(); ctx.moveTo(...A); ctx.lineTo(...C); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#111';
  ctx.font = '18px serif';
  ctx.fillText('A', A[0] - 12, A[1] + 12);
  ctx.fillText('B', B[0] + 4, B[1] + 12);
  ctx.fillText('C', C[0] + 4, C[1] + 4);
  ctx.fillText('D', D[0] - 12, D[1] - 2);
  ctx.fillText('P', P[0] - 4, P[1] - 6);
  ctx.restore();
}

function drawInclineDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx - 80, cy + 40);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(180, 0); ctx.lineTo(0, -104); ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#e8a838';
  ctx.fillRect(48, -70, 36, 28);
  ctx.strokeRect(48, -70, 36, 28);
  ctx.beginPath();
  ctx.arc(180, 0, 28, Math.PI, Math.PI + Math.atan(104 / 180), false);
  ctx.stroke();
  ctx.font = '21px sans-serif';
  ctx.fillStyle = '#c00';
  ctx.fillText('θ', 148, -8);
  ctx.restore();
}

/** Triangle with ∠BAD=20° marked between AB and AD (left of AD) */
function drawTriangleDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  // A top, B left, C right; D on BC closer to center-right so BAD is acute left of AD
  const A = [0, -90], B = [-100, 60], C = [100, 60], D = [10, 60];
  ctx.beginPath();
  ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(C[0], C[1]); ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#c00';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(D[0], D[1]); ctx.stroke();
  // angle mark for BAD (between AB and AD) — left side of AD
  ctx.strokeStyle = '#c00';
  ctx.beginPath();
  ctx.arc(A[0], A[1], 28, Math.atan2(B[1] - A[1], B[0] - A[0]), Math.atan2(D[1] - A[1], D[0] - A[0]));
  ctx.stroke();
  ctx.fillStyle = '#c00';
  ctx.font = '18px sans-serif';
  // place 20° clearly in ∠BAD region (left of AD)
  ctx.fillText('20°', -28, -55);
  ctx.fillStyle = '#666';
  ctx.fillText('50°', 8, -62);
  ctx.fillStyle = '#111';
  ctx.font = '21px sans-serif';
  ctx.fillText('A', -6, -98);
  ctx.fillText('B', -118, 70);
  ctx.fillText('C', 104, 70);
  ctx.fillText('D', 6, 78);
  ctx.restore();
}

function drawMembraneDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = -5; i <= 5; i++) {
    if (Math.abs(i) <= 1) continue;
    ctx.fillStyle = '#7c3aed';
    ctx.beginPath(); ctx.arc(i * 18, -24, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(i * 18, 24, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a78bfa';
    ctx.beginPath(); ctx.moveTo(i * 18, -17); ctx.lineTo(i * 18, 17); ctx.stroke();
  }
  ctx.fillStyle = '#2dd4bf';
  ctx.fillRect(-16, -34, 32, 68);
  ctx.fillStyle = '#333';
  ctx.font = '18px sans-serif';
  ctx.fillText('膜外', -100, -36);
  ctx.fillText('膜内', -100, 46);
  ctx.restore();
}

function drawAPCurve(ctx, cx, cy, w, h) {
  ctx.save();
  ctx.translate(cx - w / 2, cy);
  ctx.strokeStyle = '#888';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -h * 0.55); ctx.lineTo(0, h * 0.35); ctx.stroke();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const u = i / 60;
    let v = -0.55;
    if (u > 0.22 && u < 0.38) v = -0.55 + (u - 0.22) / 0.16 * 1.35;
    else if (u >= 0.38 && u < 0.48) v = 0.8 - (u - 0.38) / 0.1 * 0.25;
    else if (u >= 0.48 && u < 0.72) v = 0.55 - (u - 0.48) / 0.24 * 1.2;
    else if (u >= 0.72) v = -0.55;
    const x = u * w;
    const y = -v * h * 0.55;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#333';
  ctx.font = '16px sans-serif';
  ctx.fillText('Vm', w + 4, 4);
  ctx.fillText('-70', -22, 18);
  ctx.restore();
}

function drawElectrolysisDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  ctx.strokeRect(-70, -80, 140, 140);
  ctx.fillStyle = 'rgba(56,189,248,0.25)';
  ctx.fillRect(-68, -20, 136, 78);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-40, -90, 12, 100);
  ctx.fillRect(28, -90, 12, 100);
  ctx.fillStyle = '#111';
  ctx.font = '18px sans-serif';
  ctx.fillText('阴极', -55, -98);
  ctx.fillText('阳极', 20, -98);
  ctx.restore();
}

function drawFunctionDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-110, 50); ctx.lineTo(110, 50); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 70); ctx.lineTo(0, -70); ctx.stroke();
  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const x = -2 + i * 0.1;
    const y = 0.35 * x * x;
    const px = x * 40;
    const py = 50 - y * 40;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.fillStyle = '#333';
  ctx.font = '18px sans-serif';
  ctx.fillText('x', 100, 64);
  ctx.fillText('y', 8, -62);
  // 不在纸面图上印方程，避免与 3D 曲线叠成发虚公式块
  ctx.restore();
}

function drawOpticsDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-130, 0); ctx.lineTo(130, 0); ctx.stroke();
  // lens
  ctx.fillStyle = 'rgba(147,197,253,0.45)';
  ctx.strokeStyle = '#333';
  ctx.beginPath(); ctx.ellipse(0, 0, 10, 55, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // object
  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-90, 0); ctx.lineTo(-90, -50); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-90, -50); ctx.lineTo(-84, -40); ctx.moveTo(-90, -50); ctx.lineTo(-96, -40); ctx.stroke();
  // image inverted smaller
  ctx.strokeStyle = '#60a5fa';
  ctx.beginPath(); ctx.moveTo(45, 0); ctx.lineTo(45, 25); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(45, 25); ctx.lineTo(40, 18); ctx.moveTo(45, 25); ctx.lineTo(50, 18); ctx.stroke();
  // rays
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-90, -50); ctx.lineTo(0, -50); ctx.lineTo(45, 25); ctx.stroke();
  ctx.strokeStyle = '#fb7185';
  ctx.beginPath(); ctx.moveTo(-90, -50); ctx.lineTo(45, 25); ctx.stroke();
  ctx.fillStyle = '#c00';
  ctx.font = '16px sans-serif';
  ctx.fillText('F', -38, 14);
  ctx.fillText("F'", 28, 14);
  ctx.fillText('物', -100, -54);
  ctx.fillText('像', 50, 36);
  ctx.restore();
}

function drawCircuitDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  // rectangle loop
  ctx.strokeRect(-110, -55, 220, 110);
  // battery (long/short)
  ctx.beginPath();
  ctx.moveTo(-110, -20); ctx.lineTo(-110, -8);
  ctx.moveTo(-118, -8); ctx.lineTo(-102, -8);
  ctx.moveTo(-114, 8); ctx.lineTo(-106, 8);
  ctx.moveTo(-110, 8); ctx.lineTo(-110, 20);
  ctx.stroke();
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#111';
  ctx.fillText('+', -124, -10);
  ctx.fillText('−', -124, 14);
  ctx.fillText('E', -130, 2);
  // resistor zigzag on right
  ctx.beginPath();
  let x = 110, y = -30;
  ctx.moveTo(x, -55);
  ctx.lineTo(x, -30);
  for (let i = 0; i < 5; i++) {
    ctx.lineTo(x + (i % 2 ? -12 : 12), -30 + i * 10);
  }
  ctx.lineTo(x, 55);
  ctx.stroke();
  ctx.fillText('R', 124, 0);
  // ammeter circle on top
  ctx.beginPath(); ctx.arc(0, -55, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('A', -5, -50);
  // switch on bottom
  ctx.beginPath();
  ctx.arc(-30, 55, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-30, 55); ctx.lineTo(20, 42); ctx.stroke();
  ctx.beginPath(); ctx.arc(30, 55, 3, 0, Math.PI * 2); ctx.fill();
  ctx.font = '16px sans-serif';
  ctx.fillText('S', 0, 74);
  ctx.restore();
}

function drawAnalyticDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-100, 0); ctx.lineTo(100, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 80); ctx.lineTo(0, -80); ctx.stroke();
  const R = 48; // represents r=2
  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
  // intersections of x²+y²=4 and y=x+1 → ((-1±√7)/2, (1±√7)/2)
  const s = R / 2;
  const x1 = (-1 + Math.sqrt(7)) / 2 * s, y1 = (1 + Math.sqrt(7)) / 2 * s;
  const x2 = (-1 - Math.sqrt(7)) / 2 * s, y2 = (1 - Math.sqrt(7)) / 2 * s;
  // canvas y is down: math-y → -canvasY
  ctx.strokeStyle = '#60a5fa';
  ctx.beginPath(); ctx.moveTo(x2 - 20, -(y2 - 20)); ctx.lineTo(x1 + 20, -(y1 + 20)); ctx.stroke();
  ctx.fillStyle = '#e67e22';
  ctx.beginPath(); ctx.arc(x1, -y1, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x2, -y2, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = '18px sans-serif';
  ctx.fillText('A', x1 + 4, -y1 - 4);
  ctx.fillText('B', x2 + 4, -y2 - 4);
  ctx.fillText('O', 6, 14);
  ctx.fillText('x²+y²=4', 20, -60);
  ctx.restore();
}

function drawGeneticsDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#7c3aed';
  ctx.lineWidth = 2;
  ctx.strokeRect(-70, -50, 140, 100);
  ctx.beginPath(); ctx.moveTo(0, -50); ctx.lineTo(0, 50); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-70, 0); ctx.lineTo(70, 0); ctx.stroke();
  ctx.fillStyle = '#333';
  ctx.font = '20px sans-serif';
  ctx.fillText('A', -40, -58);
  ctx.fillText('a', 30, -58);
  ctx.fillText('a', -88, -20);
  ctx.fillText('a', -88, 30);
  // leave cells empty — 3D result spheres carry genotypes
  ctx.restore();
}

function drawStatsDiagram(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy + 40);
  ctx.strokeStyle = '#333';
  ctx.fillStyle = '#c9a227';
  const vals = [30, 50, 80, 60, 40];
  vals.forEach((v, i) => {
    ctx.fillRect(i * 36 - 80, -v, 28, v);
    ctx.strokeRect(i * 36 - 80, -v, 28, v);
  });
  ctx.beginPath(); ctx.moveTo(-90, 0); ctx.lineTo(110, 0); ctx.stroke();
  ctx.restore();
}

/** Shared horizontal desktop and a sheet resting just above it. */
export function addDeskAndPaper(root, opts = {}) {
  const paperY = opts.paperY ?? (opts.deskY ?? -0.02) + PAPER_CLEARANCE;
  const desk = new THREE.Mesh(
    new THREE.PlaneGeometry(opts.deskW || 14, opts.deskD || 10),
    new THREE.MeshStandardMaterial({
      map: makeWoodTexture(),
      roughness: 0.85,
      metalness: 0.05,
      color: 0xffffff,
      side: THREE.FrontSide,
    })
  );
  desk.rotation.x = -Math.PI / 2;
  desk.position.y = paperY - PAPER_CLEARANCE;
  desk.receiveShadow = true;
  desk.name = 'desk';

  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(opts.paperW || 5.2, opts.paperH || 3.9),
    new THREE.MeshStandardMaterial({
      roughness: 0.92,
      metalness: 0.02,
      color: 0xffffff,
    })
  );
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(opts.paperX ?? 0.2, paperY, opts.paperZ ?? 0.1);
  paper.receiveShadow = true;
  paper.name = 'paper-base';
  paper.userData.ownsMap = true;
  paper.userData.printOptions = opts.paper || {};
  desk.userData.ownsMap = true;

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry((opts.paperW || 5.2) * 1.018, (opts.paperH || 3.9) * 1.022),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(paper.position.x, desk.position.y + 0.003, paper.position.z);
  shadow.name = 'paper-shadow';

  root.add(desk, shadow, paper);
  return { desk, paper, shadow };
}

function makeDeskEraser() {
  const eraser = new THREE.Group();
  eraser.name = 'desk-eraser';
  const shape = new THREE.Shape();
  const x = .63, y = .36, r = .08;
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y); shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r); shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y); shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r); shape.quadraticCurveTo(-x, -y, -x + r, -y);
  const shapeGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: .18, bevelEnabled: true, bevelSegments: 2, bevelThickness: .018, bevelSize: .022, curveSegments: 4,
  });
  shapeGeometry.rotateX(-Math.PI / 2);
  const sage = 0xb0cbb4, amber = 0xffb63e;
  const rubber = new THREE.Mesh(shapeGeometry, new THREE.MeshStandardMaterial({ color: sage, roughness: .89 }));
  rubber.name = 'eraser-rubber';
  rubber.userData.setHovered = active => rubber.material.color.setHex(active ? amber : sage);
  rubber.castShadow = true;
  rubber.receiveShadow = true;
  eraser.add(rubber);
  if (!document.getElementById('eraser-download')) return eraser;

  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 422;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = ctx.lineCap = 'round';
  // A light lower edge makes the lettering look pressed into the rubber.
  function stamp(color, offset) {
    ctx.save();
    ctx.translate(0, offset);
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(78, 60); ctx.lineTo(78, 157);
    ctx.moveTo(36, 116); ctx.lineTo(78, 158); ctx.lineTo(120, 116);
    ctx.moveTo(22, 176); ctx.lineTo(22, 205); ctx.lineTo(134, 205); ctx.lineTo(134, 176);
    ctx.stroke();
    ctx.save();
    ctx.translate(458, 137);
    ctx.scale(1, 1.24);
    ctx.font = '900 148px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('下载题库', 0, 0, 596);
    ctx.restore();
    ctx.font = 'italic 700 96px Georgia, serif';
    ctx.fillText('3Dfans.site', 384, 320, 502);
    ctx.fillRect(26, 315, 90, 7);
    ctx.fillRect(652, 315, 90, 7);
    ctx.restore();
  }
  stamp('#f2f2ce', 6);
  stamp('#17342e', 0);
  const ink = new THREE.CanvasTexture(canvas);
  ink.colorSpace = THREE.SRGBColorSpace;
  ink.anisotropy = 8;
  const engraving = new THREE.Mesh(new THREE.PlaneGeometry(1.17, .64),
    new THREE.MeshStandardMaterial({ map: ink, transparent: true, depthWrite: false, roughness: .9 }));
  engraving.rotation.x = -Math.PI / 2;
  engraving.position.y = .203;
  engraving.name = 'eraser-engraving';
  engraving.userData.ownsMap = true;
  eraser.add(engraving);
  return eraser;
}

function addClassroomFloor(root, desk) {
  const width = desk.geometry.parameters.width * desk.scale.x;
  const depth = desk.geometry.parameters.height * desk.scale.y;
  const swatch = document.createElement('canvas');
  swatch.width = swatch.height = 256;
  const ctx = swatch.getContext('2d');
  ctx.fillStyle = '#977557';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#6a513a38';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 0; i < 256; i += 24) {
    ctx.moveTo(i, 0); ctx.lineTo(i, 256);
    ctx.moveTo(0, i); ctx.lineTo(256, i);
  }
  ctx.stroke();
  const fade = ctx.createRadialGradient(128, 128, 24, 128, 128, 126);
  fade.addColorStop(0, '#000');
  fade.addColorStop(.36, '#000f');
  fade.addColorStop(.69, '#0005');
  fade.addColorStop(1, '#0000');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  const map = new THREE.CanvasTexture(swatch);
  map.colorSpace = THREE.SRGBColorSpace;
  const span = Math.max(width, depth) * 2.5;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span, span),
    new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: .97 }));
  floor.name = 'classroom-floor';
  floor.position.copy(desk.position);
  floor.position.y -= DESK_HEIGHT;
  floor.quaternion.copy(desk.quaternion);
  floor.receiveShadow = true;
  floor.userData.ownsMap = true;
  root.add(floor);
}

/** Fit the model's footprint in the lower-right of the sheet and return corners for camera framing. */
export function fitPaperToModel(root, heading = 0, printedQuestion) {
  const paper = root.getObjectByName('paper-base');
  if (!paper) return [];
  const desk = root.getObjectByName('desk');
  const shadow = root.getObjectByName('paper-shadow');
  const exclude = new Set([paper, desk, shadow]);
  paper.quaternion.setFromAxisAngle(UP_AXIS, heading).multiply(FLAT_PLANE);
  root.updateMatrixWorld(true);
  const paperBasis = paper.matrixWorld.clone();
  const toPaper = paperBasis.clone().invert();
  const local = new THREE.Matrix4();
  const bounds = new THREE.Box3();
  const box = new THREE.Box3();
  root.traverse((mesh) => {
    if (!mesh.isMesh || exclude.has(mesh) || mesh.userData.noShadow) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (materials.some((material) => !material.transparent || material.opacity >= 0.85)) {
      mesh.castShadow = true;
    }
  });
  root.traverseVisible((object) => {
    if (!object.geometry || exclude.has(object) || object.isSprite) return;
    if (object.userData.noShadow && !object.userData.isTag) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    local.multiplyMatrices(toPaper, object.matrixWorld);
    box.copy(object.geometry.boundingBox).applyMatrix4(local);
    bounds.union(box);
  });
  const { width: baseWidth, height: baseHeight } = paper.geometry.parameters;
  const size = bounds.getSize(new THREE.Vector3());
  const flat = root.userData.paperView;
  const height = flat ? Math.max(baseHeight * .91, (size.y+.24)/.86)
    : Math.max(baseHeight * 1.04, (size.y + 0.58) / 0.69);
  const width = flat ? Math.max(baseWidth, height*1.52, (size.x+.22)/.48)
    : Math.max(baseWidth * 1.10, height * 1.48, (size.x + 0.55) / 0.47);
  if (!bounds.isEmpty()) {
    const center = bounds.getCenter(new THREE.Vector3());
    center.x -= (MODEL_U - 0.5) * width;
    if (!flat) center.y -= (MODEL_V - 0.5) * height;
    center.z = 0;
    paper.position.copy(root.worldToLocal(center.applyMatrix4(paperBasis)));
  }
  paper.scale.set(width / baseWidth, height / baseHeight, 1);
  const printOptions = { ...paper.userData.printOptions, ...printedQuestion };
  const textureHeight = Math.max(1280, printOptions.h || 0);
  const printing = {
    ...printOptions,
    w: Math.min(2560, Math.round(textureHeight * width / height)),
    h: textureHeight,
  };
  paper.material.map = makeExamPaperTexture(printing);
  const ink = paper.material.map, lesson = ink.image;
  let intro;
  paper.userData.printLayout = expanded => {
    if (!printing.figure) return;
    if (expanded && !intro) intro = makeExamPaperTexture({...printing, intro:true}).image;
    const image = expanded ? intro : lesson;
    if (ink.image !== image) { ink.image = image; ink.needsUpdate = true; }
  };
  paper.material.needsUpdate = true;

  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(paper.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(paper.quaternion);
  if (shadow) {
    const shadowY = shadow.position.y;
    shadow.position.copy(paper.position).addScaledVector(right, 0.045).addScaledVector(up, -0.045);
    shadow.position.y = shadowY;
    shadow.rotation.copy(paper.rotation);
    shadow.scale.copy(paper.scale);
  }
  if (desk) {
    desk.quaternion.copy(paper.quaternion);
    desk.position.x = paper.position.x;
    desk.position.z = paper.position.z;
    const eraser = makeDeskEraser();
    const eraserScale = THREE.MathUtils.clamp(width * .103, .65, 1.48);
    eraser.scale.setScalar(eraserScale);
    eraser.position.copy(paper.position).addScaledVector(right, -width / 2 - .77 * eraserScale)
      .addScaledVector(up, height * .44);
    eraser.position.y = desk.position.y + .019 * eraserScale;
    eraser.rotation.y = heading + .12;
    root.add(eraser);
    const margin = Math.max(2.6, 3.35 * eraserScale);
    const deskWidth = Math.max(width + margin, flat ? width * 1.72 : 0);
    const deskDepth = flat ? height * 1.92 : height + margin;
    desk.scale.x = Math.max(1, deskWidth / desk.geometry.parameters.width);
    desk.scale.y = deskDepth / desk.geometry.parameters.height;
    paper.userData.deskSpan = [width/(desk.scale.x*desk.geometry.parameters.width),
      height/(desk.scale.y*desk.geometry.parameters.height)];
    addClassroomFloor(root, desk);
  }

  paper.updateWorldMatrix(true, false);
  const frame = [];
  for (const x of [-baseWidth / 2, baseWidth / 2]) {
    for (const y of [-baseHeight / 2, baseHeight / 2]) {
      frame.push(paper.localToWorld(new THREE.Vector3(x, y, 0)));
    }
  }
  if (!bounds.isEmpty()) {
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          frame.push(new THREE.Vector3(x, y, z).applyMatrix4(paperBasis));
        }
      }
    }
  }
  return frame;
}

/** Brass tubular segment between two points */
export function brassTube(a, b, radius = 0.028, color = 0xc9a227) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-6) return new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, len, 10),
    new THREE.MeshStandardMaterial({
      color,
      metalness: 0.92,
      roughness: 0.22,
      emissive: 0x3a2808,
      emissiveIntensity: 0.12,
    })
  );
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}
