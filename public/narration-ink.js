/* 全屏旁白 · 连续书写显影
 * 原理：整句按最终版式一次性画到离屏画布，动画阶段只用一条带柔边的遮罩
 * 从前往后「擦」出来，再在下面垫一层模糊的暗影，让字像是从暗处浮上来。
 * 只负责画，不参与任何对话状态；由 room.js 在旁白句时调用。
 */
export function createNarrationInk(stage, options = {}) {
  const COLOR   = options.color || '246,241,230';
  const MAXW    = options.maxWidth || 0.62;
  const LH      = options.lineHeight || 1.9;
  const FEATHER = options.feather || 120;
  const GHOST   = options.ghost || 70;
  const LEAD    = options.lead ?? 0.28;
  const BASE_FS = options.fontSize || 0.029;
  const BAD_START = '，。、；：？！）】』」》〉”’…—·%,.;:?!)]}';

  const canvas = document.createElement('canvas');
  canvas.className = 'narration-ink';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  stage.append(canvas);
  canvas.style.display = 'none';

  const off = document.createElement('canvas');
  const ghost = document.createElement('canvas');
  const mask = document.createElement('canvas');
  const offCtx = off.getContext('2d');
  const ghostCtx = ghost.getContext('2d');
  const maskCtx = mask.getContext('2d');

  let W = 0, H = 0, DPR = 1, fs = 40, lineH = 0;
  let lines = [], totalChars = 0, text = '';
  let speed = 7, active = false, rafId = 0, startAt = 0, duration = 0;

  function measureCanvas(w, h) {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = w; H = h;
    for (const c of [canvas, off, ghost, mask]) {
      c.width = Math.max(1, Math.round(W * DPR));
      c.height = Math.max(1, Math.round(H * DPR));
    }
  }

  function fontStack(size) {
    return size + 'px "华文行楷","STXingkai","楷体","KaiTi","Noto Serif SC",serif';
  }

  /* 按给定字号排一次版，返回行数组 */
  function layout(size) {
    offCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    offCtx.clearRect(0, 0, W, H);
    offCtx.font = fontStack(size);
    offCtx.textBaseline = 'middle';
    offCtx.textAlign = 'left';
    offCtx.fillStyle = 'rgba(' + COLOR + ',1)';
    offCtx.shadowColor = 'rgba(0,0,0,.5)';
    offCtx.shadowBlur = 16;
    offCtx.shadowOffsetY = 1;

    const maxW = W * MAXW;
    const chars = Array.from(text);
    const adv = chars.map(c => offCtx.measureText(c).width);
    const total = adv.reduce((a, b) => a + b, 0);
    const nGuess = Math.max(1, Math.ceil(total / maxW));

    let cur = [], acc = 0, out = [];
    for (let i = 0; i < chars.length; i++) {
      if (acc + adv[i] > maxW && cur.length) { out.push(cur); cur = []; acc = 0; }
      cur.push(i); acc += adv[i];
    }
    if (cur.length) out.push(cur);

    if (out.length > 1) {
      const n = Math.max(nGuess, 2);
      const target = total / n * 1.02;
      cur = []; acc = 0; out = [];
      for (let i = 0; i < chars.length; i++) {
        if (acc + adv[i] > target && cur.length) { out.push(cur); cur = []; acc = 0; }
        cur.push(i); acc += adv[i];
      }
      if (cur.length) out.push(cur);
    }

    // 中文禁则：标点不落行首
    for (let i = 1; i < out.length; i++) {
      while (out[i].length >= 1 && BAD_START.includes(chars[out[i][0]])) {
        out[i - 1].push(out[i][0]);
        out[i].shift();
      }
    }
    out = out.filter(l => l.length > 0);

    const lh = size * LH;
    const n = out.length;
    lines = out.map((idxs, li) => {
      const w = idxs.reduce((a, i) => a + adv[i], 0);
      const x = (W - w) / 2;
      const y = H / 2 - (n - 1) * lh / 2 + li * lh;
      let cx = x;
      const glyphs = idxs.map(i => {
        const g = { ch: chars[i], x: cx, y };
        cx += adv[i];
        return g;
      });
      return { x, y, w, chars: idxs.length, glyphs };
    });
    lineH = lh;
    return lines.length * lh;
  }

  function build() {
    measureCanvas(canvas.clientWidth || stage.clientWidth, canvas.clientHeight || stage.clientHeight);
    fs = Math.round(Math.min(46, Math.max(26, W * BASE_FS)));
    // 行数太多就缩字号，别撞出画面
    for (let guard = 0; guard < 8; guard++) {
      const h = layout(fs);
      if (h <= H * 0.62 || fs <= 22) break;
      fs = Math.round(fs * 0.9);
    }
    // 正文与暗影各画一遍
    ghostCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ghostCtx.clearRect(0, 0, W, H);
    ghostCtx.filter = 'blur(7px)';
    ghostCtx.font = fontStack(fs);
    ghostCtx.textBaseline = 'middle';
    ghostCtx.textAlign = 'left';
    ghostCtx.fillStyle = 'rgba(0,0,0,.9)';
    lines.forEach(l => l.glyphs.forEach(g => {
      offCtx.fillText(g.ch, g.x, g.y);
      ghostCtx.fillText(g.ch, g.x, g.y);
    }));
    totalChars = Array.from(text).length;
    duration = LEAD + totalChars / speed + 0.45;
  }

  function paintMask(mc, y, front, feather) {
    const g = mc.createLinearGradient(front - feather, 0, front, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,.94)');
    g.addColorStop(0.78, 'rgba(255,255,255,.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    mc.fillStyle = g;
    mc.fillRect(0, y - lineH / 2, W, lineH);
  }

  function renderAt(t) {
    if (!lines.length) return;
    const p = Math.max(0, (t - LEAD) * speed);
    let consumed = 0;
    const fronts = [];
    for (const l of lines) {
      const local = Math.max(0, Math.min(l.chars, p - consumed));
      consumed += l.chars;
      if (local <= 0) continue;
      const perChar = l.w / l.chars;
      // 笔尖位置之外再让出一小段柔边：写到一半的那个字是「半透」而不是「半个」。
      // 整行写完后把前缘推到行尾之外，否则末尾 FEATHER 那么长的一段永远是半透明的。
      const done = local >= l.chars;
      const lead = done ? FEATHER * 0.75 : FEATHER * 0.32;
      fronts.push({ l, front: l.x + local * perChar + lead });
    }

    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.clearRect(0, 0, mask.width, mask.height);
    maskCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    for (const f of fronts) paintMask(maskCtx, f.l.y, f.front + GHOST, FEATHER * 1.6);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 0.62;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(ghost, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);

    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.clearRect(0, 0, mask.width, mask.height);
    maskCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    for (const f of fronts) paintMask(maskCtx, f.l.y, f.front, FEATHER);

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(off, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }

  function tick() {
    const t = (performance.now() - startAt) / 1000;
    if (t >= duration) {
      renderAt(duration);
      active = false;
      rafId = 0;
      return;
    }
    renderAt(t);
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    active = false;
  }

  return {
    /* 换一句旁白：重新排版并从头开始写 */
    show(nextText, opts = {}) {
      const value = String(nextText || '');
      if (!value) { this.hide(); return; }
      const sp = opts.speed || 7;
      const changed = value !== text || sp !== speed || !canvas.clientWidth;
      text = value;
      speed = sp;
      canvas.style.display = '';
      if (changed || !lines.length) build();
      stop();
      active = true;
      startAt = performance.now();
      renderAt(0);
      rafId = requestAnimationFrame(tick);
    },
    hide() {
      stop();
      text = '';
      lines = [];
      canvas.style.display = 'none';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    /* 直接写完（点击第一下时用） */
    finish() {
      if (!active && !lines.length) return;
      stop();
      renderAt(duration);
    },
    relayout() {
      if (!text) return;
      const t = (performance.now() - startAt) / 1000;
      build();
      renderAt(Math.min(t, duration));
      if (active) { startAt = performance.now() - Math.min(t, duration) * 1000; rafId = requestAnimationFrame(tick); }
    },
    get busy() { return active; },
    get duration() { return duration; },
    renderAt,
    dispose() {
      stop();
      canvas.remove();
    }
  };
}