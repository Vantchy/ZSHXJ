import {chouGait} from './chou-gait.js';
import db from './vendor/dragonbones/dragonBones-core.js';
import {paintedFistSkin} from './cast-fist-skin.js?v=hand-back-20261206';
import {castPoint} from './cast-motion-profiles.js';
import {ZI_JOINTS,makeZiParts} from './zi-motion-skin.js';
import {CHOU_LEG_JOINTS,repairChouParts,drawSlimChou} from './chou-motion-skin.js';
import {YIN_JOINTS,repairYinParts} from './yin-motion-skin.js';
import {MAO_JOINTS,repairMaoParts} from './mao-motion-skin.js';
import {haiMovingJumpPose} from './hai-moving-jump.js';
import {haiRunPose} from './hai-run-motion.js?v=hai-live-20261204';

// The archive supplies the DragonBones runtime. Canvas draws its bone matrices,
// so the room does not need to adopt Pixi or another scene renderer.
export function createHaiSkeleton(role='hai') {
  const definitions = [
    ['root', null, 0, 0], ['waist', 'root', 250, 405], ['body', 'waist', 0, 0],
    ['farArm', 'body', -57, -224], ['farForearm', 'farArm', -23, 111],
    ['nearArm', 'body', 52, -224], ['nearForearm', 'nearArm', 21, 116],
    ['farLeg', 'root', 235, 470], ['farShin', 'farLeg', 0, 99],
    ['nearLeg', 'root', 271, 470], ['nearShin', 'nearLeg', 0, 101],
    ['farFoot', 'farShin', -2, 77], ['nearFoot', 'nearShin', -1, 92],
  ];
  const absolute={};
  for(const item of definitions) {
    const [name,parent,x,y]=item, origin=parent?absolute[parent]:[0,0];
    absolute[name]=[origin[0]+x,origin[1]+y];
  }
  for(const item of definitions) {
    const point=name=>{
      const p=role==='zi'?ZI_JOINTS[name]:(role==='mao'&&MAO_JOINTS[name])||(role==='yin'&&YIN_JOINTS[name])||(role==='chou'&&CHOU_LEG_JOINTS[name])||castPoint(role,absolute[name]);
      // Equal-length side-view leg chains; original painted skin pivots remain
      // untouched so both feet use the same forward/backward reach.
      if(role==='zi') {
        const legs={farLeg:[217,486],nearLeg:[217,486],farShin:[217,588],nearShin:[217,588],farFoot:[217,654],nearFoot:[217,654]};
        if(legs[name])return legs[name];
      }
      if(role==='mao') {
        const x=name.startsWith('far')?238:248;
        const y=name.endsWith('Leg')?480:name.endsWith('Shin')?585:685;
        if(/^(near|far)(Leg|Shin|Foot)$/.test(name))return [x,y];
      }
      // Retain some of the painted idle stance at the hips: a 36px gap avoids
      // snapping both thighs onto one track when movement begins. Shift whole
      // chains together so the knees and shoes keep their existing alignment.
      if(role==='chou' && /^(near|far)(Leg|Shin|Foot)$/.test(name))return [p[0]+(name.startsWith('far')?32:-32),p[1]];
      return p;
    };
    const mapped=point(item[0]);
    const parent=item[1]?point(item[1]):[0,0];
    item[2]=mapped[0]-parent[0];item[3]=mapped[1]-parent[1];
  }
  const data = db.ObjectDataParser.getInstance().parseDragonBonesData({
    version:'5.5', compatibleVersion:'5.5', name:'hai-locomotion', frameRate:60,
    armature:[{name:'hai', bone:definitions.map(([name,parent,x,y]) =>
      ({name, ...(parent ? {parent} : {}), transform:{x,y}})), slot:[], skin:[], animation:[]}],
  });
  const engine = new db.DragonBones({hasDBEventListener:()=>false, dispatchDBEvent(){}});
  const armature = db.BaseObject.borrowObject(db.Armature);
  armature.init(data.getArmature('hai'), {dbInit(){}, dbUpdate(){}, dbClear(){}}, null, engine);
  for (const boneData of data.getArmature('hai').sortedBones) {
    db.BaseObject.borrowObject(db.Bone).init(boneData, armature);
  }
  function pose(phase, run=0, jump=null) {
    const wave=Math.sin(phase), opposite=-wave;
    const angles={
      waist:0,
      body:.01*wave,
      farArm:opposite*.48, nearArm:wave*.48,
      farForearm:-.12 + .1*Math.cos(phase+.45),
      nearForearm:-.12 - .1*Math.cos(phase+.45),
      farLeg:wave*.22, nearLeg:opposite*.22,
      farShin:-Math.max(0,-wave)*.4,
      nearShin:-Math.max(0,wave)*.4,
    };
    // Keep the shoes rigid and mostly level, with a small ankle roll.
    // Counter-rotate the accumulated thigh and shin angles at the ankle.
    angles.farFoot=-(angles.farLeg+angles.farShin)*.85;
    angles.nearFoot=-(angles.nearLeg+angles.nearShin)*.85;
    const running=haiRunPose(phase);
    const blend=Math.max(0,Math.min(1,run));
    for(const name of Object.keys(angles)) angles[name]+=(running.angles[name]-angles[name])*blend;
    if(jump) Object.assign(angles,jump.angles);
    if(role==='mao' && !jump) {
      // The IK foot path below advances with cos(phase). Match that cadence
      // with opposite-side arm swing; the generic sine swing lags by 1/4 cycle.
      // Positive shoulder rotation moves a hanging hand left, opposite the
      // near foot's positive x reach. Keep the rear sleeve's arc restrained.
      const walkingArms={nearArm:.36*Math.cos(phase),farArm:-.28*Math.cos(phase),
        nearForearm:-.10+.045*Math.sin(phase),farForearm:-.10-.045*Math.sin(phase)};
      for(const [name,angle] of Object.entries(walkingArms))
        angles[name]=angle+(running.angles[name]-angle)*blend;
      // Solve each hip/knee chain from an alternating foot path. Stance stays
      // on the floor; recovery lifts the foot and bends the knee backwards.
      for(const [side,offset] of [['near',0],['far',Math.PI]]) {
        const cycle=phase+offset, swing=Math.max(0,Math.sin(cycle));
        const runHip=running.angles[`${side}Leg`],runKnee=running.angles[`${side}Shin`];
        // The skin faces left: positive x is the rearward stride. Allow the
        // rear shoe to reach the hem (with a small margin), while keeping the
        // forward toe inside the narrower front of the skirt.
        const authoredX=-105*Math.sin(runHip)-100*Math.sin(runHip+runKnee);
        // Leave room for the rotating heel as well as the ankle's reach.
        const runX=authoredX*(authoredX>0?.55:.14);
        // Lift just enough for the longer reach to remain within the leg's
        // physical length; otherwise IK would clamp and flatten the stride.
        const runY=Math.min(196-(205-105*Math.cos(runHip)-100*Math.cos(runHip+runKnee))*.12,
          Math.sqrt(204*204-runX*runX));
        const walkX=36*Math.cos(cycle);
        const dx=walkX+(runX-walkX)*blend;
        // A low, rounded recovery arc avoids lifting high and dropping sharply.
        const walkY=196-7*swing*swing;
        const dy=walkY+(runY-walkY)*blend;
        const length=Math.hypot(dx,dy),thigh=105,shin=100;
        const knee=-Math.acos(Math.max(-1,Math.min(1,(length*length-thigh*thigh-shin*shin)/(2*thigh*shin))));
        const hip=Math.atan2(-dx,dy)+Math.acos(Math.max(-1,Math.min(1,(thigh*thigh+length*length-shin*shin)/(2*thigh*length))));
        angles[`${side}Leg`]=hip;angles[`${side}Shin`]=knee;
        // Contact/compression keeps the sole flat. Release the ankle correction
        // smoothly during recovery, then level the shoe again before landing.
        const runCycle=((cycle/(2*Math.PI))%1+1)%1;
        const release=runCycle<=.25?0:Math.sin((runCycle-.25)/.75*Math.PI)**2;
        const walkingAnkle=-(hip+knee)*(1-.35*swing)+.025*swing;
        const runningAnkle=-(hip+knee)*(1-release);
        angles[`${side}Foot`]=walkingAnkle+(runningAnkle-walkingAnkle)*blend;
      }
    }
    if(role==='yin' && !jump) {
      // Follow the shin in walking, with only a small ankle roll. Blend in a
      // restrained run correction to prevent the front toe snapping backwards.
      for(const side of ['near','far']) {
        const shin=angles[`${side}Leg`]+angles[`${side}Shin`];
        const roll=(side==='near'?-1:1)*.025*wave;
        const limited=Math.max(-.65,Math.min(.4,shin));
        angles[`${side}Foot`]=roll+(limited-shin)*blend;
      }
    }
    const chou=role==='chou' && !jump?chouGait(phase,blend,armature):null;
    if(chou)Object.assign(angles,chou.angles);
    for(const [name,angle] of Object.entries(angles)) {
      const bone=armature.getBone(name);
      bone.offset.rotation=angle;
      bone.invalidUpdate();
    }
    const walkRise=-Math.abs(Math.sin(phase))*2;
    armature.getBone('root').offset.y=walkRise+(running.rise-walkRise)*blend;
    if(chou) armature.getBone('root').offset.y=chou.rise;
    if(jump) armature.getBone('root').offset.y=jump.rise;
    armature.getBone('root').invalidUpdate();
    armature.advanceTime(0);
    return armature;
  }
  return {pose, armature, dispose(){armature.dispose();engine.advanceTime(0);data.returnToPool();}};
}

const PARTS = [
  {bone:'farArm', pivot:[193,181], polygon:[[174,161],[221,172],[211,260],[185,310],[149,302],[157,236]]},
  {bone:'farForearm', pivot:[170,292], polygon:[[155,280],[187,284],[176,346],[171,399],[151,388],[141,366]]},
  {bone:'farLeg', pivot:[235,470], polygon:[[180,459],[255,458],[258,564],[218,590],[181,555]]},
  {bone:'farShin', pivot:[235,569], polygon:[[204,551],[246,554],[248,609],[249,648],[208,653],[207,610]]},
  {bone:'farFoot', pivot:[233,646], polygon:[[208,635],[248,635],[253,650],[246,661],[233,675],[197,680],[173,678],[168,668],[173,657],[199,650]]},
  {bone:'nearLeg', pivot:[271,470], polygon:[[235,460],[321,459],[312,556],[284,591],[237,570]]},
  {bone:'nearShin', pivot:[271,571], polygon:[[246,559],[294,554],[289,613],[285,666],[246,668],[246,615]]},
  {bone:'nearFoot', pivot:[270,663], polygon:[[248,651],[285,651],[287,679],[282,694],[250,695],[232,689],[234,676],[244,668]]},
  {bone:'body', pivot:[250,405], polygon:[[115,0],[291,0],[309,114],[291,177],[286,236],[286,290],[293,306],[315,413],[325,510],[289,532],[176,511],[162,463],[175,374],[181,298],[184,245],[181,194],[193,129],[189,95],[139,96]]},
  {bone:'nearArm', pivot:[302,181], polygon:[[277,146],[311,150],[341,199],[353,251],[343,307],[302,313],[287,272],[286,224],[267,191]]},
  {bone:'nearForearm', pivot:[323,297], polygon:[[304,282],[342,284],[334,344],[326,384],[303,402],[289,385],[298,349]]},
];
function path(ctx,points){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
function makeFistSkin(part,role) {
  const near=part.bone==='nearForearm';
  const canvas=document.createElement('canvas');canvas.width=520;canvas.height=695;
  const ctx=canvas.getContext('2d');
  // Keep the sleeve and wrist, replacing only the open-hand silhouette.
  const wristY=role==='zi'?(near?348:309):role==='chou'?(near?350:350):castPoint(role,[0,near?346:335])[1];
  ctx.save();ctx.beginPath();ctx.rect(0,0,520,wristY+5);ctx.clip();ctx.drawImage(part.image,0,0);ctx.restore();
  const x=role==='zi'?(near?289:141):role==='chou'?(near?337:145):castPoint(role,[near?315:161,0])[0],y=wristY;
  ctx.save();ctx.translate(x,y);ctx.rotate(near?.12:.08);
  ctx.scale(1.365,1.365);
  const skin=ctx.createLinearGradient(-12,0,13,28);
  skin.addColorStop(0,'#e1d7c3');skin.addColorStop(.55,'#c7bca6');skin.addColorStop(1,'#968c79');
  ctx.fillStyle=skin;ctx.strokeStyle='#5e594f';ctx.lineWidth=1.5;ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(-10,-2);ctx.lineTo(10,-2);
  ctx.quadraticCurveTo(14,3,14,10);ctx.lineTo(12,24);
  ctx.quadraticCurveTo(7,30,-5,28);ctx.lineTo(-13,21);
  ctx.quadraticCurveTo(-16,14,-12,9);ctx.closePath();ctx.fill();ctx.stroke();
  // Folded fingers and thumb crossing the curled index finger.
  ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-7,21);ctx.lineTo(9,22);
  ctx.moveTo(-5,25);ctx.lineTo(7,26);ctx.moveTo(2,14);ctx.lineTo(10,15);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-11,7);ctx.quadraticCurveTo(-4,5,1,13);
  ctx.quadraticCurveTo(2,18,-2,19);ctx.lineTo(-11,15);ctx.fill();ctx.stroke();
  ctx.restore();return canvas;
}
function makeParts(image,role) {
  if(role==='zi')return makeZiParts(image);
  const authored=PARTS.map(part=>({...part,pivot:castPoint(role,part.pivot),polygon:part.polygon.map(p=>castPoint(role,p))}));
  const parts=authored.map(part=>{
    const canvas=document.createElement('canvas');canvas.width=520;canvas.height=695;
    const ctx=canvas.getContext('2d');
    if(role==='hai' && (part.bone==='nearFoot' || part.bone==='farFoot')) {
      // The original near shoe faces the viewer. Use the authored side-profile
      // shoe for both feet, aligned at the ankle, without stretching its shape.
      // The whole actor mirrors on turning, so both toes follow travel direction.
      const profile=PARTS.find(entry=>entry.bone==='farFoot');
      ctx.translate(part.pivot[0]-profile.pivot[0],part.pivot[1]-profile.pivot[1]);
      // The source heel is hidden by the other shoe. Reconstruct its rounded
      // back and sole before applying the visible shoe texture; simply widening
      // the source mask would copy pixels from the other foot.
      ctx.save();
      ctx.beginPath();ctx.moveTo(228,643);ctx.lineTo(247,643);
      ctx.quadraticCurveTo(251,652,252,664);
      ctx.lineTo(252,674);ctx.quadraticCurveTo(243,679,226,677);
      ctx.lineTo(220,667);ctx.closePath();
      ctx.fillStyle='#49443e';ctx.fill();
      ctx.strokeStyle='#25231f';ctx.lineWidth=2;ctx.stroke();
      ctx.beginPath();ctx.moveTo(225,674);ctx.quadraticCurveTo(240,677,251,673);
      ctx.strokeStyle='#c9c2b4';ctx.lineWidth=2.5;ctx.stroke();
      ctx.restore();
      path(ctx,profile.polygon);ctx.clip();ctx.drawImage(image,0,0);
    } else {
      path(ctx,part.polygon);ctx.clip();ctx.drawImage(image,0,0);
    }
    if(part.bone==='body' && role==='hai') {
      // Cover the original arm silhouette inside the torso with robe texture.
      // Preserve the face, collar, belt, pendant, and lower hem.
      ctx.save();path(ctx,[[181,215],[221,217],[222,298],[181,307],[168,263]]);ctx.clip();
      ctx.drawImage(image,223,204,45,96,169,211,59,100);ctx.restore();
    }
    return {...part,image:canvas};
  });
  return role==='chou'?repairChouParts(parts,image):role==='yin'?repairYinParts(parts,image):role==='mao'?repairMaoParts(parts,image):parts;
}
export function createHaiWalkRig(parent,role='hai') {
  // DOM-owned state survives the separately versioned ground/jump module imports
  // and stays scoped to this actor rather than leaking between rooms.
  const owner=parent.closest?.('.room-actor--player') || parent;
  const motion=owner.__haiMotion || (owner.__haiMotion={phase:0,run:0,ground:null});
  const canvas=document.createElement('canvas');canvas.width=520;canvas.height=695;
  canvas.style.cssText='display:block;width:100%;height:100%';parent.append(canvas);
  const ctx=canvas.getContext('2d');
  if(!ctx)return {update(){},dispose(){}};
  const chouFrame=role==='chou'?document.createElement('canvas'):null;
  if(chouFrame){chouFrame.width=520;chouFrame.height=695;}
  const skeleton=createHaiSkeleton(role), image=new Image(), fistTexture=new Image();
  let parts=null, dead=false, phase=0, runBlend=0, jumpPose=null;
  let lastJumpProgress=1, takeoff=null;
  let chouEnergy=0;
  let jumpStartedAt=0;
  let landingFrom=null, landingElapsed=1;
  function applyPaintedFists(){
    if(dead||!parts||!fistTexture.complete||!fistTexture.naturalWidth)return;
    for(const part of parts)if(part.bone.endsWith('Forearm')){
      const near=part.bone==='nearForearm';
      const y=role==='mao'?(near?375:369):role==='zi'?(near?348:309):role==='chou'?350:role==='yin'?(near?356:350):castPoint(role,[0,near?346:335])[1];
      const x=role==='mao'?(near?292:175):role==='zi'?(near?289:141):role==='chou'?(near?337:145):role==='yin'?(near?267:149):castPoint(role,[near?315:161,0])[0];
      part.fist=paintedFistSkin(part,role,fistTexture,[x,y]);
    }
    draw();
  }
  fistTexture.onload=applyPaintedFists;
  fistTexture.src='/assets/room/actors/'+role+'-walk-calibrated.webp';
  image.onload=()=>{if(!dead){parts=makeParts(image,role);applyPaintedFists();draw();parent.dataset.skeletonReady='true';}};
  image.src='/assets/room/actors/'+(role==='hai'?'hai-side-idle-warm':role+'-side-idle')+'.webp';
  function draw(){
    if(!parts||dead)return;
    const armature=skeleton.pose(phase,runBlend,jumpPose);
    if(role==='chou' && !jumpPose){
      // Ease out the current step rather than snapping to a new phase.
      for(const bone of armature.getBones()){
        bone.offset.rotation*=chouEnergy;bone.invalidUpdate();
      }
      armature.getBone('root').offset.y*=chouEnergy;
      armature.advanceTime(0);
    }
    if(!jumpPose && landingFrom && landingElapsed<.1) {
      const t=Math.min(1,landingElapsed/.1), blend=t*t*(3-2*t);
      for(const bone of armature.getBones()) {
        const from=landingFrom.angles[bone.name];
        if(from!==undefined){bone.offset.rotation=from+(bone.offset.rotation-from)*blend;bone.invalidUpdate();}
      }
      const root=armature.getBone('root');
      root.offset.y=landingFrom.rise+(root.offset.y-landingFrom.rise)*blend;root.invalidUpdate();
      armature.advanceTime(0);
    }
    if(!jumpPose) {
      const angles={};
      for(const bone of armature.getBones()) if(bone.name!=='root') angles[bone.name]=bone.offset.rotation;
      motion.ground={angles,rise:armature.getBone('root').offset.y};
    }
    ctx.clearRect(0,0,520,695);
    for(const part of parts){
      const m=armature.getBone(part.bone).globalTransformMatrix;
      if(part.shoulderBlend) {
        // Skin the sleeve root gradually from torso to upper arm. Unlike a
        // rigid cut, the shoulder cap stays attached while the elbow swings.
        const torso=armature.getBone('body').globalTransformMatrix;
        const shoulderX=part.pivot[0],shoulderY=part.pivot[1];
        const torsoOrigin=role==='chou'?castPoint(role,[250,405]):[250,405];
        const tx=torso.a*(shoulderX-torsoOrigin[0])+torso.c*(shoulderY-torsoOrigin[1])+torso.tx;
        const ty=torso.b*(shoulderX-torsoOrigin[0])+torso.d*(shoulderY-torsoOrigin[1])+torso.ty;
        const base=Math.atan2(torso.b,torso.a),target=Math.atan2(m.b,m.a);
        for(let y=100;y<330;y+=5) {
          const t=Math.max(0,Math.min(1,(y-shoulderY+15)/80)),w=t*t*(3-2*t);
          const angle=base+(target-base)*w,c=Math.cos(angle),s=Math.sin(angle);
          ctx.save();ctx.setTransform(c,s,-s,c,tx,ty);
          ctx.drawImage(part.image,0,y,520,5.5,-shoulderX,y-shoulderY,520,5.5);ctx.restore();
        }
        continue;
      }
      if(part.bone==='body' && (runBlend>.001 || jumpPose)) {
        // Continuous strips spread the waist bend through the robe, avoiding
        // a hard cut at the belt. Shoulder and arm bones follow the upper torso.
        const lower=armature.getBone('waist').globalTransformMatrix;
        const upperAngle=Math.atan2(m.b,m.a);
        // Mao's skirt hangs nearly upright while the torso keeps its running lean.
        // Blend the correction with running so walking and transitions stay smooth.
        const skirtLean=role==='mao' && !jumpPose?1-.85*runBlend:1;
        const lowerAngle=Math.atan2(lower.b,lower.a)*skirtLean;
        // Only the waist needs strips; head/chest and lower robe are rigid.
        const bands=[[0,325]];
        for(let y=325;y<430;y+=7)bands.push([y,Math.min(7,430-y)]);
        bands.push([430,265]);
        for(const [y,height] of bands) {
          const t=Math.max(0,Math.min(1,(430-y)/105));
          const smooth=t*t*(3-2*t);
          const angle=lowerAngle+(upperAngle-lowerAngle)*smooth;
          const c=Math.cos(angle),s=Math.sin(angle);
          ctx.save();ctx.setTransform(c,s,-s,c,m.tx,m.ty);
          // Rotated waist strips need extra coverage at their side edges.
          // The more upright Mao skirt otherwise exposes slivers of background.
          const overlap=Math.min(height+(role==='mao'?5:.5),695-y);
          ctx.drawImage(part.image,0,y,520,overlap,-part.pivot[0],y-part.pivot[1],520,overlap);
          ctx.restore();
        }
        continue;
      }
      ctx.save();ctx.setTransform(m.a,m.b,m.c,m.d,m.tx,m.ty);
      if(part.skirtLeg) {
        // Clip in actor space before restoring the shin transform. Legs can
        // emerge beneath the shortened hem but cannot cross the dress sides.
        ctx.setTransform(1,0,0,1,0,0);
        ctx.beginPath();ctx.rect(164,614,204,81);ctx.clip();
        ctx.setTransform(m.a,m.b,m.c,m.d,m.tx,m.ty);
      }
      if(part.fist && runBlend>0) {
        // Blend skins on the same bone; switching hand pose never resets motion.
        ctx.globalAlpha=1-runBlend;ctx.drawImage(part.image,-part.pivot[0],-part.pivot[1]);
        ctx.globalAlpha=runBlend;ctx.drawImage(part.fist,-part.pivot[0],-part.pivot[1]);
      } else ctx.drawImage(part.image,-part.pivot[0],-part.pivot[1]);
      ctx.restore();
    }
    if(chouFrame){
      const copy=chouFrame.getContext('2d');
      copy.clearRect(0,0,520,695);copy.drawImage(canvas,0,0);
      ctx.clearRect(0,0,520,695);drawSlimChou(ctx,chouFrame);
    }
  }
  return {
    update(distance, sprinting, delta){
      if(motion.airborne) {
        landingFrom=motion.lastJump;landingElapsed=0;motion.airborne=false;
        phase=motion.phase;runBlend=motion.run;
      }
      landingElapsed+=Math.max(0,Math.min(delta,.06));
      jumpPose=null;
      // Distance, not frame time, drives footfalls. Keep phase when changing speed.
      runBlend+=(Number(sprinting)-runBlend)*(1-Math.exp(-10*Math.min(delta,.06)));
      phase+=Math.abs(distance)*Math.PI*2/(84+16*runBlend);
      if(role==='chou'){
        const dt=Math.max(0,Math.min(delta,.06));
        const target=Math.abs(distance)>.0001?1:0;
        chouEnergy+=(target-chouEnergy)*(1-Math.exp(-(target?13:9)*dt));
      }
      motion.phase=phase;motion.run=runBlend;
      draw();
    },
    updateJump(progress,running){
      if(progress<lastJumpProgress || takeoff===null) {
        takeoff=motion.ground;
        phase=motion.phase;runBlend=motion.run;
        jumpStartedAt=performance.now();
      }
      lastJumpProgress=progress;
      jumpPose=haiMovingJumpPose(progress,running);
      jumpPose=blendHaiJumpPose(jumpPose,takeoff,progress);
      if(running) {
        const now=performance.now();
        const dt=Math.max(0,Math.min((now-jumpStartedAt)/1000,.06));
        jumpStartedAt=now;
        phase+=172*dt*Math.PI*2/(84+16*runBlend);
        runBlend+=(1-runBlend)*(1-Math.exp(-10*dt));
        motion.phase=phase;motion.run=runBlend;
        // Continue the very same arm cycle across both animation layers.
        const run=haiRunPose(phase);
        for(const name of ['nearArm','farArm','nearForearm','farForearm']) {
          const walk=name.endsWith('Forearm')
            ? -.12+(name==='farForearm'?1:-1)*.1*Math.cos(phase+.45)
            : (name==='nearArm'?1:-1)*Math.sin(phase)*.48;
          jumpPose.angles[name]=walk+(run.angles[name]-walk)*runBlend;
        }
      }
      motion.lastJump=jumpPose;motion.airborne=true;
      draw();
    },
    dispose(){dead=true;image.onload=null;fistTexture.onload=null;skeleton.dispose();canvas.remove();},
  };
}

export function blendHaiJumpPose(jump,ground,progress) {
  if(!ground)return jump;
  const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*t*(t*(t*6-15)+10);};
  const weight=smooth(progress/.22)*(1-smooth((progress-.73)/.27));
  const angles={};
  for(const name of Object.keys(jump.angles)) {
    const start=ground.angles[name]??0;
    angles[name]=name==='waist'||name==='body'?start:start+(jump.angles[name]-start)*weight;
  }
  return {angles,rise:ground.rise+(jump.rise-ground.rise)*weight};
}
