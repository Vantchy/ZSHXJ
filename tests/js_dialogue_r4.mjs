import assert from 'node:assert/strict';
import fs from 'node:fs';
import {scriptedRecall} from '../public/dialogue-recall.js';
import {splitDialogueLines} from '../public/dialogue-lines.js';
import {createDialoguePlayer} from '../public/dialogue-player.js';
const paragraph=(id,next=[])=>({id,lines:[{speaker:{characterId:'a'},text:id}],options:next.length?next.map(id=>({text:id,target:{type:'dialogue',id}})):undefined});
const chapter={dialogues:[paragraph('a',['c','b']),paragraph('b',['d']),paragraph('c',['d','a']),paragraph('d'),paragraph('other')],quests:{side:[{id:'one',steps:[{id:'s'}]},{id:'two',steps:[{id:'s'}]}]},questTargets:{one:{steps:{s:{type:'dialogue',id:'a'}},scene:{supportingDialogues:{s:'b'}},review:{type:'dialogue',id:'d'}},two:{steps:{s:{type:'dialogue',id:'other'}}}}};
const opts={chapter,characters:{a:{name:'角色'}}};
assert.deepEqual(scriptedRecall({...opts,entryId:'a'}).map(e=>e.text),['a','c','d','b']);
assert.deepEqual(scriptedRecall({...opts,entryId:'b'}).map(e=>e.text),['b','d']);
const result=scriptedRecall({...opts,questId:'one',entryId:'d'});
assert.deepEqual(result.map(e=>e.text),['a','c','d','b']);assert(result.every(e=>e.speaker==='角色'));
chapter.dialogues[0].lines[0].speaker={name:'直接姓名'};
assert.equal(scriptedRecall({...opts,entryId:'a'})[0].speaker,'直接姓名');
const real=JSON.parse(fs.readFileSync(new URL('./dialogue-real-chapter.json',import.meta.url)));
for(const questId of ['mengjin-jade-mainline','mengjin-school-upper','mengjin-school-lower']){
 const entries=scriptedRecall({chapter:real,questId,characters:real.characters});
 const q=real.quests.side.find(q=>q.id===questId);const t=real.questTargets[questId];
 for(const step of q.steps){const target=t.steps[step.id];if(target?.type==='dialogue'){
   const p=real.dialogues.find(p=>p.id===target.id);
   assert.equal(entries.filter(e=>e.id.startsWith(p.id+':')).length,splitDialogueLines(p.lines).length);
 }}
 assert(entries.length>5);assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
 if(questId==='mengjin-school-upper')assert(entries.every(e=>!e.id.includes('lower')));
}
let finish=0;const player=createDialoguePlayer({dialogues:[paragraph('a',['b','c']),paragraph('b'),paragraph('c')],entryId:'a',characters:{a:{name:'A'}},delay:0,inputDelay:0,onFinish:()=>finish++});
player.start();assert.equal(player.skipToEnd(),false);player.choose(0);assert(player.getState().terminal);assert.equal(player.skipToEnd(),true);player.advance();assert.equal(finish,1);
console.log('PASS: complete recall, task/entry isolation, branch order, cycles/merges, speakers, real chapter scenes, protected skip and terminal finish');
