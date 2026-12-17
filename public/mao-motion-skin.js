// Mao's long sleeves and skirt need independent masks and joint anchors.
export const MAO_JOINTS={farArm:[191,190],farForearm:[177,315],nearArm:[279,181],nearForearm:[300,320],
  farLeg:[294,486],farShin:[315,591],farFoot:[337,654],
  nearLeg:[234,486],nearShin:[226,591],nearFoot:[218,676]};
const regions={
  body:[[174,0],[333,0],[350,112],[354,181],[321,190],[294,178],[282,218],[281,263],[286,312],[303,355],[309,400],[337,459],[351,491],[350,535],[371,604],[374,644],[345,666],[280,681],[225,679],[177,664],[158,633],[157,552],[155,480],[157,414],[161,350],[170,305],[177,266],[165,244],[169,204],[184,158],[194,124],[184,101],[175,72]],
  farArm:[[171,159],[205,167],[209,207],[199,244],[189,279],[185,312],[181,339],[164,352],[150,345],[145,321],[150,286],[156,249],[161,211]],
  farForearm:[[154,300],[185,304],[186,333],[179,361],[177,389],[174,409],[165,419],[155,413],[150,394],[151,365],[151,337]],
  nearArm:[[264,144],[296,145],[320,175],[335,226],[347,281],[352,321],[337,343],[307,355],[275,342],[272,306],[272,261],[260,218],[255,179]],
  nearForearm:[[282,321],[321,326],[323,349],[307,362],[305,385],[300,405],[290,420],[280,416],[273,405],[277,385],[281,365],[276,348]],
  farLeg:[[208,521],[262,521],[264,592],[254,639],[221,647],[207,606]],
  farShin:[[211,585],[261,585],[263,636],[249,672],[211,676]],
  nearLeg:[[219,521],[272,521],[273,593],[265,637],[229,643],[219,604]],
  nearShin:[[220,585],[269,585],[271,639],[258,674],[220,677]],
};
export function repairMaoParts(parts,image){
  return parts.map(part=>{
    const canvas=document.createElement('canvas');canvas.width=520;canvas.height=695;
    const ctx=canvas.getContext('2d'),pivot=MAO_JOINTS[part.bone]||part.pivot;
    if(part.bone==='farArm'||part.bone==='farForearm') {
      const upper=part.bone==='farArm';
      const start=MAO_JOINTS[upper?'nearArm':'nearForearm'];
      const sourceEnd=upper?MAO_JOINTS.nearForearm:[292,375];
      const targetEnd=upper?MAO_JOINTS.farForearm:[175,369];
      const angle=Math.atan2(targetEnd[1]-pivot[1],targetEnd[0]-pivot[0])-Math.atan2(sourceEnd[1]-start[1],sourceEnd[0]-start[0]);
      ctx.save();ctx.translate(...pivot);ctx.rotate(angle);ctx.scale(.70,upper?.9:.94);ctx.translate(-start[0],-start[1]);
      const mask=regions[upper?'nearArm':'nearForearm'];
      if(upper){
        // Rounded sleeve cap excludes the foreground shoulder's pointed flap.
        ctx.beginPath();ctx.moveTo(270,172);
        ctx.bezierCurveTo(279,159,294,169,305,188);
        ctx.bezierCurveTo(325,221,340,281,339,319);
        ctx.quadraticCurveTo(325,342,298,344);
        ctx.quadraticCurveTo(277,330,278,294);
        ctx.lineTo(269,219);ctx.quadraticCurveTo(263,185,270,172);ctx.closePath();
      }else{ctx.beginPath();mask.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
      ctx.clip();
      if(!upper){ctx.beginPath();ctx.rect(0,0,520,375);ctx.clip();}
      ctx.drawImage(image,0,0);ctx.restore();
      if(!upper){
        // Rear palm faces the viewer: use the broad palm silhouette, not the
        // narrow edge-on hand from the far side of the original painting.
        ctx.save();ctx.translate(175,369);
        // Explicit open palm: thumb pad and palm creases face the viewer;
        // fingertips extend downwards from the fixed wrist.
        ctx.fillStyle='#f0e1d3';ctx.strokeStyle='#a28f81';ctx.lineWidth=.85;
        ctx.beginPath();ctx.moveTo(-9,-3);ctx.lineTo(9,-3);
        ctx.quadraticCurveTo(12,6,11,16);ctx.lineTo(9,34);
        ctx.quadraticCurveTo(7,39,5,34);ctx.lineTo(5,22);ctx.lineTo(3,40);
        ctx.quadraticCurveTo(0,44,-1,38);ctx.lineTo(-1,22);ctx.lineTo(-3,38);
        ctx.quadraticCurveTo(-6,41,-7,35);ctx.lineTo(-7,21);ctx.lineTo(-10,30);
        ctx.quadraticCurveTo(-13,32,-13,27);ctx.lineTo(-13,13);
        ctx.lineTo(-18,19);ctx.quadraticCurveTo(-22,20,-20,15);
        ctx.lineTo(-13,3);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.beginPath();ctx.moveTo(-9,6);ctx.quadraticCurveTo(-3,10,-6,20);
        ctx.moveTo(-6,12);ctx.quadraticCurveTo(2,15,8,11);
        ctx.moveTo(-5,20);ctx.quadraticCurveTo(1,23,7,20);ctx.stroke();
        ctx.restore();
      }
      return {...part,pivot,image:canvas};
    }
    const foot=part.bone.endsWith('Foot');
    if(foot){
      // Both moving shoes share a neutral side profile; ankle rotation belongs
      // to the gait rather than being baked into the rear shoe painting.
      // Art faces left: a small rightward offset puts the shoe behind the ankle.
      ctx.translate(pivot[0]+8,pivot[1]);ctx.scale(1,1.2);ctx.translate(-218,-676);
    }
    const points=foot?[[181,660],[233,660],[244,670],[244,693],[211,695],[168,695],[156,687],[159,675],[178,672]]:regions[part.bone];
    if(!points)return part;
    if(part.bone.endsWith('Shin')||part.bone.endsWith('Leg')) {
      // Solid, overlapping thigh/calf skins span the complete joint chain.
      // A fully opaque base keeps the legs substantial in both gait phases.
      ctx.translate(...pivot);
      const thigh=part.bone.endsWith('Leg'),length=thigh?105:100;
      const near=part.bone.startsWith('near');
      const shade=ctx.createLinearGradient(-16,0,16,0);
      shade.addColorStop(0,near?'#d8c8bc':'#d1c0b4');
      shade.addColorStop(.45,near?'#f5e8dc':'#f0e1d3');
      shade.addColorStop(1,near?'#e9d9cc':'#e1cfc1');
      ctx.fillStyle=shade;ctx.strokeStyle='#b5a092';ctx.lineWidth=1.1;
      const width=thigh?18:15;
      ctx.beginPath();ctx.moveTo(-width,-10);
      ctx.quadraticCurveTo(-width-3,length*.4,-11,length+9);
      ctx.quadraticCurveTo(0,length+13,12,length+9);
      ctx.quadraticCurveTo(width+3,length*.4,width,-10);
      ctx.quadraticCurveTo(0,-16,-width,-10);ctx.closePath();ctx.fill();ctx.stroke();
      return {...part,pivot,image:canvas,skirtLeg:true};
    }
    // Carry the painted sleeve across the shared elbow before applying either
    // mask. Overlap stays on its own bone and closes the moving joint gap.
    if(part.bone==='farArm'||part.bone==='farForearm') {
      ctx.save();ctx.beginPath();ctx.ellipse(168,315,18,24,0,0,Math.PI*2);ctx.clip();ctx.drawImage(image,0,0);ctx.restore();
    }
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.clip();
    if(part.bone==='body'){
      // Shorten only the skirt below the waist, retaining the painted hem.
      ctx.drawImage(image,0,0,520,420,0,0,520,420);
      // Stop above the painted shoes: those are drawn only by foot bones.
      ctx.drawImage(image,0,420,520,218,0,420,520,218);
    }else ctx.drawImage(image,0,0);
    if(part.bone==='body'){
      // The open foreground hand is painted over the robe; restore cloth here.
      ctx.save();ctx.beginPath();
      ctx.moveTo(265,345);ctx.quadraticCurveTo(290,341,312,359);
      ctx.lineTo(320,432);ctx.quadraticCurveTo(290,445,264,429);ctx.closePath();ctx.clip();
      // A robe-only area has no tassel or hand; feather the copied patch edges.
      ctx.drawImage(image,205,420,43,80,264,348,53,85);
      ctx.restore();
      // The far open hand is also part of the original body silhouette.
      ctx.save();ctx.beginPath();ctx.rect(151,345,30,76);ctx.clip();
      ctx.drawImage(image,186,427,30,76,151,345,30,76);ctx.restore();
      // Open the front (left-facing) skirt gradually below the belt. Anchor
      // the rear edge so the extra volume extends forward, preserving folds.
      const fuller=document.createElement('canvas');fuller.width=520;fuller.height=695;
      const fullerCtx=fuller.getContext('2d');
      for(let y=0;y<695;y++){
        const t=Math.max(0,Math.min(1,(y-400)/180));
        const fullness=.085*t*t*(3-2*t),scale=1+fullness;
        fullerCtx.drawImage(canvas,0,y,520,1,-374*fullness,y,520*scale,1);
      }
      return {...part,pivot,image:fuller};
    }
    return {...part,pivot,image:canvas};
  });
}
