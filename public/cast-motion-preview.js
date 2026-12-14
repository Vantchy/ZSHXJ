import {JUMP_ENABLED} from './motion-features.js';
import {createHaiWalkRig} from './hai-walk-rig.js?v=chou-natural-20261213';
const roles={zi:'子',chou:'丑',yin:'寅',mao:'卯'};
const actions={idle:'静止',walk:'行走',run:'跑步',...(JUMP_ENABLED?{walkJump:'行走跳跃',runJump:'跑步跳跃'}:{})};
const actor=document.querySelector('#actor'),figure=document.querySelector('#figure');
let role='zi',action='walk',paused=false,direction=-1,elapsed=0,last=0,rig;
const previewParams=new URLSearchParams(location.search);
if(Object.hasOwn(roles,previewParams.get('role')))role=previewParams.get('role');
if(Object.hasOwn(actions,previewParams.get('action')))action=previewParams.get('action');
function buttons(container,values,select){
  for(const [value,label] of Object.entries(values)){
    const button=document.createElement('button');button.textContent=label;button.dataset.value=value;
    button.onclick=()=>select(value);container.append(button);
  }
}
function refresh(){
  for(const button of document.querySelectorAll('#roles button'))button.setAttribute('aria-pressed',String(button.dataset.value===role));
  for(const button of document.querySelectorAll('#actions button'))button.setAttribute('aria-pressed',String(button.dataset.value===action));
}
function load(){
  rig?.dispose();figure.replaceChildren();delete actor.__haiMotion;delete figure.dataset.skeletonReady;
  rig=null;actor.style.setProperty('--jump-y','0px');
  if(action==='idle'){
    const image=new Image();image.alt=`${roles[role]} · 侧身静止`;
    image.style.cssText='display:block;width:100%;height:100%;object-fit:contain';
    image.onload=()=>{if(image.parentNode===figure)figure.dataset.skeletonReady='true';};
    image.src=`/assets/room/actors/${role==='chou'?'chou-side-idle-slim':role+'-side-idle'}.webp`;
    figure.append(image);
  }else rig=createHaiWalkRig(figure,role);
  elapsed=0;refresh();
}
buttons(document.querySelector('#roles'),roles,value=>{role=value;load();});
buttons(document.querySelector('#actions'),actions,value=>{action=value;load();});
document.querySelector('#pause').onclick=()=>{paused=!paused;};
document.querySelector('#turn').onclick=()=>{direction*=-1;figure.style.setProperty('--direction',direction);};
function frame(now){
  const dt=last?Math.min((now-last)/1000,.05):0;last=now;
  if(!paused && action!=='idle'){
    elapsed+=dt;
    const running=action==='run'||action==='runJump';
    const jumping=action.endsWith('Jump');
    const cycle=elapsed%1.65;
    if(jumping && cycle>=.55 && cycle<1.17){
      const p=(cycle-.55)/.62;
      rig.updateJump(p,running);
      actor.style.setProperty('--jump-y',`${-4*82*p*(1-p)}px`);
    }else{
      rig.update((running?172:86)*dt,running,dt);actor.style.setProperty('--jump-y','0px');
    }
  }
  document.querySelector('#status').textContent=`${roles[role]} · ${actions[action]} · ${figure.dataset.skeletonReady!=='true'?'正在载入…':action==='idle'?'静止展示':paused?'已暂停':'播放中'}`;
  requestAnimationFrame(frame);
}
load();requestAnimationFrame(frame);
window.addEventListener('pagehide',()=>rig?.dispose(),{once:true});
