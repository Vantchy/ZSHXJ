/**
 * ZSHXJ / PearCrown main dialogue-player.js
 * v2: real page turns for long dialogue lines, never overflow/scroll.
 *
 * Public API unchanged:
 * createDialoguePlayer({dialogues,entryId,characters,onChange,onFinish,
 *                       delay,inputDelay,now,schedule,cancel})
 * -> {start,getState,advance,previous,choose,dispose}
 *
 * The paragraph ids, speaker metadata, option destinations and quest actions
 * are untouched. One authored line may contain 2+ visual pages. Each page
 * types normally and '继续' advances it; '返回上一句' revisits prior pages.
 * No original characters are discarded or forcibly abbreviated.
 */
import "./zshxj-npc-head-align.js";

/**
 * Estimate the available character count for TWO comfortable lines.
 *
 * Source styles from PearCrown/room-visual.css:
 * .npc-dialogue-body left 29.6%, right 5.7%
 * .npc-dialogue-line font-size var(--room-dialogue-type-size), line-height 1.5
 * dialogue desktop width 68–70vw; mobile 96vw.
 *
 * Derive from the actual line element when present, otherwise reconstruct the
 * current viewport geometry. We use only two rendered lines to leave ample
 * breathing room when choices/buttons are also present.
 */
function pageBudget() {
  if (typeof document === "undefined" || typeof window === "undefined") return 58;
  const line = document.querySelector("#app.page--room .room-dialogue .npc-dialogue-line");
  const css = line ? getComputedStyle(line) : null;
  const vw = window.innerWidth || 1280;
  const fontsize = css ? parseFloat(css.fontSize) : vw <= 760 ? Math.max(11, Math.min(15, vw * .029)) :
    vw <= 1180 ? Math.max(12, Math.min(15, vw * .0128)) :
      Math.max(15, Math.min(19, vw * .013));
  const lineW = line?.clientWidth || (
    vw <= 760 ? vw*.96*.65 : vw<=950 ? (vw-275)*.65 : vw<=1180 ? vw*.70*.65 : vw*.68*.65
  );
  // CSS letter spacing is .045em; allow for CJK glyph advance and rounding.
  const cols = Math.max(12, Math.floor((lineW-4) / ((fontsize || 16)*1.09)));
  return Math.max(24, Math.min(82, cols*2-2));
}

function glyphCost(char) {
  if (/^[\x00-\x7F]$/.test(char)) return /[MW@#%]/.test(char) ? .85 : .55;
  if (/^\s$/.test(char)) return .45;
  return 1;
}

function cutPoint(chars, start, cap) {
  let total = 0, bound = start;
  while (bound < chars.length) {
    const amount = glyphCost(chars[bound]);
    if (total + amount > cap && bound > start) break;
    total += amount;
    bound++;
  }
  if (bound >= chars.length) return chars.length;

  // Prefer ending pages at complete Chinese sentences near the available end.
  // Never cut too early merely because a comma happened near the beginning.
  const windowStart = start + Math.max(1, Math.floor((bound-start)*.64));
  for (const punctuation of [/[。！？!?；;]/, /[，,：:]/, /\s/]) {
    for (let j=bound-1; j>=windowStart; j--) {
      if (punctuation.test(chars[j])) return j+1;
    }
  }
  return Math.max(start+1,bound);
}

function splitLine(text, budget) {
  if (typeof text !== "string") return [];
  const chars=Array.from(text);
  if (!chars.length) return [""];
  const pages=[];
  let at=0;
  while (at<chars.length) {
    // An authored paragraph break is a natural page break.
    const end=cutPoint(chars,at,budget);
    const hardNewline=chars.findIndex((char,index)=>index>=at && index<end && char==="\n");
    const limit=hardNewline>=at ? hardNewline+1 : end;
    const chunk=chars.slice(at,limit).join("").trim();
    if (chunk) pages.push(chunk);
    at=limit;
  }
  return pages.length ? pages : [text];
}

export function createDialoguePlayer({
  dialogues, entryId, characters = {},
  onChange = () => {}, onFinish = () => {},
  delay = 30, inputDelay = 160,
  now = () => Date.now(),
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (id) => clearTimeout(id),
}) {
  const nodes = new Map();
  if (!Array.isArray(dialogues) || !dialogues.length)
    throw new Error("没有可播放的对白。");

  for (const paragraph of dialogues) {
    if (!paragraph?.id || nodes.has(paragraph.id) ||
        !Array.isArray(paragraph.lines) || !paragraph.lines.length)
      throw new Error("对白编号重复，或段落没有台词。");

    for (const line of paragraph.lines) {
      const speaker = line?.speaker;
      if (!speaker || Boolean(speaker.characterId) === Boolean(speaker.name) ||
          typeof line.text !== "string" || !line.text.trim())
        throw new Error("对白缺少有效的说话人或台词。");
      if (speaker.characterId && !characters[speaker.characterId])
        throw new Error(`角色未登记：${speaker.characterId}`);
      if (line.media) throw new Error("这一版对白播放器尚未接入剧情媒体。");
    }
    if (paragraph.options !== undefined &&
        (!Array.isArray(paragraph.options) || !paragraph.options.length))
      throw new Error("对白选项必须是非空数组。");
    nodes.set(paragraph.id, paragraph);
  }

  for (const paragraph of nodes.values()) {
    for (const option of paragraph.options || []) {
      if (!option.text || option.target?.type !== "dialogue" ||
          !nodes.has(option.target.id))
        throw new Error("这一版仅支持跳转到存在的对白段落；任务入口继续使用原有任务面板。");
    }
  }
  if (!nodes.has(entryId)) throw new Error(`对白入口不存在：${entryId}`);

  let current = nodes.get(entryId);
  let index = 0;
  let pageIndex = 0;
  let pages = [];
  let letters = [];
  let cursor = 0;
  let phase = "typing";
  let timer = null;
  let disposed = false;
  let finished = false;
  let lastInput = -Infinity;
  let lastBackInput = -Infinity;
  let generation = 0;
  const history = [];
  let historyIndex = -1;
  const pageLayouts = new Map();

  function pagesFor(paragraph, lineIndex) {
    const key = `${paragraph.id}::${lineIndex}`;
    if (pageLayouts.has(key)) return pageLayouts.get(key);
    const result=splitLine(paragraph.lines[lineIndex].text,pageBudget());
    pageLayouts.set(key,result);
    return result;
  }

  function snapshot() {
    const line = current.lines[index];
    const record = characters[line.speaker.characterId] || {};
    return {
      paragraphId: current.id, lineIndex: index, phase,
      canGoBack: historyIndex > 0,
      canGoForward: historyIndex < history.length - 1,
      text: letters.slice(0, cursor).join(""),
      // Keep the original snapshot API: fullText describes THIS visible page.
      fullText: pages[pageIndex] || "",
      speaker: {
        id: line.speaker.characterId || "",
        name: line.speaker.name || record.name,
        expression: line.expression || "serious",
        portrait: record.dialoguePortrait || "",
      },
      options: phase === "choices" ? current.options.map(option => ({
        text: option.text, target: {...option.target},
      })) : [],
      // Optional display metadata; older UI safely ignores these fields.
      pageIndex, pageCount: pages.length,
    };
  }

  function emit() {
    if (!disposed) onChange(snapshot());
  }
  function clearTimer() {
    if (timer !== null) cancel(timer);
    timer = null;
  }
  function complete() {
    clearTimer();
    cursor = letters.length;
    // Any hidden continuation page MUST be read before dialogue choices/exit.
    phase = historyIndex < history.length - 1 ||
      pageIndex < pages.length - 1 ||
      index < current.lines.length - 1 ? "line" :
      current.options?.length ? "choices" : "end";
    emit();
  }
  function startPage({remember = true, full = false} = {}) {
    clearTimer();
    const epoch = ++generation;
    if (remember) {
      history.splice(historyIndex + 1);
      history.push({
        paragraphId:current.id,
        lineIndex:index,
        pageIndex,
      });
      historyIndex=history.length - 1;
    }
    letters = Array.from(pages[pageIndex] || "");
    cursor = 0;
    phase = "typing";
    if (full) {complete();return;}
    emit();
    if (disposed) return;
    if (delay <= 0) {complete();return;}
    const tick=()=>{
      if (disposed || generation !== epoch || phase !== "typing")return;
      cursor += 1;
      if (cursor >= letters.length) complete();
      else {
        emit();
        if (!disposed) timer=schedule(tick,delay);
      }
    };
    timer=schedule(tick,delay);
  }
  function startLine({remember = true, full = false} = {}) {
    pages = pagesFor(current,index);
    pageIndex=0;
    startPage({remember,full});
  }
  function allowInput() {
    if (disposed || finished || now() - lastInput < inputDelay) return false;
    lastInput=now();
    return true;
  }
  function dispose() {
    disposed=true;
    generation+=1;
    clearTimer();
  }
  function restoreHistory() {
    const entry=history[historyIndex];
    current=nodes.get(entry.paragraphId);
    index=entry.lineIndex;
    pages=pagesFor(current,index);
    pageIndex=Math.max(0,Math.min(pages.length-1,entry.pageIndex));
    startPage({remember:false,full:true});
  }

  return {
    start() {
      if (!disposed) startLine();
    },
    getState:snapshot,
    advance() {
      if (phase === "choices" || !allowInput()) return false;
      if (phase === "typing") {
        complete();
      } else if (historyIndex < history.length - 1) {
        historyIndex+=1;
        restoreHistory();
      } else if (phase === "line") {
        if (pageIndex < pages.length - 1) {
          pageIndex+=1;
          startPage();
        } else {
          index+=1;
          startLine();
        }
      } else if (phase === "end") {
        finished=true;
        dispose();
        onFinish();
      }
      return true;
    },
    previous() {
      // Same independent "previous" cooldown as PearCrown.
      if (disposed || finished || historyIndex <= 0 ||
          now() - lastBackInput < 80) return false;
      lastBackInput=now();
      historyIndex-=1;
      restoreHistory();
      return true;
    },
    choose(optionIndex) {
      if (phase !== "choices" || !Number.isInteger(optionIndex) ||
          !current.options[optionIndex] || !allowInput()) return false;
      current=nodes.get(current.options[optionIndex].target.id);
      index=0;
      startLine();
      return true;
    },
    dispose,
  };
}
