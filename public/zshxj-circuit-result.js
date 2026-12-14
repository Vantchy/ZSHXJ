/**
 * ZSHXJ · circuit result presentation only (2026-12-02, v4)
 * The native server assessment, circuit data, scoring, and reward logic remain untouched.
 */
(() => {
  'use strict';

  const ROOT = '#app.ce-desktop-v2.circuit-level-page';
  const RESULT = ':scope > .ce-result';
  let activeResult = null;
  let veil = null;
  let focusBeforeResult = null;
  let pending = false;

  const visible = result => Boolean(result && result.isConnected &&
    !result.hidden && result.querySelector('.ce-result-score'));

  function makeStatus(text) {
    const node = document.createElement('span');
    node.className = 'zshxj-result-state';
    node.textContent = text;
    return node;
  }

  /**
   * 只修正结果面板的显示：
   * - 原项目原生 .ce-complete-tag 表示关卡完成 / 精简；
   * - “精简”只是跟随元件数量后的普通文字；
   * - 没有“精简”标记就什么都不加，绝不自动显示“不精简”；
   * - 结果不通过时才生成一个视觉用的“未完成”文字。
   * 不改评分、奖励、元件数量、评测逻辑。
   */
  function updateBadges(result) {
    const score = result.querySelector(':scope > .ce-result-score');
    if (!score) return;

    const nativeComplete = score.querySelector('.ce-complete-tag');
    const previousState = score.querySelector('.zshxj-result-state');

    if (nativeComplete) {
      previousState?.remove();
      nativeComplete.removeAttribute('data-zshxj-badge');
    } else if (!previousState) {
      score.append(makeStatus('未完成'));
    }

    // 去掉上一版注入的“不精简”文字；源代码本身只有精简达成时才显示。
    for (const paragraph of result.querySelectorAll(':scope > p')) {
      for (const decoration of paragraph.querySelectorAll('.zshxj-result-state')) {
        decoration.remove();
      }
      for (const nativeTag of paragraph.querySelectorAll('.ce-complete-tag')) {
        nativeTag.removeAttribute('data-zshxj-badge');
      }
    }

    // 只有“关卡：全部测试通过”的判定消息使用四角内框，
    // “获得新元件”等其他成功消息不重复出现一堆花纹。
    for (const message of result.querySelectorAll(':scope > .ce-success')) {
      const isVerdict = /(?:关卡[:：]\s*全部测试通过|关卡完成)/.test(message.textContent);
      message.classList.toggle('zshxj-result-verdict', isVerdict);
    }
  }

  function closeResult() {
    if (!visible(activeResult)) return;
    // Native "hidden" is also observed by circuit-desktop.js; this invokes the
    // original close behavior without touching native submission state.
    activeResult.hidden = true;
    if (veil && !veil.hidden) veil.hidden = true;
    if (focusBeforeResult?.isConnected) {
      try { focusBeforeResult.focus({ preventScroll: true }); } catch {}
    }
    focusBeforeResult = null;
  }

  function synchronize() {
    pending = false;
    const root = document.querySelector(ROOT);
    const result = root?.querySelector(RESULT) || null;

    if (!result) {
      if (veil?.isConnected) veil.remove();
      veil = null;
      activeResult = null;
      focusBeforeResult = null;
      return;
    }

    if (!veil || veil.parentElement !== root) {
      veil?.remove();
      veil = document.createElement('div');
      veil.className = 'zshxj-result-veil';
      veil.setAttribute('aria-hidden', 'true');
      veil.hidden = true;
      root.insertBefore(veil, result);
    }

    if (activeResult !== result) {
      activeResult = result;
      focusBeforeResult = null;
    }
    // The full-screen dialog owns focus and dismissal during formal submissions.
    const isVisible = visible(result) && !document.querySelector('dialog.circuit-settlement[open]');
    if (veil.hidden !== !isVisible) {
      if (isVisible) {
        const focus = document.activeElement;
        if (focus instanceof HTMLElement && !result.contains(focus)) focusBeforeResult = focus;
      }
      veil.hidden = !isVisible;
      if (isVisible) {
        result.tabIndex = -1;
        try { result.focus({ preventScroll: true }); } catch {}
      }
    }
    if (isVisible) {
      result.setAttribute('role', 'dialog');
      result.setAttribute('aria-label', '电路测评结果');
      result.setAttribute('aria-modal', 'true');
      updateBadges(result);
    }
  }

  function schedule() {
    if (pending) return;
    pending = true;
    queueMicrotask(synchronize);
  }

  function start() {
    const app = document.getElementById('app');
    if (!app || app.dataset.zshxjResultAdapter === 'v3') return;
    app.dataset.zshxjResultAdapter = 'v3';

    const observer = new MutationObserver(records => {
      // The editor has many unrelated SVG mutations. Only watch the direct
      // result and root changes, not every wire in the circuit canvas.
      if (records.some(m => {
        if (m.type === 'attributes') {
          return m.target === app || m.target.classList?.contains('ce-result');
        }
        return m.target === app || m.target.classList?.contains('ce-result') ||
          m.target.closest?.('.ce-result');
      })) schedule();
    });
    observer.observe(app, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden', 'class']
    });

    document.addEventListener('zshxj:circuit:submission-rendered', schedule);

    // Capture first so a click outside can't accidentally operate the
    // workbench below if a browser stacking context puts it above the veil.
    document.addEventListener('click', event => {
      if (!visible(activeResult)) return;
      if (activeResult.contains(event.target)) return;
      if (document.querySelector('dialog[open]')) return; // native top-layer dialogs
      event.preventDefault();
      event.stopPropagation();
      closeResult();
    }, true);

    document.addEventListener('keydown', event => {
      if (!visible(activeResult) || document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeResult();
      } else if (event.key === 'Tab') {
        // The result has no visible action controls; keep keyboard focus on it.
        event.preventDefault();
        activeResult.focus({ preventScroll: true });
      }
    }, true);

    schedule();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
