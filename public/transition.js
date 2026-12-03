/**
 * Vantchy original "穿云下沉" scene transition (restored for PearCrown/main).
 *
 * User-visible sequence matched to the Vantchy transition.js:
 *   1. camera moves towards the clicked landmark,
 *   2. warm paper-coloured procedural clouds arrive late,
 *   3. swap views behind the fully opaque cloud,
 *   4. camera settles into the new view as the cloud clears.
 *
 * Keeps the PearCrown app.js import API:
 *   cloudDescend(swap, {exit, fade, enter, durationMs, fogDelay})
 *   primeSceneArt(imageUrl)
 *
 * Nothing else in PearCrown's app, maps, sound, cursor or assets is changed.
 */

const DEFAULT_DURATION_MS = 1300;
const VEIL_COLOR = "#f7efdd";
const TILE = 256;

let inFlight = null;
let tiles = null;
const warmImages = new Map();

const clamp01 = x => Math.max(0, Math.min(1, x));
const smoothstep = x => {
  const a = clamp01(x);
  return a * a * (3 - 2 * a);
};

function resolveElement(target) {
  if (!target) return null;
  try {
    return typeof target === "function" ? target() : target;
  } catch {
    return null;
  }
}

/** Compatibility with PearCrown's preloading hooks (the Vantchy visual
 *  transition itself does not need the next scene to be pre-rendered). */
export function primeSceneArt(src) {
  if (!src || warmImages.has(src) || navigator.connection?.saveData) return;
  const img = new Image();
  img.decoding = "async";
  img.loading = "eager";
  img.addEventListener("error", () => {
    if (warmImages.get(src) === img) warmImages.delete(src);
  }, {once:true});
  warmImages.set(src,img);
  if (warmImages.size > 4) warmImages.delete(warmImages.keys().next().value);
  img.src = src;
  void img.decode?.().catch(() => {});
}

/** Two reusable value-noise textures (matches original Vantchy cloud look).
 *  No external textures or new game assets are required. */
function makeTile(seedOffset) {
  const canvas = document.createElement("canvas");
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const pixels = ctx.createImageData(TILE, TILE);
  const data = pixels.data;
  let seed = 1234567 + seedOffset * 7919;
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const grids = [4, 8, 16].map(cells => ({
    cells,
    grid: Array.from({length:cells + 1},
      () => Array.from({length:cells + 1}, random)),
  }));

  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      let value = 0;
      let weightSum = 0;
      for (const {cells, grid} of grids) {
        const weight = 1 / cells;
        const gx = x / TILE * cells;
        const gy = y / TILE * cells;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const fx = gx - x0;
        const fy = gy - y0;
        const sx = smoothstep(fx);
        const sy = smoothstep(fy);
        const upper = grid[y0][x0] * (1 - sx) + grid[y0][x0 + 1] * sx;
        const lower = grid[y0 + 1][x0] * (1 - sx) + grid[y0 + 1][x0 + 1] * sx;
        value += (upper * (1 - sy) + lower * sy) * weight;
        weightSum += weight;
      }
      const v = value / weightSum;
      const index = (y * TILE + x) * 4;
      const bright = v > 0.55;
      data[index] = 247;
      data[index + 1] = 239;
      data[index + 2] = 221;
      data[index + 3] = Math.round(bright ? 235 : 150 + v * 120);
    }
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}

function getTiles() {
  return tiles ??= [makeTile(0), makeTile(1)];
}

function restoreStyles(record) {
  if (!record?.el) return;
  record.el.style.scale = record.scale;
  record.el.style.transformOrigin = record.origin;
  record.el.style.opacity = record.opacity;
  record.el.style.transition = record.transition;
}

export function cloudDescend(swap, options = {}) {
  if (inFlight) return inFlight;
  if (typeof swap !== "function") {
    return Promise.reject(new TypeError("cloudDescend expects a scene callback"));
  }

  const durationMs = options.durationMs ?? DEFAULT_DURATION_MS;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches ||
      durationMs <= 0) {
    return Promise.resolve().then(swap);
  }

  const run = async () => {
    const overlay = document.createElement("div");
    overlay.className = "zshxj-vantchy-cloud-transition";
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.cssText =
      "position:fixed;top:var(--ui-header-height,58px);" +
      "right:0;bottom:0;left:0;z-index:5500;" +
      "pointer-events:none;overflow:hidden;";

    const veil = document.createElement("div");
    veil.style.cssText =
      `position:absolute;inset:0;background:${VEIL_COLOR};opacity:0;`;
    const canvas = document.createElement("canvas");
    const scale = 0.5;
    const headerHeight = parseFloat(getComputedStyle(document.documentElement)
      .getPropertyValue("--ui-header-height")) || 58;
    canvas.width = Math.max(2, Math.ceil(innerWidth * scale));
    canvas.height = Math.max(2, Math.ceil((innerHeight - headerHeight) * scale));
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
    overlay.append(veil,canvas);
    document.body.append(overlay);

    const ctx = canvas.getContext("2d");
    const [tileA,tileB] = getTiles();
    const touched = [];
    function touch(el) {
      if (!el || touched.some(record => record.el === el)) return;
      touched.push({
        el,
        scale: el.style.scale,
        origin: el.style.transformOrigin,
        opacity: el.style.opacity,
        transition: el.style.transition,
      });
    }
    function restoreAll() {
      for (const record of touched) restoreStyles(record);
      touched.length = 0;
    }

    // enter.from may be "fit": shrink the incoming scene until the WHOLE
    // scene (e.g. the full world-map canvas, which extends beyond the
    // navigable core) fits the viewport, then zoom back to 1 from there.
    function resolveEnterFrom(enterEl) {
      if (options.enter?.from === "fit" && enterEl) {
        const w = enterEl.offsetWidth, h = enterEl.offsetHeight;
        if (w > 0 && h > 0) return Math.min(1, innerWidth / w, innerHeight / h);
        return 1;
      }
      return options.enter?.from ?? .94;
    }

    const exitEl = resolveElement(options.exit?.el);
    const exitTo = options.exit?.to ?? 1.45;
    if (exitEl && options.exit) {
      touch(exitEl);
      exitEl.style.transformOrigin = options.exit.origin || "50% 50%";
    }

    const fades = resolveElement(options.fade) || [];
    for (const el of (Array.isArray(fades) ? fades : [fades])) {
      if (!el?.style) continue;
      touch(el);
      el.style.transition = "opacity .25s ease";
      el.style.opacity = "0";
    }

    let enterEl = null;
    let swapped = false;
    let ascendLayer = null;

    function drawFog(progress,density) {
      if (!ctx) return;
      const w=canvas.width, h=canvas.height;
      ctx.clearRect(0,0,w,h);
      if (density<=0) return;
      const zoom=1+progress*.55;
      const drift=progress*TILE*1.2;
      ctx.globalAlpha=density;
      for (const [tile,offsetX,offsetY] of [
        [tileA,0,drift],
        [tileB,TILE/2,-drift*.6],
      ]) {
        const size=TILE*zoom;
        const startX=offsetX-size;
        const startY=((offsetY%size)+size)%size-size;
        for(let y=startY;y<h+size;y+=size) {
          for(let x=startX;x<w+size;x+=size)
            ctx.drawImage(tile,x,y,size,size);
        }
      }
      ctx.globalAlpha=1;
    }

    const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));

    /** Ascent variant (home -> world map): the tall entry artwork pans up
     *  from its bottom-aligned framing to the cloud sea at its top, fog
     *  closes over the last stretch, the view swaps, and the usual descent
     *  settle clears into the new scene. options.ascend = {src, durationMs};
     *  options.durationMs times the descent half. */
    async function runAscend() {
      // The shared fog overlay normally leaves the fixed header strip
      // uncovered. During an ascent that strip would stay unfogged (a hard
      // horizontal edge) and the incoming top bar would pop in at the swap
      // while everything below is still white. Cover the full viewport for
      // this variant so the header fogs and clears with the rest.
      overlay.style.top = "0px";
      canvas.height = Math.max(2, Math.ceil(innerHeight * scale));
      const ascendMs = options.ascend.durationMs ?? 1050;
      ascendLayer = document.createElement("div");
      ascendLayer.style.cssText =
        "position:fixed;inset:0;z-index:5400;overflow:hidden;pointer-events:none;";
      const img = document.createElement("img");
      img.alt = "";
      img.setAttribute("aria-hidden", "true");
      img.style.cssText =
        "position:absolute;left:0;top:0;max-width:none;pointer-events:none;";
      img.src = options.ascend.src;
      ascendLayer.append(img);
      document.body.append(ascendLayer);
      try {
        await Promise.race([
          img.decode?.() ?? Promise.resolve(),
          new Promise(resolve => setTimeout(resolve, 900)),
        ]);
      } catch { /* framing falls back to the defaults below */ }
      const iw = img.naturalWidth || 1672;
      const ih = img.naturalHeight || 1500;
      const vw = innerWidth, vh = innerHeight;
      const s = Math.max(vw / iw, vh / ih);
      const w = Math.ceil(iw * s), h = Math.ceil(ih * s);
      img.style.width = `${w}px`;
      img.style.height = `${h}px`;
      const x = Math.round((vw - w) / 2);
      const yStart = Math.round(vh - h);
      img.style.transform = `translate3d(${x}px, ${yStart}px, 0)`;

      const aStart = performance.now();
      while (true) {
        const now = await nextFrame();
        const p = clamp01((now - aStart) / ascendMs);
        // Liftoff easing: starts at a brisk pace and keeps accelerating
        // (velocity 0.65x -> 1.35x of average) instead of the gentle
        // smoothstep used elsewhere; the fog swallows the abrupt end.
        const e = p * (.65 + .35 * p);
        const y = yStart * (1 - e);
        img.style.transform = `translate3d(${x}px, ${Math.round(y)}px, 0)`;
        const density = smoothstep((p - .5) / .5);
        veil.style.opacity = String(density);
        drawFog(.5 + p * .5, density);
        if (p >= 1) break;
      }
      veil.style.opacity = "1";
      await swap();
      swapped = true;
      ascendLayer.remove();
      ascendLayer = null;
      if (options.enter) {
        enterEl = resolveElement(options.enter.el);
        if (enterEl) {
          touch(enterEl);
          enterEl.style.transformOrigin = options.enter.origin || "50% 50%";
          enterEl.style.scale = String(resolveEnterFrom(enterEl));
          // Do not start the descent reveal until the incoming scene's own
          // artwork can actually paint; on a slow first load the fog would
          // otherwise clear onto an empty (dark) scene and the zoom would
          // play unseen. Capped so a stuck image never traps the transition.
          const sceneImg = enterEl.querySelector?.("img");
          if (sceneImg) {
            // "load" alone is not enough: the bytes can be in while the
            // bitmap is still unpainted, and the fog would clear onto a
            // dark scene. decode() resolves only once this element's
            // bitmap is ready to paint. Capped so it can never trap the
            // transition.
            await Promise.race([
              (sceneImg.decode?.() ?? Promise.resolve()).catch(() => {}),
              new Promise(resolve => setTimeout(resolve, 2000)),
            ]);
          }
        }
      }
      const hold = clamp01(options.enter?.hold ?? 0);
      const dStart = performance.now();
      while (true) {
        const now = await nextFrame();
        const p = clamp01((now - dStart) / durationMs);
        const density = 1 - smoothstep(clamp01((p - hold) / .55));
        veil.style.opacity = String(density);
        drawFog(1 - p * .3, density);
        if (enterEl && options.enter) {
          const from = resolveEnterFrom(enterEl);
          // The zoom deliberately lags the fog: it only starts once the
          // fog has thinned enough to see the scene (p .2) and runs to the
          // end, so the wide "fit" framing is actually visible instead of
          // passing behind full fog.
          const zoomP = clamp01((p - .2) / .8);
          enterEl.style.scale = String(from + (1 - from) * smoothstep(zoomP));
        }
        if (p >= 1) break;
      }
    }

    const start=performance.now();
    try {
      if (options.ascend?.src) {
        await runAscend();
        return;
      }
      while (true) {
        const now = await nextFrame();
        const progress = clamp01((now-start)/durationMs);
        const firstHalf = progress < .5;
        const half = firstHalf ? progress/.5 : (progress-.5)/.5;
        let density;
        if (firstHalf) {
          // The original lets the camera start approaching before fog arrives.
          const fogDelay = clamp01(options.fogDelay ?? .48);
          density=smoothstep((half-fogDelay)/Math.max(.001,1-fogDelay));
          if(exitEl)
            exitEl.style.scale=String(1+(exitTo-1)*smoothstep(half));
        } else {
          const hold=clamp01(options.enter?.hold ?? 0);
          density=1-smoothstep((half-hold)/Math.max(.001,1-hold));
          if(enterEl && options.enter) {
            const from=resolveEnterFrom(enterEl);
            enterEl.style.scale=String(from+(1-from)*smoothstep(half));
          }
        }
        veil.style.opacity=String(density);
        drawFog(progress,density);

        if(progress>=.5 && !swapped) {
          swapped=true;
          veil.style.opacity="1";
          await swap();
          if(options.enter) {
            enterEl=resolveElement(options.enter.el);
            if(enterEl) {
              touch(enterEl);
              enterEl.style.transformOrigin=options.enter.origin || "50% 50%";
              enterEl.style.scale=String(resolveEnterFrom(enterEl));
            }
          }
        }
        if(progress>=1) break;
      }
    } finally {
      // A failed navigation must never leave a fullscreen layer in place.
      restoreAll();
      ascendLayer?.remove();
      overlay.remove();
    }
  };
  inFlight=run().finally(()=>{inFlight=null;});
  return inFlight;
}

const frame = () => new Promise(resolve => requestAnimationFrame(resolve));

function waitForSceneArt(img, signal) {
  if (!img) return Promise.resolve();
  return new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    if (signal) {
      if (signal.aborted) return finish();
      signal.addEventListener("abort", finish, { once: true });
    }
    const timer = setTimeout(finish, 2500);
    const settle = () => { clearTimeout(timer); finish(); };
    if (img.complete && img.naturalWidth > 0) {
      (img.decode?.() ?? Promise.resolve()).then(settle, settle);
    } else {
      img.addEventListener("load", () => (img.decode?.() ?? Promise.resolve()).then(settle, settle), { once: true });
      img.addEventListener("error", settle, { once: true });
    }
  });
}

async function worldIntroFrames(duration, signal, paint) {
  const started = performance.now();
  let progress = 0;
  while (progress < 1 && !signal.aborted) {
    const now = await frame();
    if (signal.aborted) break;
    progress = clamp01((now - started) / duration);
    paint(progress);
  }
}

function paintWorldIntro(overlay, anchor, progress) {
  const screen = overlay.getBoundingClientRect();
  const pin = anchor.getBoundingClientRect();
  const x = screen.width * clamp01((pin.left + pin.width / 2 - screen.left) / screen.width);
  const y = screen.height * clamp01((pin.top + pin.height / 2 - screen.top) / screen.height);
  const reach = Math.hypot(Math.max(x, screen.width - x), Math.max(y, screen.height - y));
  const edgeWidth = Math.max(32, reach * .19);
  const opening = 8 + reach * 1.20 * smoothstep(progress);
  const light = 6 + reach * 1.23 * smoothstep(clamp01((progress - .075) / .925));
  const centerShade = .82 * (1 - smoothstep(clamp01(progress / .47)));
  const outerShade = .91 * (1 - smoothstep(clamp01((progress - .79) / .21)));
  const center = `${x}px ${y}px`;
  const openTo = Math.max(0, opening - edgeWidth);
  const lightTo = Math.max(0, light - edgeWidth);
  overlay.style.background = `radial-gradient(circle at ${center}, transparent ${openTo}px, #101a17 ${opening}px), ` +
    `radial-gradient(circle at ${center}, rgb(12 22 19 / ${centerShade}) ${lightTo}px, rgb(12 22 19 / ${outerShade}) ${light}px)`;
}

/** 主界面进入大地图的揭示转场（重绘地图组版本）：先压暗，再以当前
 * 所在地点为圆心径向揭开大地图。swap 必须返回大地图的 .map-viewport 元素。 */
export function revealWorldMap(swap) {
  if (inFlight) return inFlight;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return Promise.resolve().then(swap);
  }
  const run = async () => {
    const app = document.getElementById('app');
    const wasInert = app?.inert;
    const overlay = document.createElement('div');
    overlay.className = 'world-map-intro';
    overlay.dataset.phase = 'dim';
    overlay.setAttribute('aria-hidden', 'true');
    const controller = new AbortController();
    const {signal} = controller;
    const skip = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      controller.abort();
    };
    let viewport;
    document.body.append(overlay);
    if (app) app.inert = true;
    window.addEventListener('keydown', skip, true);
    try {
      await worldIntroFrames(190, signal, progress => { overlay.style.opacity = String(smoothstep(progress)); });
      overlay.style.opacity = '1';
      viewport = await swap();
      if (!viewport?.isConnected || signal.aborted) return;
      const art = viewport.querySelector('.map-camera-image');
      const anchor = viewport.querySelector('[aria-current="location"] .scene-gate__ink') ?? viewport;
      await waitForSceneArt(art, signal);
      overlay.dataset.phase = 'reveal';
      paintWorldIntro(overlay, anchor, 0);
      await worldIntroFrames(1450, signal, progress => paintWorldIntro(overlay, anchor, progress));
    } finally {
      controller.abort();
      window.removeEventListener('keydown', skip, true);
      overlay.remove();
      if (app) app.inert = wasInert;
      if (!wasInert && viewport?.isConnected) viewport.focus({preventScroll: true});
    }
  };
  inFlight = run().finally(() => { inFlight = null; });
  return inFlight;
}
