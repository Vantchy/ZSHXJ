// Yin's armour, quiver and skirt stay on the torso, not on swinging limbs.
export const YIN_JOINTS={farArm:[174,197],farForearm:[159,287],nearArm:[294,207],nearForearm:[291,285],
  farLeg:[207,473],farShin:[211,550],farFoot:[211,642],
  nearLeg:[263,473],nearShin:[278,551],nearFoot:[283,666]};
const regions={
  body:[[178,0],[354,0],[355,114],[328,144],[344,211],[324,226],[297,224],[277,247],[264,280],[275,321],[294,348],[331,292],[385,268],[368,333],[342,388],[315,445],[336,499],[293,501],[257,489],[211,492],[166,485],[141,481],[146,419],[155,360],[162,319],[162,282],[151,250],[153,224],[164,178],[194,138],[200,112],[194,86],[178,72]],
  farArm:[[162,178],[191,187],[185,233],[174,272],[167,299],[148,306],[144,282],[147,247],[148,224]],
  farForearm:[[149,277],[175,282],[168,317],[158,344],[155,369],[151,389],[143,388],[137,373],[140,351],[144,320]],
  nearArm:[[277,212],[315,213],[340,232],[347,257],[333,285],[315,305],[279,299],[267,276],[270,246]],
  nearForearm:[[275,276],[314,283],[302,315],[288,345],[279,373],[268,390],[251,393],[245,382],[250,363],[261,341],[268,309]],
  farLeg:[[169,473],[227,473],[241,514],[235,544],[218,564],[183,558],[166,534]],
  farShin:[[183,535],[234,536],[239,574],[235,621],[235,649],[200,654],[183,642],[178,600]],
  farFoot:[[197,629],[236,629],[240,660],[228,667],[157,667],[137,658],[135,645],[157,643],[181,637]],
  nearLeg:[[226,474],[295,475],[318,510],[308,535],[294,561],[252,566],[231,540]],
  nearShin:[[247,535],[297,535],[306,575],[308,624],[311,674],[265,681],[257,642],[252,596]],
  nearFoot:[[265,652],[307,652],[317,683],[314,695],[258,695],[254,681]],
};
export function repairYinParts(parts,image){
  return parts.map(part=>{
    const points=regions[part.bone];if(!points)return part;
    const canvas=document.createElement('canvas');canvas.width=520;canvas.height=695;
    const ctx=canvas.getContext('2d');
    const pivot=YIN_JOINTS[part.bone]||part.pivot;
    const rear=part.bone==='farArm'||part.bone==='farForearm';
    if(rear){
      // Rebuild the rear sleeve/bracer from the full foreground artwork.
      // Rotate and translate, rather than mirroring: preserve texture handedness.
      const upper=part.bone==='farArm';
      const source=YIN_JOINTS[upper?'nearArm':'nearForearm'];
      const sourceEnd=upper?YIN_JOINTS.nearForearm:[267,356];
      const end=upper?YIN_JOINTS.farForearm:[149,350];
      const angle=Math.atan2(end[1]-pivot[1],end[0]-pivot[0])-Math.atan2(sourceEnd[1]-source[1],sourceEnd[0]-source[0]);
      ctx.save();ctx.translate(...pivot);ctx.rotate(angle);ctx.scale(.95,upper?1.17:.9);ctx.translate(-source[0],-source[1]);
      const mask=regions[upper?'nearArm':'nearForearm'];
      ctx.beginPath();mask.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.clip();
      if(!upper){ctx.beginPath();ctx.rect(0,0,520,357);ctx.clip();}
      ctx.drawImage(image,0,0);ctx.restore();
      if(!upper){
        // Keep the actual rear hand, not a mirrored foreground palm. Running
        // fists are also selected independently by the rear-hand skin module.
        // Preserve the full rear-hand silhouette, enlarged around the wrist.
        // The old tight clip removed the thumb and palm, leaving a thin sliver.
        ctx.save();ctx.translate(149,350);ctx.scale(1.4,1.15);ctx.translate(-149,-350);
        ctx.beginPath();ctx.moveTo(140,339);ctx.lineTo(160,343);
        ctx.lineTo(163,357);ctx.lineTo(157,376);ctx.lineTo(153,391);
        ctx.lineTo(145,394);ctx.lineTo(139,386);ctx.lineTo(134,374);
        ctx.lineTo(136,356);ctx.closePath();ctx.clip();ctx.drawImage(image,0,0);ctx.restore();
      }
      return {...part,pivot,image:canvas};
    }
    const frontForearm=part.bone==='nearForearm';
    const foot=part.bone.endsWith('Foot');
    ctx.translate(...pivot);ctx.scale(frontForearm?1.25:1,foot?1.3:1);ctx.translate(-pivot[0],-pivot[1]);
    const sideShoe=part.bone==='nearFoot';
    if(sideShoe)ctx.translate(YIN_JOINTS.nearFoot[0]-YIN_JOINTS.farFoot[0],YIN_JOINTS.nearFoot[1]-YIN_JOINTS.farFoot[1]);
    const outline=sideShoe?regions.farFoot:points;
    ctx.beginPath();outline.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
    ctx.clip();ctx.drawImage(image,0,0);
    if(part.bone==='body'){
      // Remove the painted hand under the animated foreground wrist.
      ctx.save();ctx.beginPath();ctx.rect(244,353,40,45);ctx.clip();
      ctx.drawImage(image,190,354,40,45,244,353,40,45);ctx.restore();
    }
    return {...part,pivot:YIN_JOINTS[part.bone]||part.pivot,image:canvas};
  });
}
