import {api, getAuthSnapshot, isAuthSnapshotCurrent} from './api.js';
import {syncVisibleWallets} from './wallet-feedback.js';

function node (tag, parent, text) {
  const element = (parent.ownerDocument || document).createElement(tag);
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

const bagInspectCleanups = new WeakMap();

export function chapterTitleFor(chapterId, chapters) {
  if (!chapterId) return '藏品';
  const found = (chapters || []).find(chapter => chapter.id === chapterId);
  return found?.title || chapterId;
}

export function renderBagContents(host, inventory, chapters) {
  const prevCleanup = bagInspectCleanups.get(host);
  if (prevCleanup) {
    prevCleanup();
    bagInspectCleanups.delete(host);
  }
  host.replaceChildren();
  const doc = host.ownerDocument || document;
  const groups = Object.entries(inventory || {});
  const allItems = groups.flatMap(([chapterId, items]) =>
    (items || []).map(item => ({...item, chapterId: item.chapterId || chapterId})));

  const toolbar = node('div', host);
  toolbar.className = 'game-bag-toolbar';
  const filters = node('nav', toolbar);
  filters.setAttribute('aria-label', '按章节筛选物品');
  const summary = node('span', toolbar, `已收藏 ${allItems.length} 件器物`);
  summary.className = 'game-bag-summary';

  const grid = node('div', host);
  grid.className = 'game-bag-grid';
  const detail = node('p', host, '点击藏品可打开赏析详情。');
  detail.className = 'game-bag-detail';
  detail.setAttribute('aria-live', 'polite');

  let inspectOverlay = null;
  let inspectTrigger = null;

  function closeInspect() {
    if (!inspectOverlay) return;
    const overlay = inspectOverlay;
    const trigger = inspectTrigger;
    inspectOverlay = null;
    inspectTrigger = null;
    doc.removeEventListener('keydown', onInspectKey, true);
    overlay.remove?.();
    trigger?.focus?.();
  }

  function onInspectKey(event) {
    if (event.key === 'Escape' && inspectOverlay) {
      event.preventDefault();
      event.stopPropagation();
      closeInspect();
    }
  }

  function openInspect(item, trigger) {
    closeInspect();
    inspectTrigger = trigger;
    const overlay = node('div', host);
    overlay.className = 'bag-inspect-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `${item.name} · 藏品赏析`);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closeInspect();
    });

    const card = node('article', overlay);
    card.className = 'bag-inspect-card';
    card.addEventListener('click', event => event.stopPropagation());

    const closeBtn = button(card, '关闭', closeInspect);
    closeBtn.className = 'bag-inspect-close';
    closeBtn.setAttribute('aria-label', '关闭藏品赏析');

    if (item.image) {
      const stage = node('div', card);
      stage.className = 'bag-inspect-stage';
      const artwork = node('img', stage);
      artwork.className = 'bag-inspect-image';
      artwork.src = item.image;
      artwork.alt = item.name;
    }

    const meta = node('div', card);
    meta.className = 'bag-inspect-meta';
    const chapterBadge = node('span', meta, chapterTitleFor(item.chapterId, chapters));
    chapterBadge.className = 'bag-inspect-chapter';
    const title = node('h3', meta, item.name);
    title.className = 'bag-inspect-title';
    const note = node('p', meta, item.note || '暂无器物说明。');
    note.className = 'bag-inspect-note';

    inspectOverlay = overlay;
    doc.addEventListener('keydown', onInspectKey, true);
    closeBtn.focus?.();
  }

  bagInspectCleanups.set(host, closeInspect);

  const choices = [
    ['全部', allItems],
    ...groups.map(([id, items]) => [
      chapterTitleFor(id, chapters),
      (items || []).map(item => ({...item, chapterId: item.chapterId || id})),
    ]),
  ];
  const controls = choices.map(([label], index) => button(filters, label, () => render(index)));

  function render(index) {
    closeInspect();
    const items = choices[index][1];
    controls.forEach((control, i) => control.setAttribute('aria-pressed', String(i === index)));
    grid.replaceChildren();
    detail.textContent = items.length ? '点击藏品可打开赏析详情。' : '行囊暂无物品。';
    for (const item of items) {
      const slot = button(grid, undefined, () => {
        for (const other of grid.querySelectorAll('[aria-pressed]')) other.setAttribute('aria-pressed', 'false');
        slot.setAttribute('aria-pressed', 'true');
        detail.textContent = `${item.name} · ${item.note || '暂无说明'}`;
        openInspect(item, slot);
      });
      slot.className = 'game-bag-slot';
      slot.setAttribute('aria-pressed', 'false');
      slot.setAttribute('data-item-id', item.id || '');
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
  return {closeInspect};
}

export async function showBag(host, returnTo, chapters, onProfile, options = {}) {
  const session = getAuthSnapshot();
  const active = () => host.isConnected && isAuthSnapshotCurrent(session);
  host.parentElement?.classList?.replace('page--placeholder', 'page--bag');
  host.className = 'game-bag';
  const doc = host.ownerDocument || document;
  const header = node('header', host);
  header.className = 'game-bag-header';

  const actionsLeft = node('div', header);
  actionsLeft.className = 'game-bag-header-left';
  let bagController = null;
  const onHostKeyDown = event => {
    if (event.key === 'Escape') {
      if (host.querySelector?.('.bag-inspect-overlay')) {
        event.preventDefault();
        bagController?.closeInspect?.();
        return;
      }
      event.preventDefault();
      close();
    }
  };
  const cleanup = () => {
    bagController?.closeInspect?.();
    host.removeEventListener?.('keydown', onHostKeyDown);
  };
  const close = () => {
    cleanup();
    if (active()) returnTo();
  };
  const closeButton = button(actionsLeft, '关闭行囊', close);
  closeButton.className = 'game-bag-close';
  const closeIcon = node('img', closeButton);
  closeIcon.src = '/assets/quests/close-icon.webp';
  closeIcon.alt = '';
  node('h2', actionsLeft, '行囊').className = 'game-bag-title';

  const actionsRight = node('div', header);
  actionsRight.className = 'game-bag-header-right';
  const wallet = node('strong', actionsRight);
  wallet.className = 'game-bag-wallet';
  const coin = node('img', wallet);
  coin.src = '/assets/room/bronze-coin.webp';
  coin.alt = '';
  const balance = node('span', wallet, '铜钱 0');
  balance.setAttribute('data-wallet-balance', 'prefixed');

  if (typeof options.onOpenShop === 'function') {
    const shopLink = button(actionsRight, '前往商店', () => {
      cleanup();
      if (active()) options.onOpenShop();
    });
    shopLink.className = 'game-bag-shop-link';
  }

  host.addEventListener('keydown', onHostKeyDown);
  const status = node('p', host, '正在读取行囊…');
  status.setAttribute('role', 'status');
  const contents = node('div', host);
  try {
    const profile = await api('GET', '/api/game/profile', undefined, {authToken:session.token});
    if (!active()) return;
    onProfile(profile);
    balance.textContent = `铜钱 ${profile.balance}`;
    syncVisibleWallets(profile.balance, doc);
    status.hidden = true;
    bagController = renderBagContents(contents, profile.inventory, chapters);
  } catch (error) {
    if (active()) status.textContent = error.message || '无法读取行囊';
  }
}
