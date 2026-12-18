// All paper diagram colors share a perceptual brightness, chroma and optical finish.
export const ACRYLIC_LINE_STYLE = Object.freeze({
  hues: Object.freeze({
    teal: 170, blue: 255, amber: 65, red: 24, green: 145, violet: 305,
  }),
  lightness: 0.68,
  chroma: 0.13,
  opacity: 0.92,
});

const { hues, lightness, chroma, opacity } = ACRYLIC_LINE_STYLE;
const profile = [
  [0,     0.49, 0.085, 0.90],
  [0.10,  0.64, 0.115, 0.92],
  [0.23,  0.88, 0.060, 0.88],
  [0.34,  0.74, 0.115, 0.92],
  [0.48,  lightness, chroma, opacity],
  [0.72,  lightness, chroma, opacity],
  [0.83,  0.53, 0.090, 0.92],
  [0.92,  0.79, 0.090, 0.89],
  [1,     0.49, 0.085, 0.92],
];

function hueOf(color) {
  return typeof color === 'number' ? color : hues[color] ?? hues.blue;
}

function tone(hue, l, c, alpha = 1) {
  return `oklch(${l} ${c} ${hue} / ${alpha})`;
}

// The gradient runs across the strip, with its polished edge facing the paper's window light.
function crossSection(ctx, a, b, width, hue) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  let nx = -dy / length, ny = dx / length;
  if (nx + ny < 0) { nx = -nx; ny = -ny; }
  const half = width / 2;
  const gradient = ctx.createLinearGradient(
    a[0] - nx * half, a[1] - ny * half,
    a[0] + nx * half, a[1] + ny * half,
  );
  for (const [offset, l, c, alpha] of profile) {
    gradient.addColorStop(offset, tone(hue, l, c, alpha));
  }
  return gradient;
}

function visiblePath(vertices, progress) {
  if (vertices.length < 2 || progress <= 0) return [];
  const lengths = vertices.slice(1).map(([x,y], i) =>
    Math.hypot(x - vertices[i][0], y - vertices[i][1]));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * Math.min(1, progress);
  const visible = [vertices[0]];
  for (let i = 0; i < lengths.length && remaining > 0; i++) {
    const length = lengths[i];
    if (length < 1e-6) continue;
    const a = vertices[i], b = vertices[i + 1];
    const fraction = Math.min(1, remaining / length);
    visible.push([a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction]);
    remaining -= length;
  }
  return visible;
}

function trace(ctx, vertices) {
  ctx.beginPath();
  ctx.moveTo(...vertices[0]);
  for (const point of vertices.slice(1)) ctx.lineTo(...point);
}

function contactShadow(ctx, weight) {
  ctx.shadowColor = 'rgba(28, 48, 64, 0.24)';
  ctx.shadowBlur = weight * 0.26;
  ctx.shadowOffsetX = weight * 0.10;
  ctx.shadowOffsetY = weight * 0.17;
}

export function createAcrylicPen(ctx) {
  function path(vertices, color, weight = 12, progress = 1, dash = []) {
    const drawn = visiblePath(vertices, progress);
    if (drawn.length < 2 || weight <= 0) return;
    const hue = hueOf(color);
    ctx.save();
    ctx.lineWidth = weight;
    ctx.lineJoin = 'round';
    ctx.lineCap = dash.length ? 'butt' : 'round';
    ctx.setLineDash(dash);
    ctx.lineDashOffset = 0;
    // A translucent edge connects adjoining strip segments and provides contact depth.
    contactShadow(ctx, weight);
    ctx.strokeStyle = tone(hue, 0.49, 0.085, 0.38);
    trace(ctx, drawn);
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    let distance = 0;
    for (let i = 1; i < drawn.length; i++) {
      const a = drawn[i - 1], b = drawn[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 1e-6) continue;
      ctx.lineCap = 'butt';
      ctx.lineDashOffset = distance;
      ctx.strokeStyle = crossSection(ctx, a, b, weight, hue);
      trace(ctx, [a,b]);
      ctx.stroke();
      distance += length;
    }
    ctx.restore();
  }

  function arrow(a, b, color, progress = 1, weight = 12) {
    const t = Math.min(1, Math.max(0, progress));
    const dx = (b[0] - a[0]) * t, dy = (b[1] - a[1]) * t;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.5 || weight <= 0) return;
    const ux = dx / distance, uy = dy / distance;
    const tip = [a[0] + dx, a[1] + dy];
    const head = Math.min(weight * 3.2, distance * 0.44);
    const base = [tip[0] - ux * head, tip[1] - uy * head];
    const half = head * 0.47;
    const shaftEnd = [tip[0] - ux * head * 0.82, tip[1] - uy * head * 0.82];
    path([a,shaftEnd], color, weight);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...tip);
    ctx.lineTo(base[0] - uy * half, base[1] + ux * half);
    ctx.lineTo(base[0] + uy * half, base[1] - ux * half);
    ctx.closePath();
    contactShadow(ctx, weight);
    ctx.fillStyle = crossSection(ctx, base, tip, half * 2, hueOf(color));
    ctx.fill();
    ctx.restore();
  }

  function dot(x, y, radius, color, progress = 1) {
    const r = radius * Math.max(0, Math.min(1, progress));
    if (r < 0.5) return;
    const hue = hueOf(color);
    const gradient = ctx.createRadialGradient(x - r * 0.30, y - r * 0.35, 0, x, y, r);
    gradient.addColorStop(0, tone(hue, 0.89, 0.04, 0.92));
    gradient.addColorStop(0.58, tone(hue, lightness, chroma, opacity));
    gradient.addColorStop(0.9, tone(hue, 0.55, 0.09, 0.93));
    gradient.addColorStop(1, tone(hue, 0.49, 0.085, 0.93));
    ctx.save();
    contactShadow(ctx, r * 1.4);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function circle(x, y, radius, color, weight = 12, progress = 1, dash = []) {
    if (radius <= 0) return;
    const samples = 80;
    const vertices = Array.from({ length: samples + 1 }, (_, i) => {
      const angle = i / samples * Math.PI * 2;
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
    });
    path(vertices, color, weight, progress, dash);
  }

  return { path, arrow, dot, circle };
}
