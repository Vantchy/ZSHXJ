/**
 * 全局铜钱同步与变动反馈（纯展示与 UI 提示，余额始终以服务端返回为准）。
 */

export function formatCoinDelta(delta) {
  const value = Number(delta);
  if (!Number.isFinite(value) || value === 0) return '';
  const rounded = Math.trunc(value);
  return `${rounded > 0 ? '+' : ''}${rounded} 铜钱`;
}

/**
 * 同步当前 DOM 中所有可见铜钱余额节点（主界面 / 大地图 / 房间 / 成绩 / 商店 / 行囊）。
 */
export function syncVisibleWallets(balance, doc = globalThis.document) {
  const safeBalance = Math.max(0, Number(balance) || 0);
  if (!doc || typeof doc.querySelectorAll !== 'function') return 0;
  let updated = 0;
  const tagged = doc.querySelectorAll('[data-wallet-balance]');
  for (const node of tagged) {
    const mode = node.getAttribute?.('data-wallet-balance') || node.dataset?.walletBalance || 'plain';
    node.textContent = mode === 'prefixed' ? `铜钱 ${safeBalance}` : String(safeBalance);
    updated += 1;
  }
  return updated;
}

/**
 * 在页面右上角（或安全层）弹出轻量铜钱增减浮动提示（如 "+30 铜钱" / "-10 铜钱"）。
 */
export function showCoinDeltaFloat(delta, {
  doc = globalThis.document,
  duration = 1750,
} = {}) {
  const text = formatCoinDelta(delta);
  if (!text || !doc?.body || typeof doc.createElement !== 'function') {
    return () => {};
  }
  const host = doc.querySelector?.('dialog[open]') || doc.body;
  let rack = host.querySelector?.(':scope > .coin-delta-rack') || doc.querySelector?.('.coin-delta-rack');
  if (rack && rack.parentElement !== host) {
    rack.remove?.();
    rack = null;
  }
  if (!rack) {
    rack = doc.createElement('div');
    rack.className = 'coin-delta-rack';
    rack.setAttribute('aria-live', 'polite');
    rack.setAttribute('aria-atomic', 'false');
    host.append(rack);
  }
  const badge = doc.createElement('div');
  const gain = Number(delta) > 0;
  badge.className = `coin-delta-float ${gain ? 'coin-delta-float--gain' : 'coin-delta-float--spend'}`;
  badge.setAttribute('role', 'status');
  badge.textContent = text;
  rack.append(badge);

  let removed = false;
  let timer = null;
  const remove = () => {
    if (removed) return;
    removed = true;
    if (timer !== null) clearTimeout(timer);
    badge.remove?.();
    if (rack.children && rack.children.length === 0) rack.remove?.();
  };
  if (duration > 0 && typeof setTimeout === 'function') {
    timer = setTimeout(remove, duration);
  }
  return remove;
}

/**
 * 复用现有 story-sound.js 音效，不引入任何新音频文件。
 */
export function playCoinFeedbackSound(sound, kind = 'purchase') {
  try {
    if (typeof sound?.playUi === 'function') {
      sound.playUi(kind === 'gain' ? 'finish' : 'open');
    } else if (typeof sound?.ui === 'function') {
      sound.ui(kind === 'gain' ? 'finish' : 'open');
    }
  } catch {
    // 静音或无音频上下文时静默降级
  }
}
