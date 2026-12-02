/**
 * ZSHXJ · one native image cursor, no follower SVG.
 *
 * The previous implementation rendered a separate SVG pointer and tried to
 * hide the browser's real cursor on every hover. That two-engine design
 * flickered when styles changed on button hover, drag, and view rerenders.
 *
 * Now the browser cursor ITSELF is the authored jade knife. There is no
 * second DOM cursor, no rAF repositioning, no per-hover style toggle.
 * Four local PNG variants preserve purple/blue and the 86% press state.
 *
 * Touch, keyboard focus, all game events, drag/click hit testing and
 * text-input caret functionality are unaffected.
 */

const FLAG = "data-zshxj-knife";
const PRESS_FLAG = "data-zshxj-knife-down";
const STYLE_ID = "zshxj-native-knife-v2";
const PATH = "/assets/ui/";
const COLORS = ["purple", "blue"];

function imageName(color, pressed) {
  return `${PATH}jade-knife-${color}${pressed ? "-pressed" : ""}.webp`;
}

function ensureStyles() {
  // The live ZSHXJ server sends CSP: style-src 'self' (without unsafe-inline).
  // An injected <style> is REJECTED by the browser. That was the missing
  // piece in our previous test and why the game still showed a system arrow.
  //
  // A same-origin external CSS file loaded with <link rel=stylesheet> is
  // ALLOWED by that CSP; this stylesheet exists inside public/.
  const existing = document.getElementById(STYLE_ID);
  if (existing?.tagName === "LINK") return existing;
  existing?.remove();  // old blocked <style> from a previous module instance

  const link = document.createElement("link");
  link.id = STYLE_ID;
  link.rel = "stylesheet";
  link.href = "/zshxj-native-knife-cursor.css?v=csp-fixed-2";
  link.addEventListener("load", () => {
    document.documentElement.dataset.zshxjKnifeCss = "loaded";
  }, {once:true});
  link.addEventListener("error", () => {
    document.documentElement.dataset.zshxjKnifeCss = "failed";
    console.error("ZSHXJ jade cursor CSS failed to load:", link.href);
  }, {once:true});
  document.head.append(link);
  return link;
}

// Only controls that explicitly set inline `cursor: ... !important` could
// outrank the image-CSS rule. Remove those declarations BEFORE a pointer
// reaches them, rather than changing styles on pointerover/mouseout.
function makeInlineStyleGuard() {
  const saved = new Map();
  let observer = null;
  let enabled = false;

  function take(element) {
    if (!enabled || !(element instanceof Element) || !element.style) return;
    const value = element.style.getPropertyValue("cursor");
    if (!value) return;
    const priority = element.style.getPropertyPriority("cursor");
    saved.set(element,{value,priority});
    element.style.removeProperty("cursor");
  }
  function subtree(node) {
    if (!enabled || !(node instanceof Element)) return;
    take(node);
    for (const el of node.querySelectorAll('[style*="cursor" i]')) take(el);
  }
  function changed(records) {
    if (!enabled) return;
    for (const item of records) {
      if (item.type === "attributes") take(item.target);
      else for (const node of item.addedNodes) subtree(node);
    }
  }
  return {
    start() {
      if (enabled) return;
      enabled = true;
      subtree(document.documentElement);
      observer = new MutationObserver(changed);
      observer.observe(document.documentElement,{
        subtree:true,childList:true,attributes:true,attributeFilter:["style"]
      });
    },
    stop() {
      if (!enabled) return;
      enabled = false;
      observer?.disconnect();
      observer = null;
      for (const [node,old] of saved) {
        if (!node.style) continue;
        // If another game module has explicitly changed this property since
        // the guard removed it, keep that value rather than overwrite it.
        if (node.style.getPropertyValue("cursor")) continue;
        node.style.setProperty("cursor",old.value,old.priority);
      }
      saved.clear();
    }
  };
}

export function createNativeKnifeCursor() {
  ensureStyles();
  const root = document.documentElement;
  const guard = makeInlineStyleGuard();
  let enabled=false;
  let material="purple";
  let down=false;

  // Hint the browser to cache all 4 tiny cursor PNGs. This is not an overlay.
  for (const color of COLORS) for (const pressed of [false,true]) {
    const img=new Image();
    img.decoding="sync";
    img.src=imageName(color,pressed);
  }

  function syncState() {
    if (enabled) {
      root.setAttribute(FLAG,material);
      if (down)root.setAttribute(PRESS_FLAG,"1");
      else root.removeAttribute(PRESS_FLAG);
    } else {
      root.removeAttribute(FLAG);
      root.removeAttribute(PRESS_FLAG);
    }
  }
  return {
    setEnabled(value) {
      const next=Boolean(value);
      if (next===enabled)return;
      enabled=next;
      if (next) {
        // Apply the image-based cursor first; the fallback stays invisible.
        syncState();
        guard.start();
      } else {
        guard.stop();
        syncState();
      }
    },
    setMaterial(name) {
      const next=name==="blue"?"blue":"purple";
      if (material===next)return;
      material=next;syncState();
    },
    setPressed(value) {
      const next=Boolean(value);
      if (down===next)return;
      down=next;syncState();
    },
    isEnabled() {return enabled;},
  };
}
