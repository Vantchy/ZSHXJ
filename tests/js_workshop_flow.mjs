import {roomTestElement} from './room-dom-helper.mjs';
/** Real room + real player + sample JSON; DOM only is stubbed. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {workshopProgressWithPass, normalizeWorkshopProgress, workshopStage} from '../public/workshop-quest.js';
import {createRoom} from '../public/room.js';
const layout = {width:1440, buttonsLeft:1100, buttonsWidth:300, panelWidth:1040};

class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.handlers = {};
    this.textContent = ''; this.className = ''; this.disabled = false;
    this.attributes = {}; this.hidden = false;
    this.style = {setProperty(){}};
    this.classList = {contains: name => this.className.split(' ').includes(name)};
  }
  append(...children) { for (const child of children) {child.parent = this; this.children.push(child);} }
  replaceChildren(...children) {this.children.forEach(child => {child.parent = null;}); this.children = []; this.append(...children);}
  remove() {if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null;}
  addEventListener(type, fn) {(this.handlers[type] ??= []).push(fn);}
  removeEventListener(type, fn) {this.handlers[type] = (this.handlers[type] || []).filter(item => item !== fn);}
  setAttribute(name, value) {this.attributes[name] = value;}
  removeAttribute(name) {delete this.attributes[name];}
  focus() {document.activeElement = this;}
  closest(selector) {return selector === 'button' ? (this.tagName === 'BUTTON' ? this : this.parent?.closest(selector)) : null;}
  querySelector(selector) {
    const matches = node => selector.startsWith('.') ? selector.slice(1).split('.').every(name => node.className.split(' ').includes(name)) : node.tagName === selector.toUpperCase();
    for (const child of this.children) {if (matches(child)) return child; const found = child.querySelector(selector); if (found) return found;}
    return null;
  }
  querySelectorAll(tag) {return this.children.flatMap(child => [ ...(child.tagName === tag.toUpperCase() ? [child] : []), ...child.querySelectorAll(tag) ]);}
  getBoundingClientRect() {
    if (this.className.includes('room-control-pad')) return {left:layout.buttonsLeft,top:700,width:layout.buttonsWidth,height:60};
    if (this.className.includes('room-dialogue')) return {left:0,top:500,width:layout.panelWidth,height:260};
    return {left:0, top:0, width:layout.width, height:810};
  }
  async click() {
    if (this.disabled) return;
    let stopped = false;
    const event = {target:this, preventDefault(){}, stopPropagation(){stopped = true;}};
    let current = this;
    while (current) {
      for (const fn of [...current.handlers.click || []]) await fn(event);
      current = stopped ? null : current.parent;
    }
  }
}
const listeners = {};
const speakers = [];
let clock=1000; Date.now=()=>clock;
globalThis.document = { getElementById: () => null,activeElement:null, createElement: tag => roomTestElement(new Element(tag))};
globalThis.window = {
  get innerWidth(){return layout.width;},
  addEventListener(type, fn) {(listeners[type] ??= []).push(fn);},
  removeEventListener(type, fn) {listeners[type] = (listeners[type] || []).filter(item => item !== fn);},
  matchMedia:()=>({matches:true}),
  NPCDialogueDisplay: {setSpeaker: value => speakers.push(value), clearSpeaker: () => speakers.push(null)},
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};

const story=JSON.parse(fs.readFileSync(new URL('../public/story/ch1.json',import.meta.url)));
const chapter=JSON.parse(execFileSync('python',['-c',"import json;from backend.chapters import BY_ID;print(json.dumps(BY_ID['ch1']))"],{encoding:'utf8'}));
chapter.questTargets=story.questTargets; chapter.dialogues=story.dialogues;
const quest=chapter.quests.side.find(q=>q.id==='binary-decoder');
const characters=Object.fromEntries(story.characters.map(c=>[c.id,c]));
const location=story.locations[0];
let host,state,dispose,results=[],calls=[],saves=[],failCheckpoint='',errors=[];
function open(savedState) {
  host=new Element('div'); state=savedState || {position:{x:500},flags:{},tasks:{},dialogues:[]};
  dispose=createRoom({host,chapter,state,location,characters,
    onSave:async checkpoint=>{if(checkpoint===failCheckpoint){failCheckpoint='';throw Error('Save failed');}saves.push({checkpoint,state:structuredClone(state)});},
    onGoToLevel:async id=>{calls.push(id);}, onStartLevel:async()=>{}, onExit:async()=>{},
    onGetLevelResults:async()=>results, onError:error=>{errors.push(error.message);}});
}
const buttons=()=>host.querySelectorAll('button');
const find=label=>buttons().find(b=>b.textContent===label || b.attributes['aria-label']===label || (label==='离开交谈'&&b.textContent==='返回房间'));
async function click(label){clock+=200;assert.ok(find(label),'Missing '+label);await find(label).click();}
async function until(label){for(let i=0;i<50&&!find(label);i++){if(find('继续'))await click('继续');else if(find('那你说说，怎么记？'))await click('那你说说，怎么记？');else if(find('我明白了，继续'))await click('我明白了，继续');else throw Error('Stuck before '+label);}assert.ok(find(label));}
const phase=()=>workshopStage(state.tasks.side[quest.id]);
// Continuous dialogue replaces the old pause/repeat menu. Keep the actual room,
// save failure, official score and report lifecycle under integration coverage.
async function advanceUntil(predicate){
 for(let i=0;i<160&&!predicate();i++){
  const label=find('我明白了，继续')?'我明白了，继续':'继续';
  assert.ok(find(label),'Continuous scene must expose its next action');
  await click(label);
 }
 assert.ok(predicate(),'Scene must reach the expected state');
}
open();
await click('与 NPC 交互');
assert.equal(state.tasks.side[quest.id].status,'accepted');
failCheckpoint='workshop_intro_finished';
await advanceUntil(()=>errors.includes('Save failed'));
assert.equal(phase(),'intro','Rejected intro evidence rolls back');
await advanceUntil(()=>calls.length===1);
assert.equal(phase(),'exercise');assert.deepEqual(calls,['ch1_binary_decoder']);
const partial=workshopProgressWithPass(state.tasks.side[quest.id],quest,[
 {levelId:'ch1_binary_decoder',completed:true,assessmentType:'local'},
 {levelId:'ch1_cmos_not',completed:true,assessmentType:'circuit_server'}]);
assert.equal(workshopStage(partial),'exercise','Only this level’s official pass counts');
const draft={test:'preserved'};state.circuitLevels={ch1_binary_decoder:draft};
const savedState=structuredClone(state);dispose();
results=[{levelId:'ch1_binary_decoder',completed:true,assessmentType:'circuit_server'}];
open(savedState);await click('与 NPC 交互');
await advanceUntil(()=>Boolean(find('继续译码练习')));await click('继续译码练习');
assert.equal(phase(),'report');assert.equal(calls.length,1,'Passed level is not reopened');
failCheckpoint='workshop_scene_finished';
await advanceUntil(()=>errors.length===2);
assert.equal(state.tasks.side[quest.id].status,'completed','Report stays recorded after failed submission');
await advanceUntil(()=>state.tasks.side[quest.id].status==='submitted');
assert.equal(phase(),'done');assert.deepEqual(state.circuitLevels.ch1_binary_decoder,draft);
assert.equal(state.tasks.main.status,'not-accepted');
assert.equal(saves.filter(s=>s.checkpoint==='workshop_report_finished').length,1,'Submit retry never duplicates report evidence');
dispose();assert.equal(listeners.keydown.length,0);
console.log('Workshop PASS: continuous intro, failed save retry, official score evidence, report/submit retry, draft preservation and cleanup.');
