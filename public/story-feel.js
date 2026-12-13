/** 原生玉锋光标、场景配乐与 NPC 交互入口。 */
import { installNpcOnlyInteraction } from "./zshxj-npc-interaction-guard.js?v=1";
import { createSound } from "./story-sound.js";

const CURSOR_KEY = "zshxj.visual.c038.cursor";
const SOUND_KEY = "zshxj.visual.c038.ambience";
const MUSIC_KEY = "zshxj.visual.musicVolume";
const KNIFE_CSS = "/zshxj-native-knife-cursor.css";

function loadKnifeAssets() {
  const ensureLink = (rel, href, as) => {
    if (document.head.querySelector(`link[rel="${rel}"][href="${href}"]`)) return;
    const link = document.createElement("link");
    link.rel = rel;
    link.href = href;
    if (as) link.as = as;
    document.head.append(link);
  };
  ensureLink("stylesheet", KNIFE_CSS);
  for (const color of ["purple", "blue"]) {
    for (const state of ["", "-pressed"]) {
      ensureLink("preload", `/assets/ui/jade-knife-${color}${state}.webp`, "image");
    }
  }
}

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
  let musicVolume = .3;
  try {
    const savedVolume = localStorage.getItem(MUSIC_KEY);
    if (savedVolume !== null && Number.isFinite(Number(savedVolume))) {
      musicVolume = Math.max(0, Math.min(1, Number(savedVolume)));
    }
  } catch { /* Guest browser storage is optional. */ }
  sound.musicVolume(musicVolume);
  // Music and effects have independent controls. Keyboard navigation also
  // supplies a user gesture for browsers that block autoplay.
  const startMusic = () => sound.start();
  root.addEventListener("pointerdown", startMusic, {passive:true});
  root.addEventListener("keydown", startMusic);

  loadKnifeAssets();
  const html = document.documentElement;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  let level = "";
  let area = "";

  function clearPress() {
    html.removeAttribute("data-zshxj-knife-down");
  }
  function syncCursor() {
    clearPress();
    if (cursorEnabled && finePointer.matches && ["map", "room", "level"].includes(level)) {
      html.dataset.zshxjKnife = /night|diviner/.test(area) ? "blue" : "purple";
    } else {
      html.removeAttribute("data-zshxj-knife");
    }
  }

  finePointer.addEventListener("change", syncCursor);
  window.addEventListener("pointerdown", event => {
    if (root.contains(event.target) && soundEnabled && level) sound.start();
    if (html.hasAttribute("data-zshxj-knife") && event.pointerType === "mouse" && event.button === 0) {
      html.dataset.zshxjKnifeDown = "1";
    }
  }, {passive:true});
  for (const event of ["pointerup", "pointercancel", "blur", "dragend"]) {
    window.addEventListener(event, clearPress);
  }

  /* ---- 场景识别：环境声沿用原有口径，切换时重置光标 ---- */
  let musicFamily = "";
  let musicLocation = "";
  function sceneMode() {
    const stage = root.querySelector(".room-stage[data-visual-location]");
    const viewed = stage?.getAttribute("data-visual-location") || "";
    const classes = root.classList;
    const family = classes.contains("page--map") ? "map" :
      stage ? "room" : classes.contains("page--level") ? "level" : "";
    const scene = family === "map"
      ? (classes.contains("map--world") ? "map-world" : "map-region")
      : family || ["landing", "auth", "home", "scores", "leaderboard"]
        .find(name => classes.contains(`page--${name}`)) || musicFamily || "home";
    const keepTrack = classes.contains("page--settings") || classes.contains("page--shop");
    if ((!keepTrack || !musicFamily) && (scene !== musicFamily || viewed !== musicLocation)) {
      musicFamily = scene;
      musicLocation = viewed;
      sound.scene({family:scene, locationId:viewed || undefined});
    }
    if (area === viewed && family === level) return;
    area = viewed; level = family;
    syncCursor();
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
  syncCursor();

  return {
    cursorEnabled: () => cursorEnabled,
    soundEnabled: () => soundEnabled,
    musicVolume: () => musicVolume,
    setMusicVolume(value) {
      if (!Number.isFinite(value)) return;
      musicVolume = Math.max(0, Math.min(1, value));
      sound.musicVolume(musicVolume);
      sound.start();
      try { localStorage.setItem(MUSIC_KEY, String(musicVolume)); }
      catch { /* Guest browser storage is optional. */ }
    },
    setCursor(value) {
      cursorEnabled = Boolean(value);
      save(CURSOR_KEY, cursorEnabled);
      syncCursor();
    },
    setSound(value) {
      soundEnabled = Boolean(value);
      save(SOUND_KEY, soundEnabled);
      sound.enabled(soundEnabled && Boolean(level), false);
      if (soundEnabled && level) sound.start();
    },
    playUi(which) {
      if (!soundEnabled) return;
      sound.start();
      sound.ui(which);
    },
  };
}
