import assert from 'node:assert/strict';import {createDialogueLog} from '../public/dialogue-log.js';
const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
const make=(p,r='one')=>createDialogueLog({playerId:p,chapterId:'ch1',roomId:r,storage});
const a=make('a');const row={id:'npc:0:text',section:'npc',speaker:'甲',text:'原文'};a.append(row);a.append(row);assert.equal(make('a').entries().length,1);assert.equal(make('b').entries().length,0);assert.equal(make('a','two').entries().length,0);
map.forEach((v,k)=>map.set(k,'{broken'));assert.equal(make('a').entries().length,0);
const denied=createDialogueLog({playerId:'a',chapterId:'ch1',roomId:'x',storage:{getItem(){throw Error('denied');},setItem(){throw Error('denied');}}});denied.append(row);assert.equal(denied.entries().length,1);
console.log('D16: player/room isolation, deduplication, damaged and restricted storage PASS');
