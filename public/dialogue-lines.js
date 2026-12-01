export const MAX_DIALOGUE_CHARACTERS = 45;
export function splitDialogueText(text) {
  const chars = Array.from(text), result = [];
  for (let start = 0; start < chars.length;) {
    let end = Math.min(chars.length, start + MAX_DIALOGUE_CHARACTERS);
    if (end < chars.length) {
      for (const punctuation of [/[。！？.!?]/u, /[，,；;]/u]) {
        let found = -1;
        for (let i = start; i < end; i++) if (punctuation.test(chars[i])) found = i + 1;
        if (found > start) { end = found; break; }
      }
      while (end < chars.length && end - start < MAX_DIALOGUE_CHARACTERS && /[”’」』）"']/u.test(chars[end])) end++;
      if (end - start === MAX_DIALOGUE_CHARACTERS && /[”’」』）"']/u.test(chars[end] || '') && end > start + 1) end--;
    }
    result.push(chars.slice(start, end).join('')); start = end;
  }
  return result.length ? result : [''];
}
export function splitDialogueLines(lines) {
  return lines.flatMap(line => splitDialogueText(line.text).map(text => ({...line, speaker:{...line.speaker}, text})));
}
export function countReachableDialogueLines(dialogues, entryId) {
  const nodes = new Map(dialogues.map(p => [p.id,p])), seen = new Set();
  function visit(id) {
    const p=nodes.get(id); if (!p || seen.has(id)) return 0; seen.add(id);
    return splitDialogueLines(p.lines).length + (p.options || []).reduce((n,o) => n + (o.target?.type==='dialogue' ? visit(o.target.id) : 0),0);
  }
  return visit(entryId);
}
