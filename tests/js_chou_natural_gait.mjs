import assert from 'node:assert/strict';
import {createHaiSkeleton} from '../public/hai-walk-rig.js';
import {chouFootPath} from '../public/chou-gait.js';
const rig=createHaiSkeleton('chou');
for(const run of [0,.5,1]){
  for(const side of ['near','far'])for(let i=0;i<240;i++){
    const phase=i*Math.PI/120,offset=side==='far'?.5:0;
    const path=chouFootPath(phase/(2*Math.PI)+offset,run);
    const a=rig.pose(phase,run),foot=a.getBone(side+'Foot').globalTransformMatrix;
    assert.ok(Number.isFinite(foot.tx)&&Number.isFinite(foot.ty));
    assert.ok(Math.abs(foot.ty-(625-path.lift))<1e-6,'Foot follows support plane and recovery arc');
    if(path.stance)assert.ok(Math.abs(foot.b)<1e-7,'Sole stays level throughout support');
  }
  const stance=.64-.16*run;
  const x=[.1,.2,.3].map(t=>chouFootPath(t*stance,run).x);
  assert.ok(Math.abs((x[1]-x[0])-(x[2]-x[1]))<1e-8,'Support travels at constant speed');
  for(const edge of [0,stance,1]){
    const a=chouFootPath(edge-1e-6,run),b=chouFootPath(edge+1e-6,run);
    assert.ok(Math.abs(a.x-b.x)<.002&&Math.abs(a.lift-b.lift)<.002,'No contact discontinuity');
  }
}
rig.dispose();
console.log('Chou support, level soles, recovery arc and contact continuity passed');
