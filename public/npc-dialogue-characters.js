/*
 * ZSHXJ · Character visual aliases
 *
 * 青衣女子 (yin-qingyi) is the younger 卯 (mao).
 * Reuse 卯's full-length pose, walk sheet and six conversation expressions.
 *
 * Only visual resources are aliased: preserve the original character ID,
 * the chapter's dialogue/quest data and the displayed name "青衣女子".
 * No new images are needed; all artwork is already present in public/assets.
 */
(function (global) {
  "use strict";

  const portraitBase = "/assets/story/portraits";
  const expressionKeys = ["smile", "surprised", "angry", "sad", "thinking", "serious"];

  function makeCharacter(artId, displayName) {
    const expressions = {};
    for (const expression of expressionKeys) {
      expressions[expression] = `${portraitBase}/${artId}/${artId}_${expression}.webp`;
    }
    return {
      name: displayName,
      defaultExpression: "serious",
      expressions,
      objectPosition: "50% 50%"
    };
  }

  global.NPC_DIALOGUE_CHARACTER_CONFIG = {
    characters: {
      hai: makeCharacter("hai", "亥"),
      zi: makeCharacter("zi", "子"),
      chou: makeCharacter("chou", "丑"),
      yin: makeCharacter("yin", "寅"),
      mao: makeCharacter("mao", "卯"),

      // All six faces share 卯's exact images. The story name stays unchanged.
      "yin-qingyi": makeCharacter("mao", "青衣女子"),
    },
    placeholderNameMap: {
      "人物": "hai",
      "亥": "hai",
      "子": "zi",
      "丑": "chou",
      "寅": "yin",
      "卯": "mao",
      "青衣女子": "yin-qingyi",
    }
  };

  /*
   * The current room-world.js only dresses five authored leading characters.
   * Other names get a placeholder nameplate via [data-visual-prompt].
   *
   * Rather than overwriting room-world.js (which also owns the camera,
   * movement and NPC click behaviour), dress ONLY yin-qingyi's generated
   * button once it exists. This keeps all of the user's room logic intact.
   */
  const SELECTOR = [
    '.room-actor--npc[data-npc-id="yin-qingyi"]',
    '.room-actor--npc[title="与青衣女子交谈"]',
  ].join(", ");

  const maoAppearance = Object.freeze({
    still: 'url("/assets/room/actors/figure-mao.webp")',
    walk: 'url("/assets/room/actors/walk-mao.webp")',
    height: "281px",
    rest: "5.4s",
    breath: ".006",
  });

  function dressQingyi(actor) {
    if (!(actor instanceof Element) || !actor.matches(SELECTOR)) return;
    if (actor.getAttribute("data-zshxj-qingyi-art") === "mao") return;

    // Remove the original placeholder that hides both the body and shadow.
    actor.removeAttribute("data-visual-prompt");
    actor.setAttribute("data-visual-actor", "mao");
    actor.style.setProperty("--actor-still", maoAppearance.still);
    actor.style.setProperty("--actor-walk", maoAppearance.walk);
    actor.style.setProperty("--actor-art-height", maoAppearance.height);
    actor.style.setProperty("--actor-rest-length", maoAppearance.rest);
    actor.style.setProperty("--actor-rest-rise", maoAppearance.breath);
    actor.setAttribute("data-zshxj-qingyi-art", "mao");

    // Keep data-npc-id, button action, nameplate text and aria labels:
    // the plot still refers to her as 青衣女子 at this point in time.
  }

  function dressPresentActors(app) {
    app.querySelectorAll(SELECTOR).forEach(dressQingyi);
  }

  /*
   * NPC rectangular-edge clean-up, revision 2.
   *
   * room-visual.css explicitly draws an outline around the SELECTED NPC's
   * room-actor-body. Unlike the previous version, we also enforce the visual
   * rule on the actual live elements with inline !important; this protects
   * against later stylesheet injection and against actor-selection changes.
   *
   * Keep .room-actor--selected, aria-current, focus, hitbox, images and labels.
   */

  const NPC_RECT_SELECTOR = ".room-world .room-actor--npc";
  const EDGE_STYLE_ID = "zshxj-npc-no-rectangles-v2";

  function installNoRectangleStyles() {
    if (document.getElementById(EDGE_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = EDGE_STYLE_ID;
    style.textContent = `
      /* Default NPC button, hover, focus and author-selected states. */
      #app .room-world .room-actor--npc,
      #app .room-world .room-actor--npc:is(
        :hover, :focus, :focus-visible, .room-actor--selected,
        [aria-current="true"]) {
        outline: 0 !important;
        outline-offset: 0 !important;
        border: 0 !important;
        box-shadow: none !important;
      }

      /* The actual ~280–314px portrait hit rectangle, including the
         .room-world--multi selected NPC in room-visual.css. */
      #app .room-world .room-actor--npc > .room-actor-body,
      #app .room-world--multi .room-actor--npc.room-actor--selected > .room-actor-body,
      #app .room-world .room-actor--npc[aria-current="true"] > .room-actor-body,
      #app .room-world .room-actor--npc:focus-visible > .room-actor-body {
        outline: 0 !important;
        outline-offset: 0 !important;
        border: 0 !important;
        box-shadow: none !important;
      }

      /* Defensive: only remove rectangular edge decoration from pseudo
         layers; DO NOT hide the original image, shadow or nameplate. */
      #app .room-world .room-actor--npc::before,
      #app .room-world .room-actor--npc::after,
      #app .room-world .room-actor--npc > .room-actor-body::before,
      #app .room-world .room-actor--npc > .room-actor-body::after {
        outline: 0 !important;
        border: 0 !important;
        box-shadow: none !important;
      }
    `;
    (document.head || document.documentElement).append(style);
  }

  function quietInlineEdge(element) {
    if (!element || !element.style) return;
    const propertyValues = {
      "outline": "none",
      "outline-offset": "0px",
      "border": "0",
      "box-shadow": "none"
    };
    for (const [property, value] of Object.entries(propertyValues)) {
      if (element.style.getPropertyValue(property) !== value ||
          element.style.getPropertyPriority(property) !== "important") {
        element.style.setProperty(property, value, "important");
      }
    }
  }

  function suppressNpcRectangle(actor) {
    if (!(actor instanceof Element) || !actor.matches(NPC_RECT_SELECTOR))
      return;
    quietInlineEdge(actor);
    quietInlineEdge(actor.querySelector(":scope > .room-actor-body"));
    // Do not change the original room-actor--selected class or aria-current.
  }

  function refreshPresentActors(root) {
    if (!(root instanceof Element)) return;
    if (root.matches(NPC_RECT_SELECTOR)) {
      dressQingyi(root);
      suppressNpcRectangle(root);
    }
    for (const actor of root.querySelectorAll(NPC_RECT_SELECTOR)) {
      dressQingyi(actor);
      suppressNpcRectangle(actor);
    }
  }

  function watchApp() {
    installNoRectangleStyles();
    const app = document.getElementById("app");
    if (!app) return;

    refreshPresentActors(app);
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === "attributes") {
          // A scene just selected a new NPC. Keep that state; re-apply the
          // non-visual edge suppression in case the renderer restyled it.
          suppressNpcRectangle(change.target);
          continue;
        }
        for (const node of change.addedNodes) {
          if (!(node instanceof Element)) continue;
          refreshPresentActors(node);
          // If the body span was added later than the NPC button:
          const actor = node.closest(NPC_RECT_SELECTOR);
          if (actor) suppressNpcRectangle(actor);
        }
      }
    });
    observer.observe(app, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "aria-current"]
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", watchApp, { once: true });
  } else {
    watchApp();
  }
})(window);
