/* 双人对话立绘（参考图样式）
 * 画面里始终左右两个人：左边 NPC，右边主角。谁说话谁亮，另一个压暗。
 * 多个 NPC 时，只显示正在说话的那个，其余不出现。
 * 主角独白（说话人是主角且没有 NPC 在场）不走这里，保持原来的单人居中。
 */
import {protagonistId, npcArtForLocation} from './npc-art.js';

// 换人时旧立绘先独自淡出这么久，新人再淡入，两段略错开。
const SWAP_HOLD = 150;

export function createDuoStage(stage, {locationId, characters = {}, protagonist = ''} = {}) {
  const layer = document.createElement('div');
  // 先当作旁白态：首句是旁白时立绘根本不该出现，等第一次明确的说话人再解除。
  layer.className = 'duo-stage duo-stage--muted';
  layer.setAttribute('aria-hidden', 'true');
  stage.append(layer);

  function slot(side) {
    const wrap = document.createElement('div');
    wrap.className = 'duo-slot duo-slot--' + side;
    const img = document.createElement('img');
    img.className = 'duo-image';
    img.alt = '';
    img.decoding = 'async';
    wrap.append(img);
    layer.append(wrap);
    return {wrap, img, src: '', token: 0};
  }
  const left = slot('left');
  const right = slot('right');

  const playerId = protagonistId({name: protagonist}) || protagonistId({id: protagonist}) || '';
  let npcFallback = '';
  let lastSpeaker = '';

  function setSrc(part, src) {
    if (!src || part.src === src) return;
    const swapping = Boolean(part.src);
    // 同一侧换人时留一张旧图做淡出，避免整幅「啪」地换掉。
    if (swapping && part.wrap.classList.contains('is-ready')) fadeOut(part);
    part.src = src;
    const token = ++part.token;
    part.wrap.classList.remove('is-ready');
    // 换人时让旧人先淡出小半拍，新人再起身，避免两张全身像长时间叠在一起。
    const gate = { open: false };
    const reveal = () => {
      if (part.token !== token || !gate.open) return;
      part.wrap.classList.add('is-ready');
    };
    part.img.onload = reveal;
    part.img.onerror = () => {
      if (part.token !== token) return;
      part.wrap.classList.remove('is-ready');
      part.src = '';
    };
    part.img.src = src;
    // 命中缓存时浏览器不会等一帧，这里手动让「透明 + 下沉」先画出来，淡入才有过程。
    setTimeout(() => {
      gate.open = true;
      requestAnimationFrame(() => requestAnimationFrame(reveal));
    }, swapping ? SWAP_HOLD : 0);
  }

  function fadeOut(part) {
    const ghost = document.createElement('img');
    ghost.className = 'duo-image duo-image--ghost';
    ghost.alt = '';
    ghost.decoding = 'async';
    ghost.src = part.src;
    part.wrap.append(ghost);
    // 先让旧图按「满不透明」画上一帧，再开始淡出，否则首帧就被抹掉，等于硬切。
    ghost.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => ghost.classList.add('is-out')));
    const drop = () => ghost.remove();
    ghost.addEventListener('transitionend', drop, { once: true });
    setTimeout(drop, 1400);
  }

  // 主角立绘始终按当前章主角取，不随说话人变化
  setSrc(right, playerId ? `/assets/room/actors/figure-${playerId}.webp` : '');

  const isNarrator = (speaker) =>
    Boolean(speaker) && speaker.name === '旁白' && !speaker.characterId && !speaker.id;

  return {
    /* 说话人切换时调用 */
    show(speaker) {
      if (!speaker) { layer.dataset.speaker = ''; return; }
      if (isNarrator(speaker)) {
        layer.dataset.speaker = '';
        layer.classList.add('duo-stage--muted');
        return;
      }
      layer.classList.remove('duo-stage--muted');
      const pid = protagonistId({id: speaker.characterId || speaker.id, name: speaker.name});
      if (pid) {
        // 主角说话：左边留上一个 NPC（听众），右边亮
        if (!left.src && npcFallback) setSrc(left, npcFallback);
        layer.dataset.speaker = 'right';
        lastSpeaker = 'right';
        return;
      }
      // NPC 说话：左边的位子换人，右边主角变听众
      const art = npcArtForLocation(locationId, {id: speaker.characterId || speaker.id, name: speaker.name}, characters);
      if (art?.full) setSrc(left, art.full);
      layer.dataset.speaker = 'left';
      lastSpeaker = 'left';
    },
    /* 主角先开口、还没轮到 NPC 时，左边先放当前交谈的这个 NPC */
    setNpcFallback(src) {
      npcFallback = src || '';
      if (!left.src && npcFallback) setSrc(left, npcFallback);
    },
    get speaker() { return lastSpeaker; },
    clear() {
      lastSpeaker = '';
      layer.dataset.speaker = '';
      layer.classList.add('duo-stage--muted');
    },
    dispose() {
      layer.remove();
    }
  };
}