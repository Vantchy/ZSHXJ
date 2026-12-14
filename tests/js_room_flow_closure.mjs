import {roomTestElement} from './room-dom-helper.mjs';
import assert from 'node:assert/strict';
import {createRoom} from '../public/room.js';
import {showCompletionCard, mainlineFinished} from '../public/room-completion-card.js';

class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = globalThis.document;
  }
  className = '';
  children = [];
  attributes = {};
  handlers = {};
  style = {setProperty(){}};
  classList = {contains:name => this.className.split(' ').includes(name), toggle(){}};
  append(...nodes) { for (const n of nodes) { this.children.push(n); n.parent = this; } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() { this.parent.children = this.parent.children.filter(n => n !== this); }
  setAttribute(key, value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
  addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.handlers[type] = this.handlers[type]?.filter(f => f !== fn); }
  async fire(type, props = {}) {
    for (const fn of this.handlers[type] || []) {
      await fn({target:this, preventDefault(){}, stopPropagation(){}, ...props});
    }
  }
  click() { assert.ok(!this.disabled); return this.fire('click'); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() { document.activeElement = this; }
  getBoundingClientRect() { return {left:0, top:0, width:1280, height:720}; }
  querySelectorAll(selector) {
    return this.children.flatMap(n => {
      const match = selector.startsWith('.') ? n.classList.contains(selector.slice(1))
        : n.tagName === selector.toUpperCase();
      return [...(match ? [n] : []), ...n.querySelectorAll(selector)];
    });
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
globalThis.document = {createElement:tag => roomTestElement(new Element(tag)), getElementById:() => null};
globalThis.window = new Element('window');
window.matchMedia = () => ({matches:true});
window.innerWidth = 1280;
let time=0, rafId=0;const rafs=new Map();
function nextFrame(t){const pending=[...rafs.values()];rafs.clear();for(const fn of pending)fn(t);}
globalThis.requestAnimationFrame=fn=>{rafs.set(++rafId,fn);return rafId;};
globalThis.cancelAnimationFrame=id=>rafs.delete(id);
const host = new Element('div');
const find = text => host.querySelectorAll('button').find(n => n.textContent === text);
const card = () => host.querySelector('.room-completion-card');
let world = 0;
for (const action of ['返回大地图','留在本页','×','Escape']) {
  showCompletionCard(host, {title:'试作', chapterDone:true, onWorld:() => world++});
  assert.equal(card().querySelector('h2').textContent,'本章主线告成');
  assert.equal(find('前往下一节'), undefined);
  if (action === 'Escape') await card().fire('keydown', {key:action});
  else await find(action).click();
  assert.equal(card(),null);
}
assert.equal(world,1);

const quests = ['first','last'].map((id,i) => ({
  id, title:i ? '末节' : '首节', locationId:'hall', type:'side',
  prerequisites:i ? ['first'] : [],
  completion:{mode:'official-circuit', requireAllSteps:true, levelIds:[]},
  steps:[{id:'talk', title:'回报', condition:{type:'dialogue-finished', dialogueId:id}}],
}));
const location = {id:'hall', name:'学舍', characterPlacements:quests.map(({id},i) =>
  ({characterId:id, questId:id, x:760 + i*150, dialogueId:id}))};
const chapter = {id:'ch1', order:1, npc:'甲', locations:[location], levels:[],
  quests:{main:null, side:[...quests, {id:'bonus', title:'支线', displayRoute:'side', locationId:'hall'}]},
  dialogues:quests.map(({id}) => ({id,lines:[{speaker:{name:id},text:'回报完毕。'}]})),
  questTargets:Object.fromEntries(quests.map(({id}) => [id,{
    steps:{talk:{type:'dialogue',id}},
    scene:{autoAccept:true, autoSubmit:true, actions:{talk:[{action:'complete-and-submit',label:'交付'}]}},
  }]))};
const state = {position:{x:40},tasks:{}};
let release;
const pending = new Promise(resolve => { release = resolve; });
const writes = [];
const dispose = createRoom({host,chapter,state,location,
  characters:{first:{name:'甲'},last:{name:'乙'}},
  onSave:async checkpoint => {
    writes.push(checkpoint);
    if (checkpoint === 'quest_first_submit') await pending;
  },
  onError:error => { throw error; }, onExit:async()=>{}, onStartLevel:async()=>{},
  onGetLevelResults:async()=>[]});
const hint = host.querySelector('.room-dialogue-hint');
const talk = () => host.querySelector('.room-dialogue--open');
async function walkUntilDialogue(standX, npcX) {
  const start = state.position.x;
  assert.equal(talk(), null, 'no dialogue before walking');
  let steps = 0;
  for (let i = 0; i < 200 && !talk(); i++) {
    const before = state.position.x;
    nextFrame(time += 50);
    await new Promise(resolve => setImmediate(resolve));
    const distance = Math.abs(state.position.x - before);
    assert.ok(distance <= 6.001, 'no teleporting');
    if (distance) steps++;
    if (state.position.x !== standX) assert.equal(talk(), null);
  }
  assert.ok(steps > 1 && start !== standX,JSON.stringify({steps,start,now:state.position.x,standX,buttons:host.querySelectorAll('button').map(b=>b.textContent)}));
  assert.equal(state.position.x, standX);
  assert.equal(Math.abs(state.position.x - npcX), 84);
  assert.ok(talk(), 'dialogue starts automatically on arrival');
}
assert.ok(hint.hidden);
await window.fire('keydown',{code:'KeyE'});
assert.equal(talk(),null);
assert.equal(writes.length,0);
await host.querySelectorAll('button').find(n => n.attributes['data-npc-id'] === 'first').click();
assert.equal(state.position.x,40);
assert.equal(writes.length,0);
await walkUntilDialogue(676,760);
assert.ok(hint.hidden);
await window.fire('keydown',{code:'Escape'});
assert.equal(hint.hidden,false);
assert.match(hint.querySelector('span').textContent,/甲/);
const toggle = host.querySelector('.room-taskbar-toggle');
await toggle.click();
assert.ok(hint.hidden);
await toggle.click();
assert.equal(hint.hidden,false);
state.position.x = 760;
await find('前往剧情').click();
await walkUntilDialogue(676,760);
await window.fire('keydown',{code:'Escape'});
state.position.x = 985;
await dispose.openSidebarQuest('first');
await walkUntilDialogue(844,760);
await window.fire('keydown',{code:'Escape'});
state.position.x = 300;
await find('继续对话').click();
await walkUntilDialogue(676,760);
assert.ok(hint.hidden);
const save = find('继续').click();
await new Promise(resolve => setImmediate(resolve));
assert.ok(writes.includes('quest_first_submit'));
assert.equal(card(),null);
release();
await save;
assert.equal(card().querySelector('h2').textContent,'任务告成');
assert.equal(card().querySelector('p').textContent,'首节');
assert.equal(mainlineFinished(chapter,state,quests[0]),false);
await find('前往下一节').click();
await walkUntilDialogue(826,910);
assert.equal(state.tasks.side.last.status,'accepted');
await find('继续').click();
assert.equal(card().querySelector('h2').textContent,'本章主线告成');
assert.equal(card().querySelector('p').textContent,'末节');
assert.equal(find('前往下一节'),undefined);
assert.ok(hint.hidden);
dispose();
assert.equal(card(),null);
assert.equal(host.querySelector('.room-dialogue-hint'),null);
console.log('PASS: NPC walk, spacing, sidebar arrival, E, hints, confirmed submission, next section, chapter and cleanup');
