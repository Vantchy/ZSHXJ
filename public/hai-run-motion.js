// Authored run keys: contact, compression, rear-leg recovery, forward knee lift.
// Local angles in radians, for the left-facing skin. Positive elbows bend forward;
// negative knees fold the heel backwards. Opposite limbs are half a cycle apart.
const LEG_KEYS=[
  {thigh:.54,knee:-.18},
  {thigh:.08,knee:-.38},
  {thigh:-.54,knee:-1.08},
  {thigh:.77,knee:-.98},
];
function legPose(cycle) {
  const position=((cycle%1)+1)%1*LEG_KEYS.length;
  const index=Math.floor(position), fraction=position-index;
  const t=fraction*fraction*(3-2*fraction);
  const a=LEG_KEYS[index],b=LEG_KEYS[(index+1)%LEG_KEYS.length];
  return {thigh:a.thigh+(b.thigh-a.thigh)*t,knee:a.knee+(b.knee-a.knee)*t};
}
export function haiRunPose(phase) {
  const cycle=phase/(Math.PI*2);
  // The skin faces left: negative rotation tips the head toward travel.
  const angles={waist:-.135,body:-.055+.012*Math.sin(phase*2+.4)};
  for(const [side,offset] of [['near',0],['far',.5]]) {
    const leg=legPose(cycle+offset);
    angles[`${side}Leg`]=leg.thigh;
    angles[`${side}Shin`]=leg.knee;
    // Inherit the shin rotation during recovery instead of cancelling it.
    // A small local ankle roll keeps the foot responsive without locking level.
    angles[`${side}Foot`]=.07*Math.sin(phase+offset*Math.PI*2);
    const inner=side==='far';
    angles[`${side}Arm`]=-.16-(inner?.61:.53)*Math.cos(phase+offset*Math.PI*2);
    angles[`${side}Forearm`]=(inner?1.3:1.05)+(inner?.16:.12)*Math.sin(phase+offset*Math.PI*2+.35);
  }
  // Modest two-footfall bounce, keeping the head relatively steady.
  return {angles,rise:-3-4*Math.pow(Math.sin(phase),2)};
}
