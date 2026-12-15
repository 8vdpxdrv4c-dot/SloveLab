import { paperStage, clamp01 } from './paper-stage.js';
import { mountKnowledgePoints } from './knowledge-points.js';

const teal = '#206d67';
const amber = '#bb791a';
const ochre = '#a94d28';
const graphite = '#485861';
const lerp = (a, b, t) => a + (b-a)*t;

function refinery({ ctx, path, arrow, tag }, { separate, refine }) {
  const temperature = ctx.createLinearGradient(0, 160, 0, 735);
  temperature.addColorStop(0, '#d9edf0');
  temperature.addColorStop(1, '#f2bc79');
  ctx.fillStyle = temperature;
  ctx.beginPath();
  ctx.roundRect(298, 151, 220, 638, 36);
  ctx.fill();
  ctx.strokeStyle = graphite;
  ctx.lineWidth = 7;
  ctx.stroke();
  tag('column', '分馏塔', 409, 81, 70);
  tag('cool', '较冷', 400, 206, 51);
  tag('warm', '较热', 400, 728, 51);
  tag('crude', '原油', 108, 710, 57);
  arrow([65, 650], [294, 650], ochre, 1, 12);
  for (const y of [285, 387, 489, 591, 671]) path([[322, y], [495, y]], '#72898b', 5);
  arrow([409, 671], [409, 259], '#a44d26', separate, 9);
  for (const [i, y, name] of [[0, 278, '低沸程馏分'], [1, 435, '中沸程馏分'], [2, 618, '较高沸程馏分']]) {
    const amount = clamp01(separate*3 - i);
    const color = i === 2 ? ochre : teal;
    arrow([521, y], [912, y], color, amount, i === 2 ? 14 : 9);
    tag('fraction' + i, name, 716, y - 52, 54, amount);
  }
  arrow([716, 654], [716, 825], ochre, refine, 11);
  tag('refine', '再精制', 850, 737, 49, refine);
  tag('oil', '液状石蜡', 716, 887, 68, refine);
}

const chainRows = [210, 350, 490, 630, 770];
const fixedOil = [[183,258],[425,287],[662,264],[118,406],[364,427],[569,396],
  [230,562],[560,539],[178,680],[410,706],[645,685]];
const routes = [
  [[332,275],[420,300],[394,268],[548,284],[629,290],[759,276]],
  [[227,418],[321,442],[296,391],[463,408],[538,438],[759,418]],
  [[308,552],[398,576],[374,532],[488,569],[619,550],[759,560]],
  [[316,686],[430,664],[405,714],[553,703],[645,720],[759,702]],
];

function chainY(row, x) {
  return row + 21*Math.sin(x/67 + row/72) + 11*Math.sin(x/24);
}

function pointOnRoute(points, amount) {
  const u = clamp01(amount) * (points.length-1);
  const i = Math.min(points.length-2, Math.floor(u));
  return [lerp(points[i][0], points[i+1][0], u-i), lerp(points[i][1], points[i+1][1], u-i)];
}

function polymer({ ctx, tag, path, dot, anchor }, { panel, attraction, migrate, transfer }) {
  const contact = panel === 2;
  const boundary = 760;
  ctx.fillStyle = '#e3f0e8';
  ctx.fillRect(55, 144, boundary-55, 681);
  path([[boundary,144],[boundary,825]], '#507d75', 7);
  tag('sebs', 'SEBS 内部', 405, 85, 65);
  tag('surface', '玩具表面', boundary, 869, 46);
  if (contact) {
    const skin = ctx.createLinearGradient(boundary,0,942,0);
    skin.addColorStop(0, '#efc5ab');
    skin.addColorStop(1, '#f9e5d3');
    ctx.fillStyle = skin;
    ctx.fillRect(boundary+3, 144, 182, 681);
    path([[boundary+4,144],[boundary+4,825]], '#a56649', 5);
    tag('skin', '皮肤', 856, 85, 55);
    if (transfer > 0) {
      path([[783,233],[783,744]], '#f3a939', 23, transfer);
    }
  }
  for (const [i, row] of chainRows.entries()) {
    const line = Array.from({ length: 83 }, (_, j) => {
      const x = 71 + j*8;
      return [x, chainY(row, x)];
    });
    path(line, teal, 8);
    for (const x of [87 + (i%2)*54, 690 - (i%2)*38]) dot(x, chainY(row, x), 19, graphite);
  }
  for (const [x,y] of fixedOil) dot(x, y, 10, '#d39538');
  if (!contact) {
    for (const [x,y,row] of [[183,258,210],[425,287,350],[364,427,490],[560,539,490]]) {
      path([[x,y],[x,chainY(row,x)]], '#a96327', 5, attraction, [9,8]);
    }
    tag('dispersion', '范德华力', 397, 868, 53, attraction);
  }
  routes.forEach((route, i) => {
    const travel = contact ? clamp01(migrate * 1.18 - i*.06) : 0;
    const p = pointOnRoute(route, travel);
    const [x, y] = i < 3 ? [p[0]+38*transfer, p[1] + (i%2 ? 20 : -16)*transfer] : p;
    if (contact && i === 2) {
      path(route, '#b58442', 4, travel, [8, 11]);
      anchor('particle', x, y-25);
    }
    dot(x, y, 12, amber);
    dot(x-2, y-3, 4, '#f6cf70');
  });
  path([[138,938],[181,938]], teal, 8);
  tag('chainKey', '链段', 246, 938, 45);
  dot(380, 938, 12, graphite);
  tag('domainKey', '苯乙烯链段区', 550, 938, 41);
  dot(741, 938, 11, amber);
  tag('oilKey', '石蜡分子', 860, 938, 43);
}

function specimen({ ctx, path, dot, arrow }, x, y, filled, progress, heated) {
  const w = 344, h = 86;
  // Compare the deformation qualitatively at the same load.
  const depth = progress * (filled ? 22 : 53);
  const bend = u => depth * (heated ? 4*u*(1-u) : Math.exp(-Math.pow((u-.5)*6, 2)));
  const edge = offset => Array.from({ length: 33 }, (_, i) => [x + w*i/32, y + offset + bend(i/32)]);
  const top = edge(0), bottom = edge(h);
  const outline = [...top, ...bottom.slice().reverse(), top[0]];
  ctx.fillStyle = '#bfded1';
  ctx.beginPath();
  outline.forEach(([px,py], i) => i ? ctx.lineTo(px,py) : ctx.moveTo(px,py));
  ctx.fill();
  path(outline, teal, 6);
  if (filled) {
    for (const [u,v] of [[.09,.28],[.26,.72],[.42,.39],[.59,.68],[.74,.33],[.91,.69]]) {
      const px = x + u*w, py = y + v*h + bend(u);
      path([[px-10,py],[px,py-9],[px+10,py],[px,py+9],[px-10,py]], graphite, 7);
      dot(px, py, 7, '#87979b');
    }
  }
  arrow([x+w/2,y-107], [x+w/2,y-9+bend(.5)], ochre, progress, 12);
  if (heated) {
    path([[x,y+h+42],[x+39,y+h+42],[x+20,y+h]], graphite, 6);
    path([[x+w-39,y+h+42],[x+w,y+h+42],[x+w-20,y+h]], graphite, 6);
  }
}

function filler(pen, { indent, heat }) {
  const { tag, dot, path } = pen;
  tag('plain', '原材料', 268, 84, 62);
  tag('filled', '加碳酸钙', 731, 84, 62);
  tag('load', '相同按压', 500, 173, 52);
  specimen(pen, 96, 304, false, indent, false);
  specimen(pen, 559, 304, true, indent, false);
  path([[72,530],[931,530]], '#859b96', 4, 1, [15,12]);
  tag('heatedLoad', '同温、同载荷', 500, 580, 52);
  specimen(pen, 96, 724, false, heat, true);
  specimen(pen, 559, 724, true, heat, true);
  dot(339, 934, 10, graphite);
  tag('fillerKey', '碳酸钙颗粒', 500, 934, 48);
}

export function buildSebsParaffin() {
  // A published component also works with a site running the earlier demo engine.
  if (window.__JIETI_SITE_COMPONENT__ && window.__JIETI_PROBLEM__?.scene?.type === 'sebs-paraffin') {
    mountKnowledgePoints(window.__JIETI_PROBLEM__);
  }
  return paperStage({
    name: 'sebs-paraffin',
    initial: { panel: 0, separate: 0, refine: 0, attraction: 0, migrate: 0, transfer: 0, indent: 0, heat: 0 },
    anchors: {
      column: [290, 420], fraction: [546, 618], oil: [642, 820],
      chain: [107, 344], force: [396, 305], particle: [308, 527], surface: [760, 846], skin: [824, 211],
      filler: [908, 360], indent: [726, 251], heat: [725, 660],
    },
    draw(pen, state) {
      if (state.panel === 0) refinery(pen, state);
      else if (state.panel === 3) filler(pen, state);
      else polymer(pen, state);
    },
  });
}
