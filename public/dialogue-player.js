import {isGoldLine} from './dialogue-gold.js?v=gold-20261210-2';
import {splitDialogueLines} from './dialogue-lines.js?v=dialogue-20261129';
/**
 * Linear dialogue/paragraph player. No DOM, navigation, quests or save writes.
 * Paragraphs use story_model.py's id/lines/options contract; this first renderer
 * handles dialogue targets only and fails clearly for unsupported media/actions.
 */
export function createDialoguePlayer({
  dialogues, entryId, characters = {}, onChange = () => {}, onFinish = () => {},
  seamless = false, onBoundary = null,
  delay = 30, inputDelay = 160, now = () => Date.now(),
  schedule = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id),
}) {
  dialogues = dialogues.map(p => ({...p, lines:splitDialogueLines(p.lines)}));
  const nodes = new Map();
  if (!Array.isArray(dialogues) || !dialogues.length) throw new Error('没有可播放的对白。');
  for (const paragraph of dialogues) {
    if (!paragraph?.id || nodes.has(paragraph.id) || !Array.isArray(paragraph.lines) || !paragraph.lines.length) {
      throw new Error('对白编号重复，或段落没有台词。');
    }
    for (const line of paragraph.lines) {
      const speaker = line?.speaker;
      if (!speaker || Boolean(speaker.characterId) === Boolean(speaker.name) ||
          typeof line.text !== 'string' || !line.text.trim()) throw new Error('对白缺少有效的说话人或台词。');
      if (speaker.characterId && !characters[speaker.characterId]) throw new Error(`角色未登记：${speaker.characterId}`);
      if (line.media !== undefined && (typeof line.media !== 'object' || line.media === null)) {
        throw new Error('对白媒体格式无效。');
      }
    }
    if (paragraph.options !== undefined && (!Array.isArray(paragraph.options) || !paragraph.options.length)) {
      throw new Error('对白选项必须是非空数组。');
    }
    nodes.set(paragraph.id, paragraph);
  }
  for (const paragraph of nodes.values()) {
    for (const option of paragraph.options || []) {
      if (!option.text || option.target?.type !== 'dialogue' || !nodes.has(option.target.id)) {
        throw new Error('这一版仅支持跳转到存在的对白段落；任务入口继续使用原有任务面板。');
      }
    }
  }
  if (!nodes.has(entryId)) throw new Error(`对白入口不存在：${entryId}`);

  let auto = false, speed = 1, paused = false;
  let current = nodes.get(entryId);
  let index = 0;
  let letters = [];
  let cursor = 0;
  let goldProgress = 0;
  let phase = 'typing';
  let timer = null;
  let disposed = false;
  let finished = false;
  let lastInput = -Infinity;
  let lastBackInput = -Infinity;
  let generation = 0;
  const history = [];
  let historyIndex = -1;

  function linearTarget() {
    if(!seamless || current.options?.length!==1) return null;
    const target=nodes.get(current.options[0].target.id);
    // Authored loops still require a deliberate choice; never auto-loop.
    return history.some(e=>e.paragraphId===target.id) ? null : target;
  }
  function snapshot() {
    const line = current.lines[index];
    const record = characters[line.speaker.characterId] || {};
    return {
      paragraphId: current.id, lineIndex: index, phase, auto, speed, paused, cursor, goldProgress,
      terminal: index===current.lines.length-1 && !current.options?.length,
      historyIndex, history:history.map(e => ({...e})),
      canGoBack: historyIndex > 0,
      canGoForward: historyIndex < history.length - 1,
      text: letters.slice(0, cursor).join(''), fullText: line.text,
      media: line.media || null,
      speaker: {
        id: line.speaker.characterId || '', name: line.speaker.name || record.name,
        expression: line.expression || 'serious', portrait: record.dialoguePortrait || '',
      },
      options: phase === 'choices' ? current.options.map((option) => ({
        text: option.text, target: { ...option.target },
      })) : [],
    };
  }
  function emit() { if (!disposed) onChange(snapshot()); }
  function clearTimer() { generation++; if (timer !== null) cancel(timer); timer = null; }
  function plan() {
    clearTimer();
    if (disposed || paused) return;
    if (auto && (phase === 'choices' || (phase === 'end' && !onBoundary))) { auto=false; emit(); return; }
    const epoch=generation;
    const goldLastAt=now();
    if (phase==='typing') timer=schedule(() => {
      if(disposed || paused || generation!==epoch) return;
      if (isGoldLine(current.lines[index].text)) {
        goldProgress = Math.min(1, goldProgress + (now()-goldLastAt)/Math.max(1,letters.length*delay)*(auto?speed:1));
        cursor = Math.floor(goldProgress*letters.length);
      } else cursor++;
      if((isGoldLine(current.lines[index].text) ? goldProgress>=1 : cursor>=letters.length)) complete();
      else {emit();plan();}
    }, isGoldLine(current.lines[index].text) ? 16 : delay/(auto?speed:1));
    else if(auto && (phase==='line' || (phase==='end' && onBoundary))) timer=schedule(() => {
      if(disposed || paused || generation!==epoch) return;
      if(historyIndex < history.length-1) {auto=false;emit();return;}
      if(phase==='end') {onBoundary();return;}
      if(index===current.lines.length-1 && linearTarget()) {current=linearTarget();index=0;}
      else index++;
      startLine();
    }, Math.max(1000,Math.min(6000,700+letters.length*70))/speed);
  }
  function complete() {
    clearTimer();
    cursor = letters.length;
    goldProgress = 1;
    // While reviewing, Continue retraces the selected path instead of asking
    // the same choice again or executing any task/navigation side effect.
    phase = historyIndex < history.length - 1 || index < current.lines.length - 1 || linearTarget() ? 'line'
      : current.options?.length ? 'choices' : 'end';
    if (phase==='choices' || (phase==='end' && !onBoundary)) auto=false;
    emit(); plan();
  }
  function startLine({remember = true, full = false} = {}) {
    clearTimer();
    generation++;
    if (remember) {
      history.splice(historyIndex + 1);
      history.push({paragraphId: current.id, lineIndex: index});
      historyIndex = history.length - 1;
    }
    letters = Array.from(current.lines[index].text);
    cursor = 0;
    goldProgress = 0;
    phase = 'typing';
    if (full) { complete(); return; }
    emit();
    if (disposed) return;
    if (delay <= 0) { complete(); return; }
    plan();
  }
  function allowInput() {
    if (paused || disposed || finished || now() - lastInput < inputDelay) return false;
    lastInput = now();
    return true;
  }
  function dispose() { disposed = true; generation += 1; clearTimer(); }
  function restoreHistory() {
    const entry = history[historyIndex];
    current = nodes.get(entry.paragraphId);
    index = entry.lineIndex;
    startLine({remember: false, full: true});
  }
  return {
    start() { if (!disposed) startLine(); },
    getState: snapshot,
    setAuto(enabled) { auto=Boolean(enabled)&&!paused&&historyIndex===history.length-1; plan();emit(); },
    setSpeed(value) { if(![1,1.5,2,3].includes(Number(value))) return false;speed=Number(value);plan();emit();return true; },
    pause() {auto=false;paused=true;clearTimer();emit();},
    resume() {paused=false;plan();emit();},
    resumeLatest() {
      if (disposed || paused || historyIndex >= history.length - 1) return false;
      historyIndex = history.length - 1;
      restoreHistory();
      return true;
    },
    skipToEnd() {
      if(disposed || paused || historyIndex<history.length-1) return false;
      let node=current; const visited=new Set(), path=[];
      while(true) {
        if(visited.has(node.id)) return false;visited.add(node.id);path.push(node);
        if(!node.options?.length) break;
        if(node.options.length!==1 || node.options[0].target.type!=='dialogue') return false;
        node=nodes.get(node.options[0].target.id);
      }
      auto=false;clearTimer();
      for(const paragraph of path) {
        const first=paragraph===current ? index+1 : 0;
        for(let i=first;i<paragraph.lines.length;i++) history.push({paragraphId:paragraph.id,lineIndex:i});
      }
      current=node;index=node.lines.length-1;
      if(!history.length || history.at(-1).paragraphId!==current.id || history.at(-1).lineIndex!==index)
        history.push({paragraphId:current.id,lineIndex:index});
      historyIndex=history.length-1;startLine({remember:false,full:true});return true;
    },
    advance() {
      if (phase === 'choices' || !allowInput()) return false;
      if (phase === 'typing') complete();
      else if (historyIndex < history.length - 1) { historyIndex += 1; restoreHistory(); }
      else if (phase === 'line') {
        if(index===current.lines.length-1 && linearTarget()) {current=linearTarget();index=0;}
        else index += 1;
        startLine();
      }
      else if (phase === 'end') { finished = true; dispose(); onFinish(); }
      return true;
    },
    seekHistory(targetIndex, entries = history) {
      // Only the caller's already-displayed recall path is supplied here.
      // Preserve its forward path; revisiting dialogue never chooses a branch.
      if(disposed || finished || !Number.isInteger(targetIndex) || targetIndex<0 || targetIndex>=entries.length) return false;
      if(entries.some(e=>!nodes.has(e.paragraphId)||!Number.isInteger(e.lineIndex)||e.lineIndex<0||e.lineIndex>=nodes.get(e.paragraphId).lines.length)) return false;
      const path=entries.map(e=>({paragraphId:e.paragraphId,lineIndex:e.lineIndex}));
      auto=false;paused=false;clearTimer();
      history.splice(0,history.length,...path);historyIndex=targetIndex;
      restoreHistory();return true;
    },
    previous() {
      // Back is independent of the forward/choice input cooldown. Otherwise
      // a quick arrow click immediately after Continue silently does nothing.
      if (paused || disposed || finished || historyIndex <= 0 || now() - lastBackInput < 80) return false;
      auto=false;clearTimer();
      lastBackInput = now();
      historyIndex -= 1;
      restoreHistory();
      return true;
    },
    choose(optionIndex) {
      if (phase !== 'choices' || !Number.isInteger(optionIndex) ||
          !current.options[optionIndex] || !allowInput()) return false;
      current = nodes.get(current.options[optionIndex].target.id);
      index = 0;
      startLine();
      return true;
    },
    dispose,
  };
}
