import assert from 'node:assert/strict';
import {sidebarGuideModel, renderSidebarGuide, sidebarSideGuides} from '../public/sidebar-guide.js';

const prerequisite = {id:'intro'};
const quest = {
  id:'workshop', locationId:'yangcheng-valley-deception', prerequisites:['intro'],
  completion:{mode:'official-circuit', requireAllSteps:true, levelIds:['gate']},
  steps:[
    {id:'talk', title:'听课', condition:{type:'dialogue-finished', dialogueId:'lesson'}},
    {id:'build', title:'搭电路', condition:{type:'level-completed', levelId:'gate'}},
  ],
};
const chapter = {
  id:'ch1', order:1,
  quests:{main:prerequisite, side:[quest]},
  locations:[{id:'yangcheng-valley-deception', card:'其一·识诈', name:'阳城·其一·识诈（山谷）'}, {id:'square', name:'旧广场'}],
  levels:[{id:'prior'}, {id:'gate', title:'正式搭门'}], dialogues:[{id:'lesson'}],
  questTargets:{workshop:{steps:{
    talk:{type:'dialogue', id:'lesson'}, build:{type:'level', id:'gate'},
  }}},
};
const progress = {status:'accepted', steps:{talk:{status:'current'}, build:{status:'pending'}}};
const state = {tasks:{main:{status:'submitted'}, side:{workshop:progress}}};
const entry = {quest, progress};
const model = () => sidebarGuideModel(chapter, state, entry);
const beforeDialogue = structuredClone(state.tasks);
assert.equal(model().route.target.type, 'dialogue');
assert.equal(model().route.locationId, 'yangcheng-valley-deception');
assert.deepEqual(state.tasks, beforeDialogue);
const expectedMeta = {
  chapter:'第 1 章', level:'第 2 关', levelTitle:'正式搭门', region:'阳城', place:'其一·识诈',
};
assert.deepEqual(model().meta, expectedMeta, '对白期间保留关联关卡');

const story = {id:'story', locationId:'square'};
assert.deepEqual(sidebarGuideModel({...chapter, order:undefined, title:'旧章'}, state, {quest:story}).meta, {
  chapter:'旧章', level:'剧情', levelTitle:'', region:'', place:'旧广场',
});
for (const [id, name, region] of [
  ['yin-jingbo-peach-vow', '桃林旧约', '景亳'],
  ['unknown-night', '孟津·贞人居所', '孟津'],
]) {
  const unmapped = {...chapter, locations:[{id, name}]};
  assert.equal(sidebarGuideModel(unmapped, state, {quest:{...story, locationId:id}}).meta.region, region);
}


progress.steps.talk.status = 'done';
assert.equal(model().route.target.type, 'level');
assert.equal(model().route.stepId, 'build');
assert.deepEqual(model().meta, expectedMeta);
assert.equal(model().count, 1);
state.tasks.main.status = 'accepted';
assert.equal(model().route.reason, '请先完成前置任务');
state.tasks.main.status = 'submitted';
chapter.locations[0].entryPrerequisites = ['intro'];
state.tasks.main.status = 'accepted';
assert.equal(model().route.target, undefined);
state.tasks.main.status = 'submitted';
assert.equal(model().route.locationId, 'yangcheng-valley-deception', '跨地点路由保留任务地点');

function element(tag) {
  return {
    tag, ownerDocument:{createElement:element}, children:[],
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    querySelector(selector) {
      const [tag, className] = selector.split('.');
      return this.children.find(item => item.tag === tag && (!className || item.className === className));
    },
    setAttribute(name, value) { this[name] = value; },
    addEventListener(name, fn) { this[name] = fn; },
  };
}
const host = element('div');
const beforeRender = structuredClone(state.tasks);
let routes = 0;
let busy = true;
renderSidebarGuide(host, model(), {busy:() => busy, navigate:() => { routes++; }});
const details = host.querySelector('details');
const meta = details.querySelector('div').children;
assert.deepEqual(meta.map(row => row.textContent), ['第 1 章 · 第 2 关', '地图：阳城 · 其一·识诈']);
assert.equal(meta[0].title, '正式搭门');
const rows = details.querySelector('ol').children;
assert.equal(rows[0].className, 'is-done');
assert.equal(rows[1].className, 'is-current');
details.querySelector('button').click();
assert.equal(routes, 0);
busy = false;
details.querySelector('button').click();
assert.equal(routes, 1);
details.open = false;
renderSidebarGuide(host, model());
assert.equal(host.querySelector('details').open, false);
assert.deepEqual(state.tasks, beforeRender);
const sideQuest = {...quest, id:'optional-workshop', title:'夜制与非',
  displayRoute:'side', locationId:'taosi-old-academy-night'};
const sideChapter = {
  ...chapter,
  quests:{main:prerequisite, side:[quest, sideQuest]},
  locations:[...chapter.locations, {id:sideQuest.locationId, name:'陶寺·旧学舍（夜）'}],
  questTargets:{...chapter.questTargets, [sideQuest.id]:chapter.questTargets.workshop},
};
const side = {quest:sideQuest, category:'story'};
const purePractice = {quest:{...sideQuest, id:'practice'}, category:'practice'};
const sideState = structuredClone(state);
const mainModel = sidebarGuideModel(sideChapter, sideState, entry);
const beforeSide = structuredClone(sideState.tasks);
const sides = () => sidebarSideGuides(sideChapter, sideState, [entry, side, purePractice]);
assert.equal(sides().length, 1);
assert.equal(sides()[0].status, '可接取');
assert.equal(sides()[0].route.target.type, 'dialogue');
assert.equal(sides()[0].route.locationId, 'taosi-old-academy-night');
assert.equal(mainModel.route.target.type, 'level');
const clicked = [];
let sideBusy = true;
const sideHost = element('div');
renderSidebarGuide(sideHost, mainModel, {sides:sides(), busy:() => sideBusy,
  navigate:id => clicked.push(id)});
const dropdown = sideHost.querySelector('details.sidebar-guide-sides');
assert.equal(dropdown.querySelector('summary').textContent, '支线任务 (1)');
const sideRow = dropdown.querySelector('ul').querySelector('li');
assert.equal(sideRow.querySelector('div').querySelector('strong').textContent, '夜制与非');
assert.equal(sideRow.querySelector('div').querySelector('small').textContent, '陶寺·旧学舍（夜） · 可接取');
assert.equal(sideRow.querySelector('button').textContent, '前往剧情');
sideRow.querySelector('button').click();
assert.deepEqual(clicked, []);
sideBusy = false;
sideRow.querySelector('button').click();
sideHost.querySelector('details.sidebar-guide').querySelector('button').click();
assert.deepEqual(clicked, ['optional-workshop', undefined]);
assert.deepEqual(sideState.tasks, beforeSide);
dropdown.open = false;
renderSidebarGuide(sideHost, mainModel);
renderSidebarGuide(sideHost, mainModel, {sides:sides()});
assert.equal(sideHost.querySelector('details.sidebar-guide-sides').open, false);

side.progress = sideState.tasks.side[sideQuest.id] = structuredClone(progress);
const beforeAccepted = structuredClone(sideState.tasks);
assert.equal(sides()[0].status, '1/2 步');
assert.equal(sides()[0].route.target.type, 'level');
assert.deepEqual(sideState.tasks, beforeAccepted);
sideState.tasks.main.status = 'accepted';
assert.deepEqual(sides(), [], '即使已接取，前置未满足也不展示');
sideState.tasks.main.status = 'submitted';
side.progress.status = 'submitted';
assert.deepEqual(sides(), [], '已交付支线不展示');
console.log('侧栏冒烟测试通过：对白、关卡、前置、跨地点、忙碌拦截、折叠、章节地点、主支线并列与只读状态');
