import assert from 'node:assert/strict';
import {circuitResultModel, showCircuitResult} from '../public/circuit-result-overlay.js';

function grade(passedCount, awarded) {
  return {
    completed:true, // Historical best may differ from this submission.
    submission:{passedCount, totalCount:3, completed:passedCount === 3,
      componentCount:4, minimalComponentCount:4},
    coinReward:awarded == null ? null : {amount:30, awarded},
  };
}
for (const [passed, score] of [[0,0], [1,33], [2,67], [3,100]]) {
  const model = circuitResultModel(grade(passed, passed === 3 ? true : null));
  assert.equal(model.score, score);
  assert.equal(model.groups, passed + ' / 3 组');
  assert.equal(model.status, passed === 3 ? '推演告成' : '推演未竟');
  assert.equal(model.reward, passed === 3 ? '获得 30 铜钱' : '全部通过可获铜钱奖励');
  assert.equal(model.compact, true);
}
assert.equal(circuitResultModel(grade(3,false)).reward, '已领取 30 铜钱');
assert.equal(circuitResultModel({passedCount:0,totalCount:0}).score, 0);
assert.equal(circuitResultModel({passedCount:0,totalCount:1}).compact, false);

class Element extends EventTarget {
  dataset = {};
  children = [];
  setAttribute(key,value) { this[key] = value; }
  append(node) { this.children.push(node); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  remove() { this.removed = true; }
}
const doc = {body:new Element(), createElement:() => new Element()};
let dismissed = 0, returned = 0;
function show(returnLabel) {
  const dialog = showCircuitResult({doc, data:grade(3,true), title:'与非门', returnLabel,
    onDismiss:() => dismissed++, onReturn:() => {
      assert.ok(!dialog.open && dialog.removed, 'close before returning');
      returned++;
    }});
  assert.ok(dialog.open);
  return dialog;
}
const part = (dialog, name) => dialog.children[0].children.find(n => n.className === 'settlement-' + name);
for (const label of [undefined, '返回机关工坊']) {
  const dialog = show(label);
  assert.equal(part(dialog, 'hint').textContent, '点击任意处' + (label ?? '返回房间'));
  dialog.dispatchEvent(new Event('click'));
  assert.ok(!dialog.open && dialog.removed);
  dialog.dispatchEvent(new Event('click'));
}
assert.equal(returned,2);
assert.equal(dismissed,2);
for (const event of [Object.assign(new Event('keydown'), {key:'Escape'}), new Event('cancel')]) {
  const dialog = show();
  dialog.dispatchEvent(Object.assign(new Event('keydown'), {key:'A'}));
  assert.ok(dialog.open);
  dialog.dispatchEvent(event);
  assert.ok(!dialog.open && dialog.removed);
}
assert.equal(returned,2);
assert.equal(dismissed,4);
const dialog = show();
const stay = part(dialog, 'return');
assert.equal(stay.textContent, '留在本关');
const click = new Event('click');
stay.dispatchEvent(click);
assert.ok(click.cancelBubble);
assert.ok(!dialog.open && dialog.removed);
assert.equal(returned,2);
assert.equal(dismissed,5);
const standalone = showCircuitResult({doc, data:grade(1), title:'与非门'});
standalone.dispatchEvent(new Event('click'));
assert.ok(!standalone.open && standalone.removed);
console.log('PASS: circuit score, rewards, click return, stay, Escape, cancel and no callback');
