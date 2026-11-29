/*
 * ZSHXJ · clean jade knife pointer
 *
 * Preserve PearCrown's original stone blade, bronze handle and mineral
 * textures. Remove SVG ornament components physically, once at mount,
 * instead of relying on CSS: those pieces cannot come back on hover/drag.
 *
 * This is a drop-in replacement for cursor-visual.js. Existing story-feel.js,
 * map cursor, sound and NPC logic continue calling the same public API.
 */
"use strict";

window.ZshxjCursorVisual = (() => {
  const TIP = 7;
  const VIEW_BASIS = 50;
  const PRESS_SCALE = ".86";
  const ORNAMENTS = [
    ".fittings",        // upper and lower curving hooks
    ".intent",          // diamond tail and its icon
    ".capture-ring",    // extra half-circle shown while dragging
    ".seal-band",       // red seal on disabled pointers
    ".edge-echo",       // release trail
  ].join(",");

  // Only retain the authored blade + a short continuous bronze handle.
  const KNIFE_PARTS = [
    ".blade", ".heel", ".tang", ".mineral", ".glint",
    ".rim-light", ".quartz-grain", ".agate-grain",
  ].join(",");

  function paintMaterial(svg, material, textureUrl) {
    const blue = material === "blue";
    svg.dataset.material = blue ? "blue" : "purple";
    const stone = svg.querySelector(".stone-fill");
    if (stone) stone.setAttribute(
      "fill", blue ? "url(#jade-agate)" : "url(#jade-quartz)");
    const image = svg.querySelector(".mineral-image");
    if (image) {
      if (textureUrl) image.setAttribute("href", textureUrl);
      image.setAttribute("x", blue ? "5" : "-39");
    }
  }

  function mount(layer, template) {
    if (!layer || !template?.content?.firstElementChild) return null;
    const svg = template.content.firstElementChild.cloneNode(true);

    // This is the actual fix: remove the elements, not just their CSS
    // opacity. No subsequent data-state, click or animation can show them.
    svg.querySelectorAll(ORNAMENTS).forEach(node => node.remove());
    svg.dataset.state = "default";
    svg.dataset.context = "default";
    svg.removeAttribute("data-kind");

    // The original stylesheet animates the blade, heel and tang separately.
    // Freeze those parts at their real geometry; animate only the WHOLE knife.
    svg.querySelectorAll(KNIFE_PARTS).forEach(node => {
      node.style.setProperty("transform", "none", "important");
      node.style.setProperty("transition", "none", "important");
      node.style.setProperty("animation", "none", "important");
    });
    svg.style.setProperty("transform-origin", "9.722222% 9.722222%", "important");
    svg.style.setProperty("transform", "none", "important");
    svg.style.setProperty("transition", "transform 105ms ease-out", "important");
    svg.style.setProperty("animation", "none", "important");

    // Neutral material lighting: no glint sweep, shaking, or release flash.
    layer.style.setProperty("--glint-x", "18px");
    layer.style.setProperty("--glint-opacity", ".16");
    layer.style.setProperty("--mineral-x", "0px");
    layer.style.setProperty("--rim", ".88");
    layer.style.setProperty("--release-edge", "0");

    layer.replaceChildren(svg);

    function press(state) {
      return state === "simple-press" || state === "pressed" ||
             state === "dragging";
    }
    function setState(state, _context, _kind) {
      const down = press(state);
      // Only two shapes: the exact same knife at 100% or 86% size.
      const next = down ? "simple-press" : "default";
      if (svg.dataset.state !== next) svg.dataset.state = next;
      if (svg.dataset.context !== "default") svg.dataset.context = "default";
      const transform = down ? `scale(${PRESS_SCALE})` : "none";
      if (svg.style.getPropertyValue("transform") !== transform)
        svg.style.setProperty("transform", transform, "important");
    }

    return {
      setMaterial(material, textureUrl) {
        paintMaterial(svg, material, textureUrl);
      },
      setState,
      position(x, y, size) {
        const offset = TIP * size / VIEW_BASIS;
        const value = `${size}px`;
        if (layer.style.getPropertyValue("--size") !== value)
          layer.style.setProperty("--size", value);
        layer.style.transform =
          `translate3d(${x - offset}px,${y - offset}px,0)`;
      },
      light() {
        // Intentionally no changing highlights or separate parts.
      },
      release() {
        // Intentionally no blade rebound and no circle.
      },
      stopRelease() {
        // No queued animation exists.
      },
    };
  }

  return Object.freeze({mount, paintMaterial, settleMs: 105});
})();
