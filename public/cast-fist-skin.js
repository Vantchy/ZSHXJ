// Painted fists sampled from the authored first locomotion frame.
// Each polygon excludes sleeve pixels; the source wrist anchors the rotation.
const HANDS={
  hai:{wrist:[119,266],points:[[119,249],[105,230],[88,225],[76,234],[72,252],[80,269],[111,277]]},
  zi:{wrist:[118,263],points:[[119,247],[112,234],[98,228],[86,233],[81,249],[86,263],[109,273]]},
  chou:{wrist:[129,275],points:[[130,258],[117,241],[104,237],[94,246],[90,266],[101,279],[122,285]]},
  yin:{wrist:[108,258],points:[[109,243],[100,226],[86,222],[75,229],[68,246],[75,260],[98,269]]},
  mao:{wrist:[164,267],points:[[163,253],[144,248],[129,246],[120,252],[121,268],[128,280],[146,282],[165,279]]},
};
const CENTERS={hai:[91,247],zi:[99,248],chou:[107,261],yin:[86,247],mao:[137,264]};
// Use the hanging, rear fist's BACK view for the foreground hand. The bent
// leading fist above exposes its curled fingers/palm and cannot become a back
// view through mirroring.
const BACK_HANDS={
  hai:{wrist:[396,310],center:[408,333],points:[[381,306],[409,302],[419,318],[434,336],[429,351],[413,358],[399,350],[390,335]]},
  zi:{wrist:[397,291],center:[397,311],points:[[382,287],[410,285],[418,302],[416,316],[403,327],[386,323],[376,312],[377,299]]},
  chou:{wrist:[435,297],center:[438,322],points:[[418,291],[446,289],[456,307],[463,324],[453,341],[433,344],[418,332],[413,316]]},
  yin:{wrist:[445,313],center:[449,335],points:[[428,307],[457,305],[470,325],[468,342],[453,353],[437,349],[424,336]]},
  mao:{wrist:[392,329],center:[397,349],points:[[379,322],[402,319],[412,336],[416,352],[405,366],[391,366],[379,355],[376,339]]},
};
export function paintedFistSkin(part,role,texture,wrist){
  const c=document.createElement('canvas');c.width=520;c.height=695;
  const ctx=c.getContext('2d');
  const dx=wrist[0]-part.pivot[0],dy=wrist[1]-part.pivot[1];
  const length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
  // Cut perpendicular to the actual forearm, including Chou's diagonal wrist.
  ctx.save();ctx.translate(...wrist);ctx.rotate(Math.atan2(dy,dx)-Math.PI/2);
  ctx.beginPath();ctx.rect(-1000,-1000,2000,1004);ctx.clip();
  ctx.rotate(-(Math.atan2(dy,dx)-Math.PI/2));ctx.translate(-wrist[0],-wrist[1]);
  ctx.drawImage(part.image,0,0);ctx.restore();
  const back=part.bone==='nearForearm';
  const hand=back?(BACK_HANDS[role]||BACK_HANDS.hai):(HANDS[role]||HANDS.hai);
  const center=back?hand.center:(CENTERS[role]||CENTERS.hai);
  const sourceAngle=Math.atan2(center[1]-hand.wrist[1],center[0]-hand.wrist[0]);
  ctx.save();ctx.translate(wrist[0]-ux*2,wrist[1]-uy*2);
  ctx.rotate(Math.atan2(dy,dx));
  // Actual back-of-hand artwork, not a mirrored palm texture.
  ctx.rotate(-sourceAngle);
  const size=role==='yin' && !back?1.05:role==='mao'?.92:role==='chou'?1.15:1.05;
  ctx.scale(size,size);ctx.translate(-hand.wrist[0],-hand.wrist[1]);
  ctx.beginPath();hand.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.clip();
  ctx.drawImage(texture,0,0);ctx.restore();return c;
}
