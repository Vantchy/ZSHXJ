import assert from 'node:assert/strict';
import {createHaiSkeleton} from '../public/hai-walk-rig.js';
const rig=createHaiSkeleton('zi');
for(let i=0;i<60;i++){
  const phase=i*Math.PI/30;
  const first=rig.pose(phase);
  const near=first.getBone('nearFoot').globalTransformMatrix.tx;
  const far=first.getBone('farFoot').globalTransformMatrix.tx;
  const second=rig.pose(phase+Math.PI);
  assert.ok(Math.abs(near-second.getBone('farFoot').globalTransformMatrix.tx)<1e-8,'Feet exchange equal reach each half-cycle');
  assert.ok(Math.abs(far-second.getBone('nearFoot').globalTransformMatrix.tx)<1e-8);
}
rig.dispose();console.log('Zi symmetric stride passed');
