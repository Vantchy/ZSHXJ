/**
 * ZSHXJ / PearCrown: fixed local-map hover introduction.
 *
 * Uses PearCrown's EXISTING .map-terrain-labels and mapStagePreview text.
 * World map remains silent. On chapter maps, the caption appears centred
 * ABOVE the selected .scene-gate__dot, regardless of mouse position.
 *
 * We do not patch app.js, map-terrain.js, navigation, map masks or markers.
 * Only overlay coordinates are replaced with CSS !important variables so
 * PearCrown's cursor-avoidance placement cannot make the caption hop sides.
 */

const ROOT = "#app.page--map.map--chapter";
const EDGE = 13;
const HEAD_GAP = 23;

let connected = null;
let queuedConnect = false;
let queuedAlign = false;

const clamp = (value,min,max) => Math.max(min,Math.min(Math.max(min,max),value));

function currentMap() {
  const app=document.querySelector(ROOT);
  const viewport=app?.querySelector(".map-viewport");
  const scene=viewport?.querySelector(".map-camera-scene");
  const labels=viewport?.querySelector(".map-terrain-labels");
  const sign=labels?.querySelector(".map-terrain__name");
  const terrain=scene?.querySelector(".map-terrain");
  return app && viewport && scene && sign && terrain
    ? {app,viewport,scene,sign,terrain} : null;
}

function findMarker(map,id) {
  if (!id) return null;
  // Find the original clickable marker; its dot is the precise visual anchor.
  for (const node of map.scene.querySelectorAll(".scene-gate[data-marker-id]")) {
    if (node.getAttribute("data-marker-id") === id) return node;
  }
  return null;
}

function align() {
  queuedAlign=false;
  if(!connected) return;
  const {map}=connected;
  if(!map.viewport.isConnected || !map.app.matches(ROOT))return;

  const {sign,terrain,viewport}=map;
  const id=terrain.getAttribute("data-terrain-marker");
  const marker=findMarker(map,id);
  if (sign.hidden || !sign.classList.contains("is-visible") || !marker) {
    // Important: the source game first removes .is-visible, then its opacity
    // transition finishes. Dropping data-zshxj-anchor-fixed here would let
    // PearCrown's older inline top/left snap the fading caption BELOW the pin.
    //
    // Freeze the last anchored coordinates until the next real marker. Hide
    // immediately in place, instead of fading at a different screen position.
    // No removal of data-zshxj-anchor-fixed and NO coordinate reset here.
    if (sign.dataset.zshxjAnchorFixed === "yes") {
      sign.style.setProperty("transition", "none", "important");
      sign.style.setProperty("opacity", "0", "important");
    }
    return;
  }

  // On the next genuine hover, allow the original opacity presentation again.
  // The position variables will be recalculated BEFORE the next frame paints.
  sign.style.removeProperty("transition");
  sign.style.removeProperty("opacity");

  const view=viewport.getBoundingClientRect();
  const dot=marker.querySelector(".scene-gate__dot") || marker;
  const pin=dot.getBoundingClientRect();
  const label=sign.getBoundingClientRect();
  if (!view.width || !view.height || !pin.width || !pin.height ||
      !label.width || !label.height) return;

  const maxLeft=Math.max(view.left+EDGE,view.right-label.width-EDGE);
  const centerX=pin.left+pin.width/2;
  const left=clamp(centerX-label.width/2,view.left+EDGE,maxLeft);

  const topbar=map.app.querySelector(".room-topbar");
  const topbarBottom=topbar?.getBoundingClientRect().bottom || view.top;
  const topSafe=Math.max(view.top+EDGE,topbarBottom+11);
  const bottomSafe=Math.max(topSafe,view.bottom-label.height-EDGE);

  // Same fixed ABOVE anchor for hovering from left/right/below/top.
  // Extra headroom is needed only for the currently selected location seal.
  const seal=marker.querySelector(".story-location-ornament");
  const gap=seal ? 52 : HEAD_GAP;
  const top=clamp(pin.top-label.height-gap,topSafe,bottomSafe);

  sign.style.setProperty("--zshxj-fixed-tooltip-left",
    `${Math.round(left-view.left)}px`);
  sign.style.setProperty("--zshxj-fixed-tooltip-top",
    `${Math.round(top-view.top)}px`);
  if (sign.dataset.zshxjAnchorFixed!=="yes")
    sign.dataset.zshxjAnchorFixed="yes";
}

function requestAlign() {
  if(queuedAlign)return;
  queuedAlign=true;
  requestAnimationFrame(align);
}

function disconnect() {
  if(!connected)return;
  connected.abort.abort();
  connected.observer.disconnect();
  connected.resize?.disconnect();
  connected.map.sign.removeAttribute("data-zshxj-anchor-fixed");
  connected=null;
}

function connect() {
  queuedConnect=false;
  const map=currentMap();
  if (!map) {
    disconnect();
    return;
  }
  if (connected && connected.map.viewport===map.viewport &&
      connected.map.sign===map.sign &&
      connected.map.terrain===map.terrain) {
    requestAlign();
    return;
  }

  disconnect();
  const abort=new AbortController();
  const observer=new MutationObserver(requestAlign);
  observer.observe(map.sign,{
    attributes:true,attributeFilter:["class","hidden"],
    childList:true,subtree:true
  });
  observer.observe(map.terrain,{
    attributes:true,attributeFilter:["data-terrain-marker"]
  });

  // Re-align when camera moves, not when cursor merely approaches a point
  // from another side. During dragging the original overlay hides itself.
  map.viewport.addEventListener("pointermove",requestAlign,{
    passive:true,signal:abort.signal
  });
  map.viewport.addEventListener("pointerleave",requestAlign,{
    passive:true,signal:abort.signal
  });
  window.addEventListener("resize",requestAlign,{
    passive:true,signal:abort.signal
  });
  window.addEventListener("scroll",requestAlign,{
    passive:true,signal:abort.signal
  });

  let resize=null;
  if (typeof ResizeObserver==="function") {
    resize=new ResizeObserver(requestAlign);
    resize.observe(map.viewport);
  }
  connected={map,abort,observer,resize};
  requestAlign();
}

function requestConnect() {
  if (queuedConnect) return;
  queuedConnect=true;
  requestAnimationFrame(connect);
}

function start() {
  const app=document.getElementById("app");
  if (!app) return;
  requestConnect();
  // Scene and tooltip are created only after entering a chapter map.
  // Attribute changes within the map's own tooltip are observed separately,
  // avoiding the cost of tracking all mouse/animation style mutations.
  const observer=new MutationObserver(requestConnect);
  observer.observe(app,{
    subtree:true,childList:true,attributes:true,attributeFilter:["class"]
  });
}

if (typeof document!=="undefined") {
  if(document.readyState==="loading")
    document.addEventListener("DOMContentLoaded",start,{once:true});
  else start();
}
