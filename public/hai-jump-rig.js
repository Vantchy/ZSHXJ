import {createHaiWalkRig} from './hai-walk-rig.js?v=moving-jump-1';
const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = value => {const v=clamp01(value);return v*v*(3-2*v);};
/** Angles in radians. The rear knee needs more lift than the already folded front leg. */
export function haiJumpPose(progress, mode='moving') {
  const t=clamp01(progress);
  const tuck=t<.28?smooth(t/.28):t>.67?smooth((1-t)/.33):1;
  if(mode==='side-standing') return {mode,tuck,lean:0,
    legs:[{thigh:.48*tuck,shin:-1.05*tuck},{thigh:.34*tuck,shin:-.88*tuck}]};
  if(mode==='standing') return {mode,tuck,lean:0,
    legs:[{thigh:.62*tuck,shin:-1.38*tuck},{thigh:-.62*tuck,shin:1.38*tuck}]};
  return {mode:'moving',tuck,lean:-4*tuck,
    legs:[{thigh:.1*tuck,shin:-.3*tuck},{thigh:.38*tuck,shin:-.7*tuck}]};
}
/** Independent front standing, side standing, and moving jump skins. */
export function createHaiJumpRig(parent, role='hai') {
  if(['hai','zi','chou','yin','mao'].includes(role)) {
    const moving=document.createElement('span');moving.style.cssText='position:absolute;inset:0';parent.append(moving);
    const rig=createHaiWalkRig(moving,role);
    const legacy=document.createElement('span');legacy.style.cssText='position:absolute;inset:0';parent.append(legacy);
    const old=createLegacyJumpRig(legacy,role);
    return {update(progress,mode='moving',running=false){
      const active=mode==='moving';moving.style.display=active?'block':'none';legacy.style.display=active?'none':'block';
      if(active){parent.setAttribute('data-jump-pose','moving');rig.updateJump(progress,running);}
      else {parent.setAttribute('data-jump-pose',mode);old.update(progress,mode);}
    },dispose(){rig.dispose();old.dispose();moving.remove();legacy.remove();}};
  }
  return createLegacyJumpRig(parent,role);
}
function createLegacyJumpRig(parent, role='hai') {
  const canvas = document.createElement('canvas');
  canvas.width = 520; canvas.height = 695;
  canvas.className = 'room-hai-jump-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  parent.append(canvas);
  const context = canvas.getContext?.('2d');
  if (!context) return {update() {}, dispose() {}};
  const image = new Image(), standingImage=new Image(), idleImage=new Image();
  let dead = false, latest = null;
  // Landmarks measured on the actual calibrated artwork, rather than its blank canvas.
  const skeletons = {
    moving:[{hip:[235,405],knee:[100,515],ankle:[215,640]},
      {hip:[255,410],knee:[310,590],ankle:[440,620]}],
    standing:[{hip:[232,420],knee:[225,550],ankle:[223,678]},
      {hip:[283,420],knee:[300,550],ankle:[318,678]}],
    'side-standing':[{hip:[224,410],knee:[228,552],ankle:[234,659]},
      {hip:[269,410],knee:[270,552],ankle:[269,671]}],
  };
  if(role !== 'hai') skeletons.moving = [
    {hip:[218,390],knee:[165,530],ankle:[170,660]},
    {hip:[257,390],knee:[310,530],ankle:[405,610]},
  ];
  // Normalize each calibrated walk frame to the same 520 x 695 rig space.
  const frameWidth = role === 'hai' ? 520 : 600;
  function drawTexture(texture, mode) {
    if(mode==='standing') context.drawImage(texture,0,0,texture.naturalWidth,texture.naturalHeight,116.5,0,287,695);
    else if(role==='hai' && mode!=='moving') context.drawImage(texture,0,0,355,695,0,0,355,695);
    else if(mode==='moving') context.drawImage(texture,frameWidth*2,0,frameWidth,695,0,0,520,695);
    else context.drawImage(texture,0,0,520,695);
  }
  function rotate(point, pivot, angle) {
    const x=point[0]-pivot[0], y=point[1]-pivot[1], c=Math.cos(angle),s=Math.sin(angle);
    return [pivot[0]+x*c-y*s,pivot[1]+x*s+y*c];
  }
  function distanceToBone(x,y,a,b) {
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const t=clamp01(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy));
    return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
  }
  function skin(x,y,pose) {
    if(y<=400)return [x,y];
    const candidates=skeletons[pose.mode].map((leg,index)=>{
      const {thigh,shin}=pose.legs[index];
      const knee=rotate(leg.knee,leg.hip,thigh);
      const upper=rotate([x,y],leg.hip,thigh);
      const lower=rotate(upper,knee,shin);
      const upperDistance=distanceToBone(x,y,leg.hip,leg.knee);
      const lowerDistance=distanceToBone(x,y,leg.knee,leg.ankle);
      const weight=smooth(.5+(upperDistance-lowerDistance)/70);
      return [upper[0]*(1-weight)+lower[0]*weight,upper[1]*(1-weight)+lower[1]*weight];
    });
    const blend=pose.mode==='standing'?smooth((x-240)/40):pose.mode==='side-standing'?smooth((x-231)/45):smooth((x-190)/140);
    const influence=smooth((y-400)/70);
    return [x+(candidates[0][0]*(1-blend)+candidates[1][0]*blend-x)*influence,
      y+(candidates[0][1]*(1-blend)+candidates[1][1]*blend-y)*influence];
  }
  function triangle(src,dst,texture,mode) {
    const [a,b,c]=src,[p,q,r]=dst;
    const den=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
    if(!den)return;
    const aa=((q[0]-p[0])*(c[1]-a[1])-(r[0]-p[0])*(b[1]-a[1]))/den;
    const cc=((r[0]-p[0])*(b[0]-a[0])-(q[0]-p[0])*(c[0]-a[0]))/den;
    const bb=((q[1]-p[1])*(c[1]-a[1])-(r[1]-p[1])*(b[1]-a[1]))/den;
    const dd=((r[1]-p[1])*(b[0]-a[0])-(q[1]-p[1])*(c[0]-a[0]))/den;
    // Overlap adjacent clips slightly to avoid antialiased seams in the skin.
    const center=[(p[0]+q[0]+r[0])/3,(p[1]+q[1]+r[1])/3];
    const expand=v=>{const dx=v[0]-center[0],dy=v[1]-center[1],length=Math.hypot(dx,dy)||1;return [v[0]+dx/length*.65,v[1]+dy/length*.65];};
    context.save();context.beginPath();context.moveTo(...expand(p));context.lineTo(...expand(q));context.lineTo(...expand(r));context.closePath();context.clip();
    context.transform(aa,bb,cc,dd,p[0]-aa*a[0]-cc*a[1],p[1]-bb*a[0]-dd*a[1]);
    drawTexture(texture,mode);
    context.restore();
  }
  function update(progress,mode='moving') {
    mode=['idle','standing','side-standing'].includes(mode)?mode:'moving';latest={progress,mode};
    const texture=mode==='idle'||mode==='side-standing'?idleImage:mode==='standing'?standingImage:image;
    if(dead||!texture.complete||!texture.naturalWidth)return;
    const pose=haiJumpPose(progress,mode);
    parent.setAttribute('data-jump-pose',mode);
    context.clearRect(0,0,520,695);
    // Authored first frame: preserve its original upright pose and proportions.
    if(mode==='idle') { drawTexture(texture,mode); return; }
    const cols=24,rows=32;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++) {
      const a=[i*520/cols,j*695/rows],b=[(i+1)*520/cols,j*695/rows],c=[i*520/cols,(j+1)*695/rows],d=[(i+1)*520/cols,(j+1)*695/rows];
      const vertices=[a,b,c,d].map(([x,y])=>skin(x,y,pose));
      triangle([a,b,c],[vertices[0],vertices[1],vertices[2]],texture,mode);
      triangle([b,d,c],[vertices[1],vertices[3],vertices[2]],texture,mode);
    }
  }
  const loaded=()=>{if(latest!==null)update(latest.progress,latest.mode);};
  image.onload=standingImage.onload=idleImage.onload=loaded;
  image.src='/assets/room/actors/'+role+'-walk-calibrated.webp';
  standingImage.src='/assets/room/actors/figure-'+role+'.webp';
  idleImage.src='/assets/room/actors/'+(role==='hai'?'hai-side-idle-warm.webp':role==='chou'?'chou-side-idle-relaxed.webp':role+'-side-idle.webp');
  return {update,dispose(){dead=true;image.onload=standingImage.onload=idleImage.onload=null;}};
}
