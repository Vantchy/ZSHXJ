// Coordinates measured on the supplied painting in the 520 x 695 rig space.
export const MAO_REFERENCE_JOINTS={nearArm:[287,173],nearForearm:[285,328],farArm:[211,173],farForearm:[183,315]};
const sleeve=[[284,151],[305,150],[324,166],[329,206],[330,285],[331,330],[316,345],[287,353],[259,346],[245,332],[256,300],[268,262],[278,220],[277,188]];
const hand=[[259,326],[303,330],[298,347],[286,364],[279,389],[274,413],[263,426],[254,420],[255,399],[261,374],[267,356]];
function polygon(ctx,points){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
export function makeMaoReferenceParts(parts,image){
  return parts.map(part=>{
    const canvas=document.createElement('canvas');canvas.width=520;canvas.height=695;
    const ctx=canvas.getContext('2d'),pivot=MAO_REFERENCE_JOINTS[part.bone]||part.pivot;
    if(part.bone==='body'){
      ctx.drawImage(image,0,0);ctx.globalCompositeOperation='destination-out';
      polygon(ctx,sleeve);ctx.fill();polygon(ctx,hand);ctx.fill();ctx.fillRect(0,638,520,57);
      polygon(ctx,[[171,239],[195,244],[193,316],[190,349],[169,366],[164,323]]);ctx.fill();
      ctx.globalCompositeOperation='source-over';
      // Reconstruct cloth hidden behind the moving arm from the painted robe.
      ctx.save();polygon(ctx,[[279,173],[302,175],[311,223],[310,290],[320,370],[335,430],[290,432],[255,419],[262,365],[248,330],[264,277],[277,220]]);ctx.clip();
      ctx.drawImage(image,235,510,35,70,251,174,83,260);ctx.restore();
      return {...part,pivot,image:canvas};
    }
    if(part.bone.endsWith('Arm')||part.bone.endsWith('Forearm')){
      const upper=part.bone.endsWith('Arm'),far=part.bone.startsWith('far');
      if(far){const source=MAO_REFERENCE_JOINTS[upper?'nearArm':'nearForearm'];ctx.translate(...pivot);ctx.scale(.68,.91);ctx.translate(-source[0],-source[1]);}
      polygon(ctx,upper?sleeve:hand);ctx.clip();ctx.drawImage(image,0,0);
      return {...part,pivot,image:canvas};
    }
    if(part.bone.endsWith('Foot')){
      ctx.translate(pivot[0]+8,pivot[1]);ctx.translate(-210,-675);
      polygon(ctx,[[196,650],[221,651],[224,665],[242,668],[249,681],[239,689],[212,693],[179,692],[159,688],[160,678],[181,668]]);ctx.clip();ctx.drawImage(image,0,0);
      return {...part,pivot,image:canvas};
    }
    const thigh=part.bone.endsWith('Leg'),gradient=ctx.createLinearGradient(pivot[0]-16,0,pivot[0]+16,0);
    gradient.addColorStop(0,'#b5c3bf');gradient.addColorStop(.5,'#e6e8df');gradient.addColorStop(1,'#bdcac4');
    ctx.fillStyle=gradient;ctx.fillRect(pivot[0]-15,pivot[1]-12,30,thigh?122:83);
    if(!thigh){ctx.fillStyle='#efddd2';ctx.fillRect(pivot[0]-10,pivot[1]+63,20,46);}
    return {...part,pivot,image:canvas,skirtLeg:true};
  });
}
