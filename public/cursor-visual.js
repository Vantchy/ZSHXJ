"use strict";

window.ZshxjCursorVisual = (() => {
  const apex = 7;
  const sizeBasis = 50;
  const settleMs = 255;

  function paintMaterial(svg, material, textureUrl) {
    const blue = material === "blue";
    svg.dataset.material = blue ? "blue" : "purple";
    svg.querySelector(".stone-fill").setAttribute("fill", blue ? "url(#jade-agate)" : "url(#jade-quartz)");
    const texture = svg.querySelector(".mineral-image");
    texture.setAttribute("href", textureUrl);
    texture.setAttribute("x", blue ? "5" : "-39");
  }

  // The host owns hit testing and actions. This layer only draws the pointer.
  function mount(layer, template) {
    const svg = template.content.firstElementChild.cloneNode(true);
    const blade = svg.querySelector(".blade");
    const symbol = svg.querySelector(".intent-mark");
    let settle;
    layer.replaceChildren(svg);

    function property(name, value) {
      if (layer.style.getPropertyValue(name) !== value) layer.style.setProperty(name, value);
    }

    return {
      setMaterial(material, textureUrl) { paintMaterial(svg, material, textureUrl); },
      setState(state, context, kind) {
        if (svg.dataset.state !== state) svg.dataset.state = state;
        if (svg.dataset.context !== context) svg.dataset.context = context;
        if (kind && symbol.getAttribute("href") !== "#jade-" + kind) symbol.setAttribute("href", "#jade-" + kind);
      },
      position(x, y, size) {
        const offset = apex * size / sizeBasis;
        property("--size", size + "px");
        layer.style.transform = `translate3d(${x - offset}px,${y - offset}px,0)`;
      },
      light(state, speed, release, direction) {
        const travel = release > 0 ? 32 * (1 - release) : 0;
        property("--glint-x", (state === "pressed" ? 11 : 15 + travel + speed * direction * 9).toFixed(2) + "px");
        property("--glint-opacity", (state === "pressed" ? .12 : .21 + .21 * speed + 1.35 * release * (1 - release)).toFixed(2));
        property("--mineral-x", (speed * direction * 1.85).toFixed(2) + "px");
        property("--rim", (state === "pressed" ? .57 : .86 + .14 * speed).toFixed(2));
        property("--release-edge", (.72 * release).toFixed(2));
      },
      release(context) {
        settle?.cancel();
        const width = context === "hover" || context === "grab" ? 1.08 : 1;
        settle = blade.animate([
          { transform: "scale(.81,.76)", easing: "cubic-bezier(.22,.78,.2,1)" },
          { transform: `scale(${width * 1.11},1.06)`, offset: .43 },
          { transform: `scale(${width},1)` }
        ], { duration: settleMs });
      },
      stopRelease() { settle?.cancel(); }
    };
  }

  return Object.freeze({ mount, paintMaterial, settleMs });
})();
