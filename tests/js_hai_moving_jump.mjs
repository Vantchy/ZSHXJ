import assert from 'node:assert/strict';
import {haiMovingJumpPose} from '../public/hai-moving-jump.js';
import {createHaiSkeleton,blendHaiJumpPose} from '../public/hai-walk-rig.js';
const rig=createHaiSkeleton();
for(const running of [false,true])for(let i=0;i<=100;i++){
  const pose=haiMovingJumpPose(i/100,running);
  const armature=rig.pose(0,0,pose);
  for(const bone of armature.getBones())for(const value of Object.values(bone.globalTransformMatrix))assert.ok(Number.isFinite(value));
  assert.ok(pose.angles.nearForearm>=.7);
  assert.ok(pose.angles.farShin<=0);
}
assert.ok(haiMovingJumpPose(.5,true).angles.farShin<haiMovingJumpPose(.5,false).angles.farShin);
assert.notEqual(haiMovingJumpPose(.35).angles.nearLeg,haiMovingJumpPose(.45).angles.nearLeg,'Pose must continue changing near the apex');
const ground={angles:{...haiMovingJumpPose(0).angles,body:-.08,nearArm:.32,nearLeg:-.2},rise:-2};
for(const t of [0,1]) {
  const blended=blendHaiJumpPose(haiMovingJumpPose(t,true),ground,t);
  for(const name of Object.keys(ground.angles))assert.ok(Math.abs(blended.angles[name]-ground.angles[name])<1e-10,'All joints match the ground pose at takeoff and landing');
  assert.equal(blended.rise,ground.rise);
}
let previous=blendHaiJumpPose(haiMovingJumpPose(0,true),ground,0);
for(let i=1;i<=120;i++) {
  const pose=blendHaiJumpPose(haiMovingJumpPose(i/120,true),ground,i/120);
  assert.equal(pose.angles.waist,ground.angles.waist,'Airborne waist stays fixed');
  assert.equal(pose.angles.body,ground.angles.body,'Airborne torso stays fixed');
  for(const name of Object.keys(pose.angles))assert.ok(Math.abs(pose.angles[name]-previous.angles[name])<.12,'No single-frame joint snap');
  previous=pose;
}
rig.dispose();
console.log('Moving jump walk/run poses passed');
