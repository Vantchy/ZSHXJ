// Landmark maps from Hai's rig space into each authored side skin.
// Separate waist/knee/ankle heights keep long robes and short jackets distinct.
export const CAST_MOTION_PROFILES={
  hai:{x:[140,250,353],y:[0,181,297,405,470,569,646,695]},
  zi:{x:[120,218,330],y:[0,180,296,403,520,604,662,695]},
  chou:{x:[125,254,399],y:[0,180,292,402,470,552,635,695]},
  yin:{x:[138,244,349],y:[0,181,291,405,490,564,640,695]},
  mao:{x:[154,246,348],y:[0,182,326,417,526,610,665,695]},
};
function interpolate(value,from,to){
  let i=0;while(i<from.length-2&&value>from[i+1])i++;
  return to[i]+(value-from[i])/(from[i+1]-from[i])*(to[i+1]-to[i]);
}
export function castPoint(role,[x,y]){
  const p=CAST_MOTION_PROFILES[role]||CAST_MOTION_PROFILES.hai;
  return [interpolate(x,[140,250,353],p.x),interpolate(y,CAST_MOTION_PROFILES.hai.y,p.y)];
}
