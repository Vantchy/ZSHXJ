
/* Route preparation and photography run together on one animation clock. */
const DURATION = 670;
const FIELD_WIDTH = 112;
const SCENE_ART = "#app .map-camera-image, #app .room-world-picture";
const SCENE_DETAILS = "#app .scene-gate, #app .room-actor, #app .room-world > button";
const warmedArt = new Map();
let inFlight = null;

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => {
  const n = clamp(value);
  return n * n * (3 - 2 * n);
};

function resolve(target) {
  try { return typeof target === "function" ? target() : target; }
  catch { return null; }
}

function frame() {
  return new Promise(done => {
    // Hidden tabs can suspend requestAnimationFrame while a save is in flight.
    const timer = setTimeout(() => {
      cancelAnimationFrame(raf);
      done(performance.now());
    }, 62);
    const raf = requestAnimationFrame(now => { clearTimeout(timer); done(now); });
  });
}

export function primeSceneArt(source) {
  if (!source || warmedArt.has(source) || navigator.connection?.saveData) return;
  const art = new Image();
  art.decoding = "async";
  art.fetchPriority = "low";
  warmedArt.set(source, art);
  if (warmedArt.size > 4) warmedArt.delete(warmedArt.keys().next().value);
  art.addEventListener("error", () => {
    if (warmedArt.get(source) === art) warmedArt.delete(source);
  }, {once: true});
  art.src = source;
  void art.decode?.().catch(() => {});
}

function canvas(width, height) {
  const result = document.createElement("canvas");
  result.width = width;
  result.height = height;
  return result;
}

function thresholdField(width, height, center) {
  const data = new Float32Array(width * height);
  const seeds = Array.from({length: 8}, (_, y) => Array.from({length: 12}, (_, x) => {
    const value = Math.sin(x * 127.1 + y * 311.7 + .75) * 43758.5453123;
    return value - Math.floor(value);
  }));
  const [centerX, centerY] = center;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const v = y / height;
      const a = u * 10, b = v * 6;
      const i = Math.floor(a), j = Math.floor(b);
      const dx = ease(a - i), dy = ease(b - j);
      const row = k => seeds[k][i] * (1 - dx) + seeds[k][i + 1] * dx;
      const coarse = row(j) * (1 - dy) + row(j + 1) * dy;
      const fine = Math.sin(u * 46 + v * 27 + coarse * 3) * .034 +
        Math.cos(v * 37 - u * 25) * .028;
      const distance = Math.hypot((u - centerX) * .9, v - centerY);
      data[y * width + x] = .045 + coarse * .28 + distance * .57 + fine;
    }
  }
  return data;
}

function artworkSnapshot(source, width, height, bounds) {
  if (!source?.naturalWidth || !source?.isConnected) return null;
  const rect = source.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const art = canvas(width, height);
  const ctx = art.getContext("2d");
  if (!ctx) return null;
  const sx = width / bounds.width;
  const sy = height / bounds.height;
  const filter = getComputedStyle(source).filter;
  if (filter && filter !== "none") ctx.filter = filter;
  ctx.drawImage(source,
    (rect.left - bounds.left) * sx, (rect.top - bounds.top) * sy,
    rect.width * sx, rect.height * sy);
  return art;
}

function paintedOrigin(bounds, exitEl, origin) {
  const parts = origin?.match(/([\d.]+)%\s+([\d.]+)%/);
  if (!parts || !exitEl) return [.55, .49];
  const rect = exitEl.getBoundingClientRect();
  return [
    clamp((rect.left + rect.width * Number(parts[1]) / 100 - bounds.left) / bounds.width),
    clamp((rect.top + rect.height * Number(parts[2]) / 100 - bounds.top) / bounds.height),
  ];
}

function createWash(surface, source, bounds, center) {
  if (!bounds.width || !bounds.height) return null;
  const downscale = Math.min(1, 1024 / Math.max(bounds.width, bounds.height));
  const width = Math.max(2, Math.round(bounds.width * downscale));
  const height = Math.max(2, Math.round(bounds.height * downscale));
  const art = artworkSnapshot(source, width, height, bounds);
  const display = canvas(width, height);
  const displayContext = display.getContext("2d");
  if (!displayContext) return null;
  const fieldHeight = Math.max(35, Math.round(FIELD_WIDTH * height / width));
  const mask = canvas(FIELD_WIDTH, fieldHeight);
  const maskContext = mask.getContext("2d");
  const light = canvas(FIELD_WIDTH, fieldHeight);
  const lightContext = light.getContext("2d");
  if (!maskContext || !lightContext) return null;
  const field = thresholdField(FIELD_WIDTH, fieldHeight, center);
  const pixels = maskContext.createImageData(FIELD_WIDTH, fieldHeight);
  const glow = lightContext.createImageData(FIELD_WIDTH, fieldHeight);
  for (let i = 0; i < field.length; i++) {
    glow.data[i * 4] = 236;
    glow.data[i * 4 + 1] = 214;
    glow.data[i * 4 + 2] = 166;
  }
  display.className = "scene-wash__art";
  display.style.transformOrigin = `${center[0]*100}% ${center[1]*100}%`;
  surface.prepend(display);
  let lastProgress = -1;
  return (progress, zoom) => {
    display.style.transform = `scale(${zoom})`;
    // While a route is loading, move the cached canvas as one layer. The
    // mask and full-size composite only repaint during the actual reveal.
    if (progress === lastProgress) return;
    lastProgress = progress;
    const flow = progress * (1.38 - .38 * progress);
    const incoming = ease(progress / .23);
    const remaining = 1 - ease((progress - .64) / .36);
    displayContext.clearRect(0, 0, width, height);
    displayContext.globalCompositeOperation = "source-over";
    for (let i = 0; i < field.length; i++) {
      const eroded = ease((flow - field[i] + .125) / .31);
      pixels.data[i * 4 + 3] = Math.round(255 * (1 - eroded * incoming) * remaining);
      glow.data[i * 4 + 3] = Math.round(142 * eroded * (1 - eroded) * incoming * remaining);
    }
    maskContext.putImageData(pixels, 0, 0);
    if (art) {
      displayContext.globalAlpha = 1 - flow * .27;
      displayContext.drawImage(art, 0, 0);
    } else {
      displayContext.globalAlpha = .32;
      displayContext.fillStyle = "#dce3d2";
      displayContext.fillRect(0, 0, width, height);
    }
    displayContext.globalAlpha = 1;
    displayContext.globalCompositeOperation = "destination-in";
    displayContext.drawImage(mask, 0, 0, width, height);
    displayContext.globalCompositeOperation = "source-over";
    lightContext.putImageData(glow, 0, 0);
    displayContext.drawImage(light, 0, 0, width, height);
  };
}

async function waitForSceneArt(image, signal) {
  if (!image || image.complete || typeof image.decode !== "function") return;
  let timer, cancel;
  try {
    await Promise.race([
      image.decode().catch(() => {}),
      new Promise(resolve => {
        timer = setTimeout(resolve, 500);
        cancel = resolve;
        if (signal.aborted) resolve();
        else signal.addEventListener("abort", cancel, {once: true});
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

export function cloudDescend(swap, options = {}) {
  if (inFlight) return inFlight;
  const duration = options.durationMs ?? DURATION;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || duration <= 0) {
    return Promise.resolve().then(swap);
  }

  const run = async () => {
    const started = performance.now();
    const overlay = document.createElement("div");
    overlay.className = "scene-wash";
    overlay.setAttribute("aria-hidden", "true");
    overlay.dataset.phase = "approach";
    const surface = document.createElement("div");
    surface.className = "scene-wash__surface";
    const mist = document.createElement("i");
    mist.className = "scene-wash__haze";
    const cue = document.createElement("i");
    cue.className = "scene-wash__cue";
    surface.append(mist, cue);
    overlay.append(surface);
    document.body.append(overlay);

    const app = document.getElementById("app");
    const outgoingView = app?.firstElementChild;
    const outgoingArt = document.querySelector(SCENE_ART);
    const previousInert = app?.inert;
    const touched = new Map();
    const cancelMotion = new AbortController();
    let locked = false;
    let nextFocus = null;
    let enterEl = null;
    let details = [];
    let revealAt = Infinity;
    let endAt = Infinity;
    let routeFailed = false;
    let routeError, routeValue;
    let unchanged = false;

    function touch(element) {
      if (!element || touched.has(element)) return;
      const {scale, transformOrigin, opacity, transition} = element.style;
      touched.set(element, {scale, transformOrigin, opacity, transition});
      element.style.transition = "none";
    }
    function cancel(event) {
      if (event.type === "keydown" && event.key !== "Escape") return;
      cancelMotion.abort();
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
    }

    const bounds = surface.getBoundingClientRect();
    const exitEl = resolve(options.exit?.el);
    const center = paintedOrigin(bounds, exitEl, options.exit?.origin);
    surface.style.setProperty("--wash-x", center[0]*100 + "%");
    surface.style.setProperty("--wash-y", center[1]*100 + "%");
    const wash = createWash(surface, outgoingArt, bounds, center);
    const exitZoom = clamp((options.exit?.to ?? 1.24) - 1) * .20;
    const fade = new Set([
      ...(resolve(options.fade) || []),
      ...document.querySelectorAll("#app .map-terrain, #app .map-terrain-labels"),
    ]);
    for (const element of fade) touch(element);
    wash?.(0, 1);
    overlay.addEventListener("click", cancel);
    window.addEventListener("keydown", cancel, true);

    // Start the guarded route on the same turn as the visual feedback.
    // The outgoing layer continues to move while its successor loads.
    const route = Promise.resolve().then(swap).then(async value => {
      routeValue = value;
      if (cancelMotion.signal.aborted) return;
      const incomingArt = document.querySelector(SCENE_ART);
      if (app?.firstElementChild === outgoingView && incomingArt === outgoingArt) {
        unchanged = true;
        return;
      }
      enterEl = resolve(options.enter?.el) ?? incomingArt?.closest(".map-camera-scene, .room-stage");
      if (enterEl) {
        touch(enterEl);
        const rect = enterEl.getBoundingClientRect();
        if (rect.width && rect.height) {
          enterEl.style.transformOrigin =
            clamp((bounds.left + center[0] * bounds.width - rect.left) / rect.width) * 100 + "% " +
            clamp((bounds.top + center[1] * bounds.height - rect.top) / rect.height) * 100 + "%";
        }
        // Both map and room backgrounds stay within cover during entry.
        enterEl.style.scale = "1.04";
      }
      if (incomingArt) {
        details = [...document.querySelectorAll(SCENE_DETAILS)];
        for (const element of details) {
          touch(element);
          element.style.opacity = "0";
        }
      }
      if (app && !app.inert) {
        nextFocus = document.activeElement;
        app.inert = true;
        locked = true;
      }
      await waitForSceneArt(incomingArt, cancelMotion.signal);
      revealAt = Math.max(performance.now(), started + 40);
      endAt = Math.max(started + duration, revealAt + duration * .69);
    }).catch(error => {
      routeFailed = true;
      routeError = error;
    });

    try {
      while (!cancelMotion.signal.aborted && !routeFailed && !unchanged) {
        const now = await frame();
        if (routeFailed || unchanged || cancelMotion.signal.aborted) break;
        const age = Math.max(0, now - started);
        const progress = now < revealAt ? 0 : clamp((now - revealAt) / (endAt - revealAt));
        if (progress > 0) overlay.dataset.phase = "unfold";

        const glide = 1 - Math.exp(-age / 245);
        const oldDetail = 1 - ease(age / 160);
        const newDetail = ease((progress - .18) / .74);
        for (const element of fade) element.style.opacity = String(oldDetail);
        for (const element of details) element.style.opacity = String(newDetail);
        if (enterEl) {
          const settling = (1 - progress) * (1 - progress);
          enterEl.style.scale = String(1 + .04 * settling);
        }
        wash?.(progress, 1 + exitZoom * glide);
        const accent = ease(age / 66) * (1 - ease((age - 125) / 250));
        cue.style.opacity = String(options.exit?.origin ? accent * (1 - progress) : 0);
        cue.style.transform = "translate(-50%, -50%) scale(" + (.5 + glide * 1.7) + ")";
        mist.style.opacity = String(.11 * glide * (1 - progress) + .09 * Math.sin(Math.PI * progress));
        mist.style.transform = "translateX(" + (progress * 3) + "%) scale(1.025)";
        if (progress >= 1) break;
      }
      await route;
      if (routeFailed) throw routeError;
      return routeValue;
    } finally {
      cancelMotion.abort();
      for (const [element, properties] of touched) Object.assign(element.style, properties);
      if (locked) {
        app.inert = previousInert;
        if (document.activeElement === document.body && app.contains(nextFocus)) {
          nextFocus?.focus?.({preventScroll: true});
        }
      }
      window.removeEventListener("keydown", cancel, true);
      overlay.remove();
    }
  };

  inFlight = run().finally(() => { inFlight = null; });
  return inFlight;
}
