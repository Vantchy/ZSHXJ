/**
 * ZSHXJ · 玉质光标（第二组版本）+ 环境声与 NPC 交互入口。
 *
 * 光标是跟随指针的 SVG 覆盖层：按场景换材质（夜景与贞人居所用蓝玛瑙，
 * 其余用紫石英），按悬停目标显示意图符号；被装饰的目标上原生光标隐藏。
 * 环境声、脚步声与交互守卫沿用原有实现，设置键与返回值不变。
 */
import "./cursor-visual.js";
import { installNpcOnlyInteraction } from "./zshxj-npc-interaction-guard.js?v=1";
import { createSound } from "./story-sound.js";

const CURSOR_KEY = "zshxj.visual.c038.cursor";
const SOUND_KEY = "zshxj.visual.c038.ambience";
const texture = "/assets/ui/cursor-mineral-atlas.webp";
const nativeSurface = [
  "input", "textarea", "select", "[contenteditable]", "a[download]",
  ".ce-canvas", "[data-pin-comp]", ".ce-stage", ".ce-palette-item",
  ".mj-board-stage", ".mj-board-canvas", ".dialog-overlay", ".dialog-backdrop",
].join(",");

function read(key, fallback) {
  try { return localStorage.getItem(key) === null ? fallback : localStorage.getItem(key) === "on"; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, value ? "on" : "off"); }
  catch { /* Guest browser storage is optional. */ }
}
function modeFor(location) {
  if (!location) return "map";
  if (location.includes("yanwei"))
    return location.includes("night") ? "water-night" : "water";
  if (location.includes("watch-night")) return "night-watch";
  if (location.includes("diviner") || location.includes("academy-night"))
    return "embers";
  if (location.includes("old-academy")) return "mist";
  if (location.includes("valley") || location.includes("ferry") || location.includes("road"))
    return "wind";
  if (location.includes("camp")) return "banners";
  if (location.includes("jade")) return "morning";
  return "dust";
}

export function mountStoryFeel(root) {
  installNpcOnlyInteraction(root);
  const sound = createSound();
  let soundEnabled = read(SOUND_KEY, true);
  let cursorEnabled = read(CURSOR_KEY, true);
  sound.enabled(soundEnabled, false);

  /* ---- 玉质光标（第二组）：SVG 跟随层 ---- */
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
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
  let material = null;
  let level = "";
  let area = "";

  function clearTarget() {
    decorated?.classList.remove("jade-cursor-target");
    decorated = null;
    layer.hidden = true;
  }
  function reset() {
    pointer = null;
    pressed = false;
    releasedAt = -1000;
    art?.stopRelease();
    clearTarget();
  }
  function inspect(hit) {
    if (!hit || !root.contains(hit) || hit.closest(nativeSurface) ||
        !["map", "room", "level"].includes(level)) return null;
    if (hit.closest(".map-viewport.is-panning")) return {context: "grab", kind: "place", dragging: true};
    const control = hit.closest("button, [role='button'], a[href]");
    if (control?.matches(":disabled, [aria-disabled='true'], [data-cursor-unavailable='true']")) {
      return {context: "disabled", kind: "lock"};
    }
    if (control?.matches(".room-actor--npc, .room-approach, .npc-dialogue-option")) return {context: "interactive", kind: "talk"};
    if (control?.matches(".mj-board-hotspot, .taosi-desk-hotspot, .room-quest-go")) {
      return {context: "interactive", kind: "gear"};
    }
    if (control?.matches(".scene-gate, .story-position-control")) return {context: "interactive", kind: "place"};
    if (control) return {context: "hover", kind: "place"};
    if (hit.closest(".map-viewport")) return {context: "grab", kind: "place"};
    if (hit.closest(".room-stage")) return {context: "default", kind: "place"};
    return null;
  }
  function render(now) {
    pendingFrame = 0;
    if (!art || !cursorEnabled || !pointer || document.hidden) return clearTarget();
    const {x, y} = pointer;
    const hit = document.elementFromPoint(x, y);
    const intent = inspect(hit);
    if (!intent) return clearTarget();
    if (hit !== decorated) {
      decorated?.classList.remove("jade-cursor-target");
      decorated = hit;
      decorated.classList.add("jade-cursor-target");
    }
    const choice = /night|diviner/.test(area) ? "blue" : "purple";
    if (choice !== material) {
      art.setMaterial(choice, texture);
      material = choice;
    }
    const recentlyReleased = !reduceMotion.matches && now - releasedAt < 250;
    const moving = !reduceMotion.matches && now - lastMove < 70;
    const state = intent.dragging ? "dragging" : pressed ? "pressed" :
      recentlyReleased ? "release" : moving && intent.context === "default" ? "moving" : "default";
    art.setState(state, intent.context, intent.kind);
    art.position(x, y, 34);
    art.light(state, moving ? .38 : 0, recentlyReleased ? 1 - (now - releasedAt) / 250 : 0, pointer.direction);
    layer.hidden = false;
    if (recentlyReleased || moving) request();
  }
  function request() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(render);
  }
  function remember(event) {
    if (event.pointerType !== "mouse") return;
    pointer = {x: event.clientX, y: event.clientY,
      direction: event.clientX < (pointer?.x ?? event.clientX) ? -1 : 1};
  }
  root.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return reset();
    remember(event);
    lastMove = performance.now();
    request();
  }, {passive: true});
  window.addEventListener("pointerdown", event => {
    if (root.contains(event.target) && soundEnabled && level) sound.start();
    if (!root.contains(event.target)) return;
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
    const intent = inspect(document.elementFromPoint(pointer.x, pointer.y));
    if (intent && !intent.dragging && !reduceMotion.matches && cursorEnabled) {
      art?.release(intent.context);
      releasedAt = performance.now();
    }
    request();
  }, {passive: true});
  window.addEventListener("pointercancel", reset);
  window.addEventListener("blur", reset);
  document.documentElement.addEventListener("pointerleave", reset);
  document.addEventListener("visibilitychange", reset);
  window.addEventListener("keydown", event => {
    if (["Tab", "Escape"].includes(event.key)) reset();
  }, {passive: true});

  /* ---- 场景识别：环境声沿用原有口径，切换时重置光标 ---- */
  function sceneMode() {
    const stage = root.querySelector(".room-stage[data-visual-location]");
    const viewed = stage?.getAttribute("data-visual-location") || "";
    const family = root.classList.contains("page--map") ? "map" :
      stage ? "room" : root.classList.contains("page--level") ? "level" : "";
    if (area === viewed && family === level) return;
    area = viewed; level = family;
    reset();
    const tone = level === "room" ? modeFor(area) : level === "map" ? "map" : "dim";
    if (stage) stage.dataset.ambience = tone;
    if (level) sound.mode(tone);
    sound.enabled(soundEnabled && Boolean(level), false);
  }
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
    childList: true, subtree: false, attributes: true, attributeFilter: ["class"]
  });
  sceneMode();

  return {
    cursorEnabled: () => cursorEnabled,
    soundEnabled: () => soundEnabled,
    setCursor(value) {
      cursorEnabled = Boolean(value);
      save(CURSOR_KEY, cursorEnabled);
      if (!cursorEnabled) reset();
    },
    setSound(value) {
      soundEnabled = Boolean(value);
      save(SOUND_KEY, soundEnabled);
      sound.enabled(soundEnabled && Boolean(level), false);
      if (soundEnabled && level) sound.start();
    },
  };
}
