/**
 * World-map river FX V14.
 * Region-aware persistent flow traces:
 * - upper river: calmer + more stable to remove twitching;
 * - lower river: denser + faster to improve visible downstream flow.
 */
const CORE_WIDTH = 2048;
const CORE_HEIGHT = 1152;
const ASSET_ROOT = '/assets/scenes/map-style-c054/fx/';
const FRAME_MS = 1000 / 30;

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const lerp = (a, b, t) => a + (b - a) * t;
const mod = (n, span) => ((n % span) + span) % span;

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`地图河流素材加载失败: ${url}`));
    image.src = url;
  });
}

async function loadCenterline(url) {
  const response = await fetch(url, {credentials: 'same-origin'});
  if (!response.ok) throw new Error(`地图中心线请求失败: HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data.centerline_points) || data.centerline_points.length < 20) {
    throw new Error('地图河流中心线数据不完整');
  }
  return data.centerline_points;
}

function tempCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function readMask(image) {
  const canvas = tempCanvas(CORE_WIDTH, CORE_HEIGHT);
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) throw new Error('无法读取河流遮罩');
  context.drawImage(image, 0, 0, CORE_WIDTH, CORE_HEIGHT);
  const pixels = context.getImageData(0, 0, CORE_WIDTH, CORE_HEIGHT).data;
  const result = new Uint8Array(CORE_WIDTH * CORE_HEIGHT);
  for (let i = 0; i < result.length; i++) result[i] = pixels[i * 4];
  return result;
}

function sampleMask(mask, x, y) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= CORE_WIDTH || py >= CORE_HEIGHT) return 0;
  return mask[py * CORE_WIDTH + px] / 255;
}

function alphaMaskCanvas(image) {
  const canvas = tempCanvas(CORE_WIDTH, CORE_HEIGHT);
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) throw new Error('无法创建河岸羽化遮罩');
  ctx.drawImage(image, 0, 0, CORE_WIDTH, CORE_HEIGHT);
  const data = ctx.getImageData(0, 0, CORE_WIDTH, CORE_HEIGHT);
  for (let i = 0; i < data.data.length; i += 4) {
    const opacity = clamp((data.data[i] / 255 - 0.035) / 0.965, 0, 1);
    data.data[i] = 255;
    data.data[i + 1] = 255;
    data.data[i + 2] = 255;
    data.data[i + 3] = Math.round(opacity * opacity * (3 - 2 * opacity) * 255);
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

function hermitePoint(a, b, before, after, t) {
  const m0x = (b[0] - before[0]) * 0.37;
  const m0y = (b[1] - before[1]) * 0.37;
  const m1x = (after[0] - a[0]) * 0.37;
  const m1y = (after[1] - a[1]) * 0.37;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return [
    h00 * a[0] + h10 * m0x + h01 * b[0] + h11 * m1x,
    h00 * a[1] + h10 * m0y + h01 * b[1] + h11 * m1y,
  ];
}

function buildRiverPath(rawPoints, mask) {
  const src = rawPoints.filter(point =>
    Array.isArray(point) && point.length >= 2 &&
    Number.isFinite(point[0]) && Number.isFinite(point[1])
  );
  const rough = [];
  for (let i = 0; i < src.length - 1; i++) {
    const a = src[i];
    const b = src[i + 1];
    const before = src[Math.max(0, i - 1)];
    const after = src[Math.min(src.length - 1, i + 2)];
    const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const subdivisions = Math.max(2, Math.ceil(segment / 1.3));
    for (let j = 0; j < subdivisions; j++) {
      const t = j / subdivisions;
      const p = hermitePoint(a, b, before, after, t);
      const straight = [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t];
      rough.push(sampleMask(mask, p[0], p[1]) > 0.3 ? p : straight);
    }
  }
  rough.push(src[src.length - 1]);

  const cumulative = [0];
  for (let i = 1; i < rough.length; i++) {
    const d = Math.hypot(rough[i][0] - rough[i - 1][0], rough[i][1] - rough[i - 1][1]);
    cumulative.push(cumulative[cumulative.length - 1] + d);
  }
  const totalLength = cumulative[cumulative.length - 1];
  const step = 1.5;
  const sampleCount = Math.max(2, Math.floor(totalLength / step) + 1);
  const points = [];
  let j = 1;
  for (let i = 0; i < sampleCount; i++) {
    const target = Math.min(i * step, totalLength);
    while (j < cumulative.length - 1 && cumulative[j] < target) j++;
    const left = cumulative[j - 1];
    const right = cumulative[j];
    const t = (target - left) / Math.max(0.0001, right - left);
    points.push([
      rough[j - 1][0] + (rough[j][0] - rough[j - 1][0]) * t,
      rough[j - 1][1] + (rough[j][1] - rough[j - 1][1]) * t,
    ]);
  }

  const built = [];
  for (let i = 0; i < points.length; i++) {
    let x = points[i][0];
    let y = points[i][1];
    const p0 = points[Math.max(0, i - 2)];
    const p1 = points[Math.min(points.length - 1, i + 2)];
    let dx = p1[0] - p0[0];
    let dy = p1[1] - p0[1];
    const len = Math.max(0.0001, Math.hypot(dx, dy));
    dx /= len;
    dy /= len;
    const nx = -dy;
    const ny = dx;

    if (sampleMask(mask, x, y) < 0.48) {
      let best = 0;
      let shift = 0;
      for (let k = -8; k <= 8; k++) {
        const score = sampleMask(mask, x + nx * k, y + ny * k);
        if (score > best) { best = score; shift = k; }
      }
      x += nx * shift;
      y += ny * shift;
    }

    const measure = side => {
      let reached = 0;
      for (let distance = 0.8; distance <= 50; distance += 1.15) {
        const v = sampleMask(mask, x + nx * side * distance, y + ny * side * distance);
        if (v < 0.42) break;
        reached = distance;
      }
      return Math.max(0, reached - 1.7);
    };
    const plus = measure(1);
    const minus = measure(-1);
    built.push({x, y, nx, ny, plus, minus});
  }
  return {samples: built, length: (built.length - 1) * step, step};
}

function pointAt(path, s, lane, phase, seed, wanderScale) {
  if (s < 0 || s > path.length) return null;
  const pos = s / path.step;
  const i = clamp(Math.floor(pos), 0, path.samples.length - 2);
  const t = pos - i;
  const a = path.samples[i];
  const b = path.samples[i + 1];
  const x = lerp(a.x, b.x, t);
  const y = lerp(a.y, b.y, t);

  let nx = lerp(a.nx, b.nx, t);
  let ny = lerp(a.ny, b.ny, t);
  const norm = Math.max(0.001, Math.hypot(nx, ny));
  nx /= norm;
  ny /= norm;

  const plus = lerp(a.plus, b.plus, t);
  const minus = lerp(a.minus, b.minus, t);
  const radius = lane >= 0 ? plus : minus;
  if (radius < 0.55) return null;

  const widthFactor = clamp((Math.min(plus, minus) - 1.2) / 10, 0.12, 1);
  const wander = (
    0.040 * Math.sin(s * 0.018 + phase) +
    0.016 * Math.sin(s * 0.043 + phase * 1.61 + seed) +
    0.010 * Math.sin(s * 0.078 + phase * 0.71 - seed * 0.8)
  ) * wanderScale * widthFactor;

  const fraction = clamp(lane + wander, -0.78, 0.78);
  const effectiveRadius = fraction >= 0 ? plus : minus;
  const offset = fraction * effectiveRadius * 0.82;
  return {x: x + nx * offset, y: y + ny * offset, radius: effectiveRadius};
}

function buildTraces(path) {
  const rand = makeRng(20261217);
  const L = path.length;
  const segments = [
    {
      name: 'upper',
      from: 0.00, to: 0.34,
      families: [
        {count: 14, minLen: 40, maxLen: 78, minSpeed: 6.5, maxSpeed: 10.0, minWidth: 1.00, maxWidth: 1.65, alpha: 0.34, wander: 0.30},
        {count: 22, minLen: 18, maxLen: 42, minSpeed: 5.5, maxSpeed: 8.8, minWidth: 0.70, maxWidth: 1.10, alpha: 0.28, wander: 0.22},
      ]
    },
    {
      name: 'middle',
      from: 0.30, to: 0.72,
      families: [
        {count: 16, minLen: 50, maxLen: 96, minSpeed: 8.5, maxSpeed: 13.0, minWidth: 1.15, maxWidth: 1.95, alpha: 0.42, wander: 0.55},
        {count: 26, minLen: 22, maxLen: 56, minSpeed: 8.0, maxSpeed: 13.8, minWidth: 0.80, maxWidth: 1.30, alpha: 0.32, wander: 0.46},
      ]
    },
    {
      name: 'lower',
      from: 0.66, to: 1.00,
      families: [
        {count: 20, minLen: 60, maxLen: 125, minSpeed: 12.0, maxSpeed: 18.0, minWidth: 1.35, maxWidth: 2.20, alpha: 0.54, wander: 0.62},
        {count: 30, minLen: 28, maxLen: 72, minSpeed: 13.0, maxSpeed: 20.5, minWidth: 0.90, maxWidth: 1.45, alpha: 0.41, wander: 0.52},
        {count: 18, minLen: 15, maxLen: 34, minSpeed: 15.0, maxSpeed: 23.0, minWidth: 0.62, maxWidth: 1.00, alpha: 0.30, wander: 0.44},
      ]
    }
  ];

  const traces = [];
  for (const segment of segments) {
    const start0 = L * segment.from;
    const start1 = L * segment.to;
    const span = start1 - start0;
    for (const spec of segment.families) {
      for (let i = 0; i < spec.count; i++) {
        traces.push({
          start: start0 + span * (i + rand()) / spec.count,
          length: spec.minLen + rand() * (spec.maxLen - spec.minLen),
          speed: spec.minSpeed + rand() * (spec.maxSpeed - spec.minSpeed),
          width: spec.minWidth + rand() * (spec.maxWidth - spec.minWidth),
          alpha: spec.alpha * (0.86 + 0.20 * rand()),
          lane: (rand() * 2 - 1) * 0.74,
          phase: rand() * Math.PI * 2,
          seed: rand() * Math.PI * 2,
          cyclePhase: rand() * Math.PI * 2,
          group: segment.name,
          wanderScale: spec.wander * (0.92 + 0.16 * rand()),
        });
      }
    }
  }
  return traces;
}

function drawSmoothStroke(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
}

function drawTrace(ctx, track, path, seconds, debug = false) {
  // Downstream slightly quicker and more visible; upstream calmer and steadier.
  const groupSpeedScale = track.group === 'upper' ? 0.92 : (track.group === 'lower' ? 1.10 : 1.0);
  const travel = track.speed * groupSpeedScale * (
    seconds + 0.12 * Math.sin(seconds * 0.32 + track.cyclePhase)
  );

  const cycle = path.length + track.length * 1.9;
  const head = mod(track.start + travel, cycle) - track.length * 0.75;
  const tail = head - track.length;
  const first = Math.max(0, tail);
  const last = Math.min(path.length, head);
  if (last - first < 7) return;

  const count = Math.max(10, Math.ceil((last - first) / 2.2));
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const s = first + (last - first) * i / count;
    const point = pointAt(path, s, track.lane, track.phase, track.seed, track.wanderScale);
    if (point) pts.push(point);
  }
  if (pts.length < 4) return;

  const ingress = clamp((head + 14) / 42, 0, 1);
  const egress = clamp((path.length - tail + 14) / 42, 0, 1);
  let alpha = track.alpha * ingress * egress;

  // Make lower river easier to read, upper river slightly gentler.
  if (track.group === 'lower') alpha *= 1.15;
  if (track.group === 'upper') alpha *= 0.92;
  if (alpha < 0.006) return;

  const firstPt = pts[0];
  const lastPt = pts[pts.length - 1];
  const gradient = ctx.createLinearGradient(firstPt.x, firstPt.y, lastPt.x, lastPt.y);
  const rgba = (r, g, b, a) => `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;

  if (debug) {
    gradient.addColorStop(0, rgba(255, 130, 20, 0));
    gradient.addColorStop(0.22, rgba(255, 130, 20, alpha));
    gradient.addColorStop(0.78, rgba(255, 130, 20, alpha));
    gradient.addColorStop(1, rgba(255, 130, 20, 0));
  } else {
    gradient.addColorStop(0, rgba(255, 246, 222, 0));
    gradient.addColorStop(0.20, rgba(255, 246, 222, alpha * 0.68));
    gradient.addColorStop(0.50, rgba(255, 250, 232, alpha));
    gradient.addColorStop(0.80, rgba(255, 246, 222, alpha * 0.62));
    gradient.addColorStop(1, rgba(255, 246, 222, 0));
  }

  drawSmoothStroke(ctx, pts);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = track.width * 1.95;
  ctx.strokeStyle = rgba(255, 233, 192, alpha * 0.12);
  ctx.stroke();

  drawSmoothStroke(ctx, pts);
  ctx.lineWidth = track.width;
  ctx.strokeStyle = gradient;
  ctx.stroke();
}

export function mountMapFx({
  scene, width, height, contentBounds, assetRoot = ASSET_ROOT,
}) {
  if (!scene || !contentBounds || width <= 0 || height <= 0 ||
      contentBounds.width !== CORE_WIDTH || contentBounds.height !== CORE_HEIGHT) {
    return null;
  }

  const canvas = tempCanvas(CORE_WIDTH, CORE_HEIGHT);
  canvas.className = 'map-fx-canvas map-fx-canvas--river';
  canvas.dataset.mapFx = 'river-tracks';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute',
    left: `${contentBounds.x / width * 100}%`,
    top: `${contentBounds.y / height * 100}%`,
    width: `${contentBounds.width / width * 100}%`,
    height: `${contentBounds.height / height * 100}%`,
    zIndex: '2',
    pointerEvents: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
    display: 'block',
  });
  scene.append(canvas);

  const ctx = canvas.getContext('2d', {alpha: true, desynchronized: true});
  if (!ctx) {
    canvas.remove();
    return null;
  }

  const debug = new URLSearchParams(window.location.search).get('mapFxDebug') === '1';
  const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
  let reducedMotion = Boolean(reduceQuery?.matches);
  let focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  let disposed = false;
  let ready = false;
  let path = null;
  let traces = [];
  let alphaMask = null;
  let raf = null;
  let time = 0;
  let previous = null;
  let lastDraw = 0;
  const suspended = new Set();

  function stop() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    previous = null;
  }

  function draw(seconds) {
    if (!ready || disposed) return;
    ctx.clearRect(0, 0, CORE_WIDTH, CORE_HEIGHT);
    if (debug) {
      ctx.fillStyle = 'rgba(16,196,219,0.43)';
      ctx.fillRect(0, 0, CORE_WIDTH, CORE_HEIGHT);
    } else {
      for (const trace of traces) drawTrace(ctx, trace, path, seconds);
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(alphaMask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }

  function canRun() {
    return ready && !disposed && !document.hidden && focused &&
           !reducedMotion && suspended.size === 0;
  }

  function tick(timestamp) {
    raf = null;
    if (!canRun()) return;
    if (previous !== null) {
      const elapsed = clamp((timestamp - previous) / 1000, 0, 0.05);
      time += elapsed;
    }
    previous = timestamp;
    if (timestamp - lastDraw >= FRAME_MS) {
      draw(time);
      lastDraw = timestamp;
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

  function blur() { focused = false; stop(); }
  function focus() {
    focused = true;
    if (reducedMotion) draw(0);
    else schedule();
  }
  function motionChanged() {
    reducedMotion = Boolean(reduceQuery?.matches);
    stop();
    if (reducedMotion) draw(0);
    else schedule();
  }

  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('blur', blur);
  window.addEventListener('focus', focus);
  if (reduceQuery?.addEventListener) {
    reduceQuery.addEventListener('change', motionChanged);
  } else {
    reduceQuery?.addListener?.(motionChanged);
  }

  const root = assetRoot.endsWith('/') ? assetRoot : `${assetRoot}/`;
  Promise.all([
    loadImage(`${root}river-mask-core.png?v=river-fx-14`),
    loadImage(`${root}river-mask-soft.png?v=river-fx-14`),
    loadCenterline(`${root}river-centerline-points.json?v=river-fx-14`),
  ]).then(([coreImage, softImage, centerline]) => {
    if (disposed) return;
    try {
      const mask = readMask(coreImage);
      path = buildRiverPath(centerline, mask);
      traces = buildTraces(path);
      alphaMask = alphaMaskCanvas(softImage);
      ready = true;
      canvas.dataset.ready = 'true';
      canvas.dataset.traces = String(traces.length);
      draw(0);
      schedule();
      console.info('[map-fx] river track renderer v14 ready', {
        traces: traces.length,
        pathLength: Math.round(path.length),
        reducedMotion,
      });
    } catch (error) {
      console.warn('[map-fx] River track initialization failed:', error);
      canvas.style.display = 'none';
    }
  }).catch(error => {
    if (!disposed) {
      console.warn('[map-fx] River assets could not be loaded:', error);
      canvas.style.display = 'none';
    }
  });

  return {
    suspend, resume,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', focus);
      if (reduceQuery?.removeEventListener) {
        reduceQuery.removeEventListener('change', motionChanged);
      } else {
        reduceQuery?.removeListener?.(motionChanged);
      }
      canvas.remove();
      traces = [];
      path = null;
      alphaMask = null;
    }
  };
}
