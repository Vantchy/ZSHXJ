import assert from 'node:assert/strict';

class MockElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName || 'div').toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentElement = null;
    this.attributes = new Map();
    this.listeners = new Map();
    this.className = '';
    this.textContent = '';
    this.disabled = false;
    this.hidden = false;
    this.type = '';
    this.src = '';
    this.alt = '';
    this.focused = false;
    this.classList = {
      replace: (oldName, newName) => {
        const parts = this.className.split(/\s+/).filter(Boolean);
        const idx = parts.indexOf(oldName);
        if (idx >= 0) parts[idx] = newName;
        this.className = parts.join(' ');
      },
      contains: (name) => this.className.split(/\s+/).includes(name),
    };
  }
  get isConnected() {
    let cur = this;
    while (cur) {
      if (cur === this.ownerDocument.body || cur === this.ownerDocument.documentElement) return true;
      cur = cur.parentElement;
    }
    return false;
  }
  append(...nodes) {
    for (const child of nodes) {
      if (!child) continue;
      if (child.parentElement) child.remove();
      child.parentElement = this;
      this.children.push(child);
    }
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (!this.parentElement) return;
    const list = this.parentElement.children;
    const idx = list.indexOf(this);
    if (idx >= 0) list.splice(idx, 1);
    this.parentElement = null;
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }
  removeEventListener(type, handler) {
    const list = this.listeners.get(type);
    if (!list) return;
    const idx = list.indexOf(handler);
    if (idx >= 0) list.splice(idx, 1);
  }
  dispatchEvent(event) {
    const ev = {
      target: this,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      ...event,
    };
    const list = [...(this.listeners.get(ev.type) || [])];
    for (const fn of list) fn(ev);
    if (!ev.propagationStopped && this.parentElement) {
      this.parentElement.dispatchEvent(ev);
    }
    return ev;
  }
  click() {
    if (this.disabled) return;
    this.dispatchEvent({type: 'click', target: this});
  }
  focus() {
    this.focused = true;
    this.ownerDocument.activeElement = this;
  }
  matches(selector) {
    const trimmed = selector.trim();
    if (trimmed.startsWith('.')) {
      return this.classList.contains(trimmed.slice(1));
    }
    const attrMatch = trimmed.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (attrMatch) {
      const [, attr, val] = attrMatch;
      if (!this.attributes.has(attr)) return false;
      return val === undefined ? true : this.attributes.get(attr) === val;
    }
    return this.tagName.toLowerCase() === trimmed.toLowerCase();
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

class MockDocument {
  constructor() {
    this.listeners = new Map();
    this.documentElement = new MockElement('html', this);
    this.body = new MockElement('body', this);
    this.documentElement.append(this.body);
    this.activeElement = null;
  }
  createElement(tag) {
    return new MockElement(tag, this);
  }
  querySelectorAll(selector) {
    return this.body.querySelectorAll(selector);
  }
  querySelector(selector) {
    return this.body.querySelector(selector);
  }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }
  removeEventListener(type, handler) {
    const list = this.listeners.get(type);
    if (!list) return;
    const idx = list.indexOf(handler);
    if (idx >= 0) list.splice(idx, 1);
  }
  dispatchKey(key, target = null) {
    const ev = {
      type: 'keydown',
      key,
      target: target || this.body,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
    };
    for (const fn of [...(this.listeners.get('keydown') || [])]) fn(ev);
    if (!ev.propagationStopped && target) target.dispatchEvent(ev);
    return ev;
  }
}

const mockDoc = new MockDocument();
globalThis.document = mockDoc;
const storage = new Map();
globalThis.localStorage = {
  getItem: k => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: k => storage.delete(k),
};
globalThis.window = {
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {},
};

const {
  formatCoinDelta,
  syncVisibleWallets,
  showCoinDeltaFloat,
  playCoinFeedbackSound,
} = await import('../public/wallet-feedback.js');
const {
  collectionProgress,
  filterShopItems,
  showShop,
} = await import('../public/shop.js');
const {
  renderBagContents,
  showBag,
} = await import('../public/bag.js');
const {setToken} = await import('../public/api.js');

// 1. wallet-feedback tests
assert.equal(formatCoinDelta(30), '+30 铜钱');
assert.equal(formatCoinDelta(-10), '-10 铜钱');
assert.equal(formatCoinDelta(0), '');

const topbarWallet = mockDoc.createElement('span');
topbarWallet.setAttribute('data-wallet-balance', 'plain');
topbarWallet.textContent = '0';
const homeWallet = mockDoc.createElement('strong');
homeWallet.setAttribute('data-wallet-balance', 'prefixed');
homeWallet.textContent = '铜钱 0';
mockDoc.body.append(topbarWallet, homeWallet);

assert.equal(syncVisibleWallets(45, mockDoc), 2);
assert.equal(topbarWallet.textContent, '45');
assert.equal(homeWallet.textContent, '铜钱 45');

const cleanupGain = showCoinDeltaFloat(30, {doc: mockDoc, duration: 0});
const floatGain = mockDoc.querySelector('.coin-delta-float');
assert.ok(floatGain);
assert.equal(floatGain.textContent, '+30 铜钱');
assert.ok(floatGain.classList.contains('coin-delta-float--gain'));
cleanupGain();
assert.equal(mockDoc.querySelector('.coin-delta-float'), null);

// Top-layer <dialog open> should host coin delta float above modal settlement
const openDialog = mockDoc.createElement('dialog');
openDialog.setAttribute('open', '');
mockDoc.body.append(openDialog);
const origQuery = mockDoc.querySelector.bind(mockDoc);
mockDoc.querySelector = (sel) => sel === 'dialog[open]' ? openDialog : origQuery(sel);
const cleanupDialogGain = showCoinDeltaFloat(30, {doc: mockDoc, duration: 0});
assert.ok(openDialog.querySelector('.coin-delta-float--gain'));
cleanupDialogGain();
mockDoc.querySelector = origQuery;
openDialog.remove();

let played = [];
playCoinFeedbackSound({playUi: w => played.push(w)}, 'purchase');
playCoinFeedbackSound({playUi: w => played.push(w)}, 'gain');
assert.deepEqual(played, ['open', 'finish']);

// 2. Pure shop helper tests
const catalog = [
  {id: 'bronze-tally', chapterId: 'ch1', name: '玉牙璧', price: 10, note: '玉璧外缘作齿状。', image: '/assets/items/jade-toothed-disc.webp', owned: false},
  {id: 'oracle-bone-rubbing', chapterId: 'ch1', name: '青玉蟠龙', price: 20, note: '青玉雕成盘曲的龙形。', image: '/assets/items/jade-dragon.webp', owned: true},
  {id: 'pottery-kiln-lamp', chapterId: 'ch1', name: '司母辛方鼎', price: 80, note: '方腹四足青铜礼器。', image: '/assets/items/simuxin-ding.webp', owned: false},
];
assert.deepEqual(collectionProgress(catalog), {owned: 1, total: 3});
assert.deepEqual(filterShopItems(catalog, 30, 'all').map(i => i.id), ['bronze-tally', 'oracle-bone-rubbing', 'pottery-kiln-lamp']);
assert.deepEqual(filterShopItems(catalog, 30, 'buyable').map(i => i.id), ['bronze-tally']);
assert.deepEqual(filterShopItems(catalog, 30, 'owned').map(i => i.id), ['oracle-bone-rubbing']);

// 3. Full showShop flow with mock fetch
setToken('test-token-shop');
let serverBalance = 30;
let serverItems = catalog.map(i => ({...i}));
let serverInventory = {ch1: [serverItems[1]]};
const requests = [];

globalThis.fetch = async (url, init = {}) => {
  requests.push({url, method: init.method || 'GET', body: init.body});
  if (url === '/api/shop') {
    return {
      ok: true,
      status: 200,
      async json() {
        return {balance: serverBalance, items: serverItems, inventory: serverInventory};
      },
    };
  }
  if (url === '/api/shop/purchase') {
    const {itemId} = JSON.parse(init.body);
    const target = serverItems.find(i => i.id === itemId);
    const alreadyOwned = Boolean(target.owned);
    if (!alreadyOwned) {
      serverBalance -= target.price;
      target.owned = true;
      serverInventory = {ch1: serverItems.filter(i => i.owned)};
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {alreadyOwned, item: {...target}, balance: serverBalance, inventory: serverInventory};
      },
    };
  }
  if (url === '/api/game/profile') {
    return {
      ok: true,
      status: 200,
      async json() {
        return {balance: serverBalance, inventory: serverInventory, rewards: []};
      },
    };
  }
  throw new Error(`Unexpected URL: ${url}`);
};

const shopHost = mockDoc.createElement('section');
mockDoc.body.append(shopHost);
let latestProfile = null;
const soundCalls = [];
await showShop(shopHost, () => {}, p => { latestProfile = p; }, {sound: {playUi: k => soundCalls.push(k)}});

assert.equal(shopHost.querySelector('.shop-progress').textContent, '已收藏 1 / 3 件');
assert.ok(shopHost.querySelector('.shop-earn-guide').textContent.includes('30 铜钱'));
assert.equal(shopHost.querySelectorAll('.shop-card').length, 3);
assert.equal(topbarWallet.textContent, '30');

// Switch to buyable filter
const filterTabs = shopHost.querySelectorAll('.shop-filter-tab');
assert.equal(filterTabs.length, 3);
filterTabs[1].click(); // 可购买
assert.equal(filterTabs[1].getAttribute('aria-pressed'), 'true');
assert.equal(shopHost.querySelectorAll('.shop-card').length, 1);
assert.equal(shopHost.querySelector('.shop-card').getAttribute('data-item-id'), 'bronze-tally');

// Purchase 玉牙璧
const buyBtn = shopHost.querySelector('.shop-buy');
buyBtn.click();
await new Promise(r => setTimeout(r, 20));

assert.equal(serverBalance, 20);
assert.equal(latestProfile.balance, 20);
assert.equal(topbarWallet.textContent, '20');
assert.equal(homeWallet.textContent, '铜钱 20');
assert.equal(shopHost.querySelector('.shop-progress').textContent, '已收藏 2 / 3 件');
assert.ok(shopHost.querySelector('.shop-status').textContent.includes('玉牙璧'));
assert.deepEqual(soundCalls, ['open']);
const spendFloat = mockDoc.querySelector('.coin-delta-float--spend');
assert.ok(spendFloat);
assert.equal(spendFloat.textContent, '-10 铜钱');
// After buying the only affordable item, buyable filter shows friendly empty hint
assert.ok(shopHost.querySelector('.shop-empty-hint'));

// Switch to owned filter -> should show 2 owned items
filterTabs[2].click();
assert.equal(shopHost.querySelectorAll('.shop-card').length, 2);
shopHost.remove();

// 4. Bag UX + Artifact Appreciation Card + Esc layering + Shop shortcut
const bagPage = mockDoc.createElement('div');
bagPage.className = 'page--placeholder';
const bagHost = mockDoc.createElement('section');
bagPage.append(bagHost);
mockDoc.body.append(bagPage);

let bagReturned = false;
let openedShopFromBag = false;
const chapters = [{id: 'ch1', title: '第一章 · 启蒙篇'}];
await showBag(bagHost, () => { bagReturned = true; }, chapters, p => { latestProfile = p; }, {
  onOpenShop: () => { openedShopFromBag = true; },
});

assert.ok(bagPage.classList.contains('page--bag'));
assert.equal(bagHost.querySelector('.game-bag-wallet').querySelector('span').textContent, '铜钱 20');
assert.ok(bagHost.querySelector('.game-bag-shop-link'));
assert.equal(bagHost.querySelector('.game-bag-summary').textContent, '已收藏 2 件器物');

const slots = bagHost.querySelectorAll('.game-bag-slot');
assert.equal(slots.length, 2);
// Click first item -> opens Guofeng appreciation modal
slots[0].click();
const overlay = bagHost.querySelector('.bag-inspect-overlay');
assert.ok(overlay);
assert.equal(overlay.querySelector('.bag-inspect-title').textContent, '玉牙璧');
assert.equal(overlay.querySelector('.bag-inspect-chapter').textContent, '第一章 · 启蒙篇');
assert.equal(overlay.querySelector('.bag-inspect-note').textContent, '玉璧外缘作齿状。');
assert.equal(overlay.querySelector('.bag-inspect-image').src, '/assets/items/jade-toothed-disc.webp');

// First Esc closes ONLY the appreciation modal, NOT the bag!
mockDoc.dispatchKey('Escape', bagHost);
assert.equal(bagHost.querySelector('.bag-inspect-overlay'), null);
assert.equal(bagReturned, false);
assert.equal(slots[0].focused, true);

// Open again and click backdrop outside card -> closes modal
slots[1].click();
const overlay2 = bagHost.querySelector('.bag-inspect-overlay');
assert.ok(overlay2);
assert.equal(overlay2.querySelector('.bag-inspect-title').textContent, '青玉蟠龙');
overlay2.click();
assert.equal(bagHost.querySelector('.bag-inspect-overlay'), null);

// Click 前往商店 shortcut
bagHost.querySelector('.game-bag-shop-link').click();
assert.equal(openedShopFromBag, true);

// Re-render standalone bag to test second Esc closes bag
bagReturned = false;
bagHost.replaceChildren();
await showBag(bagHost, () => { bagReturned = true; }, chapters, () => {});
mockDoc.dispatchKey('Escape', bagHost);
assert.equal(bagReturned, true);

// Test renderBagContents cleanup when re-rendered
const standaloneHost = mockDoc.createElement('div');
mockDoc.body.append(standaloneHost);
const ctrl = renderBagContents(standaloneHost, serverInventory, chapters);
standaloneHost.querySelector('.game-bag-slot').click();
assert.ok(standaloneHost.querySelector('.bag-inspect-overlay'));
ctrl.closeInspect();
assert.equal(standaloneHost.querySelector('.bag-inspect-overlay'), null);

console.log('PASS: shop filters/progress/guide/purchase delta, global wallet sync, bag appreciation modal and Esc layering');
