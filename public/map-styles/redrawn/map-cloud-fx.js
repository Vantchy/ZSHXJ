/**
 * ZSHXJ Cloud FX V5 — visible, moving cloud banks with moving inner wisps.
 *
 * Design goal: readable cloud motion WITHOUT increasing overall fog coverage.
 * The cloud field is independent of the river V14 code and follows the
 * camera's 2048x1152 map core. Canvas2D is used uniformly on all browsers.
 */
const MAP_WIDTH = 2048;
const MAP_HEIGHT = 1152;
const DRAW_WIDTH = 768;
const DRAW_HEIGHT = 432;
const FRAME_MS = 1000 / 20;
const ASSET_ROOT = '/assets/scenes/map-style-c054/fx/';
const ATLAS_WIDTH = 480;
const ATLAS_HEIGHT = 200;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fract = n => n - Math.floor(n);
function smoothstep(a, b, value) {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`[map-cloud] Asset load failed: ${url}`));
    image.src = url;
  });
}

function createMask(source) {
  const canvas = document.createElement('canvas');
  canvas.width = DRAW_WIDTH;
  canvas.height = DRAW_HEIGHT;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, DRAW_WIDTH, DRAW_HEIGHT);
  const data = ctx.getImageData(0, 0, DRAW_WIDTH, DRAW_HEIGHT);
  for (let i = 0; i < data.data.length; i += 4) {
    const alpha = data.data[i];
    data.data[i] = 255;
    data.data[i + 1] = 255;
    data.data[i + 2] = 255;
    data.data[i + 3] = alpha;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/**
 * 22 geographically distributed banks. Coordinates and dimensions use
 * the original 2048x1152 artwork (never the viewport's CSS pixels).
 *
 * A bank always travels in one direction through a soft entry/exit envelope,
 * rather than ping-ponging or being reset while fully visible.
 *
 * Atlas rows hold distinct main cloud bodies and delicate inner cloud wisps.
 */
const BANKS = [
  // centerX,centerY, width,height, velocityX,velocityY, travel, phase, index, alpha, tilt
  {x: 145, y: 158, w: 345, h: 122, vx: 14.5, vy: -0.8, travel: 330, phase: .34, tile: 0, alpha: .78, tilt: -.08},
  {x: 425, y: 298, w: 412, h: 150, vx: 19.0, vy: -1.1, travel: 380, phase: .56, tile: 1, alpha: .88, tilt:  .035},
  {x: 736, y: 358, w: 370, h: 168, vx: 22.0, vy: -0.7, travel: 345, phase: .48, tile: 2, alpha: .85, tilt:  .18},
  {x: 915, y: 145, w: 415, h: 120, vx: 14.0, vy: -0.6, travel: 360, phase: .67, tile: 3, alpha: .73, tilt: -.065},
  {x: 322, y: 622, w: 354, h: 144, vx: 17.5, vy: -0.8, travel: 320, phase: .41, tile: 4, alpha: .76, tilt: -.20},
  {x: 228, y: 810, w: 405, h: 170, vx: 21.0, vy: -0.5, travel: 360, phase: .59, tile: 5, alpha: .81, tilt: -.095},
  {x: 646, y: 1018,w: 420, h: 142, vx: 18.0, vy: -0.4, travel: 330, phase: .46, tile: 1, alpha: .72, tilt:  .015},

  // V4 new layers: spread across distant peaks, eastern valleys and coastal hills.
  {x: 230, y: 90, w: 285, h: 82, vx: 10.8, vy: -0.22, travel: 292, phase: 0.51, tile: 2, alpha: 0.56, tilt: -0.035}, // northwest distance
  {x: 585, y: 102, w: 318, h: 97, vx: 12.3, vy: -0.22, travel: 320, phase: 0.19, tile: 4, alpha: 0.52, tilt: 0.018}, // north mountain pass
  {x: 1162, y: 108, w: 305, h: 92, vx: 12.1, vy: -0.18, travel: 302, phase: 0.42, tile: 5, alpha: 0.51, tilt: -0.028}, // north-central distance
  {x: 1430, y: 120, w: 300, h: 94, vx: 12.6, vy: -0.22, travel: 310, phase: 0.69, tile: 0, alpha: 0.53, tilt: 0.037}, // northeast ridges
  {x: 1705, y: 116, w: 300, h: 100, vx: 10.2, vy: -0.19, travel: 322, phase: 0.29, tile: 3, alpha: 0.45, tilt: 0.029}, // far northeast coast
  {x: 1080, y: 275, w: 358, h: 138, vx: 15.9, vy: -0.34, travel: 346, phase: 0.33, tile: 4, alpha: 0.63, tilt: -0.052}, // northeast hills
  {x: 1330, y: 260, w: 315, h: 116, vx: 17.1, vy: -0.28, travel: 322, phase: 0.66, tile: 2, alpha: 0.57, tilt: 0.061}, // eastern fields high
  {x: 1595, y: 352, w: 355, h: 128, vx: 18.5, vy: -0.42, travel: 350, phase: 0.42, tile: 5, alpha: 0.59, tilt: -0.035}, // coastal villages
  {x: 1855, y: 305, w: 290, h: 111, vx: 14.6, vy: -0.19, travel: 320, phase: 0.58, tile: 0, alpha: 0.44, tilt: 0.03}, // outer coast air
  {x: 1095, y: 499, w: 362, h: 148, vx: 18.2, vy: -0.42, travel: 345, phase: 0.61, tile: 1, alpha: 0.63, tilt: 0.022}, // central wooded hills
  {x: 1420, y: 559, w: 390, h: 142, vx: 19.3, vy: -0.48, travel: 378, phase: 0.27, tile: 3, alpha: 0.6, tilt: -0.055}, // eastern cultivated country
  {x: 1758, y: 594, w: 342, h: 127, vx: 17.0, vy: -0.37, travel: 335, phase: 0.75, tile: 2, alpha: 0.52, tilt: 0.027}, // lower coastal inlet
  {x: 1228, y: 727, w: 386, h: 122, vx: 20.1, vy: -0.55, travel: 340, phase: 0.39, tile: 5, alpha: 0.47, tilt: -0.033}, // central river eastern plain
  {x: 1500, y: 997, w: 396, h: 130, vx: 19.2, vy: -0.46, travel: 366, phase: 0.56, tile: 4, alpha: 0.51, tilt: 0.028}, // southeast foothills
  {x: 1845, y: 1034, w: 352, h: 125, vx: 16.6, vy: -0.32, travel: 342, phase: 0.22, tile: 1, alpha: 0.45, tilt: -0.044}, // southeast coastal foothills

  // V5: additional light cloud banks to prevent empty gaps over village belts and plains.
  {x: 820, y: 195, w: 320, h: 100, vx: 14.0, vy: -0.24, travel: 320, phase: 0.14, tile: 2, alpha: 0.45, tilt: -0.025}, // north-central village belt
  {x: 1110, y: 215, w: 320, h: 106, vx: 15.5, vy: -0.25, travel: 330, phase: 0.63, tile: 4, alpha: 0.49, tilt: 0.028}, // upper plain settlements
  {x: 1390, y: 325, w: 330, h: 115, vx: 16.5, vy: -0.31, travel: 350, phase: 0.31, tile: 0, alpha: 0.52, tilt: -0.045}, // eastern village ridge
  {x: 1690, y: 420, w: 340, h: 118, vx: 17.2, vy: -0.35, travel: 350, phase: 0.72, tile: 5, alpha: 0.48, tilt: 0.035}, // coastal village fields
  {x: 1900, y: 515, w: 300, h: 100, vx: 15.8, vy: -0.24, travel: 330, phase: 0.45, tile: 1, alpha: 0.43, tilt: -0.018}, // far eastern hamlets
  {x: 1030, y: 430, w: 320, h: 110, vx: 15.3, vy: -0.28, travel: 330, phase: 0.81, tile: 3, alpha: 0.47, tilt: 0.042}, // middle valley hamlets
  {x: 1260, y: 555, w: 330, h: 115, vx: 17.5, vy: -0.34, travel: 340, phase: 0.22, tile: 1, alpha: 0.5, tilt: -0.031}, // central cultivated villages
  {x: 1540, y: 625, w: 350, h: 125, vx: 18.5, vy: -0.38, travel: 360, phase: 0.58, tile: 4, alpha: 0.49, tilt: 0.046}, // eastern wooded settlements
  {x: 1850, y: 720, w: 310, h: 110, vx: 17.0, vy: -0.29, travel: 340, phase: 0.36, tile: 2, alpha: 0.44, tilt: -0.022}, // lower coast villages
  {x: 1280, y: 735, w: 340, h: 118, vx: 17.6, vy: -0.38, travel: 350, phase: 0.67, tile: 5, alpha: 0.45, tilt: 0.018}, // southeast of main city
  {x: 1480, y: 850, w: 345, h: 120, vx: 18.8, vy: -0.43, travel: 360, phase: 0.25, tile: 0, alpha: 0.5, tilt: -0.036}, // southern village plain
  {x: 1730, y: 935, w: 355, h: 125, vx: 17.6, vy: -0.35, travel: 360, phase: 0.79, tile: 3, alpha: 0.47, tilt: 0.029}, // southeast foothill hamlets
  {x: 1280, y: 1040, w: 320, h: 100, vx: 16.2, vy: -0.27, travel: 330, phase: 0.48, tile: 2, alpha: 0.43, tilt: -0.02}, // southern mountain villages
  {x: 650, y: 520, w: 310, h: 112, vx: 15.0, vy: -0.27, travel: 320, phase: 0.53, tile: 4, alpha: 0.45, tilt: 0.052}, // western valley village fringe
];

function drawBank(ctx, atlas, bank, seconds, strength, phaseOffset, weight) {
  const progress = fract(bank.phase + seconds * bank.vx / bank.travel + phaseOffset);
  // The cloud becomes transparent before it wraps to its starting location.
  const entrance = smoothstep(0.01, 0.17, progress);
  const exit = 1.0 - smoothstep(0.81, 0.99, progress);
  const fade = entrance * exit;
  if (fade < 0.004) return;

  const driftX = (progress - 0.5) * bank.travel;
  // Keep the small vertical wind bounded across each fade-out/re-entry cycle.
  const driftY = (progress - 0.5) * bank.travel * (bank.vy / bank.vx);
  const centerX = (bank.x + driftX) * (DRAW_WIDTH / MAP_WIDTH);
  const centerY = (bank.y + driftY) * (DRAW_HEIGHT / MAP_HEIGHT);

  const width = bank.w * (DRAW_WIDTH / MAP_WIDTH);
  const height = bank.h * (DRAW_HEIGHT / MAP_HEIGHT);
  const tile = (bank.tile + (phaseOffset > 0 ? 3 : 0)) % 6;
  const baseAlpha = Math.min(0.95, bank.alpha * strength * 0.68 * fade * weight);
  const breath = 1 + 0.019 * Math.sin(seconds * 0.51 + bank.tile);
  const vertical = 1 + 0.037 * Math.sin(seconds * 0.30 + bank.phase * 6.0);

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(bank.tilt + 0.008 * Math.sin(seconds * 0.32 + tile));
  ctx.scale(breath, vertical);

  // Translucent outer contour; a 6-variant procedural atlas, not one white PNG.
  ctx.globalAlpha = baseAlpha;
  ctx.drawImage(
    atlas, tile * ATLAS_WIDTH, 0, ATLAS_WIDTH, ATLAS_HEIGHT,
    -width / 2, -height / 2, width, height
  );

  // Fine veils follow at a slightly different drift. Their clear edges and
  // independent motion reveal the cloud's internal structure at map scale.
  const innerDriftX = Math.sin(seconds * .34 + tile * 1.7) * 7.2
                    + Math.sin(seconds * .13 + tile * .91) * 4.6;
  const innerDriftY = Math.sin(seconds * .23 + tile) * 2.1;
  const innerShiftX = innerDriftX * (DRAW_WIDTH / MAP_WIDTH);
  const innerShiftY = innerDriftY * (DRAW_HEIGHT / MAP_HEIGHT);
  ctx.globalAlpha = Math.min(0.9, baseAlpha * 0.91);
  ctx.drawImage(
    atlas, tile * ATLAS_WIDTH, ATLAS_HEIGHT, ATLAS_WIDTH, ATLAS_HEIGHT,
    -width / 2 + innerShiftX, -height / 2 + innerShiftY, width, height
  );
  ctx.restore();
}

export function mountMapCloudFx({
  scene, width, height, contentBounds, assetRoot = ASSET_ROOT,
}) {
  if (!scene || !contentBounds || width <= 0 || height <= 0 ||
      contentBounds.width !== MAP_WIDTH || contentBounds.height !== MAP_HEIGHT) {
    return null;
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get('mapCloudOff') === '1') return null;
  const requestedStrength = Number(params.get('mapCloudStrength'));
  // The user's approved visual density was V2 at 1.3.
  const strength = params.has('mapCloudStrength') && Number.isFinite(requestedStrength)
    ? clamp(requestedStrength, 0.3, 1.65) : 1.3;
  const debug = params.get('mapCloudDebug') === '1';

  const canvas = document.createElement('canvas');
  canvas.width = DRAW_WIDTH;
  canvas.height = DRAW_HEIGHT;
  canvas.className = 'map-cloud-fx-canvas';
  canvas.dataset.mapCloudFx = 'v5';
  canvas.dataset.state = 'loading';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute',
    left: `${contentBounds.x / width * 100}%`,
    top: `${contentBounds.y / height * 100}%`,
    width: `${contentBounds.width / width * 100}%`,
    height: `${contentBounds.height / height * 100}%`,
    display: 'block',
    pointerEvents: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
    zIndex: '1',
  });
  scene.append(canvas);

  const ctx = canvas.getContext('2d', {
    alpha: true, desynchronized: true,
  });
  if (!ctx) {
    canvas.remove();
    console.warn('[map-cloud] 2D rendering unavailable');
    return null;
  }

  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
  let reducedMotion = Boolean(motionQuery?.matches);
  let focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  let disposed = false;
  let ready = false;
  let raf = null;
  let previous = null;
  let lastFrame = 0;
  let elapsed = 0;
  let regionMask = null;
  let atlas = null;
  const suspended = new Set();

  function stop() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    previous = null;
    if (ready && !disposed) {
      canvas.dataset.state = reducedMotion ? 'reduced-motion' : 'paused';
    }
  }

  function draw(seconds) {
    if (!ready || disposed || !regionMask || !atlas) return;
    ctx.clearRect(0, 0, DRAW_WIDTH, DRAW_HEIGHT);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (debug) {
      ctx.fillStyle = 'rgba(31,195,224,0.83)';
      ctx.fillRect(0, 0, DRAW_WIDTH, DRAW_HEIGHT);
    } else {
      for (const bank of BANKS) {
        // Per-zone replacement clouds fill the transition when one cloud
        // leaves the valley. Neither bank jumps while it is visible.
        const progress = fract(bank.phase + seconds * bank.vx / bank.travel);
        const ingress = smoothstep(0.01, 0.17, progress);
        const egress = 1 - smoothstep(0.81, 0.99, progress);
        const mainFade = ingress * egress;
        drawBank(ctx, atlas, bank, seconds, strength, 0.0, 1.0);
        drawBank(ctx, atlas, bank, seconds, strength, 0.5, (1-mainFade) * 0.90);
      }
    }
    // The mask is geographic, not an animated image. It prevents clouds from
    // crossing into the central cities, roads and playable location buttons.
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(regionMask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    canvas.dataset.elapsed = seconds.toFixed(1);
  }

  function canRun() {
    return ready && !disposed && !reducedMotion && !document.hidden &&
      focused && suspended.size === 0;
  }

  function tick(timestamp) {
    raf = null;
    if (!canRun()) return;
    if (previous !== null) elapsed += clamp((timestamp - previous) / 1000, 0, 0.06);
    previous = timestamp;
    if (timestamp - lastFrame >= FRAME_MS) {
      draw(elapsed);
      lastFrame = timestamp;
      canvas.dataset.state = 'playing';
    }
    raf = requestAnimationFrame(tick);
  }

  function schedule() {
    if (canRun() && raf === null) {
      previous = null;
      raf = requestAnimationFrame(tick);
    }
  }

  function suspend(reason = 'manual') {
    suspended.add(reason);
    stop();
  }

  function resume(reason = 'manual') {
    suspended.delete(reason);
    schedule();
  }

  function visibilityChanged() {
    if (document.hidden) stop();
    else if (reducedMotion) draw(0);
    else schedule();
  }

  function onBlur() { focused = false; stop(); }
  function onFocus() {
    focused = true;
    if (reducedMotion) draw(0);
    else schedule();
  }
  function onMotionChange() {
    reducedMotion = Boolean(motionQuery?.matches);
    stop();
    if (reducedMotion) draw(0);
    else schedule();
  }

  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  if (motionQuery?.addEventListener) {
    motionQuery.addEventListener('change', onMotionChange);
  } else {
    motionQuery?.addListener?.(onMotionChange);
  }

  const root = assetRoot.endsWith('/') ? assetRoot : `${assetRoot}/`;
  Promise.all([
    loadImage(`${root}cloud-region-mask.png?v=cloud-fx-5`),
    loadImage(`${root}cloud-bank-atlas.png?v=cloud-fx-5`),
  ]).then(([maskImage, atlasImage]) => {
    if (disposed) return;
    regionMask = createMask(maskImage);
    atlas = atlasImage;
    if (!regionMask) throw new Error('Unable to create cloud region mask');
    ready = true;
    canvas.dataset.ready = 'true';
    canvas.dataset.renderer = 'canvas2d-v5';
    draw(0);
    if (reducedMotion) canvas.dataset.state = 'reduced-motion';
    else schedule();
    console.info('[map-cloud] Cloud FX V5 ready', {
      renderer: 'canvas2d-v5',
      banks: BANKS.length,
      addedBanks: 29,
      strength,
      reducedMotion
    });
  }).catch(error => {
    if (disposed) return;
    canvas.dataset.state = 'error';
    canvas.style.display = 'none';
    console.warn('[map-cloud] Cloud FX V5 asset error', error);
  });

  return {
    suspend, resume,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      if (motionQuery?.removeEventListener) {
        motionQuery.removeEventListener('change', onMotionChange);
      } else {
        motionQuery?.removeListener?.(onMotionChange);
      }
      regionMask = null;
      atlas = null;
      canvas.remove();
    }
  };
}
