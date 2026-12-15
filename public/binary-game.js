/* 铸算·华夏纪：工坊二进制玩法。同一 SPA 内原地挂载，无 iframe。 */
import {createBinarySession, SAVE_KEY} from './binary-game-core.js';

let sharedRuntime;
function runtime() {
  if (sharedRuntime) return sharedRuntime;
  let storage;
  try { storage = window.localStorage; } catch { storage = null; }
  const model = createBinarySession({storage});
  const views = new Set();
  let timer = null;
  function refresh() {
    clearTimeout(timer);
    timer = null;
    model.tick();
    const snapshot = model.snapshot();
    for (const view of views) view(snapshot);
    const delay = model.nextDelay();
    if (delay !== null) timer = setTimeout(refresh, delay);
  }
  window.addEventListener('storage', event => {
    if (event.key === SAVE_KEY || event.key === null) {
      model.readRecords();
      refresh();
    }
  });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  sharedRuntime = {
    dispatch(action, ...args) {
      const result = model[action](...args);
      refresh();
      return result;
    },
    subscribe(view) {
      views.add(view);
      model.readRecords();
      refresh();
      return () => views.delete(view);
    },
    refresh,
    snapshot: model.snapshot,
  };
  return sharedRuntime;
}

const template = `
  <button type="button" class="bg-manual bg-text" data-action="help">操作手册</button>
  <section class="bg-screen bg-home" data-screen="home" aria-label="二进制游戏玩法">
    <h2 class="bg-title">玩法</h2>
    <p class="bg-intro">十个按键，两种状态。<br>在时间耗尽前，把十进制数拆成二的幂，点亮对应的位。</p>
    <dl class="bg-stats bg-records">
      <div><dt>历史最高分</dt><dd data-field="best">0</dd></div>
      <div><dt>游玩次数</dt><dd data-field="plays">0</dd></div>
    </dl>
    <button type="button" class="bg-button bg-primary bg-start" data-action="start">开始游戏</button>
    <p class="bg-hint">数字键 0–9 切换对应位 · 回车提交 · 退格清空</p>
    <p class="bg-storage-note" data-field="storageNote" role="status" hidden>本地存档不可用，成绩仅在本次页面中保留。</p>
  </section>
  <section class="bg-screen bg-game" data-screen="game" aria-label="二进制挑战" hidden>
    <dl class="bg-stats bg-hud">
      <div><dt>本局得分</dt><dd data-field="score">0</dd></div>
      <div><dt>已解码题数</dt><dd data-field="solved">0</dd></div>
      <div><dt>剩余时间（秒）</dt><dd data-field="time">10.0</dd></div>
    </dl>
    <progress class="bg-progress" aria-label="剩余时间" max="1" value="1"></progress>
    <div class="bg-target">
      <p>十进制目标</p>
      <strong data-field="target">0</strong>
      <div class="bg-feedback" data-field="feedback" role="status" aria-live="polite"></div>
    </div>
    <div class="bg-bits" role="group" aria-label="十个二进制位"></div>
    <div class="bg-actions">
      <div class="bg-current">当前值 <strong data-field="value">0</strong></div>
      <button type="button" class="bg-button bg-outline" data-action="clear">清空</button>
      <button type="button" class="bg-button bg-submit" data-action="submit">提交答案</button>
      <button type="button" class="bg-button bg-outline" data-action="quit">结束本局</button>
    </div>
  </section>
  <section class="bg-screen bg-over" data-screen="over" aria-label="结算" hidden>
    <h2 class="bg-title">本局结算</h2>
    <p data-field="reason" class="bg-reason"></p>
    <p class="bg-final-label">最终得分</p>
    <strong class="bg-final-score" data-field="finalScore">0</strong>
    <p class="bg-new-record" data-field="newRecord" hidden>新纪录！</p>
    <dl class="bg-stats bg-records">
      <div><dt>成功解码题数</dt><dd data-field="finalSolved">0</dd></div>
      <div><dt>平均答题时间（秒）</dt><dd data-field="average">—</dd></div>
    </dl>
    <p class="bg-storage-note" data-field="resultStorage" role="status" hidden>本地存档不可用，成绩仅在本次页面中保留。</p>
    <div class="bg-result-actions">
      <button type="button" class="bg-button bg-primary" data-action="restart">再次挑战</button>
      <button type="button" class="bg-button bg-outline" data-action="home">返回</button>
    </div>
  </section>
  <dialog class="bg-dialog bg-help" aria-label="操作手册">
    <h2>操作手册</h2>
    <h3>把十进制拆成二的幂</h3>
    <p>目标范围为 0–1023。每局从 0–7 的小数字开始，前 20 题都在 0–64 内，之后整体波动上升，并有 25% 的机会穿插 0–64 的小数字练习题。练习题不会重置整体难度进度。</p>
    <p>按数字键 0–9 切换对应的 2⁰–2⁹，圆内 0 / 1 代表熄灭 / 点亮，再按一次即可熄灭。主键盘、小键盘及点击圆位均可操作，回车提交，退格清空。</p>
    <p class="bg-example">42 = 2⁵ + 2³ + 2¹ = 32 + 8 + 2<br>按 5、3、1，再按回车提交。</p>
    <p><b>计时：</b>初始 10 秒。每次答对，将下一题奖励秒数累加到剩余时间：第 2–10 题各加 8 秒，第 11–15 题各加 7 秒，第 16–20 题各加 6 秒，第 21–25 题各加 5 秒，第 26 题起各加 4 秒。例如剩余 6 秒时答对并奖励 8 秒，就变为 14 秒。过题特效、弹窗和切换页面期间倒计时持续运行。</p>
    <p><b>得分：</b>每答对一题，获得该数字的二进制位数分。例如 42 → 101010 → 6 分；0 记 1 位，单题最高 10 分。输错可继续修改，无额外扣分。</p>
    <p><b>记录：</b>每局结束后保存历史最高分和游玩次数。平均答题时间只统计已答对的题目，从题目出现至正确提交，包含改错时间，不含过题动画和未完成题目。记录保存在当前浏览器，清除网站数据会丢失。</p>
    <div class="bg-dialog-actions"><button type="button" class="bg-button bg-primary" data-action="close-help">明白了</button></div>
  </dialog>
  <dialog class="bg-dialog bg-quit" aria-label="结束本局确认">
    <h2>要结束这局挑战吗？</h2>
    <p>已获得的分数会保留，确认期间倒计时仍在继续。</p>
    <div class="bg-dialog-actions">
      <button type="button" class="bg-button bg-outline" data-action="cancel-quit" autofocus>继续挑战</button>
      <button type="button" class="bg-button bg-primary" data-action="confirm-quit">结束本局</button>
    </div>
  </dialog>`;

function makeEffects(enabled) {
  let audio = null;
  function play(kind, bit=0) {
    // 只读主游戏音效设置，不创建独立设置或音乐轨道。
    if (!enabled() || document.hidden) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audio ??= new Audio();
      if (audio.state === 'suspended') audio.resume().catch(()=>{});
      function tone(hz, duration, type='triangle', volume=.04, delay=0) {
        const at = audio.currentTime + delay, osc = audio.createOscillator(), gain = audio.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(hz, at);
        gain.gain.setValueAtTime(.0001, at);
        gain.gain.linearRampToValueAtTime(volume, at+.008);
        gain.gain.exponentialRampToValueAtTime(.0001, at+duration);
        osc.connect(gain).connect(audio.destination);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
        osc.start(at); osc.stop(at+duration+.02);
      }
      if (kind === 'toggle') tone([261.63,293.66,329.63,349.23,392,440,493.88,523.25,587.33,659.25][bit], .12);
      if (kind === 'clear') tone(262,.08);
      if (kind === 'error') tone(100,.16,'sawtooth',.025);
      if (kind === 'correct') [523,784,1046].forEach((f,i)=>tone(f,.14,'triangle',.035,i*.055));
      if (kind === 'start') [262,392,523,784].forEach((f,i)=>tone(f,.15,'triangle',.03,i*.07));
      if (kind === 'over') [330,247,165].forEach((f,i)=>tone(f,.2,'triangle',.03,i*.09));
    } catch { /* 音效不可用不影响玩法。 */ }
  }
  return {play, dispose() { try { audio?.close().catch(()=>{}); } catch {} }};
}


/* 仅尝试游戏同源的既有 UI 素材目录，不下载或复制美术资源。
   图片加载完成才切换皮肤；任一分组不存在时沿用已有器件卡/回纹。 */
const artRoots = [
  ['assets-ui', '/assets/ui'],
  ['assets', '/assets'],
  ['ui', '/ui'],
];
const artGroupCache = new Map();
function imageAvailable(url) {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth > 0);
    image.onerror = () => resolve(false);
    image.src = url;
  });
}
function locateArtGroup(group, filenames) {
  if (!artGroupCache.has(group)) {
    artGroupCache.set(group, (async () => {
      for (const [name, root] of artRoots) {
        const prefix = `${root}/${group}/`;
        // 用首张素材判断目录是否存在，避免对不存在目录发出大量请求。
        if (!await imageAvailable(prefix + filenames[0])) continue;
        const rest = await Promise.all(filenames.slice(1).map(name => imageAvailable(prefix + name)));
        if (rest.every(Boolean)) return name;
      }
      return null;
    })());
  }
  return artGroupCache.get(group);
}


/* 铜印的十段环形回纹。折线的等半径部分使用圆弧，径向部分保持直线，
   因此缩放时仍是工坊熟悉的回纹，而非普通虚线或科幻刻度。
   所有动画由 aria-pressed 驱动；快速反复按键时自动从当前进度过渡。 */
function makeBitOrnament() {
  const center = 56, step = Math.PI * 2 / 10;
  const outline = [
    [.07, 50.0], [.93, 50.0], [.93, 42.6],
    [.29, 42.6], [.29, 47.6], [.68, 47.6],
    [.68, 44.9], [.47, 44.9],
  ];
  const paths = Array.from({length: 10}, (_, i) => {
    const angle = -Math.PI / 2 - step / 2 + i * step;
    const point = ([u, r]) => {
      const theta = angle + u * step;
      return `${(center + r * Math.cos(theta)).toFixed(3)} ${(center + r * Math.sin(theta)).toFixed(3)}`;
    };
    let d = `M ${point(outline[0])}`;
    for (let j = 1; j < outline.length; j++) {
      const prev = outline[j-1], next = outline[j];
      if (prev[1] === next[1]) {
        d += ` A ${next[1]} ${next[1]} 0 0 ${next[0] > prev[0] ? 1 : 0} ${point(next)}`;
      } else d += ` L ${point(next)}`;
    }
    return `<path class="bg-bit-knot" d="${d}" pathLength="1"/>`;
  }).join('');
  return `<svg class="bg-bit-ornament" viewBox="0 0 112 112" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <g class="bg-bit-orbits">
      <circle cx="56" cy="56" r="53.1" class="bg-bit-orbit-outer"/>
      <circle cx="56" cy="56" r="39.9" class="bg-bit-orbit-inner"/>
    </g>
    <g class="bg-bit-wreath">${paths}</g>
    <circle class="bg-bit-wave" cx="56" cy="56" r="50" />
    <circle class="bg-bit-glint" cx="56" cy="56" r="53.1" pathLength="100" transform="rotate(-90 56 56)" />
  </svg>`;
}

export function mountBinaryWorkshop({host, viewport, soundEnabled = () => false}) {
  const rt = runtime();
  const effects = makeEffects(soundEnabled);
  const nav = document.createElement('nav');
  nav.className = 'wk-play-nav';
  nav.setAttribute('aria-label','工坊玩法分类');
  // 标签底色与纹饰分层：底色在上下边纹以内向右渐隐。
  nav.innerHTML = [['circuit','电路工坊'], ['binary','二进制游戏']].map(([id,label]) => `
    <button type="button" data-tab="${id}">
      <span class="bg-tab-wash" aria-hidden="true"></span>
      <span class="bg-tab-ornament bg-tab-ornament--top" aria-hidden="true"></span>
      <span class="bg-tab-ornament bg-tab-ornament--bottom" aria-hidden="true"></span>
      <span class="bg-tab-label">${label}</span>
    </button>`).join('');
  const panel = document.createElement('section');
  panel.className = 'bg-panel';
  panel.setAttribute('aria-label','二进制游戏');
  panel.innerHTML = template;
  // 素材层不是按钮伪元素，免受全局 ui-unified 的 transform 快照覆盖。
  for (const button of panel.querySelectorAll('.bg-button, .bg-manual')) {
    const label = document.createElement('span');
    label.className = 'bg-action-label';
    label.textContent = button.textContent;
    const art = document.createElement('span');
    art.className = 'bg-action-art';
    art.setAttribute('aria-hidden', 'true');
    const plate = document.createElement('span');
    plate.className = 'bg-action-plate';
    art.append(plate);
    button.replaceChildren(art, label);
  }
  panel.hidden = true;
  host.append(nav, panel);
  const fields = Object.fromEntries([...panel.querySelectorAll('[data-field]')].map(n=>[n.dataset.field,n]));
  const screens = [...panel.querySelectorAll('[data-screen]')];
  const tabs = [...nav.querySelectorAll('[data-tab]')];
  const bits = panel.querySelector('.bg-bits');
  const progress = panel.querySelector('progress');
  const help = panel.querySelector('.bg-help'), quit = panel.querySelector('.bg-quit');
  const manual = panel.querySelector('.bg-manual');
  const bitButtons = [];
  let active = false, disposed = false, lastState, lastRound, lastPhase;
  locateArtGroup('circuit-actions', ['action-neutral.webp']).then(root => {
    if (!disposed && root) host.dataset.bgActionArt = root;
  });
  locateArtGroup('circuit-bar', ['meander-divider.webp','corner-tl.webp','corner-bl.webp']).then(root => {
    if (!disposed && root) host.dataset.bgBarArt = root;
  });

  function text(key, value) {
    const s = String(value);
    if (fields[key].textContent !== s) fields[key].textContent = s;
  }
  function closeDialogs() {
    if (help.open) help.close();
    if (quit.open) quit.close();
  }
  for (let i=0; i<10; i++) {
    const cell = document.createElement('div');
    cell.className = 'bg-bit-cell';
    cell.innerHTML = `<span class="bg-power">2<sup>${i}</sup></span>
      <div class="bg-bit-slot">
        <button type="button" class="bg-bit" aria-pressed="false"
          aria-label="数字键 ${i}，二的 ${i} 次方，${2**i}">
          ${makeBitOrnament()}
          <span class="bg-bit-disc" aria-hidden="true"><span class="bg-bit-digit">0</span></span>
        </button>
      </div>
      <span class="bg-key">${i}</span><span class="bg-weight">${2**i}</span>`;
    const bit = cell.querySelector('button');
    bit.addEventListener('click', () => action('flip', i));
    bitButtons.push(bit);
    bits.append(cell);
  }
  function action(name, ...args) {
    if (!active || disposed) return;
    const value = rt.dispatch(name, ...args);
    if (name === 'start' && value) effects.play('start');
    if (name === 'flip' && value) effects.play('toggle', args[0]);
    if (name === 'clear' && value) effects.play('clear');
    if (name === 'submit' && (value === 'correct' || value === 'error')) effects.play(value);
    return value;
  }
  function paint(s) {
    if (disposed || !active) return;
    const changed = s.state !== lastState;
    for (const screen of screens) screen.hidden = screen.dataset.screen !== s.state;
    manual.hidden = s.state === 'over';
    text('best',s.records.best); text('plays',s.records.plays);
    fields.storageNote.hidden = s.storageOK;
    fields.resultStorage.hidden = s.storageOK;
    if (changed) {
      closeDialogs();
      if (lastState === 'game' && s.state === 'over') effects.play('over');
      lastState = s.state;
      lastRound = lastPhase = undefined;
      if (s.state === 'over') panel.querySelector('[data-action="restart"]').focus({preventScroll:true});
      if (s.state === 'home') panel.querySelector('[data-action="start"]').focus({preventScroll:true});
      if (s.state === 'game') panel.focus({preventScroll:true});
    }
    const r = s.run;
    if (s.state === 'game') {
      text('score',r.score); text('solved',r.solved); text('time',(r.remainingMs/1000).toFixed(1));
      progress.value = r.fraction;
      text('target',r.target); text('value',r.value);
      for (let i=0;i<10;i++) {
        const on = Boolean(r.value & (1<<i)), b = bitButtons[i];
        if (b.getAttribute('aria-pressed') !== String(on)) {
          b.querySelector('.bg-bit-digit').textContent = on?'1':'0';
          b.setAttribute('aria-pressed',String(on));
        }
      }
      const msg = r.feedback === 'correct' ? `解码成功，得 ${r.gain} 分，加 ${r.bonus} 秒`
        : r.feedback === 'error' ? '数值不匹配，请继续调整。' : '';
      text('feedback',msg);
      fields.feedback.dataset.kind = r.feedback;
      const transitioning = r.phase === 'transition';
      for (const b of bitButtons) b.disabled = transitioning;
      for (const key of ['clear','submit']) panel.querySelector(`[data-action="${key}"]`).disabled = transitioning;
      if (r.round !== lastRound || r.phase !== lastPhase) {
        panel.dataset.phase = r.phase;
        lastRound = r.round; lastPhase = r.phase;
      }
    } else if (s.state === 'over') {
      text('reason',r.reason==='timeout'?'时间已尽。':'本局已结束。');
      text('finalScore',r.score); text('finalSolved',r.solved);
      text('average',r.average===null?'—':r.average.toFixed(2));
      fields.newRecord.hidden = !r.newRecord;
    }
  }
  panel.tabIndex = -1;
  function select(which) {
    if (disposed) return;
    active = which==='binary';
    host.dataset.binaryTab = which;
    panel.hidden = !active;
    // Camera remains mounted and measurable; hide and inert it via scoped CSS.
    viewport.inert = active;
    tabs.forEach(b => b.setAttribute('aria-current',b.dataset.tab===which?'page':'false'));
    if (!active) closeDialogs();
    if (active) { lastState = undefined; rt.refresh(); }
  }
  tabs.forEach(b=>b.addEventListener('click',()=>select(b.dataset.tab)));
  function openQuit() {
    rt.refresh();
    if (rt.snapshot().state === 'game' && !quit.open && !help.open) quit.showModal();
  }
  panel.addEventListener('click', event => {
    const b = event.target.closest('button[data-action]');
    if (!b || b.disabled || !active) return;
    switch(b.dataset.action) {
      case 'help': if (!help.open && !quit.open) help.showModal(); break;
      case 'close-help': help.close(); break;
      case 'quit': openQuit(); break;
      case 'cancel-quit': quit.close(); break;
      case 'confirm-quit': action('finish'); if (quit.open) quit.close(); break;
      case 'start': case 'restart': action('start'); break;
      case 'home': action('home'); break;
      case 'clear': action('clear'); break;
      case 'submit': action('submit'); break;
    }
  });
  function keydown(event) {
    if (!active || disposed || !panel.isConnected || rt.snapshot().state !== 'game'
        || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (document.querySelector('dialog[open]') ||
        [...document.querySelectorAll('.dialog-overlay')].some(overlay =>
          !overlay.hidden && overlay.getClientRects().length > 0 &&
          getComputedStyle(overlay).visibility !== 'hidden')) return;
    if (event.target?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code);
    const bit = digit?.[1] ?? (/^\d$/.test(event.key)?event.key:null);
    if (bit === null && !['Enter','Backspace','Delete','Escape'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (bit !== null) action('flip',Number(bit));
    else if (event.key==='Enter') action('submit');
    else if (event.key==='Escape') openQuit();
    else action('clear');
  }
  document.addEventListener('keydown',keydown,true);
  select('circuit');
  const unsubscribe = rt.subscribe(paint);
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      active = false;
      closeDialogs();
      unsubscribe();
      document.removeEventListener('keydown',keydown,true);
      effects.dispose();
      viewport.inert = false;
      delete host.dataset.binaryTab;
      delete host.dataset.bgActionArt;
      delete host.dataset.bgBarArt;
      nav.remove(); panel.remove();
      // 本局的截止时间和结算由共享状态持有，离开 SPA 工坊也不暂停。
    },
  };
}
