/*
 * ZSHXJ / PearCrown full-body NPC nameplate head alignment.
 *
 * Original authored sprites live at /assets/room/actors/figure-*.webp.
 * We sample their transparency ONCE, find the actual visible hair/head crown
 * and the centre of the top silhouette, then put PearCrown's original gold
 * nameplate above that point. This is based on the actual art, not on an
 * assumed 159px placeholder or a fixed left/right offset.
 *
 * If the image is missing / cannot be sampled, CSS still uses each NPC's
 * declared --actor-art-height (280–314px) as a conservative fallback.
 */

const CSS_HREF = "./zshxj-map-npc-cleanup.css?v=3";
const ACTOR_SELECTOR = "#app.page--room .room-actor--npc[data-visual-actor]:not([data-visual-prompt])";
const headCache = new Map();
const joined = new WeakSet();
const seenStages = new WeakSet();
let stageObserver = null;
let sweepQueued = false;

function ensureStyle() {
  if (typeof document === "undefined") return;
  if (document.querySelector('link[data-zshxj-npc-head-v2]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = new URL(CSS_HREF, import.meta.url).href;
  link.dataset.zshxjNpcHeadV2 = "1";
  document.head.append(link);
}

function getStillUrl(actor) {
  const authored = actor.style.getPropertyValue("--actor-still").trim();
  const match = authored.match(/url\(\s*["']?([^"')]+)["']?\s*\)/i);
  if (!match || !/^\/assets\/room\/actors\/figure-[a-z0-9-]+\.webp$/i.test(match[1]))
    return null;
  return match[1];
}

/**
 * Find the top of the *visible* figure and top-of-head x-centre.
 * The topmost rows have to include at least a few opaque pixels to
 * avoid interpreting isolated image compression speckles as hair.
 */
function scanHead(image) {
  const sourceW = image.naturalWidth;
  const sourceH = image.naturalHeight;
  if (!sourceW || !sourceH) return null;

  const factor = Math.min(1, 512 / sourceW, 512 / sourceH);
  const w = Math.max(1, Math.round(sourceW * factor));
  const h = Math.max(1, Math.round(sourceH * factor));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", {willReadFrequently: true});
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(image, 0, 0, w, h);
  const pixel = ctx.getImageData(0, 0, w, h).data;

  let topY = -1;
  const enough = Math.max(2, Math.ceil(w * .008));
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) {
      if (pixel[(y * w + x) * 4 + 3] >= 64) n++;
    }
    if (n >= enough) {topY = y; break;}
  }
  if (topY < 0) return null;

  // Compute crown/face centre from a shallow band, not from the wider torso.
  // Restrict to the upper 11% of the SOURCE IMAGE below the first visible row.
  const bandBegin = Math.min(h-1, topY + Math.ceil(h * .015));
  const bandEnd = Math.min(h, Math.max(bandBegin+1, topY + Math.ceil(h * .112)));
  let mass = 0, xSum = 0;
  for (let y = bandBegin; y < bandEnd; y++) {
    for (let x = 0; x < w; x++) {
      const a = pixel[(y * w + x) * 4 + 3];
      if (a < 48) continue;
      mass += a;
      xSum += x * a;
    }
  }
  return {
    crownRatio: topY / h,
    headCenterRatio: mass ? xSum / mass / w : .5,
    imageRatio: sourceW / sourceH,
  };
}

async function loadHead(url) {
  if (headCache.has(url)) return headCache.get(url);
  const promise = (async () => {
    try {
      const image = new Image();
      image.decoding = "async";
      image.src = url;
      await image.decode();
      return scanHead(image);
    } catch (error) {
      console.debug("[ZSHXJ] NPC image measurement fallback:", url, error);
      return null;
    }
  })();
  headCache.set(url, promise);
  return promise;
}

async function positionActor(actor) {
  const body = actor.querySelector(":scope > .room-actor-body");
  const plaque = actor.querySelector(":scope > .room-actor-nameplate");
  const url = getStillUrl(actor);
  if (!body || !plaque || !url) return;
  const sample = await loadHead(url);
  if (!actor.isConnected || !actor.matches(ACTOR_SELECTOR) || !sample) return;

  const rect = body.getBoundingClientRect();
  // The authored CSS uses background-size:contain, background-position:
  // center bottom. Respect that exact sizing when mapping alpha to screen.
  const intrinsic = sample.imageRatio;
  const imageWidth = Math.min(rect.width, rect.height * intrinsic);
  const imageHeight = imageWidth / intrinsic;
  if (imageHeight < 20 || !Number.isFinite(imageHeight)) return;

  // Both measurements are relative to the actor centre and its foot anchor.
  const offsetX = (sample.headCenterRatio - .5) * imageWidth;
  const rise = (1 - sample.crownRatio) * imageHeight;

  actor.style.setProperty("--zshxj-head-offset-x", `${offsetX.toFixed(2)}px`);
  actor.style.setProperty("--zshxj-head-rise", `${rise.toFixed(2)}px`);
}

function joinActor(actor) {
  if (joined.has(actor)) return;
  joined.add(actor);
  void positionActor(actor);
}

function syncActors() {
  sweepQueued = false;
  document.querySelectorAll(ACTOR_SELECTOR).forEach(joinActor);
  const stage = document.querySelector("#app.page--room .room-stage");
  if (!stage || seenStages.has(stage) || typeof ResizeObserver !== "function") return;
  seenStages.add(stage);
  // Re-measure in response to device rotation or viewport/camera resizing.
  if (stageObserver) stageObserver.disconnect();
  stageObserver = new ResizeObserver(() => {
    document.querySelectorAll(ACTOR_SELECTOR).forEach(actor => {
      void positionActor(actor);
    });
  });
  stageObserver.observe(stage);
}

function queueSync() {
  if (sweepQueued) return;
  sweepQueued = true;
  requestAnimationFrame(syncActors);
}

function start() {
  ensureStyle();
  queueSync();
  const app = document.getElementById("app");
  if (!app) return;
  // Only inspect new nodes, not each letter typed into the dialogue window.
  const mutation = new MutationObserver(changes => {
    if (changes.some(change => {
      if (change.type === "attributes") return change.target === app;
      return [...change.addedNodes].some(node => {
        if (!(node instanceof Element)) return false;
        return node.matches(".room-actor,.room-stage") ||
          Boolean(node.querySelector(".room-actor,.room-stage"));
      });
    })) queueSync();
  });
  mutation.observe(app, {
    childList:true, subtree:true, attributes:true,
    attributeFilter:["class"],
  });
  window.addEventListener("resize", queueSync, {passive:true});
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", start, {once:true});
  else start();
}
