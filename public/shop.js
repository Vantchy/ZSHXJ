import {api, getAuthSnapshot, isAuthSnapshotCurrent} from './api.js';

export async function showShop(host, returnTo, onProfile) {
  const session = getAuthSnapshot();
  const requestOptions = {authToken:session.token};
  const active = () => host.isConnected && isAuthSnapshotCurrent(session);
  if (!active()) return;

  const node = (tag, parent, text) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    parent.append(element);
    return element;
  };
  const header = node('div', host);
  header.className = 'shop-header';
  const back = node('button', header, '返回上一页');
  node('h2', header, '商店');
  back.type = 'button';
  function coins(parent, className) {
    const amount = node('strong', parent);
    amount.className = className;
    const icon = node('img', amount);
    icon.src = '/assets/room/bronze-coin.webp';
    icon.alt = '';
    return node('span', amount);
  }
  const balance = coins(header, 'shop-balance');
  const status = node('p', host, '正在读取商店…');
  status.setAttribute('role', 'status');
  const grid = node('div', host);
  grid.className = 'shop-grid';

  let state = null;
  let busy = false;

  function render() {
    back.disabled = busy;
    grid.replaceChildren();
    if (!state) return;
    balance.textContent = `铜钱 ${state.balance}`;
    for (const item of state.items) {
      const card = node('article', grid);
      card.className = 'shop-card';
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
      const affordable = state.balance >= item.price;
      const purchase = node('button', card, item.owned ? '已拥有' : affordable ? '购买' : '铜钱不足');
      purchase.type = 'button';
      purchase.className = item.owned ? 'shop-owned' : affordable ? 'shop-buy' : 'shop-unaffordable';
      purchase.disabled = busy || item.owned || !affordable;
      purchase.addEventListener('click', () => transact(async () => {
        const reply = await api('POST', '/api/shop/purchase', {itemId:item.id}, requestOptions);
        if (!active()) return;
        onProfile({balance:reply.balance, inventory:reply.inventory});
        state = {
          ...state, balance:reply.balance,
          items:state.items.map(entry => entry.id === reply.item.id ? reply.item : entry),
        };
        status.textContent = reply.alreadyOwned ? '已拥有此商品' : `已购买${reply.item.name}`;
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
      if (active()) status.textContent = error.message || '商店请求失败';
    } finally {
      busy = false;
      if (active()) render();
    }
  }

  back.addEventListener('click', () => transact(async () => {
    try {
      const profile = await api('GET', '/api/game/profile', undefined, requestOptions);
      if (active()) onProfile(profile);
    } catch {}
    if (!active()) return;
    await returnTo();
  }));

  await transact(async () => {
    state = await api('GET', '/api/shop', undefined, requestOptions);
    if (!active()) return;
    onProfile({balance:state.balance, inventory:state.inventory});
    status.textContent = '';
  });
}
