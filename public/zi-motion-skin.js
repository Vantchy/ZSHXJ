// Zi is a long-robed character: authored joints and masks, not Hai's cutouts.
export const ZI_JOINTS={root:[0,0],waist:[218,403],body:[218,403],
  farArm:[156,179],farForearm:[143,260],nearArm:[270,171],nearForearm:[288,272],
  farLeg:[224,486],farShin:[244,586],farFoot:[250,643],
  nearLeg:[207,486],nearShin:[206,593],nearFoot:[207,665]};
const cuts=[
  ['farArm',[[146,148],[177,156],[175,236],[161,285],[132,294],[121,268],[129,224]]],
  ['farForearm',[[132,247],[164,250],[161,290],[151,328],[131,329],[121,299]]],
  ['farLeg',[[199,463],[268,461],[278,548],[265,603],[228,613],[210,568]]],
  ['farShin',[[228,569],[267,568],[279,609],[262,647],[235,658],[224,638]]],
  ['farFoot',null],
  ['nearLeg',[[172,465],[235,465],[244,551],[231,611],[181,614],[172,564]]],
  ['nearShin',[[178,580],[229,581],[232,626],[226,670],[183,674],[178,631]]],
  ['nearFoot',null],
  ['body',[[143,0],[282,0],[289,104],[305,137],[271,150],[252,192],[245,239],[253,285],[268,310],[263,366],[293,406],[335,453],[389,503],[396,529],[357,549],[322,545],[338,574],[303,595],[258,601],[225,616],[181,606],[154,581],[123,553],[125,472],[134,394],[136,325],[147,280],[153,227],[150,186],[160,137],[168,112],[160,74],[139,65]]],
  ['nearArm',[[251,132],[283,134],[310,179],[332,233],[328,251],[309,269],[303,291],[273,289],[259,264],[245,239],[241,191]]],
  ['nearForearm',[[275,254],[309,256],[311,286],[301,312],[303,345],[307,361],[299,381],[284,388],[274,375],[273,351],[273,315],[265,289]]],
];
function polygon(ctx,points){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
function surface(){const c=document.createElement('canvas');c.width=520;c.height=695;return c;}
function boot(image,pivot){
  const c=surface(),ctx=c.getContext('2d');
  ctx.translate(pivot[0]-207,pivot[1]-665);
  // Complete the occluded heel before copying the original side-profile boot.
  ctx.fillStyle='#393b33';ctx.strokeStyle='#77776a';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(204,647);ctx.lineTo(231,647);ctx.lineTo(236,684);
  ctx.quadraticCurveTo(218,695,200,691);ctx.closePath();ctx.fill();ctx.stroke();
  polygon(ctx,[[182,637],[226,637],[234,667],[231,688],[207,695],[166,695],[152,687],[151,667],[174,666],[184,653]]);
  ctx.clip();ctx.drawImage(image,0,0);return c;
}
export function makeZiParts(image){
  return cuts.map(([bone,mask])=>{
    const pivot=ZI_JOINTS[bone];
    if(bone.endsWith('Foot'))return {bone,pivot,image:boot(image,pivot)};
    const c=surface(),ctx=c.getContext('2d');
    if(bone==='nearLeg'||bone==='farLeg') {
      // The intact long robe belongs to the torso. Never duplicate its panels
      // on a thigh: those copies used to swing out through the main robe.
      ctx.beginPath();ctx.rect(0,577,520,118);ctx.clip();
    }
    // Rounded joint overlap is drawn behind the moving piece, in its own bone
    // space. Both parent and child now meet at the exact same authored pivot.
    if(bone==='nearForearm'||bone==='farForearm'||bone.endsWith('Shin')){
      ctx.save();ctx.beginPath();ctx.ellipse(pivot[0],pivot[1],bone.endsWith('Shin')?21:15,19,0,0,Math.PI*2);ctx.clip();
      ctx.drawImage(image,0,0);ctx.restore();
    }
    ctx.save();polygon(ctx,mask);ctx.clip();ctx.drawImage(image,0,0);ctx.restore();
    if(bone==='farForearm') {
      // The far hand is concealed in the source painting. Reuse the visible
      // hand at its own wrist so the rear sleeve doesn't end in an empty cut.
      ctx.save();ctx.translate(-148,-58);
      polygon(ctx,[[275,347],[301,347],[307,361],[299,381],[284,388],[274,375]]);
      ctx.clip();ctx.drawImage(image,0,0);ctx.restore();
    }
    return {bone,pivot,image:c};
  });
}
