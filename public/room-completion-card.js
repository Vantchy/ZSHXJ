import {isOptional} from './zshxj-mainline-hud.js?v=1';
import {questDisplayCategory} from './story-task-presentation.js';

export function mainlineFinished(chapter, state, finished) {
  const main = chapter.quests?.main;
  const story = [main, ...(chapter.quests?.side || [])].filter(quest =>
    questDisplayCategory(quest, chapter) === 'story' && !isOptional({quest}));
  return story.some(q => q.id === finished.id) && story.every(q =>
    (q === main ? state.tasks?.main : state.tasks?.side?.[q.id])?.status === 'submitted');
}

function element(parent, tag, text, className) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}

export function showCompletionCard(host, {title, chapterDone, onNext, onWorld, onClose}) {
  const card = element(host, 'dialog', '', 'room-completion-card');
  const heading = chapterDone ? '本章主线告成' : '任务告成';
  card.setAttribute('aria-label', heading);
  element(card, 'h2', heading, 'room-completion-heading');
  element(card, 'p', title, 'room-completion-title');
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    card.close?.();
    card.remove();
    onClose?.();
  }
  function action(label, fn, kind) {
    const button = element(card, 'button', label, 'room-completion-' + kind);
    button.type = 'button';
    button.addEventListener('click', () => {
      if (closed) return;
      close();
      return fn?.();
    });
    return button;
  }
  if (onNext) action('前往下一节', onNext, 'next');
  action('返回大地图', onWorld, 'world');
  action('留在本页', null, 'stay');
  action('×', null, 'close').setAttribute('aria-label','关闭');
  card.addEventListener('cancel', event => { event.preventDefault(); close(); });
  card.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); close(); }
  });
  card.showModal?.();
  return close;
}

export function createDialogueHint(host, navigate) {
  const bar = element(host, 'div', '', 'room-dialogue-hint');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', '下一步对话提示');
  bar.hidden = true;
  const text = element(bar, 'span', '', 'room-dialogue-hint-text');
  const button = element(bar, 'button', '继续对话', 'room-dialogue-hint-action');
  button.type = 'button';
  let target;
  button.addEventListener('click', () => {
    if (!bar.hidden && target) return navigate(target.questId);
  });
  return {
    update(next, blocked) {
      if (target === next && bar.hidden === (blocked || !next)) return;
      target = next;
      bar.hidden = blocked || !next;
      if (next) text.textContent = '下一步：继续与' + next.name + '对话';
    },
    dispose() { target = null; bar.remove?.(); },
  };
}
