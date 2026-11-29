/*
 * ZSHXJ · non-invasive interface polish
 *
 * 1. While dragging any map with the jade game cursor enabled, no native
 *    grabbing/arrow/no-drop cursor is displayed as a second pointer.
 * 2. Scores and leaderboard share a header with both 返回 and 菜单.
 *    Remove only 返回; leave 菜单's original home handler untouched.
 *
 * Game navigation, map camera drag logic and the JadeCursor SVG are unchanged.
 */
const STYLE_ID='zshxj-map-single-cursor-v1';
const DRAG_CLASS='zshxj-jade-map-dragging';
const CURSOR_KEY='zshxj.visual.c038.cursor';

function cursorEnabled(){
  try {return localStorage.getItem(CURSOR_KEY)!=='off';}
  catch{return true;}
}
function injectStyle(){
  if(document.getElementById(STYLE_ID))return;
  const style=document.createElement('style');
  style.id=STYLE_ID;
  style.textContent=`
    /*
     * The game's visual cursor itself is fixed outside #app. Hide the native
     * arrow/grabbing pointer on the full map surface whenever Jade is shown
     * or while a valid Jade mouse drag is ongoing.
     *
     * Explicit descendants are required: the browser may change the native
     * target from .map-viewport to .scene-gate during pointer capture.
     */
    html:has(#jade-game-pointer:not([hidden]))
      #app.page--map .map-viewport,
    html:has(#jade-game-pointer:not([hidden]))
      #app.page--map .map-viewport *,
    html.${DRAG_CLASS} #app.page--map .map-viewport,
    html.${DRAG_CLASS} #app.page--map .map-viewport * {
      cursor: none !important;
    }
    html.${DRAG_CLASS} #app.page--map .map-camera-scene,
    html.${DRAG_CLASS} #app.page--map .map-camera-image {
      user-select: none !important;
      -webkit-user-select: none !important;
      -webkit-user-drag: none !important;
    }
    /* Remove the redundant Results/Leaderboard back control before the DOM
       cleanup observer runs. This selector is restricted to those two pages. */
    #app:is(.page--scores,.page--leaderboard)
      .results-header-actions > button.results-header-button:first-child:not(:last-child) {
      display: none !important;
    }
    @media(pointer:coarse),(hover:none) {
      html:has(#jade-game-pointer:not([hidden]))
        #app.page--map .map-viewport,
      html:has(#jade-game-pointer:not([hidden]))
        #app.page--map .map-viewport * {
        cursor: auto !important;
      }
    }
  `;
  (document.head||document.documentElement).append(style);
}

let dragging=false;
let pointerId=null;
function startDrag(event){
  if(event.pointerType!=='mouse'||event.button!==0||
     event.isPrimary===false||!cursorEnabled())return;
  if(!event.target?.closest?.('#app.page--map .map-viewport'))return;
  const jade=document.getElementById('jade-game-pointer');
  if(!jade)return;
  dragging=true;
  pointerId=event.pointerId;
  document.documentElement.classList.add(DRAG_CLASS);
}

function keepJadeVisible(event){
  if(!dragging || event.pointerId!==pointerId ||
     event.pointerType!=='mouse')return;
  if(!(event.buttons&1)){stopDrag(event);return;}
  if(!cursorEnabled()){stopDrag(event);return;}
  const jade=document.getElementById('jade-game-pointer');
  if(!jade)return;

  // The source app tracks pointermove in #app. When the map captures an
  // event, that state can briefly be cleared, producing two visible cursors.
  // Resync the already-mounted Jade pointer after the source game's frame.
  requestAnimationFrame(()=>{
    if(!dragging||!cursorEnabled()||document.hidden)return;
    const layer=document.getElementById('jade-game-pointer');
    if(!layer)return;
    if(layer.hidden)layer.hidden=false;
    const offset=7*34/50;
    layer.style.transform=`translate3d(${event.clientX-offset}px,${event.clientY-offset}px,0)`;
    const svg=layer.querySelector('.cursor-svg');
    if(svg && document.querySelector('#app.page--map .map-viewport.is-panning')){
      svg.dataset.state='dragging';
      svg.dataset.context='grab';
    }
  });
}

function stopDrag(event=null){
  if(event && pointerId!=null &&
     event.pointerId!=null && event.pointerId!==pointerId)return;
  dragging=false;
  pointerId=null;
  document.documentElement.classList.remove(DRAG_CLASS);
}

function stopNativeMapDrag(event){
  if(event.target?.closest?.('#app.page--map .map-viewport'))
    event.preventDefault();
}

/** Preserve the working menu button and its click listener in both screens. */
function removeDuplicateReturn(){
  const app=document.getElementById('app');
  if(!app||!(app.classList.contains('page--scores')||
             app.classList.contains('page--leaderboard')))return;
  for(const nav of app.querySelectorAll('.results-header-actions')){
    const buttons=[...nav.querySelectorAll('button.results-header-button')];
    const menu=buttons.find(b=>b.textContent.trim()==='菜单');
    if(!menu)continue; // Never leave a page without its working menu control.
    for(const button of buttons){
      if(button!==menu && button.textContent.trim()==='返回')
        button.remove(); // No duplicate focus target / accessibility control.
    }
  }
}

function init(){
  injectStyle();
  document.addEventListener('pointerdown',startDrag,true);
  window.addEventListener('pointermove',keepJadeVisible,true);
  window.addEventListener('pointerup',stopDrag,true);
  window.addEventListener('pointercancel',stopDrag,true);
  window.addEventListener('blur',()=>stopDrag());
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)stopDrag();
  });
  document.addEventListener('dragstart',stopNativeMapDrag,true);
  document.addEventListener('selectstart',stopNativeMapDrag,true);
  const app=document.getElementById('app');
  if(app){
    removeDuplicateReturn();
    const observer=new MutationObserver(removeDuplicateReturn);
    observer.observe(app,{childList:true,subtree:true,
      attributes:true,attributeFilter:['class']});
  }
}
if(document.readyState==='loading')
  document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
