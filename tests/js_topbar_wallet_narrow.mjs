import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
const css = read('ui-unified.css');
assert.doesNotMatch(css, /\.room-wallet\s*\{[^}]*max-width:\s*38px/);
assert.doesNotMatch(css, /\.room-wallet\s*\{[^}]*position:\s*sticky/);
for (const sheet of [css, read('room-visual.css')]) {
  assert.doesNotMatch(sheet, /\.room-topbar-scroll\s*>\s*\.room-wallet/);
}
function checkRule(selector, declarations) {
  const start = css.indexOf(selector + ' {');
  assert.ok(start >= 0, selector);
  const rule = css.slice(start, css.indexOf('}', start));
  for (const value of declarations) assert.ok(rule.includes(value + ';'), selector + ' needs ' + value);
}
checkRule('.room-topbar > .room-topbar-scroll', [
  'flex: 1 1 auto', 'min-width: 0', 'display: flex', 'align-items: center',
  'gap: clamp(8px, 1.2vw, 16px)', 'overflow-x: auto', 'overflow-y: hidden', 'scrollbar-width: none'
]);
checkRule('.room-topbar > .room-wallet', [
  'flex: 0 0 auto !important', 'max-width: none !important', 'overflow: visible !important',
  'white-space: nowrap !important', 'margin-left: 0 !important'
]);
assert.match(css, /--ui-header-height:\s*58px;/);
for (const file of ['app.js', 'room.js']) {
  const source = read(file);
  const start = source.indexOf("topbar.className = 'room-topbar'");
  assert.ok(start >= 0, file);
  const header = source.slice(start, source.indexOf('\n\n', start));
  assert.match(header, /const scroll = (el|node)\('div', undefined, topbar\);\s*scroll.className = 'room-topbar-scroll'/);
  assert.match(header, /mountNavigationPath\(scroll,/);
  const children = [...header.matchAll(/(?:el|node)\('([^']+)', undefined, scroll\)/g)];
  assert.deepEqual(children.map(match => match[1]), ['nav'], file);
  const wallet = header.match(/const wallet(?:Node)? = (?:el|node)\('strong', undefined, topbar\);\s*wallet(?:Node)?\.className = 'room-wallet'/);
  assert.ok(wallet, file);
  assert.ok(header.indexOf('mountNavigationPath(scroll,') < children[0].index, file);
  assert.ok(children[0].index < wallet.index && wallet.index < header.indexOf("'room-top-action"), file);
  if (file === 'app.js') {
    assert.match(header, /const backButton = button\(backLabel, topbar, back\);\s*backButton.className = 'room-top-action'/);
  } else {
    assert.match(header, /control\('小地图', topbar, .*className = 'room-top-action room-mini-map'/);
    assert.match(header, /control\('设置', topbar,[^]*?\}\)\)\.className = 'room-top-action'/);
  }
}
console.log('topbar wallet narrow: OK');
