import assert from 'node:assert/strict';
import {
  bitLength,timeForRound,targetCeiling,practiceTarget,randomTarget,toggle,
  averageSeconds,createBinarySession,parseRecords,SAVE_KEY,TRANSITION_MS,
} from '../public/binary-game-core.js';
const tests = [];
function test(name, fn) { tests.push([name,fn]); }
function memoryStorage() {
  const data = new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
}
function fixture(random=()=>.5,storage=memoryStorage()) {
  let t=0;
  const model=createBinarySession({now:()=>t,random,storage});
  const advance=ms=>{t+=ms;model.tick();};
  return {model,advance,storage};
}
function enter(model,n) {
  model.clear();
  for(let i=0;i<10;i++) if(n&(1<<i)) model.flip(i);
}
test('原始分值、十位范围及加时边界',()=>{
  assert.equal(bitLength(0),1); assert.equal(bitLength(42),6); assert.equal(bitLength(1023),10);
  for(let round=1;round<100;round++) {
    const expected=round===1?10:round<=10?8:round<=15?7:round<=20?6:round<=25?5:4;
    assert.equal(timeForRound(round),expected);
  }
  let n=0;
  for(let i=0;i<10;i++) n=toggle(n,i);
  assert.equal(n,1023); assert.equal(toggle(n,9),511); assert.equal(toggle(n,10),n);
});
test('首题及前20题限制、难度上限和练习分支',()=>{
  let seed=171;
  const random=()=>((seed=(1664525*seed+1013904223)>>>0)/2**32);
  for(let k=0;k<100;k++) {
    let progress=-1,previous=-1;
    for(let i=1;i<=150;i++) {
      progress=randomTarget(progress,i,random);
      const shown=practiceTarget(progress,previous,i,random);
      assert.ok(progress>=0 && progress<=targetCeiling(i));
      assert.ok(shown>=0 && shown<=1023);
      if(i===1) assert.ok(shown<=7);
      if(i<=20) assert.ok(shown<=64);
      if(i>1) assert.notEqual(shown,previous);
      previous=shown;
    }
  }
  assert.equal(practiceTarget(280,4,21,()=>.1),6);
  assert.equal(practiceTarget(280,4,21,()=>.25),280);
  assert.equal(practiceTarget(64,64,20,()=>.1),63);
});
test('累计加时、过题动画计时、错误不扣分、平均时间',()=>{
  const {model:m,advance}=fixture();
  m.start();
  assert.equal(m.snapshot().run.remainingMs,10000);
  assert.equal(m.snapshot().run.target,4);
  advance(3000); enter(m,5);
  assert.equal(m.submit(),'error');
  assert.equal(m.snapshot().run.score,0);
  advance(1000); enter(m,4);
  assert.equal(m.submit(),'correct');
  assert.equal(m.snapshot().run.score,3);
  assert.equal(m.snapshot().run.remainingMs,14000);
  assert.equal(m.snapshot().run.average,4);
  assert.equal(m.snapshot().records.plays,0);
  assert.equal(m.submit(),'ignored');
  advance(TRANSITION_MS-1);
  assert.equal(m.snapshot().run.phase,'transition');
  assert.equal(m.snapshot().run.remainingMs,13561);
  advance(1);
  assert.equal(m.snapshot().run.round,2);
  assert.equal(m.snapshot().run.value,0);
  advance(2000); enter(m,m.snapshot().run.target);
  assert.equal(m.submit(),'correct');
  assert.equal(m.snapshot().run.average,3);
  assert.equal(averageSeconds(0,0),null);
});
test('第2至26题所有加时实际累积',()=>{
  const {model:m,advance}=fixture();
  m.start();
  for(let round=1;round<=26;round++){
    advance(100);
    const r=m.snapshot().run;
    assert.equal(r.round,round);
    enter(m,r.target);
    assert.equal(m.submit(),'correct');
    assert.equal(m.snapshot().run.deadline-r.deadline,timeForRound(round+1)*1000);
    assert.equal(m.snapshot().run.solved,round);
    advance(TRANSITION_MS);
  }
});
test('随机练习题不重置内部难度轨迹',()=>{
  const {model:m,advance}=fixture(()=>.1);
  m.start();
  for(let i=1;i<=20;i++){
    enter(m,m.snapshot().run.target);m.submit();advance(TRANSITION_MS);
  }
  const r=m.snapshot().run;
  assert.equal(r.round,21);
  assert.ok(r.target<=64);
  // 此固定随机源下练习总为6；进度仍由上一轮内部值演进。
  assert.notEqual(r.progressTarget,r.target);
  enter(m,r.target);m.submit();advance(TRANSITION_MS);
  const next=m.snapshot().run;
  assert.equal(next.progressTarget,randomTarget(r.progressTarget,22,()=>.1));
});
test('超时、手动确认、重复结算、刷新存档',()=>{
  const {model:m,advance,storage}=fixture();
  m.start(); enter(m,4); m.submit();
  assert.equal(m.snapshot().records.best,0);
  advance(440); m.finish();
  assert.equal(m.snapshot().state,'over');
  assert.equal(m.snapshot().run.newRecord,true);
  assert.deepEqual(m.snapshot().records,{best:3,plays:1});
  m.finish(); m.tick();
  assert.equal(m.snapshot().records.plays,1);
  m.home(); m.start(); advance(10000);
  assert.equal(m.snapshot().run.reason,'timeout');
  assert.equal(m.snapshot().run.average,null);
  assert.equal(m.snapshot().run.newRecord,false);
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)),{best:3,plays:2});
  const restored=fixture(()=>.5,storage).model;
  assert.deepEqual(restored.snapshot().records,{best:3,plays:2});
});
test('节流跨越截止时间与手动结束竞争：超时只结算一次',()=>{
  const {model:m,advance}=fixture();
  m.start();advance(30000);m.finish();
  assert.equal(m.snapshot().run.reason,'timeout');
  assert.equal(m.snapshot().records.plays,1);
});
test('隐藏或切换页面无需暂停模型；跨越动画再出题',()=>{
  const {model:m,advance}=fixture();
  m.start();advance(9000);enter(m,4);m.submit();
  advance(5000);
  assert.equal(m.snapshot().run.round,2);
  assert.equal(m.snapshot().run.remainingMs,4000);
  advance(4000);
  assert.equal(m.snapshot().state,'over');
});
test('坏存档和存储不可写时安全降级',()=>{
  assert.deepEqual(parseRecords('{bad'),{best:0,plays:0});
  assert.deepEqual(parseRecords('{"best":-1,"plays":"2"}'),{best:0,plays:0});
  const storage={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
  const {model:m,advance}=fixture(()=>.5,storage);
  m.start();advance(10000);
  assert.equal(m.snapshot().storageOK,false);
  assert.equal(m.snapshot().records.plays,1);
  m.start();m.finish();
  assert.equal(m.snapshot().records.plays,2);
});
test('结束时重新读取另一标签页已写入的最高分及次数',()=>{
  const storage=memoryStorage();
  const {model:m}=fixture(()=>.5,storage);
  m.start();enter(m,4);m.submit();
  storage.setItem(SAVE_KEY,JSON.stringify({best:20,plays:9}));
  m.finish();
  assert.deepEqual(m.snapshot().records,{best:20,plays:10});
  assert.equal(m.snapshot().run.newRecord,false);
});
let failures=0;
for (const [name,fn] of tests) {
  try { fn();console.log('PASS',name); }
  catch(error) { failures++;console.error('FAIL',name,error); }
}
console.log(`${tests.length-failures}/${tests.length} tests passed`);
if(failures) process.exitCode=1;
