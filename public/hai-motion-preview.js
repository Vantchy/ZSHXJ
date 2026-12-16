import {createHaiWalkRig} from './hai-walk-rig.js?v=inward-20261206';
import {createVideoMotion} from './hai-video-motion.js?v=zi';
const old=document.querySelector('#old'), modern=document.querySelector('#new');
old.style.backgroundImage='url(/assets/room/actors/hai-walk-calibrated.webp)';
let videoReady=false;
const rig=createVideoMotion(modern,createHaiWalkRig(modern),'hai',()=>{videoReady=true;});
let run=false, paused=false, elapsed=0, last=0, direction=-1;
document.querySelector('#walk').onclick=()=>{run=false;};
document.querySelector('#run').onclick=()=>{run=true;};
document.querySelector('#pause').onclick=()=>{paused=!paused;};
document.querySelector('#turn').onclick=()=>{direction*=-1;for(const el of [old,modern])el.style.transform=`scaleX(${direction})`;};
function frame(now){
  const dt=last?Math.min((now-last)/1000,.05):0;last=now;
  if(!paused){elapsed+=dt;rig.update((run?172:86)*dt,run,dt);old.style.backgroundPosition=`${(Math.floor(elapsed/(run?.075:.105))%8)*100/7}% bottom`;}
  document.querySelector('#status').textContent=modern.dataset.skeletonReady==='true'?`${paused?'已暂停':run?'跑动':'行走'} · DragonBones 骨骼已加载`:'正在载入…';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('pagehide',()=>rig.dispose(),{once:true});
