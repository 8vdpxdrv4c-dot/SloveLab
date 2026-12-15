import { paperStage, clamp01 as clip } from './paper-stage.js';

const ink = '#43595e', faint = '#a5b6b8', copper = '#ae5a20', amber = '#efb15b';
const sea = '#007a76', mint = '#60c8b8', blue = '#285e9c', coral = '#c03c23';
const part = (t, a, b) => clip((t - a) / (b - a));
const groups = ['甲', '乙', '丙'];

// Close the outline before filling a measured length from the left.
function bar(p, x, y, w, h, edge, fill, t) {
  if (!t) return;
  const a = y - h/2, b = y + h/2;
  p.path([[x,a],[x+w,a],[x+w,b],[x,b],[x,a]], edge, 5, clip(2*t));
  p.ctx.fillStyle = fill;
  p.ctx.fillRect(x,a,w*clip(2*t-1),h);
}

function comparison(p, s, d) {
  const { tag, path, dot, anchor } = p;
  dot(65,58,17,copper);
  tag('metalKey','合金质量 / mg',280,58,53);
  dot(533,58,17,sea);
  tag('gasKey','氢气体积 / mL',751,58,53);
  const x = 141;
  groups.forEach((g,i) => {
    const y = 210 + i*245, t = clip(s.rows - i);
    tag('group'+i,g,63,y,66);
    path([[x,y-78],[x,y+78]],ink,5);
    const w = 650*d.mass[i]/d.maxMass, h = 650*d.gas[i]/d.maxGas;
    bar(p,x,y-40,w,46,copper,amber,part(t,0,.41));
    tag('m'+i,String(d.mass[i]),x+w+69,y-40,51,part(t,.33,.5));
    bar(p,x,y+40,h,46,sea,mint,part(t,.47,.9));
    tag('v'+i,String(d.gas[i]),x+h+69,y+40,51,part(t,.84,1));
    anchor('gas'+i,x+h,y+68);
  });
  path([[924,495],[949,495],[949,740],[924,740]],sea,8,clip(s.same*1.6));
  tag('limit','相同的产氢上限',500,886,63,part(s.same,.55,1));
  path([[245,935],[755,935]],sea,6,part(s.same,.7,1));
}

function consumed(p,s,d) {
  const { path, tag, anchor } = p;
  const x = 140, scale = 760/d.maxMass, stop = x + scale*d.required;
  tag('massKey','合金质量（mg）',500,51,56);
  groups.forEach((g,i) => {
    const y = 222 + i*241, w = d.mass[i]*scale;
    const used = Math.min(d.mass[i],d.required), filled = used*scale;
    const t = i === 0 ? s.reference : clip(s.used-(i-1));
    const r = i === 0 ? 0 : clip(s.left-(i-1));
    tag('batch'+i,g,62,y,67);
    bar(p,x,y,w,76,copper,'#f9e3bf',1);
    tag('added'+i,String(d.mass[i]),x+w-30,y-85,54);
    bar(p,x,y,filled,76,sea,mint,t);
    tag('spent'+i,'反应 '+used+' mg',x+filled/2,y+88,48,part(t,.68,1));
    if (i) {
      const gap = w-filled;
      for (let k=0; k<gap; k+=21) {
        const len = Math.min(29,gap-k);
        path([[stop+k,y+34],[stop+k+len,y-34]],copper,6,clip(r*2-k/gap));
      }
      tag('extra'+i,'余 '+(d.mass[i]-used),stop+gap/2,y,44,part(r,.68,1));
    }
    anchor('used'+i,x+filled,y+41);
  });
  path([[stop,382],[stop,748]],sea,6,s.guide,[12,12]);
  anchor('excess',stop+(d.mass[1]-d.required)*scale/2,510);
  tag('short','乙组盐酸不足',500,910,65,part(s.left,1.55,2));
  path([[280,948],[720,948]],coral,6,part(s.left,1.72,2));
}

// One pair represents one mmol of H2. Trace the two H+ equivalents below it.
function acid(p,s,d) {
  const { tag, path, dot, arrow } = p;
  tag('maxGas','乙组产氢 '+d.maxGas+' mL',500,48,61);
  const n = d.hydrogen[1];
  tag('gasN',n+' mmol H₂',500,141,57,clip(4*s.pairs));
  for (let i=0; i<n; i++) {
    const x = 126 + (i%5)*187, y = 222 + Math.floor(i/5)*74;
    const pair = clip(s.pairs*n-i), ions = clip(s.ions*n-i);
    path([[x-27,y],[x+27,y]],sea,10,pair);
    for (const side of [-1,1]) {
      const a = x+side*27, b = x+side*36;
      dot(a,y,26,sea,pair); dot(a,y,19,mint,pair);
      const k = clip(ions*2-(side>0 ? 1 : 0));
      dot(b,y+338,27,copper,k); dot(b,y+338,21,amber,k);
      path([[b-10,y+338],[b+10,y+338]],ink,5,k);
      path([[b,y+328],[b,y+348]],ink,5,k);
    }
  }
  arrow([428,410],[428,516],ink,s.double,10);
  tag('twice','× 2',545,460,63,s.double);
  tag('acidN',2*n+' mmol H⁺',500,788,58,part(s.ions,.8,1));
  path([[115,845],[885,845]],sea,6,clip(s.conc*2));
  tag('acidVol',d.volume.toFixed(1)+' mL 盐酸',262,910,51,clip(3*s.conc));
  arrow([482,910],[573,910],sea,part(s.conc,.25,.7),9);
  tag('acidC',(2*n/d.volume).toFixed(2)+' mol/L',763,910,56,part(s.conc,.62,1));
}

function balances(p,s,d) {
  const { tag, path, arrow, dot } = p;
  tag('sample','甲组 · '+d.mass[0]+' mg 合金',500,52,60);
  for (const i of [0,1]) {
    const x = i ? 756 : 244, color = i ? copper : blue;
    const t = clip(s.variables*2-i);
    path([[500,102],[500,129],[x,129],[x,180]],color,7,clip(1.4*t));
    tag('species'+i,i?'Al · y mmol':'Mg · x mmol',x,235,57,part(t,.62,1));
    const a = clip(s.massEq*2-i);
    arrow([x,290],[x,370],color,a,9);
    tag('weight'+i,i?'27y mg':'24x mg',x,422,61,part(a,.5,1));
    const k = i ? s.al : s.mg;
    const count = 2+i;
    for (let j=0; j<count; j++) {
      const cx = x+83*(j-(count-1)/2), f = clip(k*count-j);
      dot(cx,578,32,color,f);
      path([[cx-12,578],[cx+12,578]],'#ffffff',6,f);
      path([[cx,566],[cx,590]],'#ffffff',6,f);
    }
    tag('ions'+i,i?'3y mmol':'2x mmol',x,675,59,part(k,.72,1));
    path([[x,729],[x,765],[500,765]],color,6,clip(1.4*s.sum));
  }
  path([[500,765],[500,810]],ink,6,part(s.sum,.71,1));
  tag('plusMass','+',500,422,60,part(s.massEq,.4,.65));
  path([[64,500],[936,500]],faint,4,s.total,[15,14]);
  tag('hUsed','消耗 H⁺  '+(2*d.hydrogen[0])+' mmol',500,890,56,s.total);
}

function eliminate(p,s,d) {
  const { tag, path, dot } = p;
  const n = 2*d.hydrogen[0], mass = d.mass[0];
  const x = (mass-9*n)/6, y = (n-2*x)/3;
  const row = (id,j,terms,t) => {
    terms.forEach((term,i) => {
      if (term) tag(id+i,term,[196,363,526,680,837][i],j,65,t);
    });
  };
  tag('title','消去铝的物质的量',500,57,58);
  row('eq1',222,['24x','+','27y','=',String(mass)],1);
  row('eq2',365,['2x','+','3y','=',String(n)],1-clip(2*s.times));
  row('eq3',365,['18x','+','27y','=',String(9*n)],part(s.times,.5,1));
  tag('factor','×9',68,365,42,Math.sin(Math.PI*s.times));
  for (const j of [222,365]) path([[445,j+39],[606,j-39]],coral,9,clip(s.cancel*2-(j===365?1:0)));
  path([[35,365],[91,365]],ink,9,clip(s.diff*4));
  path([[35,450],[945,450]],ink,7,part(s.diff,.1,.6));
  row('eq4',528,['6x','','','=',String(mass-9*n)],part(s.diff,.55,1));
  for (const [i,v] of [x,y].entries()) {
    const t = i ? s.y : s.x, yy = 666+i*110;
    tag('solve'+i,(i?'Al   y = ':'Mg   x = ')+v,235,yy,56,clip(t*2));
    for (let j=0; j<v; j++) dot(500+88*j,yy,30,i?copper:blue,clip(v*t-j));
  }
  tag('ratio','Mg  ∶  Al   =   '+(x/y)+'  ∶  1',500,896,65,s.ratio);
  path([[190,947],[810,947]],sea,7,part(s.ratio,.4,1));
}

export function buildAlloyHydrogen({mass,gas,volume,molar}) {
  const maxGas = Math.max(...gas);
  const hydrogen = gas.map(ml => (10*ml)/(10*molar));
  const data = { mass, gas, volume, hydrogen, maxGas, maxMass: Math.max(...mass),
    required: mass[0]*maxGas/gas[0] };
  const pages = [comparison,consumed,acid,balances,eliminate];
  return paperStage({
    name: 'alloy-hydrogen',
    initial: { page:0, rows:0, same:0, reference:0, used:0, guide:0, left:0,
      pairs:0, double:0, ions:0, conc:0, variables:0, massEq:0, total:0, mg:0,
      al:0, sum:0, times:0, cancel:0, diff:0, x:0, y:0, ratio:0 },
    anchors: { plateau:[949,618], acidGas:[916,365], twice:[428,491], hydrogen:[922,709],
      concentration:[904,845], sample:[500,129], weight:[865,478], protons:[500,808],
      magnesium:[332,578], aluminium:[895,578], join:[500,765],
      multiply:[925,366], cancel:[610,275], difference:[907,450],
      xCount:[929,666], yCount:[929,776], ratio:[810,947] },
    draw(p,s) { pages[s.page](p,s,data); },
  });
}
