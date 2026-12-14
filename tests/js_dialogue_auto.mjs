import assert from 'node:assert/strict';
import {splitDialogueText,splitDialogueLines,countReachableDialogueLines} from '../public/dialogue-lines.js';
import {createDialoguePlayer} from '../public/dialogue-player.js';
// Recall now uses the live player's selected-path history.
import fs from 'node:fs';
const line=text=>({speaker:{name:'甲'},text});
for(const text of ['短句','😀'.repeat(101),'第一句。'+ '字'.repeat(90)+'，”后文。','空 格\n'.repeat(40),'字'.repeat(44)+'。”下一句']) {
 const parts=splitDialogueText(text);assert.equal(parts.join(''),text);assert(parts.every(p=>Array.from(p).length<=45));
}
const original={...line('字'.repeat(100)),expression:'smile',extra:7};const split=splitDialogueLines([original]);assert.equal(split[1].extra,7);assert.equal(original.text.length,100);
for(const n of [5,6])assert.equal(countReachableDialogueLines([{id:'a',lines:Array.from({length:n},()=>line('句'))}],'a'),n);
let time=0,id=0,queue=new Map(),finished=0;
const options={delay:30,inputDelay:0,now:()=>time,schedule:(fn,ms)=>{queue.set(++id,{fn,ms});return id;},cancel:i=>queue.delete(i),onFinish:()=>finished++};
const tick=()=>{assert.equal(queue.size,1);const [i,t]=[...queue][0];queue.delete(i);time+=t.ms;t.fn();return t.ms;};
const p=createDialoguePlayer({...options,dialogues:[{id:'a',lines:[line('甲乙丙'),line('丁戊己')]}],entryId:'a'});p.start();p.setSpeed(3);assert.equal(tick(),30);assert.equal(p.getState().cursor,1);p.setAuto(true);assert.equal(p.getState().cursor,1);assert.equal(tick(),10);p.setSpeed(1.5);assert.equal(p.getState().cursor,2);assert.equal(tick(),20);assert.equal(p.getState().phase,'line');assert.equal(tick(),1000/1.5);assert.equal(p.getState().lineIndex,1);p.pause();assert.equal(queue.size,0);const cursor=p.getState().cursor;p.resume();assert.equal(p.getState().cursor,cursor);assert.equal(p.getState().auto,false);assert.equal(tick(),30);p.setAuto(true);while(queue.size)tick();assert.equal(p.getState().phase,'end');assert.equal(p.getState().auto,false);assert.equal(finished,0);p.previous();assert.equal(p.getState().auto,false);p.dispose();assert.equal(queue.size,0);
for(const kind of ['branch','cycle','linear']) {
 const dialogues=[{id:'a',lines:[line('A')],options:kind==='branch'?[{text:'B',target:{type:'dialogue',id:'b'}},{text:'C',target:{type:'dialogue',id:'c'}}]:[{text:'B',target:{type:'dialogue',id:'b'}}]}, {id:'b',lines:[line('B1'),line('B2')],...(kind==='cycle'?{options:[{text:'A',target:{type:'dialogue',id:'a'}}]}:{})},{id:'c',lines:[line('C')]}];
 const player=createDialoguePlayer({...options,dialogues,entryId:'a'});player.start();const before=player.getState();assert.equal(player.skipToEnd(),kind==='linear');if(kind==='linear'){assert.equal(player.getState().paragraphId,'b');assert.equal(player.getState().lineIndex,1);}else{assert.equal(player.getState().paragraphId,before.paragraphId);assert.equal(player.getState().cursor,before.cursor);}player.dispose();
}
const chapter={quests:{side:[{id:'q',locationId:'room',steps:[{id:'a'},{id:'b'}]}]},questTargets:{q:{steps:{a:{type:'dialogue',id:'a'},b:{type:'dialogue',id:'b'}}}},dialogues:[{id:'a',lines:['A1','A2','A3'].map(line)},{id:'b',lines:['B1','B2','B3','B4'].map(line)}]};
const historyPlayer=createDialoguePlayer({...options,dialogues:chapter.dialogues,entryId:'b',delay:0,inputDelay:0});
historyPlayer.start();historyPlayer.advance();
assert.deepEqual(historyPlayer.getState().history.map(row=>row.paragraphId),['b','b']);
assert.equal(historyPlayer.getState().history.length,2,'History contains only visited lines');
historyPlayer.previous();assert.equal(historyPlayer.getState().fullText,'B1');
historyPlayer.advance();assert.equal(historyPlayer.getState().fullText,'B2');
historyPlayer.dispose();
// A scene's one-way paragraph links are not separate choice screens.
{
 const dialogues=[{id:'s1',lines:[line('一')],options:[{text:'下一段',target:{type:'dialogue',id:'s2'}}]},
  {id:'s2',lines:[line('二')]}];
 const player=createDialoguePlayer({...options,dialogues,entryId:'s1',seamless:true,delay:0});
 player.start();assert.equal(player.getState().phase,'line');
 player.advance();assert.equal(player.getState().paragraphId,'s2');
 player.previous();player.advance();assert.equal(player.getState().fullText,'二');player.dispose();
 let boundaries=0;
 const auto=createDialoguePlayer({...options,dialogues,entryId:'s1',seamless:true,delay:0,onBoundary:()=>boundaries++});
 auto.start();auto.setAuto(true);tick();assert.equal(auto.getState().paragraphId,'s2');
 tick();assert.equal(boundaries,1);assert.equal(auto.getState().auto,true);auto.dispose();
 const loop=createDialoguePlayer({...options,dialogues:[{id:'l',lines:[line('循环')],options:[{text:'重复',target:{type:'dialogue',id:'l'}}]}],entryId:'l',seamless:true,delay:0});
 loop.start();assert.equal(loop.getState().phase,'choices');loop.dispose();
}
console.log('Dialogue PASS: split/history, seamless paragraph links, automatic boundary and protected loops');
