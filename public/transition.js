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

    const start=performance.now();
    const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    try {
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
            const from=options.enter.from ?? .94;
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
              enterEl.style.scale=String(options.enter.from ?? .94);
            }
          }
        }
        if(progress>=1) break;
      }
    } finally {
      // A failed navigation must never leave a fullscreen layer in place.
      restoreAll();
      overlay.remove();
    }
  };
  inFlight=run().finally(()=>{inFlight=null;});
  return inFlight;
}
