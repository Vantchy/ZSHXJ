// A planted support foot moves backwards at constant speed in actor space.
// Recovery uses a soft arc, with matched horizontal velocity at both contacts.
export function chouFootPath(cycle, run=0) {
  const t=((cycle%1)+1)%1,stance=.64-.16*run,reach=30+19*run;
  if(t<stance)return {x:-reach+2*reach*t/stance,lift:0,stance:true};
  const u=(t-stance)/(1-stance),v=2*reach*(1-stance)/stance;
  const h=u*u*(3-2*u),tangent=u-3*u*u+2*u*u*u;
  return {x:reach-2*reach*h+v*tangent,lift:(14+25*run)*Math.sin(Math.PI*u)**2,stance:false};
}

export function chouGait(phase,run,armature) {
  const rise=-2-(2+3*run)*Math.sin(phase*2-.35);
  const angles={waist:-.025-.055*run+.012*Math.sin(phase*2),
    body:.018*Math.sin(phase-.25)-.018*run};
  for(const [side,offset] of [['near',0],['far',.5]]){
    const foot=chouFootPath(phase/(2*Math.PI)+offset,run);
    const shin=armature.getBone(side+'Shin').origin;
    const ankle=armature.getBone(side+'Foot').origin;
    const upper=Math.hypot(shin.x,shin.y),lower=Math.hypot(ankle.x,ankle.y);
    const restUpper=Math.atan2(-shin.x,shin.y),restLower=Math.atan2(-ankle.x,ankle.y);
    // One common support plane; root bounce is cancelled at the grounded ankle.
    const hipY=armature.getBone(side+'Leg').origin.y;
    const dx=foot.x,dy=625-hipY-rise-foot.lift;
    const length=Math.min(upper+lower-.1,Math.hypot(dx,dy));
    const knee=-Math.acos(Math.max(-1,Math.min(1,(length*length-upper*upper-lower*lower)/(2*upper*lower))));
    const hip=Math.atan2(-dx,dy)+Math.acos(Math.max(-1,Math.min(1,(upper*upper+length*length-lower*lower)/(2*upper*length))));
    angles[side+'Leg']=hip-restUpper;
    angles[side+'Shin']=knee+restUpper-restLower;
    // Level sole on support, a restrained toe roll during recovery.
    angles[side+'Foot']=-(hip+knee-restLower)+(foot.stance?0:.13*Math.sin(phase+offset*2*Math.PI));
    const swing=Math.cos(phase+offset*2*Math.PI-.12);
    angles[side+'Arm']=-(.23+.25*run)*swing;
    angles[side+'Forearm']=.12+.6*run+.08*Math.sin(phase+offset*2*Math.PI-.4);
  }
  return {angles,rise};
}
