import {GLOSSARY_ENTRIES} from './glossary-data.js';

function indexTerms(entries) {
  const index = new Map();
  for (const entry of entries) {
    for (const word of [entry.term, ...(entry.aliases || [])]) {
      if (!word) continue;
      if (!index.has(word[0])) index.set(word[0], []);
      index.get(word[0]).push({word, entry});
    }
  }
  for (const group of index.values()) group.sort((a,b) => b.word.length - a.word.length);
  return index;
}
const defaultIndex = indexTerms(GLOSSARY_ENTRIES);

export function segmentGlossaryText(text, entries = GLOSSARY_ENTRIES) {
  const index = entries === GLOSSARY_ENTRIES ? defaultIndex : indexTerms(entries);
  const segments = [];
  let start = 0;
  for (let i = 0; i < text.length;) {
    const hit = index.get(text[i])?.find(({word}) => text.startsWith(word, i));
    if (!hit) { i++; continue; }
    if (i > start) segments.push({text:text.slice(start, i)});
    segments.push({text:hit.word, entry:hit.entry});
    i += hit.word.length;
    start = i;
  }
  if (start < text.length) segments.push({text:text.slice(start)});
  return segments;
}

let active = null;
export function closeGlossaryPopover() {
  if (!active) return;
  const {anchor, panel, cleanup} = active;
  active = null;
  cleanup();
  anchor.setAttribute('aria-expanded', 'false');
  panel.remove();
}

function openPopover(anchor, entry) {
  const toggleOff = active?.anchor === anchor;
  closeGlossaryPopover();
  if (toggleOff) return;
  const doc = anchor.ownerDocument;
  const win = doc.defaultView;
  const panel = doc.createElement('aside');
  panel.className = 'glossary-popover';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', entry.term);
  panel.dataset.glossaryKind = entry.kind;
  function add(tag, name, content) {
    const node = doc.createElement(tag);
    node.className = 'glossary-' + name;
    node.textContent = content;
    panel.append(node);
    return node;
  }
  add('strong', 'title', entry.term);
  add('span', 'badge', '剧情名词');
  add('small', 'relation', '对应专业名词');
  add('strong', 'corresponds', entry.corresponds);
  add('p', 'summary', entry.summary);
  const close = add('button', 'close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', '关闭注释');
  function dismiss() {
    closeGlossaryPopover();
    if (anchor.isConnected) anchor.focus({preventScroll:true});
  }
  close.addEventListener('click', dismiss);
  panel.addEventListener('click', event => event.stopPropagation());
  panel.addEventListener('keydown', event => event.stopPropagation());
  // Native modal dialogs are above document.body and make its other children inert.
  (anchor.closest('dialog[open]') || doc.body).append(panel);
  anchor.setAttribute('aria-expanded', 'true');

  function position() {
    if (!anchor.isConnected) return closeGlossaryPopover();
    const box = anchor.getBoundingClientRect();
    const size = panel.getBoundingClientRect();
    const gap = 10;
    const x = box.left + (box.width - size.width) / 2;
    const y = box.bottom + size.height + 2 * gap <= win.innerHeight
      ? box.bottom + gap : box.top - size.height - gap;
    const clamp = (v, max) => Math.max(gap, Math.min(v, max - gap));
    panel.style.left = clamp(x, win.innerWidth - size.width) + 'px';
    panel.style.top = clamp(y, win.innerHeight - size.height) + 'px';
  }
  function outside(event) {
    if (!panel.contains(event.target) && !anchor.contains(event.target)) closeGlossaryPopover();
  }
  function escape(event) {
    if (event.key !== 'Escape' && event.code !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    dismiss();
  }
  const listeners = [[doc,'click',outside], [win,'keydown',escape],
    [win,'resize',position], [doc,'scroll',position]];
  for (const [target,type,fn] of listeners) target.addEventListener(type, fn, true);
  active = {anchor, panel, cleanup() {
    for (const [target,type,fn] of listeners) target.removeEventListener(type, fn, true);
  }};
  position();
}

export function renderGlossaryText(element, text, {entries = GLOSSARY_ENTRIES} = {}) {
  const doc = element.ownerDocument;
  if (!doc?.createTextNode || !doc.createElement || !doc.defaultView || !element.replaceChildren) {
    element.textContent = text;
    return;
  }
  if (active && element.contains(active.anchor)) closeGlossaryPopover();
  const nodes = segmentGlossaryText(text, entries).map(part => {
    if (!part.entry) return doc.createTextNode(part.text);
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'glossary-term';
    button.dataset.glossaryKind = part.entry.kind;
    button.dataset.glossaryId = part.entry.id;
    button.textContent = part.text;
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', event => {
      event.stopPropagation();
      openPopover(button, part.entry);
    });
    button.addEventListener('keydown', event => {
      if (['Enter','Space'].includes(event.code)) event.stopPropagation();
    });
    return button;
  });
  element.replaceChildren(...nodes);
}

if (typeof window !== 'undefined') {
  window.ZSHXJGlossary = {renderGlossaryText, closeGlossaryPopover};
}
