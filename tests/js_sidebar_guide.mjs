import assert from 'node:assert/strict';
import {sidebarGuideModel, renderSidebarGuide} from '../public/sidebar-guide.js';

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
    querySelector(name) { return this.children.find(item => item.tag === name); },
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
console.log('侧栏冒烟测试通过：对白、关卡、前置、跨地点、忙碌拦截、折叠、章节关卡、地点回退和只读状态');
