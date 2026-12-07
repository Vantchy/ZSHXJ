const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Side-profile moving jumps share the locomotion skin and rigid shoes.
export function haiMovingJumpPose(progress,running=false) {
  const t=Math.max(0,Math.min(1,progress));
  // A continuous arch avoids holding an identical pose through the apex.
  const lift=Math.sin(Math.PI*t)**2;
  const land=smooth((t-.82)/.18);
  const angles={waist:running?-.12:-.04,body:-.035,
    nearArm:-.32-.28*lift,farArm:.15+.2*lift,
    nearForearm:.7+.35*lift,farForearm:.65+.25*lift,
    nearLeg:(running?.62:.38)*lift-.08*land,
    farLeg:-(running?.34:.18)*lift-.08*land,
    nearShin:-(running?.95:.65)*lift-.14*land,
    farShin:-(running?1.15:.8)*lift-.14*land};
  angles.nearFoot=.08*lift;angles.farFoot=.12*lift;
  return {angles,rise:3*land};
}
