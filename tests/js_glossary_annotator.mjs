import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {GLOSSARY_ENTRIES} from '../public/glossary-data.js';

class Events {
  handlers = new Map();
  addEventListener(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type,new Set());
    this.handlers.get(type).add(fn);
  }
  removeEventListener(type, fn) { this.handlers.get(type)?.delete(fn); }
  fire(type, props = {}) {
    const event = {target:this, stopPropagation(){ this.stopped = true; },
      stopImmediatePropagation(){ this.immediate = true; }, preventDefault(){ this.prevented = true; }, ...props};
    for (const fn of this.handlers.get(type) || []) {
      fn(event);
      if (event.immediate) break;
    }
    return event;
  }
}
const win = Object.assign(new Events(), {innerWidth:320,innerHeight:480});
globalThis.window = win;
const doc = Object.assign(new Events(), {defaultView:win});
class Node extends Events {
  constructor(tag) { super(); this.tag = tag; }
  ownerDocument = doc;
  dataset = {};
  style = {};
  children = [];
  attrs = {};
  setAttribute(k,v) { this.attrs[k] = v; }
  set textContent(text) { this.value = text; this.children = []; }
  get textContent() { return this.children.length ? this.children.map(n => n.textContent).join('') : this.value || ''; }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  contains(node) { return this === node || this.children.some(n => n.contains(node)); }
  get isConnected() { return doc.body.contains(this); }
  closest(selector) { return selector === 'dialog[open]' && this.tag === 'dialog' ? this : this.parent?.closest(selector); }
  focus() { doc.activeElement = this; }
  remove() { this.parent.children = this.parent.children.filter(n => n !== this); }
  getBoundingClientRect() {
    return this.tag === 'aside' ? {width:300,height:210} : {left:285,top:448,width:30,bottom:470};
  }
}
doc.createElement = tag => new Node(tag);
doc.createTextNode = text => Object.assign(new Node('#text'), {textContent:text});
doc.body = new Node('body');
const {segmentGlossaryText, renderGlossaryText, closeGlossaryPopover} =
  await import('../public/glossary-annotator.js');
assert.equal(win.ZSHXJGlossary.renderGlossaryText,renderGlossaryText);
assert.equal(win.ZSHXJGlossary.closeGlossaryPopover,closeGlossaryPopover);
const text = '门控 D 锁存器与非门，定向玉网／玉网。\n  RS锁存器🍃<b>两态</b>';
const parts = segmentGlossaryText(text);
assert.deepEqual(parts.filter(p => p.entry).map(p => p.entry.term),
  ['定向玉网','玉网','两态']);
assert.equal(parts.map(p => p.text).join(''),text);
assert.deepEqual(segmentGlossaryText(''),[]);
assert.equal(segmentGlossaryText('玉网', [{term:'玉'}, {term:'玉网'}])[0].entry.term,'玉网');
assert.equal(new Set(GLOSSARY_ENTRIES.map(e => e.id)).size,GLOSSARY_ENTRIES.length);
for (const entry of GLOSSARY_ENTRIES) {
  assert.equal(entry.kind,'analogy');
  assert.ok(entry.summary && entry.corresponds);
  for (const word of [entry.term,...entry.aliases]) assert.equal(segmentGlossaryText(word)[0].entry,entry);
}
const fallback = {};
renderGlossaryText(fallback,text);
assert.equal(fallback.textContent,text);
const line = new Node('p');
doc.body.append(line);
const panels = parent => parent.children.filter(n => n.className === 'glossary-popover');
const panel = () => panels(doc.body)[0];
const technical = '异或门、与非门、非门、二进制、编码、门控 D 锁存器、RS锁存器、CMOS、XOR';
assert.deepEqual(segmentGlossaryText(technical), [{text:technical}]);
renderGlossaryText(line,technical);
assert.equal(line.textContent,technical);
assert.deepEqual(line.children.map(n => n.tag), ['#text']);
line.fire('click');
assert.equal(panel(),undefined);
renderGlossaryText(line,text);
assert.equal(line.textContent,text);
assert.ok(line.children.some(n => n.tag === '#text' && n.textContent.includes('<b>')));
const buttons = line.children.filter(n => n.tag === 'button');
assert.deepEqual(buttons.map(n => n.textContent), ['定向玉网','玉网','两态']);
const [directed,net] = buttons;
assert.equal(net.type,'button');
assert.equal(net.className,'glossary-term');
assert.equal(net.dataset.glossaryId,'jade-net');
assert.equal(net.dataset.glossaryKind,'analogy');
assert.ok(net.fire('click').stopped);
assert.equal(panel().children[1].textContent,'剧情名词');
assert.deepEqual(panel().children.map(n => n.className),
  ['glossary-title','glossary-badge','glossary-relation','glossary-corresponds','glossary-summary','glossary-close']);
assert.equal(panel().style.left,'10px');
assert.equal(panel().style.top,'228px');
doc.fire('click',{target:panel().children[0]});
assert.ok(panel());
assert.ok(directed.fire('click').stopped);
assert.equal(panels(doc.body).length,1);
assert.equal(panel().children[1].textContent,'剧情名词');
assert.equal(panel().children[2].textContent,'对应专业名词');
assert.equal(panel().children[3].textContent,parts.find(p => p.text === '定向玉网').entry.corresponds);
doc.fire('click',{target:line});
assert.equal(panel(),undefined);
net.fire('click');
const esc = win.fire('keydown',{key:'Escape'});
assert.ok(esc.immediate && esc.prevented);
assert.equal(doc.activeElement,net);
assert.equal(panel(),undefined);
net.fire('click');
panel().children.at(-1).fire('click');
assert.equal(panel(),undefined);
const mappings = {
  '哨火':'异或门（XOR）输入信号', '借粮册':'RS 锁存器', '玉纹':'二进制编码',
  '验符':'同或门（XNOR）', '渡口击木':'上升沿 D 触发器 / 时钟边沿',
  '诱敌':'非门（NOT）', '会攻':'与门（AND）', '粮道':'或门（OR）', '扎营':'或非门（NOR）',
};
for (const entry of GLOSSARY_ENTRIES) {
  renderGlossaryText(line,entry.term);
  assert.ok(line.children[0].fire('click').stopped);
  assert.ok(!panel().textContent.includes('剧情中的体现'));
  const [title,badge,...body] = panel().children;
  assert.equal(title.textContent,entry.term);
  assert.equal(badge.textContent,'剧情名词');
  assert.deepEqual(body.map(n => n.textContent),['对应专业名词',entry.corresponds,entry.summary,'×']);
  closeGlossaryPopover();
}
for (const [word,concept] of Object.entries(mappings)) {
  renderGlossaryText(line,word);
  line.children[0].fire('click');
  assert.equal(panel().children[2].textContent,'对应专业名词');
  assert.equal(panel().children[3].textContent,concept);
  closeGlossaryPopover();
}

const read = url => JSON.parse(readFileSync(url,'utf8'));
const story = read(new URL('../public/story/ch1.json',import.meta.url));
const lines = story.dialogues.flatMap(d => d.lines.map(l => l.text)).filter(Boolean);
const dir = new URL('../levels/',import.meta.url);
const levels = readdirSync(dir).filter(f => /^ch1_.*\.json$/.test(f)).map(f => read(new URL(f,dir)));
const descriptions = levels.map(l => l.description).filter(Boolean);
for (const original of [...lines,...descriptions,...levels.map(l => l.title)]) {
  assert.equal(segmentGlossaryText(original).map(part => part.text).join(''),original);
}
const prompt = descriptions.find(s => s.includes('两处哨火约定同举'));
assert.ok(prompt);
renderGlossaryText(line,prompt);
assert.equal(line.textContent,prompt);
const beacon = line.children.find(n => n.textContent === '哨火');
assert.equal(beacon.dataset.glossaryKind,'analogy');
assert.ok(beacon.fire('click').stopped);
assert.equal(panel().children[3].textContent,mappings['哨火']);
assert.match(panel().textContent,/只有一处点燃.*输出 1.*同亮或同灭.*输出 0/);
closeGlossaryPopover();
console.log('Text fidelity PASS:',lines.length,'lines,',levels.length,'titles,',descriptions.length,'descriptions');
const modal = new Node('dialog');
doc.body.append(modal);
renderGlossaryText(modal,'借粮册');
modal.children[0].fire('click');
assert.equal(panels(modal).length,1);
assert.equal(panel(),undefined);
closeGlossaryPopover();
assert.equal(panels(modal).length,0);
for (const host of [win,doc]) for (const listeners of host.handlers.values()) assert.equal(listeners.size,0);
console.log('PASS: glossary matching, text fidelity, badges, click isolation, modal positioning and cleanup');
