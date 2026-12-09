import assert from 'node:assert/strict';
import {sidebarGuideModel, renderSidebarGuide} from '../public/sidebar-guide.js';

const prerequisite = {id:'intro'};
const quest = {
  id:'workshop', locationId:'forge', prerequisites:['intro'],
  completion:{mode:'official-circuit', requireAllSteps:true, levelIds:['gate']},
  steps:[
    {id:'talk', title:'听课', condition:{type:'dialogue-finished', dialogueId:'lesson'}},
    {id:'build', title:'搭电路', condition:{type:'level-completed', levelId:'gate'}},
  ],
};
const chapter = {
  quests:{main:prerequisite, side:[quest]},
  locations:[{id:'forge'}, {id:'square'}],
  levels:[{id:'gate'}], dialogues:[{id:'lesson'}],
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
assert.equal(model().route.locationId, 'forge');
assert.deepEqual(state.tasks, beforeDialogue);

progress.steps.talk.status = 'done';
assert.equal(model().route.target.type, 'level');
assert.equal(model().route.stepId, 'build');
assert.equal(model().count, 1);
state.tasks.main.status = 'accepted';
assert.equal(model().route.reason, '请先完成前置任务');
state.tasks.main.status = 'submitted';
chapter.locations[0].entryPrerequisites = ['intro'];
state.tasks.main.status = 'accepted';
assert.equal(model().route.target, undefined);
state.tasks.main.status = 'submitted';
assert.equal(model().route.locationId, 'forge', '跨地点路由保留任务地点');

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
console.log('侧栏冒烟测试通过：对白、关卡、前置、跨地点、忙碌拦截、折叠和只读状态');
