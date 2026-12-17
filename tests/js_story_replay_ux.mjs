import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activeReplayGuideModel, replayGuide, renderSidebarGuide} from '../public/sidebar-guide.js';
import {createDialoguePlayer} from '../public/dialogue-player.js';
import {reviewPlan} from '../public/room.js';
import {reviewEntryRoute} from '../public/story-spot-review.js';

const chapter = {quests:{side:[{id:'vote'}]},questTargets:{vote:{scene:{}}}};
const state = {tasks:{side:{vote:{status:'submitted'}}}};
const before = structuredClone(state);
const guide = replayGuide(chapter,state,null);
assert.match(guide.title,/已通关/);
assert.equal(replayGuide(chapter,state,{}),null);
assert.equal(replayGuide(chapter,{tasks:{}},null),null);
const doc = {createElement:() => ({
  ownerDocument:doc, children:[], querySelector:()=>null,
  append(...children){this.children.push(...children);},
  replaceChildren(...children){this.children=children;},
  setAttribute(key,value){this[key]=value;},
  addEventListener(type,fn){this[type]=fn;},
})};
const host = doc.createElement();
const clicks = [];
renderSidebarGuide(host,null,{replay:{...guide,book:()=>clicks.push('book'),spot:()=>clicks.push('spot')}});
const actions = host.children[0].children.filter(item=>item.click);
assert.deepEqual(actions.map(item=>item.textContent),['重温本场','打开任务书']);
actions.forEach(item=>item.click());
assert.deepEqual(clicks,['spot','book']);
assert.deepEqual(state,before);

const lines = ['一','二','三'].map(text=>({speaker:{name:'甲'},text}));
const player = createDialoguePlayer({dialogues:[{id:'a',lines}],entryId:'a',delay:0,inputDelay:0});
player.start();
player.advance();
assert.ok(player.previous());
assert.equal(player.skipToEnd(),false);
player.pause();
assert.equal(player.resumeLatest(),false);
player.resume();
assert.ok(player.resumeLatest());
assert.equal(player.getState().text,'二');
assert.ok(player.skipToEnd());
assert.equal(player.getState().phase,'end');
assert.equal(player.getState().text,'三');
player.dispose();
assert.equal(player.resumeLatest(),false);

const scene = {completed:true,locationId:'tent',questId:'vote',entries:[
  {kind:'dialogue',targetId:'first'},
  {kind:'level',stepId:'solve',targetId:'vote3'},
  {kind:'dialogue',targetId:'last'},
]};
const first = reviewPlan(scene,'first');
assert.equal(first.progress,'1/2');
assert.equal(first.next,'last');
assert.equal(first.previous,undefined);
assert.equal(reviewPlan(scene,'last').previous,'first');
assert.deepEqual(reviewEntryRoute(scene,first.levels[0]),{
  locationId:'tent',questId:'vote',catalogStepId:'solve',catalogLevelId:'vote3',
});
const source = file=>readFileSync(new URL('../public/'+file+'.js',import.meta.url),'utf8');
const app = source('app'), room = source('room');
const route = app.slice(app.indexOf('if (review?.catalogLevelId)'), app.indexOf('onGoToLevel: async'));
assert.match(route,/storyReplay:true, storyReviewLocationId:location.id/);
assert.doesNotMatch(route,/questReturn|saveChapter|captureRoomLocationPosition/);
assert.doesNotMatch(room+app,/room_spot_review_switch|before_completed_scene_circuit_replay/);
assert.match(room,/上一段剧情[\s\S]*下一段剧情[\s\S]*重温本场电路[\s\S]*返回重温列表[\s\S]*退出重温/);
assert.match(room,/canGoForward\) storyPlayer.resumeLatest\(\)/);
assert.match(app,/if \(storyReplay\) return;/);
assert.match(app,/if \(replaySession\) return \{profile/);
assert.equal(app.match(/if \(!replaySession\) \{\s*captureRoomLocationPosition/g)?.length,2);
console.log('PASS replay guide, history, playlist, routes and save isolation');

// Execute the room route against an in-memory chapter and count persistence calls.
const {runInNewContext} = await import('node:vm');
const original = {locationId:'home',position:{x:90},questReturn:{levelId:'other'}};
let mounted, writes = 0, levelRoute, list;
const env = {
  pendingRoomReview:null, roomDispose:null, getAuthSnapshot:()=>({}), beginNavigation:()=>1,
  stillNavigating:()=>true, stillOnView:()=>true, viewGeneration:1, page:()=>({}),
  requireChapter:()=>({canEnter:true,implemented:true,locations:[{id:'home'},{id:'tent'}]}),
  progressQueue:{whenIdle:async()=>{}}, saved:new Map([['ch1',{state:original}]]),
  copy:structuredClone, characters:{}, gameProfile:{}, me:null, showHome(){}, showError(){},
  syncFirstCircuitQuestCompletion:async()=>{}, loadGame:async()=>{}, cloudDescend:fn=>fn(),
  enterRoomLocation:(s,l)=>{s.locationId=l.id;}, captureRoomLocationPosition(){},
  saveChapter:async()=>{writes++;}, showChapterMap(){}, reviewScenesAtSpot:()=>[scene],
  showLevel:(chapter,id,opts)=>{levelRoute=opts;},
  createRoom:opts=>{mounted=opts;return {openQuestReview:id=>{list=id;}};},
};
runInNewContext(app.slice(app.indexOf('async function showRoom('),
  app.indexOf('async function syncFirstCircuitQuestCompletion(')),env);
await env.showRoom('ch1','home');
await mounted.onTravelToLocation('tent',{questId:'vote',mode:'list'});
assert.equal(list,'vote');
await mounted.onSave('room_moved');
await mounted.onSave('room_open_settings');
await mounted.onVisitStoryAct(reviewEntryRoute(scene,scene.entries[1]));
assert.equal(levelRoute.storyReplay,true);
assert.equal(levelRoute.replaySession.questId,'vote');
assert.equal(levelRoute.storyReviewLocationId,'tent');
assert.deepEqual(mounted.state.questReturn,original.questReturn);
await mounted.onExitReplay();
assert.equal(mounted.location.id,'home');
assert.equal(mounted.isReplaying(),false);
await env.showRoom('ch1','tent',null,{origin:null});
await mounted.onExit();
assert.equal(writes,0);
assert.equal(original.locationId,'home');
await env.showRoom('ch1','home');
await mounted.onSave('room_moved');
assert.equal(writes,1);
console.log('PASS cross-room review, menu, circuit, exit and normal save recovery');

// Exercise real room handlers against the mounted app callbacks, without a browser.
function section(start, end) {
  const i = room.indexOf(start), j = room.indexOf(end,i+start.length);
  assert.ok(i >= 0 && j > i, start);
  return room.slice(i,j);
}
const noop = () => {};
let reviewClicks = 0;
const ui = {
  running:true, dialogOpen:false, closeCompletion:null, actionBusy:false, sceneBusy:false,
  questMutationPending:null, recallPanel:null, document:{activeElement:{}}, keys:new Set(),
  taskPanel:{hidden:true,querySelector:()=>null}, inventoryBar:{hidden:true},
  stage:{classList:{remove:noop}}, topbar:{}, taskToggle:{setAttribute:noop,focus:noop},
  dialogueToolbar:null, duoStage:null, narrationInk:null,
  dialogueStage:{clear:noop}, embedNode:null, embedDim:null,
  movementAllowed:()=>false, itemInspector:{isOpen:()=>false}, clearTimeout, saveTimer:null,
  chapter, state:mounted.state, location:mounted.location, reviewScenesAtSpot:()=>[scene],
  openTaskPanel(){ui.taskPanel.hidden=false;}, renderTaskPanel:noop, syncHint:noop, refreshTaskbar:noop,
  closeGlossaryPopover:noop, clearDialogueGold:noop, lineNode:{}, closeRecall:noop, cancelDialogueTimers:noop,
  dialogueGeneration:0, dialogue:{replaceChildren:noop}, window:{}, scene:{update:noop},
  isReplaying:mounted.isReplaying, onBeginReplay:mounted.onBeginReplay,
  onEndLocalReplay:mounted.onEndLocalReplay, saveAndRefresh:mounted.onSave,
};
for (const [start,end] of [
  ['function openSpotReviewInTaskBook(', 'function sceneReviewPlaylist('],
  ['function closeTaskPanel(', 'function openTaskPanel('],
  ['async function persistQuestProgress(', 'async function persistQuestStatus('],
  ['function closeDialogue(', 'function dialogueAction('],
  ['function reviewActionsOpen(', 'function interact('],
  ['function onDialogueClick(', 'function onCanvasClick('],
  ['function onKeyDown(', 'function onKeyUp('],
]) runInNewContext(section(start,end),ui);
ui.openSpotReviewInTaskBook('vote');
assert.equal(ui.taskPanel.hidden,false);
ui.closeTaskPanel();
assert.equal(mounted.isReplaying(),false);
const task = {status:'accepted'};
await ui.persistQuestProgress(task,{status:'completed'},'task');
assert.equal(task.status,'completed');
assert.equal(writes,2);
assert.match(room,/route.catalogEntryId && route.locationId === location.id/);
assert.match(section('function openDialogue(', 'const paragraphId = legacy'),/onBeginReplay\(context\.questId\)/);
const key = code => ui.onKeyDown({code,preventDefault:noop});
for (const close of [()=>key('Escape'),()=>ui.closeDialogue()]) {
  ui.dialogOpen=true;
  ui.storyPlayer={dispose:noop};
  ui.storyContext={reviewPlan:first};
  ui.onBeginReplay('vote');
  assert.equal(mounted.replayQuestId(),'vote');
  assert.equal(mounted.isReplaying(),true);
  await mounted.onSave('room_moved');
  const count=writes;
  close();
  assert.equal(mounted.isReplaying(),false);
  await mounted.onSave('room_moved');
  assert.equal(writes,count+1);
}
assert.equal(writes,4);
await mounted.onTravelToLocation('tent',{questId:'vote',mode:'dialogue'});
mounted.onBeginReplay();
mounted.onEndLocalReplay();
assert.equal(mounted.isReplaying(),true);
await mounted.onVisitStoryAct(reviewEntryRoute(scene,scene.entries[1]));
const {storyReviewLocationId,reviewQuestId,replaySession}=levelRoute;
await env.showRoom('ch1',storyReviewLocationId,{reviewQuestId},replaySession);
assert.equal(mounted.replayQuestId(),'vote');
mounted.onEndLocalReplay();
assert.equal(mounted.isReplaying(),true);
await mounted.onSave('room_moved');
assert.equal(writes,4);
await mounted.onExitReplay();
assert.equal(mounted.location.id,'home');
await mounted.onSave('room_moved');
assert.equal(writes,5);

ui.dialogOpen=true;
ui.storyContext={reviewPlan:first};
ui.storyPlayer={getState:()=>({phase:'end'})};
ui.optionsHost={classList:{contains:name=>name==='review-actions'}};
ui.lineComplete=true;
ui.optionButtons=[{click(){reviewClicks++;},focus(){ui.document.activeElement=this;}}];
ui.onDialogueClick({target:{}});
for (const code of ['Enter','Space','KeyE']) key(code);
assert.equal(reviewClicks,0);
key('ArrowDown');
key('Enter');
assert.equal(reviewClicks,1);
assert.ok(app.includes('await import("./circuit-editor.js")'));
assert.doesNotMatch(app,/\bscoreReturn\b|button\('重温练习'/);
console.log('PASS local close, quest saves, circuit return and explicit review selection');

const replayChapter = {
  order:1, quests:{main:{id:'other'},side:[{id:'vote',title:'寅时·承军与三人表决器',locationId:'tent'}]},
  locations:[{id:'tent',card:'义军主帐'}], levels:[{id:'vote3',title:'三人表决器'}],
};
const completed = {...scene,entries:scene.entries.map((e,i)=>({
  ...e,stepId:e.stepId || 'line'+i,title:['交军','表决器','诀别'][i],
}))};
runInNewContext(section('function replayBusy()', 'function selectReplayStep('),ui);
ui.questNavigationBusy=false;
ui.dialogOpen=true;
for (const status of ['accepted','submitted']) {
  const progress={tasks:{main:{status},side:{vote:{status:'submitted'}}}};
  const saved=structuredClone(progress);
  const calls=[];
  for (const currentEntryId of ['first','last',null]) {
    const active=activeReplayGuideModel(replayChapter,progress,completed,{currentEntryId});
    assert.equal(active.title,'承军与三人表决器');
    assert.equal(active.meta.levelTitle,'三人表决器');
    const ordinary=status==='accepted' ? {rows:[{title:'其他主线'}]} : null;
    renderSidebarGuide(host,ordinary,{busy:()=>true,replay:guide,activeReplay:{
      ...active,busy:ui.replayBusy,onSelectStep:step=>calls.push(step.targetId),
      onList:()=>calls.push('list'),onExit:()=>calls.push('exit'),
    }});
    const [summary,meta,list,listButton,exitButton]=host.children[0].children;
    assert.equal(summary.textContent,'重温步骤');
    assert.equal(meta.children[0].textContent,'第 1 章 · 第 1 关');
    assert.match(meta.children[1].textContent,/义军主帐/);
    const steps=list.children.map(row=>row.children[0]);
    assert.deepEqual(steps.map(b=>b.textContent),['对白 · 交军','关卡 · 表决器','对白 · 诀别']);
    assert.deepEqual(steps.map(b=>b['aria-current']==='step'),[currentEntryId==='first',false,currentEntryId==='last']);
    assert.deepEqual([listButton.textContent,exitButton.textContent],['重温列表','退出重温']);
    ui.questMutationPending=true;
    steps[0].click();
    ui.questMutationPending=null;
    for (const b of [...steps,listButton,exitButton]) b.click();
    assert.deepEqual(calls.splice(0),['first','vote3','last','list','exit']);
    assert.deepEqual(progress,saved);
  }
}
console.log('PASS active replay sidebar for ongoing and completed accounts, playback clicks and state isolation');
