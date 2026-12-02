import assert from 'node:assert/strict';
import {createDialoguePlayer} from '../public/dialogue-player.js';
// The removed persistent dialogue-log module is replaced by per-player history.
const make=entryId=>createDialoguePlayer({entryId,delay:0,inputDelay:0,dialogues:[
  {id:'one',lines:[{speaker:{name:'甲'},text:'第一句'},{speaker:{name:'甲'},text:'第二句'}]},
  {id:'two',lines:[{speaker:{name:'乙'},text:'另一个房间'}]},
]});
const first=make('one'),second=make('two');first.start();second.start();first.advance();
assert.equal(first.getState().history.length,2);
assert.equal(second.getState().history.length,1);
assert(second.getState().history.every(row=>row.paragraphId==='two'));
const exposed=first.getState().history;exposed[0].paragraphId='tampered';exposed.push({});
assert.equal(first.getState().history.length,2);
assert.equal(first.getState().history[0].paragraphId,'one','Snapshots cannot mutate private history');
first.dispose();second.dispose();
const reopened=make('one');reopened.start();assert.equal(reopened.getState().history.length,1);
reopened.dispose();console.log('Dialogue history isolation PASS: independent sessions, defensive snapshots and clean reopen');
