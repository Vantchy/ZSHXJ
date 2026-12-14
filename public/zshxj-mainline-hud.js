/**
 * ZSHXJ · Mainline-only current-task HUD + single-use side unlock notice.
 *
 * The source game renders map and room HUDs independently; changing the quest
 * book arrow alone doesn't affect their selection. This presentation adapter
 * has NO quest/save/score writes. It is loaded by story-task-presentation.js,
 * which both map and room already import.
 *
 * Optional challenges remain present in the task book and NPC scene. Their
 * selection, replay and official circuit evaluation are untouched.
 */
import {
  questBookCurrentKey,
  questBookPlainTitle,
} from './quest-book-display.js?v=chapter-ui-7';
import {sceneHint} from './quest-scene.js';

const OPTIONAL_IDS=new Set(['taosi-nand-first','yin-cla']);
const SIDE_UNLOCKS=Object.freeze([
  {after:'taosi-chou-handoff', optional:'taosi-nand-first',
   label:'支线开启 · 旧学舍夜制与非'},
  {after:'yin-ripple', optional:'yin-cla',
   label:'支线开启 · 超前进位'},
]);

const snapshots=new WeakMap();
let lastContext=null;
let frame=0;
let observer=null;
let watchedApp=null;

export function isOptional(entry) {
  const quest=entry?.quest;
  return quest?.displayRoute==='side'||OPTIONAL_IDS.has(quest?.id);
}

function sameText(node, value){
  if(node && node.textContent!==value) node.textContent=value;
}

export function currentMain(context, locationId = null) {
  if(!context)return null;
  const {chapter,state,entries}=context;
  const candidates=entries.filter(entry=>
    entry.category==='story'&&!isOptional(entry));
  if(!candidates.length)return null;

  // Use exactly the same current arrow as the (already corrected) task book.
  // Side quests are never eligible for this arrow, even when accepted.
  const key=questBookCurrentKey(candidates,chapter,state,locationId);
  return candidates.find(entry=>entry.key===key)||
    candidates.find(entry=>entry.progress?.status!=='submitted')||
    null;
}

function labelOptionalLevel(app){
  // The level page's title is authored by app.js. A small, neutral badge
  // is appended without replacing the existing brand/back button.
  const heading=app.querySelector('.page-title');
  if(!heading||heading.querySelector('.zshxj-optional-level-label'))return;
  const title=heading.textContent||'';
  if(!((/CMOS|四晶体管/.test(title)&&/与非门/.test(title)) ||
       (/超前进位/.test(title)&&/加法器/.test(title))))return;
  const label=document.createElement('small');
  label.className='zshxj-optional-level-label';
  label.textContent='（可选）';
  label.style.cssText='display:inline;font-size:.56em;font-weight:500;'+
    'letter-spacing:.02em;color:#987858;margin-inline-start:.25em;white-space:nowrap';
  heading.append(label);
}

function repaintHud(){
  frame=0;
  const app=document.getElementById('app');
  if(!app)return;
  if(app.classList.contains('page--level')){
    labelOptionalLevel(app);
    return;
  }
  if(!lastContext)return;
  const inMap=app.classList.contains('page--map');
  const inRoom=app.classList.contains('page--room');
  if(!inMap&&!inRoom)return;

  const taskbar=app.querySelector(inRoom?'.room-taskbar':'.room-map-taskbar');
  if(!taskbar)return;

  if (taskbar.sidebarRefresh) {
    taskbar.sidebarRefresh(lastContext);
    return;
  }
  const locationId = inRoom
    ? app.querySelector('.room-stage[data-visual-location]')?.dataset.visualLocation || null
    : null;
  const entry=currentMain(lastContext, locationId);
  const title=entry?questBookPlainTitle(entry.quest):'主线已完成';
  const hint=entry?sceneHint(lastContext.chapter,entry.quest,entry.progress):'';
  const titleNode=taskbar.querySelector(
    inRoom?'.room-taskbar-quest-title':'.room-map-taskbar-quest-title');
  const hintNode=taskbar.querySelector(
    inRoom?'.room-taskbar-hint':'.room-map-taskbar-hint');
  const headingNode=taskbar.querySelector(
    inRoom?'.room-taskbar-heading strong':'.room-map-taskbar-heading strong');

  // The source room renderer prefers its physical NPC scene, including optional
  // circuit quests. Override only the visible summary; leave interactions live.
  sameText(titleNode,title);
  sameText(hintNode,hint);
  sameText(headingNode,'当前任务');

  const dialogueActive=inRoom&&Boolean(app.querySelector('.room-stage--cinematic,.room-dialogue--open,.room-dialogue.is-open'));
  if(dialogueActive){
    if(!taskbar.hidden)taskbar.hidden=true;
  }else if(inRoom&&!app.querySelector('.room-stage--story-preview')&&entry&&taskbar.hidden
    &&!app.querySelector('.npc-dialogue-recall-panel')){
    taskbar.hidden=false;
  }
}

function scheduleHud(){
  if(!frame && typeof requestAnimationFrame==='function')
    frame=requestAnimationFrame(repaintHud);
}

function observeApp(){
  if(typeof document==='undefined')return;
  const app=document.getElementById('app');
  if(!app){if(document.readyState==='loading')
    document.addEventListener('DOMContentLoaded',observeApp,{once:true});
    return;}
  if(observer&&watchedApp===app)return;
  observer?.disconnect();
  watchedApp=app;
  observer=new MutationObserver(changes=>{
    // Only respond to a page replacement or writes in the two HUDs.
    // Full dialogue text typing and map camera motion do not cause work here.
    for(const change of changes){
      const target=change.target;
      if(target===app ||
         (target instanceof Element &&
           target.closest('.room-taskbar,.room-map-taskbar') &&
           !target.closest('[data-sidebar-guide]') &&
           !target.closest('.room-taskbar,.room-map-taskbar').sidebarRefresh)){
        scheduleHud();return;
      }
      for(const node of change.addedNodes){
        if(node instanceof Element &&
          (node.matches('.room-taskbar,.room-map-taskbar') ||
           node.querySelector('.room-taskbar,.room-map-taskbar'))){
          scheduleHud();return;
        }
      }
    }
  });
  observer.observe(app,{
    childList:true,subtree:true,attributes:true,attributeFilter:['hidden'],
  });
  scheduleHud();
}

function showUnlockToast(text) {
  const app=document.getElementById('app');
  if(!app)return false;
  const rack=app.querySelector('.room-toast-rack');
  if(!rack)return false;
  const toast=document.createElement('div');
  toast.className='room-paper-toast room-paper-toast--plain';
  toast.setAttribute('role','status');
  const line=document.createElement('span');
  line.className='room-reward-text';
  line.textContent=text;
  const flourish=document.createElement('span');
  flourish.className='room-toast-flourish';
  const picture=document.createElement('img');
  picture.src='/assets/room/toast-rule.webp';
  picture.width=2106;
  picture.height=232;
  picture.alt='';
  picture.setAttribute('aria-hidden','true');
  flourish.append(picture);
  toast.append(line,flourish);
  rack.append(toast);
  setTimeout(()=>toast.remove(),3200);
  return true;
}

function noticeAfterDialogue(rule,chapter,state) {
  // The submit state is updated after the last report dialogue. The notification
  // waits until its dialogue has closed, so it never covers dialogue choices.
  let retries=0;
  const run=()=>{
    if(state?.tasks?.side?.[rule.after]?.status!=='submitted')return;
    if(state?.tasks?.side?.[rule.optional]?.status==='submitted')return;
    const app=document.getElementById('app');
    const dialogue=app?.querySelector('.room-dialogue--open,.room-dialogue.is-open');
    if(dialogue && retries++<24){setTimeout(run,120);return;}
    if(showUnlockToast(rule.label))return;
    // Normally the preceding story ends in a room. If a route changed very
    // quickly, don't show a random popup on the home / login screen.
  };
  setTimeout(run,140);
}

function inspectUnlockTransitions(chapter,state,entries){
  if(!chapter||typeof chapter!=='object'||chapter.id!=='ch1')return;
  const fresh=new Map(entries.map(entry=>[
    entry.quest?.id, entry.progress?.status||'not-accepted'
  ]));
  const previous=snapshots.get(chapter);
  if(previous){
    for(const rule of SIDE_UNLOCKS){
      if(previous.get(rule.after)!=='submitted' &&
         fresh.get(rule.after)==='submitted' &&
         fresh.get(rule.optional)!=='submitted')
        noticeAfterDialogue(rule,chapter,state);
    }
  }
  snapshots.set(chapter,fresh);
}

export function syncMainlineHud(chapter,state,entries) {
  if(!chapter||!state||!Array.isArray(entries))return;
  lastContext={chapter,state,entries};
  inspectUnlockTransitions(chapter,state,entries);
  observeApp();
  scheduleHud();
}
