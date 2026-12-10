import {api, getAuthSnapshot, isAuthSnapshotCurrent} from './api.js';

function node (tag, parent, text) {
  const element = parent.ownerDocument.createElement(tag);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}
function button (parent, text, action) {
  const element = node('button', parent, text);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}

export function renderBagContents(host, inventory, chapters) {
  host.replaceChildren();
  const groups = Object.entries(inventory || {});
  const filters = node('nav', host);
  filters.setAttribute('aria-label', '按章节筛选物品');
  const grid = node('div', host);
  grid.className = 'game-bag-grid';
  const detail = node('p', host, '选择物品查看说明。');
  detail.className = 'game-bag-detail';
  detail.setAttribute('aria-live', 'polite');
  const choices = [['全部', groups.flatMap(([, items]) => items)],
    ...groups.map(([id, items]) => [chapters.find(chapter => chapter.id === id)?.title || id, items])];
  const controls = choices.map(([label], index) => button(filters, label, () => render(index)));
  function render(index) {
    const items = choices[index][1];
    controls.forEach((control, i) => control.setAttribute('aria-pressed', String(i === index)));
    grid.replaceChildren();
    detail.textContent = items.length ? '选择物品查看说明。' : '行囊暂无物品。';
    for (const item of items) {
      const slot = button(grid, undefined, () => {
        for (const other of grid.querySelectorAll('[aria-pressed]')) other.setAttribute('aria-pressed', 'false');
        slot.setAttribute('aria-pressed', 'true');
        detail.textContent = `${item.name} · ${item.note || '暂无说明'}`;
      });
      slot.className = 'game-bag-slot';
      slot.setAttribute('aria-pressed', 'false');
      const artwork = node('span', slot);
      artwork.className = 'game-bag-artwork';
      if (item.image) {
        const icon = node('img', artwork);
        icon.className = 'bag-item-image';
        icon.src = item.image;
        icon.alt = '';
      }
      node('span', slot, item.name).className = 'game-bag-item-name';
    }
    for (let i = items.length; i < 12; i++) {
      node('span', grid, '空位').className = 'game-bag-empty';
    }
  }
  render(0);
}

export async function showBag(host, returnTo, chapters, onProfile) {
  const session = getAuthSnapshot();
  const active = () => host.isConnected && isAuthSnapshotCurrent(session);
  host.parentElement.classList.replace('page--placeholder', 'page--bag');
  host.className = 'game-bag';
  const header = node('header', host);
  header.className = 'game-bag-header';
  const close = () => { if (active()) returnTo(); };
  const closeButton = button(header, '关闭行囊', close);
  closeButton.className = 'game-bag-close';
  const closeIcon = node('img', closeButton);
  closeIcon.src = '/assets/quests/close-icon.webp';
  closeIcon.alt = '';
  host.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  });
  const wallet = node('strong', header);
  wallet.className = 'game-bag-wallet';
  const coin = node('img', wallet);
  coin.src = '/assets/room/bronze-coin.webp';
  coin.alt = '';
  const balance = node('span', wallet);
  const status = node('p', host, '正在读取行囊…');
  status.setAttribute('role', 'status');
  const contents = node('div', host);
  try {
    const profile = await api('GET', '/api/game/profile', undefined, {authToken:session.token});
    if (!active()) return;
    onProfile(profile);
    balance.textContent = `铜钱 ${profile.balance}`;
    status.hidden = true;
    renderBagContents(contents, profile.inventory, chapters);
  } catch (error) {
    if (active()) status.textContent = error.message || '无法读取行囊';
  }
}
