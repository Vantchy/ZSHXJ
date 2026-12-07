import assert from 'node:assert/strict';
import {createHaiSkeleton} from '../public/hai-walk-rig.js';
const rig=createHaiSkeleton();
const samples=[];
for(const phase of [0,Math.PI/2,Math.PI,Math.PI*1.5,Math.PI*2]){
  const armature=rig.pose(phase);
  const near=armature.getBone('nearArm').offset.rotation;
  const far=armature.getBone('farArm').offset.rotation;
  assert.ok(Math.abs(near+far)<1e-8,'Arms must swing in opposite directions');
  assert.ok(near*armature.getBone('nearLeg').offset.rotation<=0,'Same-side arm and leg oppose');
  for(const bone of armature.getBones())for(const v of Object.values(bone.globalTransformMatrix))assert.ok(Number.isFinite(v));
  for(const side of ['near','far']) {
    const foot=armature.getBone(`${side}Foot`).globalTransformMatrix;
    assert.ok(Math.abs(Math.atan2(foot.b,foot.a))<.15,'Ankle correction keeps the shoe mostly level');
    assert.ok(Math.abs(Math.hypot(foot.a,foot.b)-1)<1e-8,'Shoe retains its original proportions');
  }
  samples.push(near);
}
assert.ok(Math.abs(samples[1])>.4 && samples[1]*samples[3]<0,'Both halves of swing are visible');
assert.ok(Math.abs(samples[0]-samples[4])<1e-8,'Loop closes');
for(let i=0;i<=60;i++) {
  const armature=rig.pose(i*Math.PI*2/60,1);
  assert.ok(armature.getBone('nearForearm').offset.rotation>.4,'Run elbow stays bent');
  const torso=armature.getBone('body').globalTransformMatrix;
  // A point above the hip must move left in the left-facing source skin.
  // Actor mirroring then keeps the lean forward when travelling right too.
  assert.ok(torso.c*(-200)<0,'Run head leans toward travel, not backwards');
  assert.ok(armature.getBone('nearShin').offset.rotation<-.17,'Run bends knees');
  assert.ok(armature.getBone('root').offset.y>=-7,'Run bounce stays restrained');
  for(const side of ['near','far']) {
    const m=armature.getBone(`${side}Foot`).globalTransformMatrix;
    const shin=armature.getBone(`${side}Shin`).globalTransformMatrix;
    const relativeAngle=Math.atan2(m.b,m.a)-Math.atan2(shin.b,shin.a);
    assert.ok(Math.abs(relativeAngle)<.08,'Running foot follows the shin with a small ankle roll');
    assert.ok(Math.abs(Math.hypot(m.a,m.b)-1)<1e-8,'Running preserves shoe proportions');
  }
}
const start=rig.pose(0,1).getBones().map(b=>b.offset.rotation);
const end=rig.pose(Math.PI*2,1).getBones().map(b=>b.offset.rotation);
start.forEach((angle,i)=>assert.ok(Math.abs(angle-end[i])<1e-8,'Run cycle closes'));
rig.dispose();
console.log('Hai DragonBones locomotion checks passed');
