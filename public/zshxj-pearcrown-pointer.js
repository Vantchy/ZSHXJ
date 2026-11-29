/*
 * PearCrown cursor controller:
 * keeps the author's original SVG template + cursor-visual.js state API,
 * mouse intent, press/release, dragging, jade day/night materials.
 * Adapted only for Vantchy main's app lifecycle, without changing game buttons.
 */
const CURSOR_KEY='zshxj.visual.c038.cursor';
const TEXTURE_URL='https://raw.githubusercontent.com/PearCrown/ZSHXJ/main/public/assets/ui/cursor-mineral-atlas.png';
// Exact author's atlas URL: the image is loaded from the original repository.
// SVG mineral gradients remain visible if the player's browser is offline.
const nativeSurface=[
  'input','textarea','select','[contenteditable]','a[download]',
  '.ce-canvas','[data-pin-comp]','.ce-stage','.ce-palette-item',
  '.mj-board-stage','.mj-board-canvas','.dialog-overlay','.dialog-backdrop',
  '[data-native-cursor]'
].join(',');

function readCursorPreference(){
  try{return localStorage.getItem(CURSOR_KEY)!=='off';}
  catch{return true;}
}
export function startPearCrownCursor(root) {
  const template=document.getElementById('cursor-template');
  if(!template || !window.ZshxjCursorVisual)return null;
  const layer=document.createElement('div');
  layer.id='jade-game-pointer';
  layer.hidden=true;
  layer.setAttribute('aria-hidden','true');
  document.body.append(layer);
  const art=window.ZshxjCursorVisual.mount(layer,template);
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer=matchMedia('(hover:hover) and (pointer:fine)');
  let enabled=readCursorPreference(),decorated=null,pointer=null;
  let pendingFrame=0,pressed=false,releasedAt=-1000,lastMove=0;
  let level='',area='',material=null;

  function clearTarget(){
    decorated?.classList.remove('jade-cursor-target');
    decorated=null;
    root.classList.remove('jade-cursor-on');
    layer.hidden=true;
  }
  function reset(){
    pointer=null;pressed=false;releasedAt=-1000;
    art.stopRelease();clearTarget();
  }
  function sceneMode(){
    const stage=root.querySelector('.room-stage[data-visual-location],.room-stage');
    const viewed=stage?.getAttribute('data-visual-location')||'';
    const family=root.classList.contains('page--map')?'map':
      root.classList.contains('page--room')?'room':
      root.classList.contains('page--level')?'level':'';
    if(viewed===area && family===level)return;
    area=viewed;level=family;
    reset();
  }
  function inspect(hit){
    if(!hit || !root.contains(hit) || hit.closest(nativeSurface) ||
       !['map','room','level'].includes(level))return null;
    if(hit.closest('.map-viewport.is-panning'))return {
      context:'grab',kind:'place',dragging:true
    };
    const control=hit.closest("button,[role='button'],a[href]");
    if(control?.matches(
      ":disabled,[aria-disabled='true'],[data-cursor-unavailable='true']")) {
      return {context:'disabled',kind:'lock'};
    }
    if(control?.matches(
      '.room-actor--npc,.room-approach,.npc-dialogue-option')) {
      return {context:'interactive',kind:'talk'};
    }
    if(control?.matches(
      '.mj-board-hotspot,.taosi-desk-hotspot,.room-quest-go')) {
      return {context:'interactive',kind:'gear'};
    }
    if(control?.matches('.scene-gate,.story-position-control')) {
      return {context:'interactive',kind:'place'};
    }
    if(control)return {context:'hover',kind:'place'};
    if(hit.closest('.map-viewport'))return {context:'grab',kind:'place'};
    if(hit.closest('.room-stage'))return {context:'default',kind:'place'};
    return null;
  }
  function render(now){
    pendingFrame=0;
    if(!art || !enabled || !finePointer.matches ||
       !pointer || document.hidden)return clearTarget();
    const {x,y}=pointer;
    const hit=document.elementFromPoint(x,y);
    const intent=inspect(hit);
    if(!intent)return clearTarget();
    if(hit!==decorated){
      decorated?.classList.remove('jade-cursor-target');
      decorated=hit;decorated.classList.add('jade-cursor-target');
    }
    const choice=/night|diviner/.test(area)?'blue':'purple';
    if(choice!==material){
      art.setMaterial(choice,TEXTURE_URL);
      material=choice;
    }
    const recentlyReleased=!reduceMotion.matches && now-releasedAt<250;
    const moving=!reduceMotion.matches && now-lastMove<70;
    const state=intent.dragging?'dragging':pressed?'pressed':
      recentlyReleased?'release':
      moving && intent.context==='default'?'moving':'default';
    art.setState(state,intent.context,intent.kind);
    art.position(x,y,34);
    art.light(state,moving?.38:0,recentlyReleased?1-(now-releasedAt)/250:0,
      pointer.direction);
    root.classList.add('jade-cursor-on');
    layer.hidden=false;
    if(recentlyReleased || moving)request();
  }
  function request(){if(!pendingFrame)pendingFrame=requestAnimationFrame(render);}
  function remember(event){
    if(event.pointerType!=='mouse')return;
    pointer={x:event.clientX,y:event.clientY,
      direction:event.clientX<(pointer?.x??event.clientX)?-1:1};
  }
  root.addEventListener('pointermove',event=>{
    if(event.pointerType!=='mouse')return reset();
    remember(event);lastMove=performance.now();request();
  },{passive:true});
  window.addEventListener('pointerdown',event=>{
    if(!root.contains(event.target)||event.pointerType!=='mouse'||
       event.button!==0)return;
    remember(event);pressed=true;releasedAt=-1000;
    art.stopRelease();request();
  },{passive:true});
  window.addEventListener('pointerup',event=>{
    if(event.pointerType!=='mouse'||!pressed)return;
    remember(event);pressed=false;
    const intent=inspect(document.elementFromPoint(pointer.x,pointer.y));
    if(intent&&!intent.dragging&&!reduceMotion.matches&&enabled){
      art.release(intent.context);
      releasedAt=performance.now();
    }
    request();
  },{passive:true});
  window.addEventListener('pointercancel',reset);
  window.addEventListener('blur',reset);
  document.documentElement.addEventListener('pointerleave',reset);
  document.addEventListener('visibilitychange',reset);
  window.addEventListener('keydown',event=>{
    if(['Tab','Escape'].includes(event.key))reset();
  },{passive:true});
  finePointer.addEventListener?.('change',reset);
  const observer=new MutationObserver(sceneMode);
  observer.observe(root,{childList:true,attributes:true,attributeFilter:['class']});
  sceneMode();
  window.ZshxjPearCrownPointer={
    enabled:()=>enabled,
    setEnabled(value){
      enabled=Boolean(value);
      try{localStorage.setItem(CURSOR_KEY,enabled?'on':'off');}catch{}
      if(!enabled)reset();
    }
  };
  return {reset,layer};
}
