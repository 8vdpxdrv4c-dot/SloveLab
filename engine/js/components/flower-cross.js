import { paperStage, clamp01 as clamp } from './paper-stage.js';

const green = '#275b47', ochre = '#ba7324';
const palette = {
  purple: ['#d9bcfa','#9145ca','#512082','#e7d0f6'],
  red: ['#ffaea2','#e7444b','#8d2133','#f9cebf'],
  white: ['#ffffff','#fffdf1','#557560','#c9dece'],
};
const types = ['purple','red','white'];
const names = ['紫','红','白'];
const part = (t,i,n) => clamp(n*t-i);

// The two loci segregate independently. Remove duplicate gametes from a homozygote;
// every remaining gamete has the same probability for these crosses.
function gametes(parent) {
  const a = [...new Set(parent.slice(0,2))], b = [...new Set(parent.slice(2))];
  return a.flatMap(x => b.map(y => x+y));
}
function cross(first, second) {
  return gametes(second).flatMap((v,row) => gametes(first).map((u,col) => {
    const genotype = [0,1].map(i => [u[i],v[i]].sort().join('')).join('');
    const color = genotype.startsWith('aa') ? 'white' : genotype.endsWith('bb') ? 'red' : 'purple';
    return { row, col, genotype, color };
  }));
}

function flower(p, x, y, r, kind, amount, foliage = false) {
  if (amount <= 0) return;
  const {ctx} = p;
  const [light, mid, rim] = palette[kind];
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(r/100,r/100);
  if (foliage) {
    for (const side of [-1,1]) {
      ctx.save();
      ctx.scale(side * clamp(amount*3),clamp(amount*3));
      ctx.fillStyle = '#40765b';
      ctx.beginPath(); ctx.moveTo(0,40);
      ctx.bezierCurveTo(35,32,82,41,109,97);
      ctx.bezierCurveTo(64,104,16,92,0,40); ctx.fill();
      p.path([[10,49],[88,88]],'#aaca82',4);
      ctx.restore();
    }
  }
  for(let i=0;i<6;i++) {
    const t=clamp(amount*2-i*.2);
    if(t<=0) continue;
    ctx.save();ctx.rotate(i*Math.PI/3+.12);ctx.scale(t,t);
    const satin = ctx.createLinearGradient(0,-8,0,-99);
    satin.addColorStop(0,rim);satin.addColorStop(.48,mid);satin.addColorStop(1,light);
    ctx.beginPath(); ctx.moveTo(0,0);
    ctx.bezierCurveTo(-25,-9,-65,-74,-24,-92);
    ctx.quadraticCurveTo(-12,-99,0,-90);
    ctx.quadraticCurveTo(15,-101,30,-89);
    ctx.bezierCurveTo(63,-65,28,-14,0,0);
    ctx.fillStyle=satin;ctx.fill();
    ctx.lineWidth=4;ctx.strokeStyle=rim;ctx.stroke();
    p.path([[0,-20],[-6,-58],[0,-81]],'#ffffff88',3);
    ctx.restore();
  }
  const centre=clamp(4*amount-3);
  p.dot(0,0,30,'#8c5419',centre);p.dot(0,0,25,'#f6b731',centre);
  for(let i=0;i<7;i++)p.dot(15*Math.cos(i*.898),15*Math.sin(i*.898),4,'#fff6a8',centre);
  ctx.restore();
}

function tick(p,x,y,ok,t) {
  if(ok) p.path([[x-29,y],[x-8,y+24],[x+32,y-29]],green,14,t);
  else {
    p.path([[x-20,y-20],[x+20,y+20]],'#95412d',10,clamp(t*2));
    p.path([[x+20,y-20],[x-20,y+20]],'#95412d',10,clamp(t*2-1));
  }
}

function branches(p,s){
  const {tag,path}=p;
  tag('first','A / a',500,65,74);
  for(const [x,y,text,k] of [[170,310,'aa',s.white],[670,310,'A_',s.color]]) {
    path([[500,120],[500,173],[x,173],[x,240]],green,8,k);
    tag('gate'+x,text,x,y,82,clamp(k*3-2));
  }
  path([[170,373],[170,575]],green,8,s.white);
  for(const [x,kind,text,t] of [[490,'purple','B_',s.purple],[828,'red','bb',s.red]]) {
    path([[670,365],[670,416],[x,416],[x,456]],green,8,t);
    tag('second'+x,text,x,518,78,clamp(t*3-1));
    path([[x,574],[x,616]],green,7,clamp(t*3-2));
    flower(p,x,705,109,kind,clamp(t*2-1),true);
    tag('name'+x,kind==='purple'?'紫花':'红花',x,894,63,clamp(t*4-3));
  }
  flower(p,170,705,109,'white',clamp(2*s.white-1),true);
  tag('whiteName','白花',170,894,63,clamp(4*s.white-3));
}

function deduce(p,s,parent) {
  const {tag,path}=p;
  flower(p,500,113,104,'purple',1,true);
  tag('parent','甲  A_B_',500,285,72);
  for(const [x,kind,offspring,gene,t] of [[239,'white','aa','Aa',s.geneA],[761,'red','bb','Bb',s.geneB]]){
    path([[500,351],[500,393],[x,393],[x,442]],green,7,clamp(t*3));
    flower(p,x-77,532,81,kind,clamp(2.6*t-.6));
    tag('child'+x,offspring,x+84,532,73,clamp(3*t-1));
    p.arrow([x,629],[x,701],ochre,clamp(t*3-1.5),10);
    tag('gene'+x,gene,x,755,84,clamp(t*4-3));
  }
  for(const x of [239,761])path([[x,816],[x,891],[x===239?309:691,891]],green,7,s.join);
  tag('answer',parent,500,890,93,s.join);
}

function selfSquare(p,s,eggs,cells) {
  const {ctx,tag,path} = p;
  const x0=163,y0=113,w=204,h=170;
  const lines=[];
  for(let i=0;i<=4;i++){
    lines.push([[x0,y0+i*h],[x0+w*4,y0+i*h]]);
    lines.push([[x0+i*w,y0],[x0+i*w,y0+h*4]]);
  }
  lines.forEach((segment,i)=>path(segment,green,i<2||i>=8?7:4,part(s.grid,i,10)));
  tag('times','×',80,59,66,s.grid);
  eggs.forEach((egg,i)=>{
    tag('column'+i,egg,x0+(i+.5)*w,59,63,part(s.headers,i,4));
    tag('row'+i,egg,80,y0+(i+.5)*h,63,part(s.headers,i,4));
  });
  for (const [j,kind] of types.entries()){
    const group=cells.filter(c=>c.color===kind);
    group.forEach(({row,col,genotype},i)=>{
      const t=part(s[kind],i,group.length);
      if(!t)return;
      const x=x0+col*w, y=y0+row*h;
      ctx.fillStyle=palette[kind][3];
      ctx.fillRect(x+6,y+6,(w-12)*t,h-12);
      flower(p,x+w/2,y+53,43,kind,clamp(t*1.4));
      tag('cell'+row+col,genotype,x+w/2,y+128,48,clamp(t*2-1));
    });
    const done=clamp(s[kind]*4-3);
    flower(p,60+327*j,888,46,kind,done);
    tag('count'+j,names[j]+' '+group.length,202+327*j,887,68,done);
  }
  const arc=Array.from({length:65},(_,i)=>[877+92*Math.cos(i*Math.PI/32),708+74*Math.sin(i*Math.PI/32)]);
  path(arc,ochre,7,s.last);
}

function compare(p,s,options){
  const {tag,path}=p;
  tag('half','Aa × aa',187,64,55);
  p.arrow([340,64],[453,64],green,s.filter,8);
  tag('only','只看有色的一半',719,64,56,s.filter);
  const rowY=[274,523,772];
  for (const [i,option] of options.entries()){
    const t=clamp(s.rows-i), y=rowY[i];
    if(t<=0) continue;
    path([[27,y-118],[966,y-118]],'#617d6a99',4,clamp(t*4));
    tag('choice'+i,option.parent,146,y,65,clamp(t*4));
    const purple=option.colors.filter(c=>c==='purple').length;
    for (let j=0;j<4;j++)flower(p,348+110*j,y,51,option.colors[j],clamp(t*7-j-1));
    tag('share'+i,purple===4?'全紫':purple===2?'1∶1':'3∶1',824,y,60,clamp(t*5-3));
    tick(p,953,y,purple===2,clamp(t*6-5));
  }
  path([[38,906],[959,906]],ochre,10,s.match);
}

function verify(p,s,eggs,test,first,second) {
  const {tag,path,arrow}=p;
  tag('pair','甲 '+first+' × 乙 '+second,500,65,67,clamp(3*s.pair));
  path([[47,139],[953,139]],green,5,clamp(3*s.pair-1));
  eggs.forEach((g,i)=>{
    const x=138+241*i, t=clamp(4*s.pair-i*.38-1.8);
    tag('egg'+i,g,x,215,76,t);
    tag('tester'+i,'+ '+gametes(second)[0],x,313,59,t);
    arrow([x,372],[x,436],green,t,9);
  });
  test.forEach(({col,genotype,color})=>{
    const x=138+241*col, t=clamp(s.children-col);
    tag('child'+col,genotype,x,502,60,clamp(2*t));
    flower(p,x,650,91,color,clamp(1.5*t-.5),true);
  });
  const counts=types.map(kind=>test.filter(item=>item.color===kind).length);
  path([[46,802],[954,802]],ochre,8,clamp(s.total*2));
  tag('ratio','紫∶红∶白 = '+counts.join('∶'),500,895,67,clamp(s.total*2-1));
}

export function buildFlowerCross({ first='AaBb', second='aabb' }={}) {
  const eggs=gametes(first), cells=cross(first,first), test=cross(first,second);
  // Normalize the conditional proportions to four flowers per row for direct comparison.
  const options=['aaBB','aaBb','aabb'].map(parent=>{
    const colors=cross(first,parent).map(c=>c.color).filter(k=>k!=='white');
    return {parent, colors:Array.from({length:4},(_,i)=>colors[i%colors.length]).sort()};
  });
  return paperStage({
    name:'flower-cross',
    initial:{page:0, white:0, color:0, purple:0, red:0, geneA:0, geneB:0, join:0,
      grid:0, headers:0, last:0, filter:0, rows:0, match:0, pair:0, children:0, total:0},
    anchors:{
      gate:[500,173], whiteGate:[170,525], colorGate:[670,365], purpleGate:[490,605], redGate:[828,605],
      recessiveA:[239,642], recessiveB:[761,642], parent:[310,891],
      grid:[163,113], gamete:[673,109], purpleCount:[105,888], redCount:[432,888], whiteCount:[759,888],
      double:[952,665], focus:[412,64], allPurple:[728,274], threeOne:[728,523], equal:[728,772],
      match:[825,906], pair:[500,139], coloredPair:[261,630], whitePair:[739,630], total:[500,802]
    },
    draw(p,s) {
      if(s.page===0) branches(p,s);
      else if(s.page===1) deduce(p,s,first);
      else if(s.page===2) selfSquare(p,s,eggs,cells);
      else if(s.page===3) compare(p,s,options);
      else verify(p,s,eggs,test,first,second);
    }
  });
}
