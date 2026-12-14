import {api, getAuthSnapshot, isAuthSnapshotCurrent} from './api.js';
import {
  playCoinFeedbackSound,
  showCoinDeltaFloat,
  syncVisibleWallets,
} from './wallet-feedback.js';

export const SHOP_FILTERS = Object.freeze([
  {id: 'all', label: '全部'},
  {id: 'buyable', label: '可购买'},
  {id: 'owned', label: '已拥有'},
]);

export function collectionProgress(items) {
  const list = Array.isArray(items) ? items : [];
  const owned = list.filter(item => Boolean(item?.owned)).length;
  return {owned, total: list.length};
}

export function filterShopItems(items, balance, filter = 'all') {
  const list = Array.isArray(items) ? items : [];
  const coins = Number(balance) || 0;
  if (filter === 'buyable') {
    return list.filter(item => !item.owned && coins >= item.price);
  }
  if (filter === 'owned') {
    return list.filter(item => Boolean(item.owned));
  }
  return list;
}

export async function showShop(host, returnTo, onProfile, options = {}) {
  const session = getAuthSnapshot();
  const requestOptions = {authToken:session.token};
  const active = () => host.isConnected && isAuthSnapshotCurrent(session);
  if (!active()) return;

  const doc = host.ownerDocument || document;
  const node = (tag, parent, text) => {
    const element = doc.createElement(tag);
    if (text !== undefined) element.textContent = text;
    parent.append(element);
    return element;
  };
  const header = node('div', host);
  header.className = 'shop-header';
  const back = node('button', header, '返回上一页');
  back.type = 'button';
  node('h2', header, '商店');

  const headerMeta = node('div', header);
  headerMeta.className = 'shop-header-meta';
  const progress = node('span', headerMeta, '已收藏 0 / 0 件');
  progress.className = 'shop-progress';

  function coins(parent, className, tagged = false) {
    const amount = node('strong', parent);
    amount.className = className;
    const icon = node('img', amount);
    icon.src = '/assets/room/bronze-coin.webp';
    icon.alt = '';
    const text = node('span', amount);
    if (tagged) text.setAttribute('data-wallet-balance', 'prefixed');
    return text;
  }
  const balance = coins(headerMeta, 'shop-balance', true);

  const earnGuide = node('p', host, '获取铜钱：正式电路关卡首次满分可获 30 铜钱；完成指定任务也可获得铜钱。');
  earnGuide.className = 'shop-earn-guide';

  const toolbar = node('div', host);
  toolbar.className = 'shop-toolbar';
  const filters = node('nav', toolbar);
  filters.className = 'shop-filters';
  filters.setAttribute('aria-label', '按状态筛选藏品');

  const status = node('p', host, '正在读取商店…');
  status.className = 'shop-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const grid = node('div', host);
  grid.className = 'shop-grid';

  let state = null;
  let busy = false;
  let activeFilter = 'all';
  let recentlyBoughtId = null;
  let statusTone = 'neutral';

  const filterButtons = new Map();
  for (const def of SHOP_FILTERS) {
    const btn = node('button', filters, def.label);
    btn.type = 'button';
    btn.className = 'shop-filter-tab';
    btn.setAttribute('data-shop-filter', def.id);
    btn.setAttribute('aria-pressed', String(def.id === activeFilter));
    btn.addEventListener('click', () => {
      if (activeFilter === def.id) return;
      activeFilter = def.id;
      render();
    });
    filterButtons.set(def.id, btn);
  }

  function render() {
    back.disabled = busy;
    status.className = `shop-status shop-status--${statusTone}`;
    grid.replaceChildren();
    if (!state) return;

    const currentBalance = Number(state.balance) || 0;
    balance.textContent = `铜钱 ${currentBalance}`;
    const stats = collectionProgress(state.items);
    progress.textContent = `已收藏 ${stats.owned} / ${stats.total} 件`;

    const counts = {
      all: state.items.length,
      buyable: filterShopItems(state.items, currentBalance, 'buyable').length,
      owned: stats.owned,
    };
    for (const def of SHOP_FILTERS) {
      const btn = filterButtons.get(def.id);
      if (!btn) continue;
      btn.textContent = `${def.label} (${counts[def.id]})`;
      btn.setAttribute('aria-pressed', String(def.id === activeFilter));
      btn.disabled = busy;
    }

    const visibleItems = filterShopItems(state.items, currentBalance, activeFilter);
    if (!visibleItems.length) {
      const empty = node('p', grid);
      empty.className = 'shop-empty-hint';
      if (activeFilter === 'buyable') {
        empty.textContent = stats.owned === stats.total && stats.total > 0
          ? '全部藏品均已收入行囊。'
          : '当前铜钱暂不足以购买未拥有藏品，继续通关电路或完成任务即可获得铜钱。';
      } else if (activeFilter === 'owned') {
        empty.textContent = '暂未收藏器物，可切换至「全部」挑选心仪藏品。';
      } else {
        empty.textContent = '商店暂无可展示的藏品。';
      }
      return;
    }

    for (const item of visibleItems) {
      const card = node('article', grid);
      card.className = 'shop-card'
        + (item.owned ? ' shop-card--owned' : '')
        + (item.id === recentlyBoughtId ? ' shop-card--just-bought' : '');
      card.setAttribute('data-item-id', item.id);
      if (item.image) {
        const display = node('div', card);
        display.className = 'shop-item-display';
        const icon = node('img', display);
        icon.className = 'shop-item-image';
        icon.src = item.image;
        icon.alt = item.name;
      }
      node('h3', card, item.name);
      node('p', card, item.note);
      coins(card, 'shop-price').textContent = `${item.price} 铜钱`;
      const affordable = currentBalance >= item.price;
      const purchase = node('button', card, item.owned ? '已拥有' : affordable ? '购买' : '铜钱不足');
      purchase.type = 'button';
      purchase.className = item.owned ? 'shop-owned' : affordable ? 'shop-buy' : 'shop-unaffordable';
      purchase.disabled = busy || item.owned || !affordable;
      purchase.addEventListener('click', () => transact(async () => {
        const prevBalance = Number(state.balance) || 0;
        const reply = await api('POST', '/api/shop/purchase', {itemId:item.id}, requestOptions);
        if (!active()) return;
        const nextBalance = Number(reply.balance) || 0;
        const delta = nextBalance - prevBalance;
        onProfile({balance:nextBalance, inventory:reply.inventory});
        syncVisibleWallets(nextBalance, doc);
        state = {
          ...state,
          balance: nextBalance,
          inventory: reply.inventory,
          items: state.items.map(entry => entry.id === reply.item.id ? reply.item : entry),
        };
        if (reply.alreadyOwned) {
          recentlyBoughtId = null;
          statusTone = 'neutral';
          status.textContent = '已拥有此商品';
        } else {
          recentlyBoughtId = reply.item.id;
          statusTone = 'success';
          status.textContent = `已购入「${reply.item.name}」，已收入行囊（剩余 ${nextBalance} 铜钱）`;
          if (delta !== 0) showCoinDeltaFloat(delta, {doc});
          playCoinFeedbackSound(options.sound, 'purchase');
        }
      }));
    }
  }

  async function transact(operation) {
    if (busy || !active()) return;
    busy = true;
    render();
    try {
      await operation();
    } catch (error) {
      if (active()) {
        statusTone = 'error';
        status.textContent = error.message || '商店请求失败';
      }
    } finally {
      busy = false;
      if (active()) render();
    }
  }

  back.addEventListener('click', () => transact(async () => {
    try {
      const profile = await api('GET', '/api/game/profile', undefined, requestOptions);
      if (active()) {
        onProfile(profile);
        syncVisibleWallets(profile.balance, doc);
      }
    } catch {}
    if (!active()) return;
    await returnTo();
  }));

  await transact(async () => {
    state = await api('GET', '/api/shop', undefined, requestOptions);
    if (!active()) return;
    onProfile({balance:state.balance, inventory:state.inventory});
    syncVisibleWallets(state.balance, doc);
    statusTone = 'neutral';
    status.textContent = '';
  });
}
