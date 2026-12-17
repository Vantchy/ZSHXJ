import assert from 'node:assert/strict';
import {createHaiSkeleton} from '../public/hai-walk-rig.js';
const rig=createHaiSkeleton('mao');
const zi=createHaiSkeleton('zi');
// Measure the rendered wrist relative to its shoulder, rather than just bone
// angles: Mao's foot path uses IK and cannot be compared to hip rotation.
for(const side of ['near','far']){
  const samples=[];
  for(let i=0;i<120;i++){
    const a=rig.pose(i*Math.PI/60,0);
    const shoulder=a.getBone(`${side}Arm`).globalTransformMatrix;
    const wrist=a.getBone(`${side}Forearm`).globalTransformMatrix;
    const local=side==='near'?[-8,55]:[-2,54];
    samples.push([wrist.tx+wrist.a*local[0]+wrist.c*local[1]-shoulder.tx,
      a.getBone(`${side}Foot`).globalTransformMatrix.tx-(side==='near'?248:238)]);
  }
  const means=[0,1].map(j=>samples.reduce((sum,s)=>sum+s[j],0)/samples.length);
  const centered=samples.map(s=>s.map((v,j)=>v-means[j]));
  const covariance=centered.reduce((sum,s)=>sum+s[0]*s[1],0);
  const variance=[0,1].map(j=>centered.reduce((sum,s)=>sum+s[j]**2,0));
  assert.ok(covariance/Math.sqrt(variance[0]*variance[1])<-.95,
    `${side} wrist swings opposite its foot throughout the walking cycle`);
  const crossings=centered.filter((s,i)=>s[0]*centered[(i+1)%centered.length][0]<0).length;
  assert.equal(crossings,2,'One arm swing per full two-step gait cycle');
}
let rearShoeEdge=-Infinity;
for(const run of [0,.5,1])for(let i=0;i<120;i++){
  const phase=i*Math.PI/60;
  const a=rig.pose(phase,run);
  const root=a.getBone('root').globalTransformMatrix.ty;
  const near=a.getBone('nearFoot').globalTransformMatrix;
  const foot={x:near.tx-248,y:near.ty-root};
  assert.ok(a.getBone('nearShin').offset.rotation<0,'Recovery knee bends backwards');
  if(run===0)assert.ok(foot.y<=676.001,'Walking ankle does not penetrate support plane');
  if(run===1){
    const reference=zi.pose(phase,1);
    for(const side of ['near','far'])for(const joint of ['Arm','Forearm']){
      const name=`${side}${joint}`;
      assert.ok(Math.abs(a.getBone(name).offset.rotation-reference.getBone(name).offset.rotation)<1e-8,'Running arms retain their cadence');
    }
    for(const side of ['near','far']){
      const m=a.getBone(`${side}Foot`).globalTransformMatrix;
      const cycle=((phase/(Math.PI*2)+(side==='far'?.5:0))%1+1)%1;
      if(cycle<=.25)assert.ok(Math.abs(m.b)<1e-8 && m.a>.999,
        'Running shoe is level throughout ground contact');
      if(cycle>.5 && cycle<.75)assert.ok(Math.abs(m.b)>.05,
        'Lifted running shoe rotates with the recovering leg');
      // Bounds of the actual shoe mask after its ankle-local translation.
      for(const x of [-54,34])for(const y of [-19.2,22.8]){
        const paintedX=m.tx+m.a*x+m.c*y;
        rearShoeEdge=Math.max(rearShoeEdge,paintedX);
        assert.ok(paintedX>=164 && paintedX<=374,'Running shoe stays inside the skirt width');
      }
    }
  }
  const b=rig.pose(phase+Math.PI,run);
  const far=b.getBone('farFoot').globalTransformMatrix;
  assert.ok(Math.abs(foot.x-(far.tx-238))<1e-7,'Both legs exchange equal forward reach');
  assert.ok(Math.abs(foot.y-(far.ty-b.getBone('root').globalTransformMatrix.ty))<1e-7,'Both legs share recovery height');
}
assert.ok(rearShoeEdge>=368 && rearShoeEdge<=374,'Rear running shoe reaches the skirt edge without crossing it');
rig.dispose();
zi.dispose();
console.log('Mao alternating gait and knee checks passed');
