import { paperStage, clamp01 as clamp } from './paper-stage.js';

const teal = '#087c83', rust = '#b64a27', amber = '#b5740e';
const phase = (t,a,b) => clamp((t-a)/(b-a));

// Draw the given leaf on paper. The two arrows indicate processes inside the leaf.
function leafInLight({ctx,path,dot}) {
  const sun = ctx.createRadialGradient(104,95,8,104,95,111);
  sun.addColorStop(0,'#ffca4b'); sun.addColorStop(1,'#f9c94800');
  dot(104,95,112,sun);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6, ray=r=>[104+r*Math.cos(a),95+r*Math.sin(a)];
    path([ray(64),ray(85)],'#db9320',8);
  }
  dot(104,95,48,'#ea9824'); dot(104,95,42,'#ffd654');
  path([[53,424],[105,364],[194,300]],'#255642',20);
  path([[53,421],[103,363],[194,300]],'#94ab4d',7);
  const blade=ctx.createLinearGradient(80,375,359,53);
  blade.addColorStop(0,'#235944'); blade.addColorStop(.56,'#549547'); blade.addColorStop(1,'#adca48');
  ctx.beginPath(); ctx.moveTo(106,363);
  ctx.bezierCurveTo(16,174,249,157,373,45);
  ctx.bezierCurveTo(391,235,369,428,106,363);
  ctx.fillStyle=blade; ctx.fill(); ctx.strokeStyle='#295f3b';ctx.lineWidth=6;ctx.stroke();
  ctx.beginPath();ctx.moveTo(106,363);
  ctx.bezierCurveTo(203,290,304,174,373,45);
  ctx.bezierCurveTo(391,235,369,428,106,363);
  ctx.fillStyle='#14482655';ctx.fill();
  for(const [x,y,u,v,w,z] of [[145,331,130,245,250,343],[199,280,196,194,313,288],
    [251,220,253,164,343,216],[300,156,300,135,351,140]]){
    path([[u,v],[x,y],[w,z]],'#d0e991ad',5);
  }
  ctx.beginPath();ctx.moveTo(106,363);ctx.bezierCurveTo(203,290,304,174,365,65);
  ctx.lineWidth=8;ctx.strokeStyle='#daeb90';ctx.stroke();
}

function bar(p,x,y,w,h,ink,light,t) {
  if (t<=0) return;
  p.path([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],ink,7,clamp(t*2.2));
  const fill=p.ctx.createLinearGradient(x,y,x+w,y+h);
  fill.addColorStop(0,light);fill.addColorStop(1,ink);
  p.ctx.fillStyle=fill;
  p.ctx.fillRect(x+3,y+3,(w-6)*phase(t,.46,1),h-6);
}

function oxygenBudget(p,s,produced,used) {
  const {path,tag,arrow,ctx}=p;
  leafInLight(p);
  const x=68,w=864,y=578,h=115, edge=x+w*(produced-used)/produced;
  for(const [key,start,end,text,ink] of [
    ['gross',[415,180],[932,180],'产氧 '+produced+' mg',teal],
    ['resp',[932,284],[415,284],'耗氧 '+used+' mg',rust]
  ]){
    const t=s[key];
    arrow(start,end,ink,clamp(t*2),16);
    tag(key,text,674,key==='gross'?92:371,69,phase(t,.18,.61));
  }
  const g=phase(s.gross,.32,1);
  bar(p,x,y,w,h,teal,'#75daca',g);
  path([[x,y-41],[x,y-67],[x+w,y-67],[x+w,y-41]],teal,7,g);
  tag('full',produced+' mg',460,442,60,g);
  const cut=phase(s.resp,.35,1);
  if(cut>0){
    ctx.save();
    ctx.beginPath();ctx.rect(x+w-(x+w-edge)*cut,y,x+w-edge,h);ctx.clip();
    ctx.fillStyle='#f7ba7c';ctx.fillRect(edge,y,x+w-edge,h);
    for(let i=edge-h;i<x+w;i+=29)path([[i,y+h],[i+h,y]],'#bd552a',10);
    ctx.restore();
    path([[edge,y-12],[edge,y+h+12]],rust,9,cut);
    tag('deduct','−'+used+' mg',(x+w+edge)/2,y+h/2,59,phase(cut,.42,1));
  }
  path([[x,y+h+32],[x,y+h+76],[edge,y+h+76],[edge,y+h+32]],teal,8,clamp(s.net*1.6));
  tag('remaining','净放氧 '+(produced-used)+' mg',(x+edge)/2,870,75,phase(s.net,.48,1));
}

// Equal-height strips are split into the same number of shares. Width encodes mass.
function equivalents(p,s,net) {
  const {ctx,tag,path,arrow}=p;
  const oxygen=6*32, sugar=6*12+12+6*16;
  const fraction=net/oxygen, splitY=700-360*fraction;
  const units=s.mg;
  const pair=(y,t)=>{
    path([[427,y],[573,y]],'#605740',6,t,[14,14]);
    p.dot(427,y,9,'#605740',t);p.dot(573,y,9,'#605740',t);
  };
  for(const [k,c,name,n,m,ink,light,t] of [
    ['o',234,'氧气',6,oxygen,teal,'#77d5c5',s.oxygen],
    ['g',766,'葡萄糖',1,sugar,amber,'#f8cf62',s.glucose]
  ]){
    const w=m*1.8, x=c-w/2;
    tag(k+'Name',name,c,60,74);
    tag(k+'Mol',n+' mol',c,171,69,s.moles*(1-units));
    tag(k+'Gram',m+' g',c,283,76,clamp(2*t)*(1-units));
    tag(k+'Mg',m+' mg',c,226,76,units);
    bar(p,x,340,w,360,ink,light,phase(t,.15,1));
    if(s.split>0){
      for(let i=1;i*net<oxygen;i++){
        const y=700-360*i*fraction;
        path([[x+3,y],[x+w-3,y]],'#fff6db',9,clamp(s.split*(oxygen/net-1)-i+1));
      }
      ctx.fillStyle='#fff5dbbb';
      ctx.fillRect(x+3,343,w-6,(splitY-343)*s.pick);
      path([[x,splitY],[x+w,splitY],[x+w,700],[x,700],[x,splitY]],ink,10,s.pick);
    }
    const show=k==='o'?s.pick:s.result;
    arrow([c,726],[c,803],ink,clamp(show*1.6),11);
    tag(k+'Share',Number((m*fraction).toFixed(3))+' mg',c,882,83,phase(show,.44,1));
  }
  pair(171,s.moles*(1-units));
  pair(283-57*units,s.glucose);
  tag('byMass','质量比  '+oxygen+' ∶ '+sugar,500,844,73,s.ratio*(1-units));
  tag('unit','质量比不变',500,152,49,units);
  pair(882,s.result);
  path([[615,942],[920,942]],amber,9,s.finish);
}

export function buildLeafBalance({produced=48,used=16}={}) {
  const net=produced-used;
  return paperStage({
    name:'leaf-balance',
    initial:{page:0,gross:0,resp:0,net:0,moles:0,oxygen:0,glucose:0,ratio:0,mg:0,split:0,pick:0,result:0,finish:0},
    anchors:{
      gross:[778,511],resp:[68+864*net/produced,578],net:[68+432*net/produced,769],
      mols:[500,171],oxygen:[234,340],glucose:[766,340],ratio:[500,761],mass:[500,226],
      split:[766,520],share:[234,700-180*net/192],answer:[766,700-180*net/192],end:[815,942]
    },
    draw(p,s) {
      if(s.page===0) oxygenBudget(p,s,produced,used);
      else equivalents(p,s,net);
    }
  });
}
