/* 工坊二进制模块的独立前端接入入口。
 * 仅识别现有工坊 DOM；不改动 app.js、关卡地图或后端。
 * 与上一版 mountWorkshop 内显式调用的接入方式兼容。
 */
import { mountBinaryWorkshop } from './binary-game.js?v=transparent-20261215';

const host = document.getElementById('app');
const SOUND_KEY = 'zshxj.visual.c038.ambience';
function soundEnabled() {
  try {
    const value = localStorage.getItem(SOUND_KEY);
    return value === null || value === 'on';
  } catch {
    // 设置不可读取时不擅自播放音效。
    return false;
  }
}
if (host) {
  let owned = null;
  function syncWorkshop() {
    const viewport = host.classList.contains('page--workshop-page')
      ? host.querySelector(':scope > .wk-viewport') : null;
    if (owned && (owned.viewport !== viewport || !host.querySelector(':scope > .bg-panel'))) {
      owned.component.dispose();
      owned = null;
    }
    if (!viewport || owned) return;
    // 兼容上一版已通过 mountWorkshop 显式安装的情况，防止双重挂载。
    if (host.querySelector(':scope > .wk-play-nav') ||
        host.querySelector(':scope > .bg-panel')) return;
    owned = {viewport, component: mountBinaryWorkshop({host, viewport, soundEnabled})};
  }
  const observer = new MutationObserver(syncWorkshop);
  observer.observe(host, {childList: true, attributes: true, attributeFilter: ['class']});
  syncWorkshop();
}
