/**
 * ZSHXJ · native-image Jade cursor + original ambience/NPC entrypoints.
 *
 * One pointer system only: native CSS image. The earlier #jade-game-pointer
 * follower is NOT mounted; button hover cannot reveal a "second" arrow by
 * racing with its requestAnimationFrame or target-class updates.
 */
import { createNativeKnifeCursor } from "./zshxj-native-knife-cursor.js?v=1";
import { installNpcOnlyInteraction } from "./zshxj-npc-interaction-guard.js?v=1";
import { createSound } from "./story-sound.js";

const CURSOR_KEY = "zshxj.visual.c038.cursor";
const SOUND_KEY = "zshxj.visual.c038.ambience";

function read(key,fallback) {
  try {return localStorage.getItem(key)===null ? fallback :
    localStorage.getItem(key)==="on";}
  catch {return fallback;}
}
function save(key,value) {
  try {localStorage.setItem(key,value?"on":"off");}
  catch { /* Browser guest mode */ }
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
  const sound=createSound();
  let soundEnabled=read(SOUND_KEY,true);
  let cursorEnabled=read(CURSOR_KEY,true);
  sound.enabled(soundEnabled,false);

  const fine=matchMedia("(hover: hover) and (pointer: fine)");
  const knife=createNativeKnifeCursor();
  let level="";
  let area="";
  const sync=()=>knife.setEnabled(cursorEnabled && fine.matches);
  sync();

  function sceneMode() {
    const stage=root.querySelector(".room-stage[data-visual-location]");
    const viewed=stage?.getAttribute("data-visual-location")||"";
    const family=root.classList.contains("page--map") ? "map" :
      stage ? "room" : root.classList.contains("page--level")?"level":"";
    if (area===viewed && family===level) return;
    area=viewed;level=family;
    const tone=level==="room"?modeFor(area):level==="map"?"map":"dim";
    if (stage) stage.dataset.ambience=tone;
    if (level) sound.mode(tone);
    sound.enabled(soundEnabled && Boolean(level),false);
    knife.setMaterial(/night|diviner/.test(area)?"blue":"purple");
    knife.setPressed(false);
  }

  // Press changes the actual native cursor image rather than scaling an
  // additional DOM overlay. All pointer events go to the original game.
  window.addEventListener("pointerdown",event=>{
    if (root.contains(event.target) && soundEnabled && level)sound.start();
    if (event.pointerType==="mouse" && event.button===0)
      knife.setPressed(true);
  },{capture:true,passive:true});
  const release=event=>{
    if (event.pointerType==="mouse")knife.setPressed(false);
  };
  window.addEventListener("pointerup",release,{capture:true,passive:true});
  window.addEventListener("pointercancel",release,{capture:true,passive:true});
  window.addEventListener("blur",()=>knife.setPressed(false));
  window.addEventListener("dragend",()=>knife.setPressed(false),true);
  fine.addEventListener?.("change",sync);

  // Keep pre-existing ambience, room step and interaction sound APIs.
  root.addEventListener("click",event=>{
    if (!soundEnabled || !level) return;
    const target=event.target.closest?.(
      ".scene-gate, .room-actor--npc, .npc-dialogue-option, "+
      ".mj-board-hotspot, .taosi-desk-hotspot");
    if(!target || target.matches("[data-cursor-unavailable='true']"))return;
    sound.start();
    sound.ui(target.matches(".room-actor--npc")?"open":"tap");
  },{passive:true});
  root.addEventListener("zshxj:room-step",()=>{
    if (soundEnabled && level==="room")sound.step();
  });

  // Only watch changes that affect the scene's audio/material; NOT native
  // cursor visibility or per-target hover classes.
  const observer=new MutationObserver(sceneMode);
  observer.observe(root,{
    childList:true,subtree:false,attributes:true,attributeFilter:["class"]
  });
  sceneMode();
  return {
    cursorEnabled:()=>cursorEnabled,
    soundEnabled:()=>soundEnabled,
    setCursor(value) {
      cursorEnabled=Boolean(value);
      save(CURSOR_KEY,cursorEnabled);
      sync();
    },
    setSound(value) {
      soundEnabled=Boolean(value);
      save(SOUND_KEY,soundEnabled);
      sound.enabled(soundEnabled && Boolean(level),false);
      if(soundEnabled && level)sound.start();
    },
  };
}
