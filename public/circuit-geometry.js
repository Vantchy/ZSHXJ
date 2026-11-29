/**
 * Physical copper/part collision geometry shared by routing and validation.
 * UI hit rectangles are deliberately NOT used as circuit obstacles. The
 * outlines below mirror drawSymbol() in circuit-editor.js, including rotation.
 * A small stroke radius represents visible ink; the caller adds clearance.
 */
const EPS=1e-7;
const vec=(x,y)=>({x,y});
const line=(a,b,r=2.3)=>({kind:'stroke',a,b,r});
const circle=(x,y,r)=>({kind:'circle',x,y,r});
const polygon=points=>({kind:'polygon',points});
const rect=(x,y,w,h)=>polygon([vec(x,y),vec(x+w,y),vec(x+w,y+h),vec(x,y+h)]);
const quadratic=(a,b,c,steps=14)=>Array.from({length:steps+1},(_,i)=>{
  const t=i/steps,s=1-t;return vec(s*s*a.x+2*s*t*b.x+t*t*c.x,s*s*a.y+2*s*t*b.y+t*t*c.y);
});
const rot=(p,angle)=>angle===90?vec(-p.y,p.x):angle===180?vec(-p.x,-p.y):
  angle===270?vec(p.y,-p.x):p;
const partBounds=part=>{
  if(part.kind==='circle')return {minX:part.x-part.r,minY:part.y-part.r,maxX:part.x+part.r,maxY:part.y+part.r};
  const pts=part.kind==='stroke'?[part.a,part.b]:part.points;
  const radius=part.kind==='stroke'?part.r:0;
  return {minX:Math.min(...pts.map(p=>p.x))-radius,
    minY:Math.min(...pts.map(p=>p.y))-radius,
    maxX:Math.max(...pts.map(p=>p.x))+radius,
    maxY:Math.max(...pts.map(p=>p.y))+radius};
};
const pointSegmentDist=(p,a,b)=>{
  const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;
  if(l<EPS)return Math.hypot(p.x-a.x,p.y-a.y);
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l));
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
};
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const onSegment=(p,a,b)=>Math.abs(cross(a,b,p))<EPS&&
  p.x>=Math.min(a.x,b.x)-EPS&&p.x<=Math.max(a.x,b.x)+EPS&&
  p.y>=Math.min(a.y,b.y)-EPS&&p.y<=Math.max(a.y,b.y)+EPS;
const segmentsMeet=(a,b,c,d)=>{
  const ab1=cross(a,b,c),ab2=cross(a,b,d),cd1=cross(c,d,a),cd2=cross(c,d,b);
  if((ab1*ab2<0)&&(cd1*cd2<0))return true;
  return (Math.abs(ab1)<EPS&&onSegment(c,a,b))||(Math.abs(ab2)<EPS&&onSegment(d,a,b))||
    (Math.abs(cd1)<EPS&&onSegment(a,c,d))||(Math.abs(cd2)<EPS&&onSegment(b,c,d));
};
const segmentDist=(a,b,c,d)=>segmentsMeet(a,b,c,d)?0:Math.min(
  pointSegmentDist(a,c,d),pointSegmentDist(b,c,d),
  pointSegmentDist(c,a,b),pointSegmentDist(d,a,b));
const insidePolygon=(p,pts)=>{
  let inside=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const a=pts[i],b=pts[j];
    if(onSegment(p,a,b))return true;
    if((a.y>p.y)!==(b.y>p.y) &&
       p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
};
export function segmentHitsPhysicalPart(a,b,part,clearance=0){
  const bb=partBounds(part),r=Math.max(0,clearance);
  if(Math.max(a.x,b.x)<bb.minX-r-EPS||Math.min(a.x,b.x)>bb.maxX+r+EPS||
     Math.max(a.y,b.y)<bb.minY-r-EPS||Math.min(a.y,b.y)>bb.maxY+r+EPS)return false;
  if(part.kind==='circle')return pointSegmentDist(vec(part.x,part.y),a,b)<=part.r+r-EPS;
  if(part.kind==='stroke')return segmentDist(a,b,part.a,part.b)<=part.r+r-EPS;
  if(insidePolygon(a,part.points)||insidePolygon(b,part.points))return true;
  for(let i=0;i<part.points.length;i++){
    const c=part.points[i],d=part.points[(i+1)%part.points.length];
    if(segmentDist(a,b,c,d)<=r+EPS)return true;
  }
  return false;
}
export function pointHitsPhysicalPart(p,part,clearance=0){
  return segmentHitsPhysicalPart(p,p,part,clearance);
}
export function segmentHitsPhysicalObstacle(a,b,obstacle,clearance=0){
  if(!obstacle?.parts)return false;
  const r=Math.max(0,clearance);
  if(Math.max(a.x,b.x)<obstacle.x-r-EPS||Math.min(a.x,b.x)>obstacle.x+obstacle.w+r+EPS||
     Math.max(a.y,b.y)<obstacle.y-r-EPS||Math.min(a.y,b.y)>obstacle.y+obstacle.h+r+EPS)return false;
  return obstacle.parts.some(part=>segmentHitsPhysicalPart(a,b,part,r));
}
export function pointHitsPhysicalObstacle(p,obstacle,clearance=0){
  return segmentHitsPhysicalObstacle(p,p,obstacle,clearance);
}
/** Return world-space physical glyphs for a circuit component.
 * Pin leads are shortened just at the endpoint (8-12 units), because copper
 * is allowed to attach to the point, not travel through the component body.
 * Unknown package types use their actual IEC body rectangle (not hit box).
 */
export function componentPhysicalObstacle(comp,baseDims,pins=[]){
  if(!comp||comp.type==='junction')return null;
  const {w,h}=baseDims,cx=w/2,cy=h/2,type=comp.type,parts=[];
  const stroke=(x,y,xx,yy,r=2.5)=>parts.push(line(vec(x,y),vec(xx,yy),r));
  const inputs=pins.filter(p=>p.direction==='in');
  const outputs=pins.filter(p=>p.direction==='out');
  const pinY=(i,n)=>cy+(i-(n-1)/2)*28;
  const leftLead=(x,y)=>{if(x>12)stroke(12,y,x,y,2.5);};
  const rightLead=(x,y)=>{if(w-12>x)stroke(x,y,w-12,y,2.5);};
  if(type==='input'){
    parts.push(rect(12,cy-24,82,48));rightLead(94,cy);
  }else if(type==='output'){
    const lampX=cx+3;
    parts.push(circle(lampX,cy,23));leftLead(lampX-23,cy);
  }else if(type==='vdd'){
    stroke(cx,cy-18,cx,h-12);stroke(cx-14,cy-4,cx,cy-20);stroke(cx,cy-20,cx+14,cy-4);
  }else if(type==='gnd'){
    stroke(cx,12,cx,cy);stroke(cx-19,cy,cx+19,cy);
    stroke(cx-12,cy+9,cx+12,cy+9);stroke(cx-5,cy+18,cx+5,cy+18);
  }else if(type==='nmos'||type==='pmos'){
    const gx=cx-9,channel=cx+10,sx=cx+34,upper=cy-25,lower=cy+25;
    leftLead(gx-6,cy);stroke(gx,upper,gx,lower);stroke(channel,upper,channel,lower);
    stroke(channel,upper,sx,upper);stroke(sx,12,sx,upper);
    stroke(channel,lower,sx,lower);stroke(sx,lower,sx,h-12);
    if(type==='pmos')parts.push(circle(gx-13,cy,5.3));
  }else if(['not','and','nand','or','nor','xor','xnor'].includes(type)){
    const half=Math.max(29,(inputs.length-1)*14+15),top=cy-half,bottom=cy+half,left=52;
    const isOr=['or','nor','xor','xnor'].includes(type);
    inputs.forEach((p,i)=>leftLead(isOr?60:left,pinY(i,inputs.length)));
    if(type==='not')parts.push(polygon([vec(left,top),vec(115,cy),vec(left,bottom)]));
    else if(type==='and'||type==='nand'){
      const boundary=[vec(left,top),vec(82,top)];
      for(let i=1;i<=22;i++){
        const a=Math.PI*i/22;boundary.push(vec(82+34*Math.sin(a),cy-half*Math.cos(a)));
      }
      boundary.push(vec(left,bottom));parts.push(polygon(boundary));
    }else{
      const p0=vec(left,top),p1=vec(116,cy),p2=vec(left,bottom);
      const outer1=quadratic(p0,vec(84,cy-half*.85),p1);
      const outer2=quadratic(p1,vec(84,cy+half*.85),p2);
      const inner=quadratic(p2,vec(70,cy),p0);
      parts.push(polygon([...outer1,...outer2.slice(1),...inner.slice(1)]));
      if(['xor','xnor'].includes(type)){
        const extra=quadratic(vec(43,top),vec(61,cy),vec(43,bottom));
        for(let i=1;i<extra.length;i++)parts.push(line(extra[i-1],extra[i],2.5));
      }
    }
    const inverted=['not','nand','nor','xnor'].includes(type);
    if(inverted)parts.push(circle(123,cy,7));
    rightLead(inverted?130:116,cy);
  }else if(type==='mux2'){
    parts.push(polygon([vec(52,14),vec(113,28),vec(113,h-28),vec(52,h-14)]));
    inputs.forEach((p,i)=>leftLead(52,pinY(i,inputs.length)));
    rightLead(113,cy);
  }else{
    // IEC rectangle used by dff / latch / custom package symbols.
    const left=49,right=w-40;
    parts.push(rect(left,11,right-left,h-22));
    inputs.forEach((p,i)=>leftLead(left,pinY(i,inputs.length)));
    outputs.forEach((p,i)=>rightLead(right,pinY(i,outputs.length)));
  }
  const angle=((comp.rotation||0)%360+360)%360;
  const transformed=parts.map(part=>{
    const transform=p=>{
      const q=rot(vec(p.x-cx,p.y-cy),angle);
      const boxW=angle%180===90?h:w,boxH=angle%180===90?w:h;
      return vec(comp.x+boxW/2+q.x,comp.y+boxH/2+q.y);
    };
    if(part.kind==='circle'){
      const p=transform(vec(part.x,part.y));return {...part,x:p.x,y:p.y};
    }
    if(part.kind==='stroke')return {...part,a:transform(part.a),b:transform(part.b)};
    return {...part,points:part.points.map(transform)};
  });
  const all=transformed.map(partBounds);
  if(!all.length)return null;
  const x=Math.min(...all.map(b=>b.minX)),y=Math.min(...all.map(b=>b.minY));
  const maxX=Math.max(...all.map(b=>b.maxX)),maxY=Math.max(...all.map(b=>b.maxY));
  return {id:comp.id,componentType:type,physical:true,x,y,w:maxX-x,h:maxY-y,parts:transformed,
    // Search coordinates follow the symbol edges, never the UI hit rectangle.
    guides:all.flatMap(b=>[b.minX,b.maxX]).filter(Number.isFinite),
    yGuides:all.flatMap(b=>[b.minY,b.maxY]).filter(Number.isFinite)};
}
