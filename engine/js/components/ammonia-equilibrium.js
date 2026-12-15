import { paperStage, clamp01 as clamp } from './paper-stage.js';

const xs = [151, 500, 849];
const ink = '#43554f', red = '#c24028';
const pigments = [
  ['#205c9d','#76bfea'],
  ['#b05f16','#f0c56b'],
  ['#087060','#71d9b5']
];
const part = (v,i,n) => clamp(n*v-i);
const num = n => String(+n.toFixed(6));

function atom(p,x,y,r,nitrogen) {
  const gradient=p.ctx.createRadialGradient(x-r*.32,y-r*.4,r*.06,x,y,r);
  gradient.addColorStop(0,nitrogen?'#d3f5ff':'#ffffff');
  gradient.addColorStop(.5,nitrogen?'#488cc7':'#fff2c8');
  gradient.addColorStop(1,nitrogen?'#183c79':'#d89a3b');
  p.dot(x,y,r+3,nitrogen?'#183965':'#945a29');
  p.dot(x,y,r,gradient);
}

// The balanced reaction is given. Keep the same molecular key on every page.
function reactionKey(p) {
  const {tag,path}=p;
  for(const y of [97,112,127]) path([[108,y],[194,y]],ink,8);
  for(const x of [92,210]) atom(p,x,112,43,true);
  tag('plus','+',325,112,93);
  for(const y of [47,112,177]){
    path([[453,y],[547,y]],ink,10);
    for(const x of [457,543]) atom(p,x,y,24,false);
  }
  path([[613,99],[711,99],[687,77]],ink,8);
  path([[711,126],[613,126],[637,148]],ink,8);
  for(const x of [790,908]){
    const points=[[x,48],[x-45,164],[x+45,164]];
    for(const end of points) path([[x,110],end],ink,9);
    atom(p,x,110,31,true);
    for(const [u,v] of points) atom(p,u,v,18,false);
  }
  ['N₂','3H₂','2NH₃'].forEach((name,i)=>tag('gas'+i,name,xs[i],262,70));
}

function changes(p,s,coeff,delta) {
  const {tag,path,arrow}=p;
  for(const [i,x] of xs.entries()){
    const k=Math.abs(coeff[i]), color=pigments[i][0];
    const t=[s.single,s.triple,s.product][i];
    const r=part(s.ratio,i,3);
    path([[x-99,319],[x+99,319]],color,6,r);
    tag('coef'+i,String(k),x,402,84,r);
    if(i>0) tag('colon'+i,'∶',x-175,402,76,r);
    arrow([x,466],[x,575],color,clamp(t*2.2),12);
    tag('change'+i,(delta[i]<0?'−':'+')+num(Math.abs(delta[i])),x,650,82,clamp(t*3-1));
    for(let j=0;j<k;j++){
      const start=x+(j-(k-1)/2)*79-28;
      path([[start,751],[start+56,751]],color,28,part(clamp(t*2-.85),j,k));
    }
    tag('verb'+i,delta[i]<0?'消耗':'生成',x,858,64,clamp(t*4-3));
  }
}

function inventory(p,s,initial,delta) {
  const {ctx,path,tag}=p;
  const top=350, base=790-238*s.compress, unit=(base-top)/Math.max(...initial);
  const amounts=initial.map((n,i)=>n+delta[i]*s.extent);
  for(const [i,x] of xs.entries()){
    const [dark,light]=pigments[i];
    const h=amounts[i]*unit*clamp(2*s.start-1), y=base-h;
    const y0=base-initial[i]*unit;
    const box=[[x-89,base],[x-89,top],[x+89,top],[x+89,base],[x-89,base]];
    path(box,'#6963539c',5,clamp(2*s.start));
    if(h>0){
      const shade=ctx.createLinearGradient(x-81,0,x+81,0);
      shade.addColorStop(0,dark); shade.addColorStop(.38,light); shade.addColorStop(1,dark);
      ctx.fillStyle=shade;
      ctx.fillRect(x-85,y,170,h);
      path([[x-85,y],[x+85,y]],dark,7);
    }
    if(y>y0 && s.extent>0){
      ctx.save();ctx.beginPath();ctx.rect(x-85,y0,170,y-y0);ctx.clip();
      for(let d=y0-180;d<y;d+=23) path([[x-85,d+170],[x+85,d]],dark+'88',6);
      ctx.restore();
      path([[x-85,y0],[x+85,y0]],dark,5,1,[11,9]);
    }
    // Label the exact endpoints only. Do not imply a measured kinetic curve.
    const stage=clamp(Math.abs(2*s.extent-1)*2-1);
    const n=s.extent<.5?initial[i]:initial[i]+delta[i];
    tag('amount'+i,num(n)+' mol',x,base+87,62,s.start*stage*(1-s.compress));
    tag('num'+i,num(n),x,base+87,73,s.compress);
    const f=clamp(s.fractions-i);
    path([[x-95,697],[x+95,697]],dark,7,clamp(2*f));
    tag('volume'+i,'V',x,765,70,clamp(2*f-1));
  }
  const level=base-unit*amounts[1];
  path([[589,level],[760,level]],ink,7,s.equal,[13,12]);
  p.anchor('equal',674,level);
  p.anchor('change',500,level);
  tag('units','浓度（mol/L）',500,902,58,clamp(s.fractions*2-5));
}

function quotient(p,s,eq) {
  const {path,tag}=p;
  const factor=(key,i,x,y,t)=>{
    tag('factor'+key,num(eq[i]),x,y-44,62,clamp(3*t));
    path([[x-75,y],[x+75,y]],pigments[i][0],6,clamp(3*t-1));
    tag('den'+key,'V',x,y+43,58,clamp(3*t-2));
  };
  const cols=[140,380,620,860];
  factor('a',2,380,421,part(s.numer,0,2));
  tag('by','×',500,421,56,part(s.numer,1,2));
  factor('b',2,620,421,part(s.numer,1,2));
  path([[40,532],[960,532]],ink,9,clamp(4*s.denom));
  cols.forEach((x,i)=>{
    const prog=part(clamp((s.denom-.15)/.85),i,4);
    factor('r'+i,i===0?0:1,x,642,prog);
    if(i>0) tag('by'+i,'×',x-120,642,56,prog);
  });
  for(const [j,x] of [380,620].entries()){
    const t=part(s.cancel,j,2);
    for(const y of [421,642]) path([[x-80,y+79],[x+80,y-79]],red,10,t);
  }
  for(const x of [140,860]) path([[x-49,729],[x+49,729]],red,9,s.invert);
  tag('equals','=',175,851,79,s.invert);
  tag('v2','V²',553,797,66,s.invert);
  path([[311,851],[795,851]],ink,7,s.invert);
  tag('left',num(eq[0])+' × '+num(eq[1]),553,910,66,s.invert);
  path([[306,945],[797,945]],pigments[2][0],8,s.finish);
}

export function buildAmmoniaEquilibrium({ nitrogen=1, hydrogen=3, ammonia=1.2 }={}) {
  const initial=[nitrogen,hydrogen,0], coeff=[-1,-3,2];
  const extent=ammonia/coeff[2];
  const delta=coeff.map(v=>v*extent), eq=initial.map((n,i)=>n+delta[i]);
  return paperStage({
    name:'ammonia-equilibrium',
    initial:{page:0,ratio:0,product:0,single:0,triple:0,start:0,extent:0,equal:0,
      compress:0,fractions:0,numer:0,denom:0,cancel:0,invert:0,finish:0},
    anchors:{
      ratio:[500,319],product:[849,561],single:[151,561],triple:[500,561],
      initial:[588,351],change:[500,350],equal:[674,614],volume:[500,555],nConc:[151,697],pairConc:[849,697],
      numerator:[620,421],denominator:[860,642],cancel:[620,592],invert:[860,729],answer:[787,945]
    },
    draw(p,s) {
      reactionKey(p);
      if(s.page===0) changes(p,s,coeff,delta);
      else if(s.page===1) inventory(p,s,initial,delta);
      else quotient(p,s,eq);
    }
  });
}
