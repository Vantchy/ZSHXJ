import {mapContentRect, mapMarkerPercent, mapCameraLayout} from '../../map-camera-geometry.js';
import {mountTerrainHighlights} from './map-terrain.js?v=map-visual-combined-1';
import {mountMapDetail} from './map-art-detail.js?v=map-focus-1';
import {mountMapFx} from './map-fx-renderer.js?v=river-fx-14';
import {mountMapCloudFx} from './map-cloud-fx.js?v=cloud-fx-5';
/**
 * Full-bleed map camera. One image coordinate system owns both artwork and
 * hotspots. Mouse/touch drag and arrow keys alter only the camera offset.
 * The return value disposes listeners and the resize observer on navigation.
 */
const DIRECTION_KEYS = Object.freeze({
  ArrowLeft: [1, 0], ArrowRight: [-1, 0],
  ArrowUp: [0, 1], ArrowDown: [0, -1],
  KeyA: [1, 0], KeyD: [-1, 0], KeyW: [0, 1], KeyS: [0, -1],
});
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
let kiteMarkerSerial = 0;
/**
 * World-map marker artwork: a dark cinnabar kite hovering over a flat ring.
 * Highlight is positional, not chromatic — the kite descends into the ring
 * and the ring expands; the ring's top arc is omitted (dash gap) so the kite
 * passes through an actual opening. Gradient/mask ids are unique per marker.
 */
function kiteMarkerSvg() {
  kiteMarkerSerial += 1;
  const gradientId = `mk-gradient-${kiteMarkerSerial}`;
  const maskId = `mk-mask-${kiteMarkerSerial}`;
  return `<svg class="scene-gate__kite" viewBox="0 0 110 130" aria-hidden="true" focusable="false">`
    + `<defs>`
    + `<radialGradient id="${gradientId}">`
    + `<stop offset="0%" stop-color="#922B1D" stop-opacity=".05"/>`
    + `<stop offset="62%" stop-color="#922B1D" stop-opacity=".18"/>`
    + `<stop offset="100%" stop-color="#922B1D" stop-opacity=".52"/>`
    + `</radialGradient>`
    + `<mask id="${maskId}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="110" height="130">`
    + `<rect x="0" y="0" width="110" height="130" fill="#fff"/>`
    + `<polygon points="55,22 39,82 48,99 55,110 62,99 71,82" fill="#000"/>`
    + `</mask>`
    + `</defs>`
    + `<ellipse class="mk-wash" cx="55" cy="104" rx="21" ry="8" fill="url(#${gradientId})" mask="url(#${maskId})"/>`
    + `<ellipse class="mk-ring" cx="55" cy="104" rx="21" ry="8" pathLength="100" fill="none" stroke="#922B1D" stroke-width="4" stroke-linecap="round" stroke-dasharray="82 18" stroke-dashoffset="-84"/>`
    + `<path class="mk-kite" d="M55 2 C 52.5 24, 49.5 44, 43 60 C 49.5 66, 52.5 72, 55 78 C 57.5 72, 60.5 66, 67 60 C 60.5 44, 57.5 24, 55 2 Z" fill="#922B1D"/>`
    + `</svg>`;
}


export function createPannableMap({host, imageUrl, width, height,
  alt = '地图', focus = {x: .5, y: .5}, markers = [],
  contentBounds = null, terrainHighlights = false, artInCore = false, displayDetail = true}) {
  const viewport = document.createElement('section');
  viewport.className = 'map-viewport';
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', `${alt}，可拖拽或用方向键移动`);
  viewport.tabIndex = 0;
  // This is an interactive pan surface, not selectable HTML. Without this,
  // Chromium can begin dragging a DOM selection on a later mouse gesture,
  // dispatching dragstart + pointercancel and showing the red "no-drop" cursor.
  viewport.style.userSelect = 'none';
  viewport.style.webkitUserSelect = 'none';
  const scene = document.createElement('div');
  scene.className = 'map-camera-scene';
  scene.style.userSelect = 'none';
  scene.style.webkitUserSelect = 'none';
  const art = document.createElement('img');
  art.className = 'map-camera-image';
  art.src = imageUrl;
  art.alt = alt;
  art.draggable = false;
  if (artInCore) {
    const core = mapContentRect(width, height, contentBounds);
    // Decorative overscan is independent of the playable core and camera limits.
    const padding = document.createElement('canvas');
    padding.className = 'map-camera-padding';
    padding.width = width;
    padding.height = height;
    padding.setAttribute('aria-hidden', 'true');
    Object.assign(padding.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    scene.append(padding);
    const paintPadding = () => {
      const ctx = padding.getContext('2d');
      if (!ctx || !art.naturalWidth) return;
      for (let row = -1; row <= 1; row++) {
        for (let col = -1; col <= 1; col++) {
          ctx.save();
          ctx.translate(core.x + col * core.width + (col ? core.width : 0),
            core.y + row * core.height + (row ? core.height : 0));
          ctx.scale(col ? -1 : 1, row ? -1 : 1);
          ctx.drawImage(art, 0, 0, core.width, core.height);
          ctx.restore();
        }
      }
    };
    art.addEventListener('load', paintPadding, { once: true });
    if (art.complete) paintPadding();
    Object.assign(art.style, {
      position: 'absolute', left: core.x / width * 100 + '%', top: core.y / height * 100 + '%',
      width: core.width / width * 100 + '%', height: core.height / height * 100 + '%',
    });
  }
  scene.append(art);
  // World-map-only WebGL layer. It shares the artwork's core coordinates,
  // moves with the camera scene, and never receives pointer input.
  const mapFx = artInCore && contentBounds
    ? mountMapFx({scene, width, height, contentBounds})
    : null;
  // Atmospheric veils are anchored to the same map core. Drawn below the
  // river layer and site buttons; never intercept player input.
  const mapCloudFx = artInCore && contentBounds
    ? mountMapCloudFx({scene, width, height, contentBounds})
    : null;
  for (const marker of markers) {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = `scene-gate ${marker.className || ''}`.trim();
    // Marker offsets are local to the image layer, not to the fixed viewport.
    // They therefore pan and resize together with the city under the marker.
    const position=mapMarkerPercent(marker,width,height,contentBounds);
    trigger.style.left = `calc(${position.x}% + ${marker.offsetX || 0}px)`;
    trigger.style.top = `calc(${position.y}% + ${marker.offsetY || 0}px)`;
    trigger.setAttribute('aria-label', marker.ariaLabel || marker.label);
    if (marker.preview?.description) trigger.setAttribute('aria-description', marker.preview.description);
    if (trigger.dataset) trigger.dataset.markerId = marker.id || '';
    else trigger.setAttribute('data-marker-id', marker.id || '');
    if (marker.cursorUnavailable) trigger.setAttribute('data-cursor-unavailable', 'true');
    if (marker.visual === 'circle-label' || marker.visual === 'circle-dot') {
      // The pigment is the visible part of the button; the larger target
      // and the accessible label still belong to the original map entrance.
      const dot = document.createElement('span');
      dot.className = 'scene-gate__dot';
      dot.setAttribute('aria-hidden', 'true');
      const ink = document.createElement('span');
      ink.className = 'scene-gate__ink';
      dot.append(ink);
      trigger.append(dot);
      if (marker.visual === 'circle-label') {
        if (marker.x >= .9) trigger.setAttribute('data-label-side', 'left');
        const label = document.createElement('span');
        label.className = 'scene-gate__label';
        label.textContent = marker.label;
        trigger.append(label);
      }
    } else {
      trigger.textContent = marker.label;
    }
    if (marker.onPreview) {
      trigger.addEventListener('pointerenter', marker.onPreview, {once: true});
      trigger.addEventListener('focus', marker.onPreview, {once: true});
    }
    trigger.addEventListener('click', () => marker.onActivate?.(trigger));
    scene.append(trigger);
  }
  viewport.append(scene);
  host.append(viewport);
  const mapDetail = terrainHighlights && displayDetail ? mountMapDetail(art) : null;

  let layoutInfo = null;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let viewportWidth = 0;
  let viewportHeight = 0;
  let x = 0, y = 0;
  let disposed = false;
  let dragging = null;
  let suppressDragClick = false;
  let initialized = false;
  let centerX = clamp(focus.x, 0, 1);
  let centerY = clamp(focus.y, 0, 1);
  const heldKeys = new Set();
  const keyboardSpeed = 360; // CSS pixels per second, independent of keyboard repeat.
  let animationFrame = null;
  let previousFrameTime = null;

  function paint() {
    scene.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    terrain?.positionSign();
  }
  function setCamera(nextX, nextY) {
    x = clamp(nextX, layoutInfo.minX, layoutInfo.maxX);
    y = clamp(nextY, layoutInfo.minY, layoutInfo.maxY);
    paint();
  }
  function keepFocusedMarkerVisible(event) {
    const marker = event.target.closest?.('.scene-gate');
    // Never pan the camera mid-pointerpress: shifting a marker away on mousedown
    // causes the browser to miss the click event on the first tap.
    if (!marker || !layoutInfo || dragging) return;
    const frame = viewport.getBoundingClientRect();
    const rect = marker.getBoundingClientRect();
    const dx = clamp(0, frame.left + 10 - rect.left, frame.right - 10 - rect.right);
    const dy = clamp(0, frame.top + 10 - rect.top, frame.bottom - 10 - rect.bottom);
    if (dx || dy) setCamera(x + dx, y + dy);
  }
  function layout() {
    if (disposed) return;
    if (initialized && layoutInfo) {
      // Keep the same ORIGINAL-image center when the browser is resized;
      // never recenter using the artificial transition-only perimeter.
      const old=layoutInfo;
      centerX=clamp((old.viewportWidth/2-x-old.coreLeft)/old.coreWidth,0,1);
      centerY=clamp((old.viewportHeight/2-y-old.coreTop)/old.coreHeight,0,1);
    }
    viewportWidth=viewport.clientWidth || window.innerWidth || 1440;
    viewportHeight=viewport.clientHeight || window.innerHeight || 900;
    layoutInfo=mapCameraLayout({width,height,viewportWidth,viewportHeight,
      contentBounds});
    sceneWidth=layoutInfo.sceneWidth;
    sceneHeight=layoutInfo.sceneHeight;
    scene.style.width=`${sceneWidth}px`;
    scene.style.height=`${sceneHeight}px`;
    setCamera(viewportWidth/2-layoutInfo.coreLeft-centerX*layoutInfo.coreWidth,
              viewportHeight/2-layoutInfo.coreTop-centerY*layoutInfo.coreHeight);
    initialized=true;
    mapDetail?.layout();
  }
  function stopKeyboardPan() {
    heldKeys.clear();
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    previousFrameTime = null;
    mapFx?.resume('keyboard');
    mapCloudFx?.resume('keyboard');
  }
  function animateKeyboardPan(timestamp) {
    animationFrame = null;
    if (disposed || !heldKeys.size) {
      previousFrameTime = null;
      return;
    }
    if (previousFrameTime !== null) {
      // Clamp delta after tab throttling; diagonal travel must have the same
      // speed as horizontal/vertical travel.
      const elapsed = clamp((timestamp - previousFrameTime) / 1000, 0, .05);
      let dx = 0, dy = 0;
      for (const key of heldKeys) {
        dx += DIRECTION_KEYS[key][0];
        dy += DIRECTION_KEYS[key][1];
      }
      const length = Math.hypot(dx, dy);
      if (length > 0 && elapsed > 0) {
        setCamera(x + dx / length * keyboardSpeed * elapsed,
                  y + dy / length * keyboardSpeed * elapsed);
      }
    }
    previousFrameTime = timestamp;
    animationFrame = requestAnimationFrame(animateKeyboardPan);
  }
  function onKeyDown(event) {
    if (disposed || !DIRECTION_KEYS[event.code]) return;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    event.preventDefault();
    heldKeys.add(event.code);
    if (animationFrame === null) {
      previousFrameTime = null;
      mapFx?.suspend('keyboard');
      mapCloudFx?.suspend('keyboard');
      animationFrame = requestAnimationFrame(animateKeyboardPan);
    }
  }
  function onKeyUp(event) {
    if (!DIRECTION_KEYS[event.code]) return;
    heldKeys.delete(event.code);
    if (!heldKeys.size) stopKeyboardPan();
  }
  // Native HTML dragging and text selection are NOT map panning. Blocking
  // both is crucial: otherwise a later gesture can become "dragstart" and
  // the browser cancels the Pointer Events stream (pointercancel).
  function onNativeDragStart(event) {
    event.preventDefault();
  }
  function onNativeSelectStart(event) {
    event.preventDefault();
  }
  function capture(id) {
    try {
      viewport.setPointerCapture?.(id);
      return Boolean(viewport.hasPointerCapture?.(id));
    } catch (_) {
      return false;
    }
  }
  function release(id) {
    try {
      if(viewport.hasPointerCapture?.(id)) viewport.releasePointerCapture(id);
    } catch (_) {
      // A capture may already have been revoked (window blur / pointercancel).
    }
  }
  function clearDrag(event=null, cancelled=false) {
    if(!dragging || (event?.pointerId != null && event.pointerId!==dragging.id))return;
    const active=dragging;
    dragging=null; // Clear FIRST: release() may fire a late lostpointercapture.
    viewport.classList.remove('is-panning');
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    if(active.fallbackMove)window.removeEventListener('pointermove', onPointerMove);
    release(active.id);
    mapFx?.resume('drag');
    mapCloudFx?.resume('drag');
    if(!cancelled && active.moved)suppressDragClick=true;
  }
  function onWindowBlur() {
    stopKeyboardPan();
    clearDrag(null,true);
    terrain?.suspend();
  }
  function onVisibilityChange() {
    if(document.hidden)onWindowBlur();
  }
  function onPointerDown(event) {
    if(disposed || event.isPrimary===false ||
      (event.pointerType==='mouse' && event.button!==0))return;
    // A missing pointerup must never permanently disable the next gesture.
    if(dragging)clearDrag(null,true);
    suppressDragClick=false;
    const onButton=Boolean(event.target?.closest?.('button'));
    // Cancel default selection BEFORE the browser's HTML5 drag machinery
    // takes control. Do not cancel ordinary landmark button clicks.
    if(!onButton)event.preventDefault?.();
    dragging={
      id:event.pointerId,originX:event.clientX,originY:event.clientY,
      x:event.clientX,y:event.clientY,
      fromButton:onButton,moved:false,captured:false,fallbackMove:false,
    };
    if(!onButton)dragging.captured=capture(event.pointerId);
    // Window release listeners only; the viewport normally owns pointermove.
    // A global pointermove fallback is installed ONLY if capture fails.
    if(!onButton && !dragging.captured){
      dragging.fallbackMove=true;
      window.addEventListener('pointermove',onPointerMove);
    }
    window.addEventListener('pointerup',onPointerUp);
    window.addEventListener('pointercancel',onPointerCancel);
  }
  function onPointerMove(event) {
    if(disposed || !dragging || event.pointerId!==dragging.id)return;
    const active=dragging;
    const dx=event.clientX-active.x;
    const dy=event.clientY-active.y;
    if(!active.moved){
      if(Math.hypot(event.clientX-active.originX,event.clientY-active.originY)<5)return;
      active.moved=true;
      viewport.classList.add('is-panning');
      terrain?.suspend();
      mapFx?.suspend('drag');
      mapCloudFx?.suspend('drag');
      if(active.fromButton){
        // A landmark remains clickable unless it becomes an intentional drag.
        active.captured=capture(active.id);
        if(!active.captured){
          active.fallbackMove=true;
          window.addEventListener('pointermove',onPointerMove);
        }
      }
    }
    if(!dx && !dy)return; // Ignore a window fallback's bubbled duplicate.
    active.x=event.clientX;
    active.y=event.clientY;
    setCamera(x+dx,y+dy); // Incremental movement allows immediate edge reversal.
    event.preventDefault?.();
  }
  function onPointerUp(event) {clearDrag(event,false);}
  function onPointerCancel(event) {clearDrag(event,true);}
  function onLostPointerCapture(event) {
    // The mouse pointerId is often reused. Ignore a delayed loss belonging to
    // the prior drag if the NEW gesture already owns a capture for this id.
    if(!dragging || dragging.id!==event.pointerId || !dragging.captured ||
       viewport.hasPointerCapture?.(event.pointerId))return;
    clearDrag(event,true);
  }
  function onClickCapture(event) {
    if(!suppressDragClick)return;
    if(event.detail===0)return; // Keyboard activation still works.
    suppressDragClick=false;
    event.preventDefault?.();
    event.stopImmediatePropagation?.();
    event.stopPropagation?.();
  }
  viewport.addEventListener('dragstart', onNativeDragStart, true);
  viewport.addEventListener('selectstart', onNativeSelectStart, true);
  viewport.addEventListener('click', onClickCapture, true);
  viewport.addEventListener('pointerdown', onPointerDown);
  viewport.addEventListener('pointermove', onPointerMove);
  viewport.addEventListener('pointerup', onPointerUp);
  viewport.addEventListener('pointercancel', onPointerCancel);
  viewport.addEventListener('lostpointercapture', onLostPointerCapture);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', layout);
  document.addEventListener?.('visibilitychange', onVisibilityChange);
  if (terrainHighlights) viewport.addEventListener('focusin', keepFocusedMarkerVisible);
  const terrain = terrainHighlights ? mountTerrainHighlights({
    viewport, scene, art, markers, width, height, contentBounds, artInCore,
  }) : null;
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(layout) : null;
  observer?.observe(viewport);
  layout();
  viewport.focus?.({preventScroll: true});
  return {
    focusMarker(id) {
      const marker = markers.find(item => item.id === id);
      if (disposed || !marker || !layoutInfo) return false;
      stopKeyboardPan();
      const at = mapMarkerPercent(marker, width, height, contentBounds);
      setCamera(viewportWidth / 2 - (sceneWidth * at.x / 100 + (marker.offsetX || 0)),
        viewportHeight / 2 - (sceneHeight * at.y / 100 + (marker.offsetY || 0)));
      Array.from(scene.querySelectorAll(".scene-gate")).find(button =>
        button.getAttribute("data-marker-id") === id)?.focus?.({preventScroll: true});
      terrain?.focus(id);
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearDrag(null,true);
      observer?.disconnect();
      terrain?.dispose();
      mapDetail?.dispose();
      mapFx?.dispose();
    mapCloudFx?.dispose();
      if (terrainHighlights) viewport.removeEventListener('focusin', keepFocusedMarkerVisible);
      viewport.removeEventListener('dragstart', onNativeDragStart, true);
      viewport.removeEventListener('selectstart', onNativeSelectStart, true);
      viewport.removeEventListener('click', onClickCapture, true);
      viewport.removeEventListener('pointerdown', onPointerDown);
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('pointerup', onPointerUp);
      viewport.removeEventListener('pointercancel', onPointerCancel);
      viewport.removeEventListener('lostpointercapture', onLostPointerCapture);
      stopKeyboardPan();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', layout);
      document.removeEventListener?.('visibilitychange', onVisibilityChange);
    },
  };
}
