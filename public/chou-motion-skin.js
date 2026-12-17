// Individually measured leg joints on Chou's wider stance.
export const CHOU_LEG_JOINTS={farArm:[178,165],farForearm:[159,278],nearArm:[329,169],nearForearm:[354,280],
  farLeg:[196,451],farShin:[195,545],farFoot:[193,637],
  nearLeg:[296,452],nearShin:[319,551],nearFoot:[330,647]};
const regions={
  body:[[164,0],[310,0],[320,100],[343,127],[338,167],[325,206],[323,245],[333,283],[328,321],[347,362],[370,411],[379,458],[342,466],[305,447],[266,461],[228,453],[186,460],[143,446],[147,402],[159,357],[171,311],[169,275],[158,240],[151,204],[166,157],[188,124],[180,91],[163,76]],
  farArm:[[167,148],[197,157],[191,210],[180,251],[176,285],[150,297],[135,277],[137,250],[150,214]],
  farForearm:[[145,267],[176,277],[168,314],[157,348],[155,376],[148,395],[135,392],[125,379],[129,357],[137,316]],
  nearArm:[[308,139],[340,145],[371,177],[396,212],[401,241],[390,267],[372,289],[342,289],[324,267],[324,230],[304,193]],
  nearForearm:[[341,266],[377,273],[374,302],[358,344],[351,377],[338,396],[316,404],[305,393],[308,375],[319,346],[332,304]],
  farLeg:[[157,435],[228,433],[244,485],[232,533],[213,561],[168,554],[146,517]],
  farShin:[[166,529],[219,529],[223,574],[215,632],[213,650],[170,655],[162,614]],
  farFoot:[[172,622],[217,625],[220,658],[212,672],[164,675],[112,671],[107,659],[128,645],[163,640]],
  nearLeg:[[240,435],[329,431],[354,476],[362,517],[346,559],[294,564],[258,539],[247,497]],
  nearShin:[[288,535],[345,535],[352,586],[356,651],[309,662],[294,617]],
  nearFoot:[[306,631],[350,631],[361,650],[373,674],[367,691],[342,695],[311,688],[302,668]],
};
export function repairChouParts(parts,image){
  return parts.map(part=>{
    const polygon=regions[part.bone];if(!polygon)return part;
    const canvas=document.createElement('canvas');canvas.width=520;canvas.height=695;
    const ctx=canvas.getContext('2d');
    const foot=part.bone.endsWith('Foot');
    const rearArm=part.bone==='farArm'||part.bone==='farForearm';
    const pivot=CHOU_LEG_JOINTS[part.bone]||part.pivot;
    // Widen the rear arm about its joint and deepen shoes about the ankle.
    // The joint stays fixed, so these adjustments don't detach the limb.
    ctx.translate(pivot[0],pivot[1]);
    ctx.scale(rearArm?1.48:1,foot?1.28:1);
    ctx.translate(-pivot[0],-pivot[1]);
    const sideShoe=part.bone==='nearFoot';
    if(sideShoe)ctx.translate(CHOU_LEG_JOINTS.nearFoot[0]-CHOU_LEG_JOINTS.farFoot[0],CHOU_LEG_JOINTS.nearFoot[1]-CHOU_LEG_JOINTS.farFoot[1]);
    const outline=sideShoe?regions.farFoot:polygon;
    ctx.beginPath();outline.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
    ctx.clip();ctx.drawImage(image,0,0);
    if(part.bone==='body') {
      // The original near hand overlaps the waist in the painting. It belongs
      // only to the moving forearm, so restore robe underneath on the torso.
      ctx.save();ctx.beginPath();
      ctx.moveTo(322,333);ctx.lineTo(347,337);ctx.lineTo(359,369);
      ctx.lineTo(345,400);ctx.lineTo(316,409);ctx.lineTo(303,395);
      ctx.lineTo(309,367);ctx.closePath();ctx.clip();
      ctx.drawImage(image,188,339,42,80,303,331,57,82);
      ctx.restore();
    }
    return {...part,pivot,image:canvas};
  });
}

// Compress the finished silhouette, keeping the head, joints and painted
// textures together. The legs narrow slightly more than the jacket.
export function drawSlimChou(ctx,image){
  for(let y=0;y<695;y+=2){
    const smooth=(start,end)=>{
      const t=Math.max(0,Math.min(1,(y-start)/(end-start)));
      return t*t*(3-2*t);
    };
    const scale=1-.16*smooth(110,220)-.06*smooth(430,530);
    ctx.drawImage(image,0,y,520,Math.min(2,695-y),254*(1-scale),y,520*scale,Math.min(2,695-y));
  }
}
