import './zshxj-local-map-tooltip.js?v=4';

/*
 * ZSHXJ presentation-only override:
 * - Large map: no hover introduction. Local map: keep original introduction.
 * - Local tooltip stays anchored ABOVE its location marker.
 * This module is already imported by app.js, so there is no need to replace
 * the user's index.html / app.js, previous cursor or transition changes.
 */
if (typeof document !== 'undefined' &&
    !document.querySelector('link[data-zshxj-map-npc-cleanup]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./zshxj-map-npc-cleanup.css?v=3', import.meta.url).href;
  link.dataset.zshxjMapNpcCleanup = '1';
  document.head.appendChild(link);
}

import {questBookPlainTitle} from './quest-book-display.js';
import {questPrerequisitesSatisfied} from './task-model.js';

const sceneDescriptions = {
  'mengjin-jade-courtyard': '向玉匠垂学编码，用六位玉纹记下九村五贡物',
  'mengjin-diviner-residence': '夜访老贞，亲手摆出双玉璜的四种排列',
  'taosi-old-academy': '翻阅遗玉，用定向玉网推演算稿前三页',
  'mao-courtyard-day': '修补雨湿的借粮册，搭一个能记住状态的电路',
  'mao-ferry-dusk': '听渡伯击木，在一瞬间记下放粮的数量',
};
export function mapStagePreview(chapter, state, locationId) {
  const room = chapter?.locations?.find(location => location.id === locationId);
  if (!room) return null;
  const quests = [chapter.quests?.main, ...(chapter.quests?.side || [])].filter(Boolean);
  const atRoom = quests.filter(quest => quest.locationId === locationId);
  const next = atRoom.find(quest =>
    (quest.type === 'main' ? state?.tasks?.main : state?.tasks?.side?.[quest.id])?.status !== 'submitted' &&
      questPrerequisitesSatisfied(chapter, state, quest)) || atRoom[0];
  const locked = Boolean(room.entryPrerequisites?.length && !questPrerequisitesSatisfied(
    chapter, state, {id: 'map-preview', prerequisites: room.entryPrerequisites},
  ));
  const prerequisite = locked && room.entryPrerequisites.map(id => quests.find(quest => quest.id === id))
    .find(quest => quest && !questPrerequisitesSatisfied(chapter, state, {id: 'map-preview', prerequisites: [quest.id]}));
  const sentences = (next?.description || '').split(/[。；\n]+/).map(text => text.trim());
  const caption = sceneDescriptions[locationId] || sentences.find(text => text.length >= 10) ||
    sentences.find(Boolean) || (next && questBookPlainTitle(next)) || '';
  const title = room.roomTitle || room.name;
  const description = prerequisite ? `完成「${questBookPlainTitle(prerequisite)}」后开放`
    : caption === title ? '' : caption;
  return {title, description: description.length > 36 ? description.slice(0, 35) + '…' : description, locked};
}
