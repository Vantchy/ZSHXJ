import { mapContentRect, mapMarkerPercent } from './map-camera-geometry.js';
import { landmarkTraces } from './map-landmarks.js?v=jade-inlay-3';

function contains(points, x, y) {
  let inside = false;
  let previous = points.at(-1);
  for (const next of points) {
    const [ax, ay] = previous;
    const [bx, by] = next;
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    previous = next;
  }
  return inside;
}

function touches({traces, bounds}, x, y) {
  const ax = x * traces.width, ay = y * traces.height;
  if (ax < bounds.x - 3 || ay < bounds.y - 3 ||
      ax > bounds.x + bounds.width + 3 || ay > bounds.y + bounds.height + 3) return false;
  for (const [weight, ...points] of traces.marks) {
    if (!weight && contains(points, ax, ay)) return true;
    const reach = weight / 2 + 5;
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i - 1];
      const dx = points[i][0] - x1, dy = points[i][1] - y1;
      const t = Math.min(1, Math.max(0, ((ax - x1) * dx + (ay - y1) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(ax - x1 - dx * t, ay - y1 - dy * t) <= reach) return true;
    }
  }
  return false;
}

const unit = value => Math.max(0, Math.min(1, value));

function traceBounds({marks, width, height}) {
  const points = marks.flatMap(([, ...points]) => points);
  const margin = Math.max(...marks.map(([weight]) => weight / 2)) + 3;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.max(0, Math.min(...xs) - margin);
  const y = Math.max(0, Math.min(...ys) - margin);
  return {
    x, y,
    width: Math.min(width, Math.max(...xs) + margin) - x,
    height: Math.min(height, Math.max(...ys) + margin) - y,
  };
}

function drawGuides(canvas, traces, bounds, rim = false) {
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return null;
  const sx = canvas.width / bounds.width;
  const sy = canvas.height / bounds.height;
  ctx.setTransform(sx, 0, 0, sy, -bounds.x * sx, -bounds.y * sy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.filter = rim ? 'none' : 'blur(.65px)';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  for (const [weight, first, ...points] of traces.marks) {
    if (rim && weight) continue;
    ctx.beginPath();
    ctx.moveTo(...first);
    for (const point of points) ctx.lineTo(...point);
    if (!weight) ctx.closePath();
    if (rim || weight) {
      ctx.lineWidth = rim ? 1 : weight * .83;
      ctx.stroke();
    } else ctx.fill();
  }
  ctx.resetTransform();
  return ctx;
}

function mapCrop(traces, core, width, height, bounds) {
  return {
    x: (core.x + bounds.x * core.width / traces.width) / width,
    y: (core.y + bounds.y * core.height / traces.height) / height,
    width: bounds.width * core.width / traces.width / width,
    height: bounds.height * core.height / traces.height / height,
  };
}

function drawMasks(art, {traces, bounds}, core, width, height) {
  if (!art.naturalWidth || !art.naturalHeight) return null;
  const crop = mapCrop(traces, core, width, height, bounds);
  const ratio = Math.min(2.55, 542 / Math.max(bounds.width, bounds.height));
  const canvas = document.createElement('canvas');
  const w = canvas.width = Math.max(2, Math.ceil(bounds.width * ratio));
  const h = canvas.height = Math.max(2, Math.ceil(bounds.height * ratio));
  const rimCanvas = document.createElement('canvas');
  rimCanvas.width = w;
  rimCanvas.height = h;
  const ctx = drawGuides(canvas, traces, bounds);
  const rimCtx = drawGuides(rimCanvas, traces, bounds, true);
  if (!ctx || !rimCtx) return null;
  const guide = ctx.getImageData(0, 0, w, h);
  const contour = rimCtx.getImageData(0, 0, w, h);

  const texture = document.createElement('canvas');
  texture.width = w;
  texture.height = h;
  const tex = texture.getContext('2d', {willReadFrequently: true});
  if (!tex) return null;
  tex.drawImage(art, crop.x * art.naturalWidth, crop.y * art.naturalHeight,
    crop.width * art.naturalWidth, crop.height * art.naturalHeight, 0, 0, w, h);
  const original = tex.getImageData(0, 0, w, h).data;
  const luma = new Float32Array(w * h);
  for (let i = 0; i < luma.length; i++) {
    const j = i * 4;
    luma[i] = (original[j] * .22 + original[j + 1] * .67 + original[j + 2] * .11) / 255;
  }
  for (let i = 0; i < luma.length; i++) {
    const j = i * 4;
    const fill = guide.data[j + 3] / 255;
    const line = contour.data[j + 3] / 255;
    if (!fill && !line) continue;
    // Highlight the painted edge in the traced area. Base colours and
    // shadows remain in the source image. Only closed faces get a drawn rim.
    const x = i % w;
    const dx = luma[x < w - 1 ? i + 1 : i] - luma[x > 0 ? i - 1 : i];
    const dy = luma[i + w < luma.length ? i + w : i] - luma[i >= w ? i - w : i];
    const edge = unit((Math.hypot(dx, dy) - .022) * 7.7);
    const lit = unit((luma[i] - .13) / .58);
    guide.data[j + 3] = Math.round(255 * fill * (.37 + .37 * lit + .13 * edge));
    contour.data[j + 3] = Math.round(255 * Math.max(line * (.31 + edge * .42), fill * edge * (.30 + .46 * lit)));
  }
  ctx.putImageData(guide, 0, 0);
  rimCtx.putImageData(contour, 0, 0);
  return {
    body: 'url(' + canvas.toDataURL() + ')',
    rim: 'url(' + rimCanvas.toDataURL() + ')',
    size: crop.width * 100 + '% ' + crop.height * 100 + '%',
    position: crop.x / (1 - crop.width) * 100 + '% ' + crop.y / (1 - crop.height) * 100 + '%',
  };
}

function element(parent, className) {
  const node = document.createElement('div');
  node.className = className;
  parent.append(node);
  return node;
}

export function mountTerrainHighlights({ viewport, scene, art, markers, width, height, contentBounds }) {
  const core = mapContentRect(width, height, contentBounds);
  const worldMap = Boolean(contentBounds);
  const buttons = new Map(Array.from(scene.querySelectorAll?.('.scene-gate') || [], button =>
    [button.getAttribute('data-marker-id'), button]));
  const areas = new Map();
  for (const marker of markers) {
    const traces = landmarkTraces(marker.id, worldMap);
    if (!traces) continue;
    const anchor = mapMarkerPercent(marker, width, height, contentBounds);
    const stops = traces.marks.flatMap(([, ...points]) => points.map(([x]) =>
      (core.x + x * core.width / traces.width) / width * 100));
    const left = Math.min(...stops);
    const span = Math.max(...stops) - left;
    areas.set(marker.id, { marker, traces, bounds: traceBounds(traces), anchor, left, span, masks: null });
  }
  if (!areas.size) return null;

  const layer = element(scene, 'map-terrain');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--terrain-image', 'url(' + JSON.stringify(art.src) + ')');
  // Leave the transformed camera stacking context so neither a pin nor its
  // seal can paint over a letter. The caption still tracks the same anchor.
  const captions = element(viewport, 'map-terrain-labels');
  captions.setAttribute('aria-hidden', 'true');
  const sign = element(captions, 'map-terrain__name');
  sign.hidden = true;
  const title = element(sign, 'map-terrain__title');
  title.classList.add('ui-seal-title');
  const detail = element(sign, 'map-terrain__detail');
  // Keep both sets of landmarks anchored during the cross-fade.
  const patches = Array.from({ length: 2 }, () => {
    const patch = element(layer, 'map-terrain__patch');
    element(patch, 'map-terrain__cutout');
    const rim = element(patch, 'map-terrain__rim');
    element(rim, 'map-terrain__sweep');
    return { patch, area: null };
  });
  let active = null;
  let focused = null;
  let pointed = null;
  let slot = 0;
  let timer = null;
  let pending = null;
  let pointer = null;

  function overlaps(l, t, w, h, rect) {
    return Boolean(rect && l + w + 8 > rect.left && l < rect.right + 8 &&
      t + h + 8 > rect.top && t < rect.bottom + 8);
  }

  function positionSign() {
    if (sign.hidden || !active) return;
    const view = viewport.getBoundingClientRect();
    const map = scene.getBoundingClientRect();
    const x = map.left + active.anchor.x / 100 * map.width;
    const y = map.top + active.anchor.y / 100 * map.height;
    const rect = sign.getBoundingClientRect();
    const header = document.querySelector?.('#app .room-topbar')?.getBoundingClientRect();
    const taskbar = document.querySelector?.('#app .room-map-taskbar')?.getBoundingClientRect();
    const leftEdge = view.left + 10;
    const rightEdge = view.right - rect.width - 10;
    const topEdge = Math.max(view.top, header?.bottom ?? view.top) + 12;
    const bottomEdge = view.bottom - rect.height - 12;
    const left = Math.max(leftEdge, Math.min(rightEdge, x - rect.width / 2));
    const below = y + 20;
    const above = y - rect.height - (active.marker.currentLocator ? 53 : 19);
    const options = [[left, below], [left, above], [x + 28, y - rect.height / 2],
      [x - rect.width - 28, y - rect.height / 2]];
    if (taskbar) {
      options.push([taskbar.right + 12, Math.max(topEdge, below)]);
      options.push([left, Math.max(taskbar.bottom + 12, below)]);
    }
    const placed = options.find(([l, t]) =>
      l >= leftEdge && l <= rightEdge && t >= topEdge && t <= bottomEdge &&
      !overlaps(l, t, rect.width, rect.height, taskbar) &&
      !overlaps(l, t, rect.width, rect.height, pointer),
    );
    const [placedX, placedY] = placed || [left, Math.max(topEdge, Math.min(bottomEdge, below))];
    sign.style.visibility = x >= view.left && x <= view.right &&
      y >= view.top && y <= view.bottom ? '' : 'hidden';
    sign.style.left = placedX - view.left + 'px';
    sign.style.top = placedY - view.top + 'px';
  }

  function applyMasks(patch, area) {
    area.masks ??= drawMasks(art, area, core, width, height);
    const masks = area.masks;
    patch.classList.toggle('has-material', Boolean(masks));
    patch.style.setProperty('--terrain-body-mask', masks?.body || 'none');
    patch.style.setProperty('--terrain-rim-mask', masks?.rim || 'none');
    if (!masks) return;
    patch.style.setProperty('--terrain-mask-size', masks.size);
    patch.style.setProperty('--terrain-mask-position', masks.position);
  }
  function show(area) {
    if (area === active) return;
    buttons.get(active?.marker.id)?.classList.remove('is-landmark-highlighted');
    active = area;
    patches[slot].patch.classList.remove('is-visible');
    if (!area) {
      sign.classList.remove('is-visible');
      layer.removeAttribute('data-terrain-marker');
      return;
    }
    const previousSlot = patches.findIndex(entry => entry.area === area);
    slot = previousSlot >= 0 ? previousSlot : 1 - slot;
    const entry = patches[slot];
    const { patch } = entry;
    entry.area = area;
    applyMasks(patch, area);
    patch.style.setProperty('--landmark-left', area.left + '%');
    patch.style.setProperty('--landmark-span', area.span + '%');
    patch.classList.toggle('is-locked', Boolean(area.marker.cursorUnavailable));
    const preview = area.marker.preview;
    sign.hidden = worldMap && !preview;
    title.textContent = preview?.title || area.marker.label;
    detail.textContent = preview?.description || '';
    detail.hidden = !preview?.description;
    layer.setAttribute('data-terrain-marker', area.marker.id);
    buttons.get(area.marker.id)?.classList.add('is-landmark-highlighted');
    patch.classList.add('is-visible');
    positionSign();
    sign.classList.toggle('is-visible', !sign.hidden);
  }
  function queue(area, delay = 0) {
    if (delay && timer !== null && area === pending) return;
    clearTimeout(timer);
    timer = null;
    pending = area;
    if (!delay || area === active) {
      show(area);
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      show(area);
    }, delay);
  }
  function fromButton(target) {
    const button = target?.closest?.('.scene-gate');
    if (!button || button.classList.contains('is-hover-suppressed')) return null;
    return areas.get(button.getAttribute('data-marker-id')) ?? null;
  }
  function onMove(event) {
    if (event.pointerType === 'touch' || viewport.classList.contains('is-panning') || event.buttons) return;
    pointer = {left: event.clientX - 4, top: event.clientY - 4,
      right: event.clientX + 30, bottom: event.clientY + 36};
    if (active && !sign.hidden) {
      const rect = sign.getBoundingClientRect();
      if (overlaps(rect.left, rect.top, rect.width, rect.height, pointer)) positionSign();
    }
    focused = null;
    const buttonArea = fromButton(event.target);
    if (buttonArea) {
      pointed = buttonArea;
    } else {
      const rect = scene.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      const coreX = (x * width - core.x) / core.width;
      const coreY = (y * height - core.y) / core.height;
      // Landmarks hint at their marker; a click still uses the original
      // entrance. If two painted paths cross, prefer the nearest pin.
      let nearest = Infinity;
      pointed = null;
      for (const area of areas.values()) {
        if (!touches(area, coreX, coreY)) continue;
        const distance = Math.hypot(
          (area.anchor.x / 100 - x) * width, (area.anchor.y / 100 - y) * height);
        if (distance >= nearest) continue;
        pointed = area;
        nearest = distance;
      }
    }
    queue(pointed, pointed ? 68 : 125);
  }
  function onLeave() {
    pointer = null;
    pointed = null;
    queue(focused, focused ? 0 : 125);
  }
  function onFocus(event) {
    focused = fromButton(event.target);
    queue(focused || pointed);
  }
  function onBlur() {
    focused = null;
    queue(pointed);
  }
  function onArtLoad() {
    if (active) applyMasks(patches[slot].patch, active);
  }
  const listeners = [
    ['pointermove', onMove], ['pointerleave', onLeave],
    ['focusin', onFocus], ['focusout', onBlur],
  ];
  for (const [type, handler] of listeners) viewport.addEventListener(type, handler);
  art.addEventListener('load', onArtLoad);

  return {
    positionSign,
    suspend() {
      pointer = null;
      pointed = focused = null;
      queue(null);
    },
    focus(id) {
      focused = areas.get(id) ?? null;
      queue(focused);
    },
    dispose() {
      queue(null);
      art.removeEventListener('load', onArtLoad);
      for (const [type, handler] of listeners) viewport.removeEventListener(type, handler);
    },
  };
}
