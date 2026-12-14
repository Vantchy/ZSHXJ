import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createDialogueStage,fullArtForSpeaker} from '../public/dialogue-stage.js';
class El {
  constructor(){this.children=[];this.handlers={};this.classes=new Set();this.classList={toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k)};this.complete=true;}
  append(...nodes){this.children.push(...nodes);for(const n of nodes)n.parent=this;}
  setAttribute(){} addEventListener(k,fn){this.handlers[k]=fn;}
  replaceChildren(){this.children=[];} getBoundingClientRect(){return {};}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
}
globalThis.document={createElement:()=>new El()};
const registry=JSON.parse(fs.readFileSync(new URL('../public/story/characters.json',import.meta.url),'utf8'));
const chars=Object.fromEntries(registry.characters.map(c=>[c.id,c]));
assert.equal(fullArtForSpeaker('test',{name:'旁白'},chars),null);
assert.equal(fullArtForSpeaker('test',{name:'玩法提示'},chars),null);
assert.match(fullArtForSpeaker('test',{id:'hai',name:'亥'},chars).src,/figure-hai/);
for(const c of registry.characters){
 const art=fullArtForSpeaker('test',{id:c.id,name:c.name},chars);
 assert.ok(art?.src,c.id);
 assert.ok(fs.existsSync(new URL('../public'+art.src,import.meta.url)),art.src);
}
let pending=new Map(),seq=0;
const host=new El();
const fx=createDialogueStage(host,{locationId:'test',characters:chars,schedule:fn=>{pending.set(++seq,fn);return seq;},cancel:id=>pending.delete(id)});
const [dim,figure]=host.children;
fx.show({id:'hai',name:'亥'});
assert.ok(dim.classes.has('is-active'));
assert.ok(host.classes.has('room-stage--portrait-active'),'scene actors hidden during portrait dialogue');
const first=figure.children[0];assert.ok(first.classes.has('is-visible'));
fx.show({id:'hai',name:'亥'});assert.equal(figure.children[0],first);
fx.show({id:'zi',name:'子'});assert.ok(!first.classes.has('is-visible'));assert.equal(pending.size,1);
for(const [id,fn] of [...pending]){pending.delete(id);fn();}
assert.match(figure.children[0].src,/figure-zi/);
fx.clear();assert.ok(!host.classes.has('room-stage--portrait-active'),'scene actors restored without portrait');assert.ok(!dim.classes.has('is-active'));assert.ok(!figure.children[0].classes.has('is-visible'));
fx.show({id:'hai',name:'亥'},{media:true});assert.equal(pending.size,1);
fx.dispose();assert.equal(pending.size,0);assert.equal(host.children.length,0);
console.log('PASS: all 30 character full-art assets exist; narration excluded; same-speaker stable; speaker transition, fade-out, media and disposal verified.');
