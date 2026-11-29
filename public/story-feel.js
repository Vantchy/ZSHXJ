/**
 * PearCrown main / story-feel.js — cursor continuity update.
 *
 * Keeps the original jade template, cursor-visual.js, local mineral atlas,
 * sounds, scene ambience and the existing settings storage keys.
 *
 * Changed:
 * - cursor visibility is no longer limited to map, room, or level;
 * - header / home / back / navigation / dialogue overlay use jade;
 * - route rebuild no longer discards the mouse location;
 * - document-level mouse tracking keeps the pointer alive above transitions;
 * - native cursor remains in text inputs and precision circuit workspaces.
 */
import "./cursor-visual.js";
import { createSound } from "./story-sound.js";

const CURSOR_KEY = "zshxj.visual.c038.cursor";
const SOUND_KEY = "zshxj.visual.c038.ambience";
const texture = "/assets/ui/cursor-mineral-atlas.png";

const nativeSurface = [
  "input", "textarea", "select", "[contenteditable]",
  "[role='textbox']", "a[download]",
  ".ce-canvas", "[data-pin-comp]", ".ce-stage", ".ce-palette-item",
  ".ce-canvas-wrap", ".circuit-editor-host", ".circuit-level-page",
  ".mj-board-stage", ".mj-board-canvas",
  ".monaco-editor", ".cm-editor", ".ace_editor",
  "[data-native-cursor]",
  "iframe", "embed", "object",
].join(",");

const styleId = "zshxj-jade-cursor-continuity-style";

function installCursorCSS() {
  if (document.getElementById(styleId)) return;
  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = `
    /* The real cursor artwork remains PearCrown's original SVG + PNG. */
    html.jade-pointer-running,
    html.jade-pointer-running body,
    html.jade-pointer-running body * {
      cursor: none !important;
    }
    #jade-game-pointer {
      pointer-events: none !important;
      z-index: 9000 !important;
    }
    #jade-game-pointer[hidden] { display: none !important; }
    @media (pointer:coarse), (hover:none) {
      html.jade-pointer-running,
      html.jade-pointer-running body,
      html.jade-pointer-running body * { cursor: auto !important; }
      #jade-game-pointer { display: none !important; }
    }
  `;
  document.head.append(style);
}

function read(key, fallback) {
  try {
    return localStorage.getItem(key) === null
      ? fallback
      : localStorage.getItem(key) === "on";
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try { localStorage.setItem(key, value ? "on" : "off"); }
  catch { /* Optional for private browsing. */ }
}

function modeFor(location) {
  if (!location) return "map";
  if (location.includes("yanwei"))
    return location.includes("night") ? "water-night" : "water";
  if (location.includes("watch-night")) return "night-watch";
  if (location.includes("diviner") || location.includes("academy-night")) return "embers";
  if (location.includes("old-academy")) return "mist";
  if (location.includes("valley") || location.includes("ferry") || location.includes("road"))
    return "wind";
  if (location.includes("camp")) return "banners";
  if (location.includes("jade")) return "morning";
  return "dust";
}

export function mountStoryFeel(root) {
  installCursorCSS();
  const sound = createSound();
  let soundEnabled = read(SOUND_KEY, true);
  let cursorEnabled = read(CURSOR_KEY, true);
  sound.enabled(soundEnabled, false);

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const template = document.getElementById("cursor-template");
  const layer = document.createElement("div");
  layer.id = "jade-game-pointer";
  layer.hidden = true;
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const art = template && window.ZshxjCursorVisual?.mount(layer, template);

  let decorated = null;
  let pointer = null;
  let pendingFrame = 0;
  let pressed = false;
  let releasedAt = -1000;
  let lastMove = 0;
  let level = "";
  let area = "";
  let material = null;

  function clearTarget() {
    decorated?.classList.remove("jade-cursor-target");
    decorated = null;
    layer.hidden = true;
    document.documentElement.classList.remove("jade-pointer-running");
  }

  // Hard reset is only for leaving the browser, disabling the cursor or
  // switching to a non-mouse device. Do NOT call this on SPA route changes.
  function reset() {
    pointer = null;
    pressed = false;
    releasedAt = -1000;
    art?.stopRelease();
    clearTarget();
  }

  // Retain the original sound/atmosphere scene logic; only avoid erasing
  // pointer coordinates when the app swaps its map/room/home contents.
  function sceneMode() {
    const stage = root.querySelector(".room-stage[data-visual-location]");
    const viewed = stage?.getAttribute("data-visual-location") || "";
    const family = root.classList.contains("page--map") ? "map" :
      stage ? "room" : root.classList.contains("page--level") ? "level" : "";
    if (viewed === area && family === level) {
      request(); // DOM may have changed without changing the sound scene.
      return;
    }
    area = viewed;
    level = family;
    const tone = level === "room" ? modeFor(area) :
      level === "map" ? "map" : "dim";
    if (stage) stage.dataset.ambience = tone;
    if (level) sound.mode(tone);
    sound.enabled(soundEnabled && Boolean(level), false);

    // Only release transient press/drag states. On mouse-stationary return,
    // a new frame immediately re-evaluates the new page's hit target.
    pressed = false;
    releasedAt = -1000;
    art?.stopRelease();
    request();
  }

  function inspect(hit) {
    if (!hit || !document.body.contains(hit) ||
        hit.closest?.(nativeSurface)) return null;

    // The old transition overlays are attached to body, outside #app.
    // Keep the jade pointer there too, including "back" and menu screens.
    if (hit.closest?.(".map-viewport.is-panning"))
      return {context: "grab", kind: "place", dragging: true};

    const control = hit.closest?.("button, [role='button'], a[href], summary");
    if (control?.matches?.(
      ":disabled, [aria-disabled='true'], [data-cursor-unavailable='true']"))
      return {context: "disabled", kind: "lock"};

    if (control?.matches?.(".room-actor--npc, .room-approach, .npc-dialogue-option"))
      return {context: "interactive", kind: "talk"};

    if (control?.matches?.(
      ".mj-board-hotspot, .taosi-desk-hotspot, .room-quest-go"))
      return {context: "interactive", kind: "gear"};

    if (control?.matches?.(".scene-gate, .story-position-control"))
      return {context: "interactive", kind: "place"};

    if (control) return {context: "hover", kind: "place"};

    if (hit.closest?.(".map-viewport"))
      return {context: "grab", kind: "place"};

    if (hit.closest?.(".room-stage"))
      return {context: "default", kind: "place"};

    return {context: "default", kind: "place"};
  }

  function render(now) {
    pendingFrame = 0;
    if (!art || !cursorEnabled || !finePointer.matches ||
        !pointer || document.hidden) {
      clearTarget();
      return;
    }

    const {x, y} = pointer;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) {
      clearTarget();
      return;
    }
    const hit = document.elementFromPoint(x, y);
    const intent = inspect(hit);
    if (!intent) {
      clearTarget(); // text editing and circuit tools keep their native cursor.
      return;
    }

    if (hit !== decorated) {
      decorated?.classList.remove("jade-cursor-target");
      decorated = hit;
      decorated?.classList?.add("jade-cursor-target");
    }
    const choice = /night|diviner/.test(area) ? "blue" : "purple";
    if (choice !== material) {
      art.setMaterial(choice, texture);
      material = choice;
    }

    const recentlyReleased = !reduceMotion.matches && now - releasedAt < 250;
    const moving = !reduceMotion.matches && now - lastMove < 70;
    const state = intent.dragging ? "dragging" : pressed ? "pressed" :
      recentlyReleased ? "release" :
      moving && intent.context === "default" ? "moving" : "default";

    art.setState(state, intent.context, intent.kind);
    art.position(x, y, 34);
    art.light(state, moving ? .38 : 0,
      recentlyReleased ? 1 - (now - releasedAt) / 250 : 0,
      pointer.direction);
    layer.hidden = false;
    document.documentElement.classList.add("jade-pointer-running");
    if (recentlyReleased || moving) request();
  }

  function request() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(render);
  }
  function remember(event) {
    if (event.pointerType !== "mouse") return;
    pointer = {
      x: event.clientX,
      y: event.clientY,
      direction: event.clientX < (pointer?.x ?? event.clientX) ? -1 : 1,
    };
  }

  // Capture over overlays / modals even when they are not inside #app.
  window.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") {
      if (event.isPrimary) reset();
      return;
    }
    remember(event);
    lastMove = performance.now();
    request();
  }, {passive: true});

  window.addEventListener("pointerdown", event => {
    if (root.contains(event.target) && soundEnabled && level) sound.start();
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    remember(event);
    pressed = true;
    releasedAt = -1000;
    art?.stopRelease();
    request();
  }, {passive: true});

  window.addEventListener("pointerup", event => {
    if (event.pointerType !== "mouse" || !pressed) return;
    remember(event);
    pressed = false;
    const hit = document.elementFromPoint(pointer.x, pointer.y);
    const intent = inspect(hit);
    if (intent && !intent.dragging && !reduceMotion.matches && cursorEnabled) {
      art?.release(intent.context);
      releasedAt = performance.now();
    }
    request();
  }, {passive: true});

  window.addEventListener("pointercancel", event => {
    if (event.pointerType === "mouse") reset();
  });
  window.addEventListener("blur", reset);
  document.documentElement.addEventListener("pointerleave", reset);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reset();
    else request();
  });
  window.addEventListener("focus", request);
  window.addEventListener("resize", request);

  window.addEventListener("keydown", event => {
    // Do not hide the pointer just because the user used Escape/Tab.
    pressed = false;
    if (soundEnabled && level && root.contains(event.target)) sound.start();
    request();
  }, {passive: true});

  root.addEventListener("click", event => {
    if (!soundEnabled || !level) return;
    const target = event.target.closest?.(
      ".scene-gate, .room-actor--npc, .npc-dialogue-option, " +
      ".mj-board-hotspot, .taosi-desk-hotspot");
    if (!target || target.matches("[data-cursor-unavailable='true']")) return;
    sound.start();
    sound.ui(target.matches(".room-actor--npc") ? "open" : "tap");
  }, {passive: true});

  root.addEventListener("zshxj:room-step", () => {
    if (soundEnabled && level === "room") sound.step();
  });

  const observer = new MutationObserver(sceneMode);
  observer.observe(root, {
    childList: true, attributes: true, attributeFilter: ["class"],
  });
  // Catches overlays mounted to body by the transition module.
  const overlays = new MutationObserver(request);
  overlays.observe(document.body, {childList: true});

  finePointer.addEventListener?.("change", () => {
    if (!finePointer.matches) reset();
    else request();
  });
  sceneMode();

  return {
    cursorEnabled: () => cursorEnabled,
    soundEnabled: () => soundEnabled,
    setCursor(value) {
      cursorEnabled = Boolean(value);
      save(CURSOR_KEY, cursorEnabled);
      if (!cursorEnabled) reset();
      else request();
    },
    setSound(value) {
      soundEnabled = Boolean(value);
      save(SOUND_KEY, soundEnabled);
      sound.enabled(soundEnabled && Boolean(level), false);
      if (soundEnabled && level) sound.start();
    },
  };
}
