import { paperStage, clamp01 as clamp } from './paper-stage.js';

const ink = '#254653', grey = '#57717a', blue = '#036a9c', teal = '#007e75';
const red = '#c3421a', amber = '#ef8828', paper = '#fff5d9';
const PI = Math.PI;
const samples = (n, point) => Array.from({ length: n+1 }, (_, i) => point(i/n));
const mix = (a,b,t) => a + (b-a)*t;

function span(p, a, b, t, color = ink) {
  if (!t) return;
  const x = mix(a[0], b[0], t), y = mix(a[1], b[1], t);
  const dx = a[1] === b[1] ? 0 : 14, dy = dx ? 0 : 14;
  p.path([a,[x,y]], color, 5);
  for (const [u,v] of [a,[x,y]]) p.path([[u-dx,v-dy],[u+dx,v+dy]], color, 6, clamp(t*6));
}

function energy(p, t, width, fraction, left, right, colors) {
  if (t <= 0) return;
  const { ctx, tag, path, dot } = p;
  const w = width, x = 72, y = 818, h = 94;
  const top = clamp(2*t), fill = clamp(2*t-1);
  path([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]], ink, 5, top);
  for (const [i,text] of [left,right].entries()) {
    const color = colors[i], start = i ? fraction : 0, end = i ? 1 : fraction;
    dot(133+466*i,756,20,color,top);
    tag('key'+i, text, 258+466*i, 756, 58, top);
    const len = (Math.min(fill,end)-start)*w;
    if (len <= 0) continue;
    ctx.fillStyle = color;
    ctx.fillRect(x+start*w, y, len, h);
    ctx.fillStyle = '#ffffff32';
    ctx.fillRect(x+start*w, y+4, len, 13);
  }
  if (fraction > 0 && fraction < fill) {
    path([[x+w*fraction,y],[x+w*fraction,y+h]],paper,5);
  }
}

// Parametrize the path by travel time. In units R=g=1, speed follows v²=2Δy.
// Integrating each short arc using mean speed also handles release from rest.
function travelPath(vertices, launchY, radius) {
  const times = [0];
  const speed = y => Math.sqrt(2*Math.max(0,y-launchY)/radius);
  for (let i=1; i<vertices.length; i++) {
    const [x,y] = vertices[i], [a,b] = vertices[i-1];
    times.push(times[i-1] + 2*Math.hypot(x-a,y-b)/radius/(speed(b)+speed(y)));
  }
  return fraction => {
    const t = times.at(-1)*clamp(fraction);
    let i = 1;
    while (i < times.length-1 && t > times[i]) i++;
    const u = (t-times[i-1])/(times[i]-times[i-1]);
    const pos = vertices[i].map((v,k) => mix(vertices[i-1][k],v,u));
    return { pos, trace:[...vertices.slice(0,i),pos] };
  };
}

export function buildVerticalLoop() {
  const X=632, Y=452, r=190, bottom=Y+r, top=Y-r;
  const arc = a => [X+r*Math.sin(a), Y+r*Math.cos(a)];
  const circle = samples(180, t => arc(2*PI*t));
  let cache;
  function track(h) {
    if (cache?.h === h) return cache;
    const y0 = bottom-h*r;
    const slope = (bottom-y0)/(388-157);
    const join = [340, bottom-48*slope];
    const ramp = [[157,y0], ...samples(40,t => [
      (1-t)**2*join[0]+2*t*(1-t)*388+t*t*520, (1-t)**2*join[1]+(2*t-t*t)*bottom,
    ]), [X,bottom]];
    // Sample the straight incline too so acceleration from rest is visible.
    const approach = [...samples(100,t=>[mix(157,340,t),mix(y0,join[1],t)]), ...ramp.slice(2)];
    cache = { h, ramp, y0, down:travelPath(approach,y0,r),
      up:travelPath(circle.slice(0,91),y0,r), exit:travelPath(circle.slice(90),y0,r) };
    return cache;
  }
  return paperStage({
    name:'vertical-loop',
    initial:{ travel:0, height:0, energy:0, diameter:0, speed:0, weight:0, normal:0, lower:0, excess:0, split:0 },
    anchors:{ launch:[157,72], foot:[X,bottom], top:[X,top], centre:[X,Y],
      force:[X+20,350], energy:[636,865], height:[74,405], reserve:[242,216], diameter:[900,Y] },
    draw(p,s) {
      const {ctx, path, arrow, dot, tag} = p;
      // First show a safe release from 3R. Lower it continuously to the threshold.
      const h = 3 - .5*s.lower, route = track(h), { y0, ramp } = route;
      const leg = s.travel <= 1 ? route.down(s.travel)
        : s.travel <= 2 ? route.up(s.travel-1) : route.exit(s.travel-2);
      const [x,y] = leg.pos;
      const potential = clamp((bottom-y)/(h*r));
      p.anchor('ball',x,y);
      path([[62,bottom+20],[944,bottom+20]],'#ac9168',5);
      for(let i=83;i<940;i+=39) path([[i,bottom+22],[i-12,bottom+34]],'#ac9168',3);
      // Cross-braced support under the incline.
      ctx.fillStyle = '#97876b24';
      ctx.beginPath();ctx.moveTo(157,y0);ctx.lineTo(157,bottom+15);
      ctx.lineTo(390,bottom+15);ctx.closePath();ctx.fill();
      for (const u of [0,.33,.66]) {
        const a = mix(157,340,u), b = mix(y0,ramp[1][1],u);
        path([[a,b],[a,bottom+15]], '#997756', 10);
        path([[a,bottom+8],[a+60,mix(b,bottom,.57)]],'#b6926e',6);
      }
      for (const segment of [ramp,circle]) {
        path(segment,ink,28); path(segment,'#92b9bf',18);path(segment,'#e4f1e8',6);
      }
      if(s.travel>1) path(ramp,teal,9);
      if(s.travel>2) path(circle.slice(0,91),teal,9);
      path(leg.trace,teal,9);
      path([[X,Y], [X+r,Y]],grey,5,1,[12,10]);
      dot(X,Y,10,ink);
      tag('O','O',X-19,Y+52,53);
      tag('R','R',X+105,Y+43,55);
      span(p,[74,bottom],[74,y0],s.height);
      path([[74,y0],[157,y0]],grey,4,s.height,[10,9]);
      tag('launch','h',32,(y0+bottom)/2,67,s.height);
      path([[X,top],[897,top]],grey,4,s.diameter,[10,10]);
      span(p,[897,bottom],[897,top],s.diameter);
      tag('diameter','2R',955,Y,51,s.diameter);
      path([[X,top],[218,top]],grey,4,s.excess,[12,10]);
      path([[157,y0],[243,y0]],grey,4,s.excess,[12,10]);
      span(p,[243,top],[243,y0],s.excess,red);
      tag('extra','R/2',325,(y0+top)/2,55,s.excess);

      if (s.speed) {
        const direction = s.travel < 1 ? 0 : Math.atan2(X-x,y-Y);
        const len = 184*Math.sqrt(2*(h-(bottom-y)/r));
        arrow([x,y],[x+len*Math.cos(direction),y+len*Math.sin(direction)],blue,s.speed,13);
        tag('velocity','v',x-113,y-63,65,s.speed);
      }
      // The two downward forces are offset on the drawing to keep them distinct.
      const n = Math.max(0,2*(h-2)-1);
      arrow([X-16,top],[X-16,top+157],red,s.weight,13);
      arrow([X+16,top],[X+16,top+157*n],teal,s.normal,13);
      tag('gravity','mg',544,359,54,s.weight);
      tag('reaction','N',722,355,57,s.normal*clamp(n*3));
      tag('zero','N = 0',728,355,47,s.normal*clamp((s.lower-.8)*5));
      const shade=ctx.createRadialGradient(x-9,y-13,2,x,y,29);
      shade.addColorStop(0,'#fff5bf');shade.addColorStop(.5,'#ffa928');shade.addColorStop(1,'#a52f13');
      dot(x,y,31,ink);dot(x,y,26,shade);
      energy(p,s.energy,284*h,potential,'势能','动能',[teal,amber]);
      tag('U','2mgR',356,866,52,s.split);
      tag('K','mgR/2',711,866,43,s.split);
    }
  });
}

export function buildInductionRail() {
  // u=t/τ, speed=v/v₀, advance=x/x∞. The same u drives every quantity.
  const left=126, start=342, limit=842, top=174, bottom=500;
  const resistor=[[left,top],[left,230], ...samples(9,i=>{
    const j=Math.round(9*i);
    return [left+(j===0||j===9?0:j%2===0?-27:27),242+190*i];
  }),[left,445],[left,bottom]];
  return paperStage({
    name:'induction-rail',
    initial:{ u:0, speed:0, flux:0, current:0, force:0, displacement:0, graph:0, limit:0, energy:0, heat:0 },
    anchors:{ resistor:[126,337], field:[255,255], speed:[445,100], force:[234,100],
      current:[300,174], graph:[572,798], distance:[600,590], end:[842,898], energy:[580,865] },
    draw(p,s) {
      const { ctx, path, arrow, dot, tag }=p;
      const v=Math.exp(-s.u), fraction=1-v, x=start+(limit-start)*fraction;
      p.anchor('rod',x,335);
      p.anchor('force',x-112*v,100);
      p.anchor('speed',x+114*v,100);
      p.anchor('current',x,276);
      p.anchor('distance',(start+x)/2,588);
      p.anchor('graph',x,897-v*199);
      const heat = 1-v*v;
      // Top view. Crosses mean into the sheet. The new area is the swept strip.
      if (s.flux && x>start) {
        ctx.fillStyle='rgba(41,142,145,'+(.25*s.flux)+')';
        ctx.fillRect(start,top,x-start,bottom-top);
        path([[start,top],[start,bottom]],teal,5,1,[10,10]);
      }
      for (let a=251; a<934; a+=91) for (let b=230; b<=455; b+=72) {
        path([[a-9,b-9],[a+9,b+9]],'#467d90a6',5);
        path([[a-9,b+9],[a+9,b-9]],'#467d90a6',5);
      }
      dot(903,81,26,'#c0d8d4');
      for(const j of [-1,1])path([[903-12,81-j*12],[903+12,81+j*12]],ink,5);
      tag('field','B',964,82,54);
      span(p,[55,top],[55,bottom],1);
      tag('length','L',48,123,58);
      for(const y of [top,bottom]){
        const rail=[[left,y],[938,y]];
        path(rail,ink,28);path(rail,'#7d999e',19);path(rail,'#d8edec',7);
      }
      const resistorTint = 'rgb('+Math.round(48+190*heat)+','+Math.round(73+18*heat)+',47)';
      if (s.heat) {
        const glow = ctx.createRadialGradient(left,337,10,left,337,116);
        glow.addColorStop(0,'rgba(255,113,14,'+(.58*heat*s.heat)+')');glow.addColorStop(1,'rgba(255,113,14,0)');
        ctx.fillStyle=glow;ctx.fillRect(8,215,236,245);
      }
      path(resistor,ink,22);
      path(resistor,s.heat ? resistorTint : '#ca6635',12);
      tag('resistance','R',200,338,58);
      const rod=[[x,top-21],[x,bottom+21]];
      path(rod,'#643820',43);path(rod,'#d6843b',34);path(rod,'#ffd293',13);
      for (const y of [top,bottom]) {
        dot(x,y,27,ink);dot(x,y,19,'#edb358');dot(x,y,9,paper);
      }
      // Conventional current goes up the moving bar, then left on the top rail.
      const current = clamp(2.5*v)*s.current;
      if (current>0) {
        const circuit=[[x,bottom],[x,top],...resistor,[x,bottom]];
        ctx.globalAlpha=current;
        path(circuit,'#ffdf4c',9,s.current);
        arrow([x,421],[x,269],ink,clamp(4*s.current),12);
        const mid=(left+x)/2;
        arrow([mid+47,top],[mid-47,top],ink,clamp(4*s.current-1),10);
        arrow([mid-47,bottom],[mid+47,bottom],ink,clamp(4*s.current-3),10);
        ctx.globalAlpha=1;
        tag('I','I',x+56,326,62,current);
      }
      path([[x,top-23],[x,96]],grey,4,Math.max(s.force,s.speed),[7,8]);
      arrow([x,96],[x+228*v,96],teal,s.speed,14);
      arrow([x,96],[x-224*v,96],red,s.force,14);
      tag('speed',s.u===0?'v₀':'v',x+114*v,40,55,s.speed*clamp(6*v));
      tag('force','F',x-112*v,40,54,s.force*clamp(5*v));
      if (s.displacement && fraction>.002) {
        for (const a of [start,x]) path([[a,538],[a,607]],grey,4,s.displacement,[7,9]);
        span(p,[start,589],[x,589],s.displacement,blue);
        tag('travel','x',(start+x)/2,640,56,s.displacement*clamp(fraction*6));
      }
      if(s.graph) {
        const g=clamp(s.graph*2);
        arrow([start,897],[start,670],ink,g,7);
        arrow([start,897],[945,897],ink,g,7);
        tag('vAxis','v',286,684,52,g);
        tag('xAxis','x',958,932,53,g);
        tag('initial','v₀',270,752,49,g);
        tag('origin','O',302,934,46,g);
        const endY=897-v*199, sweep=clamp(2*s.graph-1);
        path([[start,698],[x,endY]],blue,10,sweep);
        dot(x,endY,14,red,sweep);
        path([[x,endY],[x,897]],grey,4,sweep,[8,9]);
        if(s.limit) {
          const circle=samples(48,i=>[limit+15*Math.cos(2*PI*i),897+15*Math.sin(2*PI*i)]);
          dot(limit,897,15,paper,s.limit);
          path(circle,red,6,s.limit);
          tag('limit','x∞',limit,943,49,s.limit);
        }
      }
      energy(p,s.energy,852,v*v,'动能','热量',[teal,amber]);
    }
  });
}
