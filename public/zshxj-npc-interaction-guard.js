/**
 * ZSHXJ · Person-to-dialogue interaction guard (visual/UI only).
 *
 * room.js has two historical automatic task-book routes:
 * - A finished scene's NPC sends the player straight to a review task book.
 * - A "complete-and-submit" dialogue opens the task book on finish.
 *
 * Players should open that book ONLY via its own taskbar or an explicit
 * in-book action. We preserve room.js, server state, rewards, checkpoints and
 * its full task-book review UI; only an unintended newly displayed book is
 * closed through the game's own "close" button before the next paint.
 *
 * When the attempted auto-open came from clicking a completed NPC, one
 * scene/person-specific idle sentence is displayed in the native dialogue
 * visual style. Real quest dialogue/scene exercises are never intercepted.
 */
const ROOT_SELECTOR = "#app.page--room";
const PANEL_SELECTOR = "#room-task-panel";
const NPC_SELECTOR = ".room-actor--npc[data-npc-id]";
const VISUAL_PORTRAITS = new Set([
  "hai", "zi", "chou", "yin", "mao", "yin-qingyi"
]);
const INTENT_MAX_AGE_MS = 45000;

let installed = false;
let appRoot = null;
let pendingIntent = null;
let activeIdle = null;
let idleModulePromise = null;
let registryPortraitsPromise = null;
function loadRegistryPortraits() {
  if (!registryPortraitsPromise) {
    registryPortraitsPromise = fetch("/story/characters.json")
      .then(response => (response.ok ? response.json() : {characters: []}))
      .then(data => new Map((data.characters || [])
        .filter(item => item && item.id && item.dialoguePortrait)
        .map(item => [item.id, item.dialoguePortrait])))
      .catch(() => new Map());
  }
  return registryPortraitsPromise;
}
let appObserver = null;
let lastStage = null;

function now() {
  return performance.now();
}
function stageOf(root) {
  return root?.querySelector(".room-stage[data-visual-location]") || null;
}
function roomActive(root = appRoot) {
  return Boolean(root?.matches?.(ROOT_SELECTOR) && stageOf(root));
}
function selectedNPC(root = appRoot) {
  return root?.querySelector(
    ".room-world .room-actor--npc.room-actor--selected"
  ) || root?.querySelector(
    '.room-world .room-actor--npc[aria-current="true"]'
  ) || root?.querySelector(
    ".room-world .room-actor--npc:not([hidden])"
  ) || null;
}
function selectedId(root = appRoot) {
  return selectedNPC(root)?.getAttribute("data-npc-id") || null;
}
function recordIntent(type, id = null) {
  if (!roomActive()) return;
  pendingIntent = {
    type,
    actorId: id || selectedId(),
    locationId: stageOf(appRoot)?.dataset.visualLocation || "",
    time: now()
  };
}
function currentIntent() {
  if (!pendingIntent || now() - pendingIntent.time > INTENT_MAX_AGE_MS ||
      stageOf(appRoot)?.dataset.visualLocation !== pendingIntent.locationId) {
    pendingIntent = null;
    return null;
  }
  return pendingIntent;
}
function resetIntent() {
  pendingIntent = null;
}
function isLiveStoryOpen(stage) {
  return Boolean(stage?.querySelector(
    ".room-dialogue.room-dialogue--open:not(.zshxj-npc-idle-fallback)"
  ));
}
function buttonNPC(node) {
  return node?.closest?.(NPC_SELECTOR) || null;
}
function actorNearestCanvasPoint(event, stage) {
  const nodes = stage?.querySelectorAll(NPC_SELECTOR) || [];
  let nearest = null;
  let distance = Infinity;
  for (const actor of nodes) {
    if (actor.hidden) continue;
    const r = actor.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const d = Math.hypot(event.clientX - x, event.clientY - (r.top + r.height*.4));
    if (d < distance && Math.abs(event.clientX-x)<55 &&
        event.clientY > r.top - 40 && event.clientY < r.bottom+60) {
      nearest = actor;
      distance = d;
    }
  }
  return nearest;
}
function closeIdle() {
  const old = activeIdle;
  activeIdle = null;
  if (!old) return;
  old.remove();
  window.NPCDialogueDisplay?.clearSpeaker?.();
}
function loadIdleData() {
  if (!idleModulePromise) {
    idleModulePromise = import("./npc-idle-lines.js")
      .then(mod => mod)
      .catch(() => null);
  }
  return idleModulePromise;
}
function actorInfo(root, id) {
  const nodes = root.querySelectorAll(NPC_SELECTOR);
  const actor = [...nodes].find(n=>n.getAttribute("data-npc-id")===id) ||
    selectedNPC(root);
  if (!actor) return null;
  const actorId = actor.getAttribute("data-npc-id") || id;
  const label = actor.querySelector(".room-actor-nametag")?.textContent?.trim();
  const name = label || actor.title?.replace(/^与/, "").replace(/交谈$/, "") || "人物";
  return {id:actorId, name, actor};
}
async function showIdleDialogue(intent) {
  const root = appRoot;
  const stage = stageOf(root);
  if (!stage || !stage.isConnected ||
      stage.dataset.visualLocation !== intent.locationId ||
      isLiveStoryOpen(stage) ||
      stage.querySelector(".mj-board-modal") ||
      root.querySelector(PANEL_SELECTOR+":not([hidden])")) return;

  const actor = actorInfo(root,intent.actorId);
  if (!actor) return;
  const module = await loadIdleData();
  if (!roomActive(root) || stageOf(root)!==stage ||
      isLiveStoryOpen(stage) || !stage.isConnected) return;

  const authored = module?.npcIdleRecord?.(intent.locationId,actor.id,actor.name) || null;
  const line = authored?.text ||
    "此处暂且无事，待我忙完手头的活再谈。";
  const emotion = authored?.expression || "serious";
  closeIdle();

  const sheet = document.createElement("section");
  sheet.className = "room-dialogue room-dialogue--open zshxj-npc-idle-fallback";
  sheet.setAttribute("role","dialog");
  sheet.setAttribute("aria-label",`与${actor.name}对话`);
  sheet.dataset.npcId = actor.id;
  sheet.setAttribute("aria-modal","false");

  const layout=document.createElement("div");
  layout.className="npc-dialogue-layout";
  const portrait=document.createElement("div");
  portrait.className="npc-dialogue-portrait";
  portrait.setAttribute("aria-hidden","true");
  layout.append(portrait);
  const speaker=document.createElement("span");
  speaker.className="npc-dialogue-speaker";
  speaker.textContent=actor.name;
  layout.append(speaker);

  const body=document.createElement("div");
  body.className="npc-dialogue-body";
  const sentence=document.createElement("p");
  sentence.className="npc-dialogue-line";
  sentence.textContent=line;
  body.append(sentence);

  const options=document.createElement("div");
  options.className="npc-dialogue-options npc-dialogue-options--ready";
  const leave=document.createElement("button");
  leave.type="button";
  leave.className="npc-dialogue-option npc-dialogue-option--leave";
  leave.textContent="结束对话";
  leave.addEventListener("click",closeIdle);
  // The sheet covers the NPC's lower body; clicking it ends the idle
  // sentence instead of being a dead click.
  sheet.addEventListener("click",closeIdle);
  options.append(leave);
  body.append(options);
  layout.append(body);
  sheet.append(layout);
  stage.append(sheet);
  activeIdle=sheet;

  // Protagonists use their own expression portraits. NPCs registered in the
  // character registry show their registered bust portrait; NPCs without any
  // visual art still render as a speaker + sentence, never as a broken image.
  const speakerArg = {
    id: actor.id, name: actor.name, expression: emotion, hidePortrait: true
  };
  if (VISUAL_PORTRAITS.has(actor.id)) {
    speakerArg.hidePortrait = false;
  } else {
    const portraits = await loadRegistryPortraits();
    if (!stage.isConnected || activeIdle !== sheet) return;
    const portrait = portraits.get(actor.id);
    if (portrait) {
      speakerArg.portrait = portrait;
      speakerArg.hidePortrait = false;
    }
  }
  window.NPCDialogueDisplay?.setSpeaker?.(speakerArg);
  leave.focus({preventScroll:true});
}

/**
 * An official source-game task-book close handler reverses both stage.inert
 * and focus. Always invoke it rather than forcibly editing DOM state.
 */
function dismissUnrequestedBook(panel) {
  const close=panel.querySelector(".room-quest-close");
  if (close && !close.disabled) {
    close.click();
  } else {
    // Extremely defensive fallback for a book whose layout is not mounted.
    panel.hidden=true;
    const stage=stageOf(appRoot);
    if(stage)stage.inert=false;
    const topbar=appRoot.querySelector(".room-topbar");
    if(topbar)topbar.inert=false;
    appRoot.querySelector(".room-taskbar-toggle")
      ?.setAttribute("aria-expanded","false");
  }
}

function onPanelOpen(panel) {
  if (!panel || panel.hidden || !roomActive()) return;
  // A deliberate open (quest completion pop-up) is marked by room.js;
  // it is wanted, unlike the unrequested opens dismissed below.
  if (panel.dataset.requestedOpen === "1") {
    delete panel.dataset.requestedOpen;
    resetIntent();
    closeIdle();
    return;
  }
  const intent=currentIntent();
  if (!intent || intent.type==="taskbook") {
    if (intent?.type==="taskbook") resetIntent();
    closeIdle(); // A manual book supersedes an earlier idle conversation.
    return;
  }
  const kind=intent.type;
  resetIntent();
  dismissUnrequestedBook(panel);

  // A completed story dialogue should show its existing success toast and
  // leave the world active. Do NOT make a second, unrelated idle sentence
  // appear immediately after the player's "完成本场" action.
  if (kind==="npc") {
    queueMicrotask(() => void showIdleDialogue(intent));
  }
}

function maybeSceneLockedToast(addedNode) {
  const toast = addedNode.matches?.(".room-paper-toast")
    ? addedNode : addedNode.querySelector?.(".room-paper-toast");
  if (!toast || !/本段授业尚未解锁/.test(toast.textContent || "")) return;
  const intent = currentIntent();
  if (intent?.type!=="npc" || !roomActive()) return;
  resetIntent();
  toast.remove();
  void showIdleDialogue(intent);
}

function handleMutations(changes) {
  const root=appRoot;
  if (!root) return;
  const stage=stageOf(root);
  if (stage!==lastStage) {
    lastStage=stage;
    closeIdle();
    resetIntent();
  }
  if (!roomActive(root)) {
    closeIdle();
    resetIntent();
    return;
  }
  for(const change of changes) {
    if(change.type==="attributes" && change.attributeName==="hidden" &&
       change.target.id==="room-task-panel" && !change.target.hidden) {
      onPanelOpen(change.target);
      continue;
    }
    if(change.type==="childList") {
      for(const node of change.addedNodes) {
        if(!(node instanceof Element)) continue;
        if(node.matches?.(PANEL_SELECTOR) && !node.hidden) {
          onPanelOpen(node);
        } else {
          const panel=node.querySelector?.(PANEL_SELECTOR);
          if(panel && !panel.hidden) onPanelOpen(panel);
        }
        maybeSceneLockedToast(node);
      }
    }
  }
}

function clickCapture(event) {
  if(!roomActive())return;
  const target=event.target;
  if(!(target instanceof Element))return;
  if(target.closest(".room-taskbar-toggle, .room-quest-go, .room-quest-review-step,"+
                    ".room-quest-task, .room-quest-left, .room-quest-close")) {
    recordIntent("taskbook");
    closeIdle();
    return;
  }
  if(target.closest(".npc-dialogue-option") &&
     !target.closest(".zshxj-npc-idle-fallback")) {
    recordIntent("dialogue");
    return;
  }
  if(activeIdle && !target.closest(".zshxj-npc-idle-fallback") &&
     target.closest(".room-actor--npc,.room-touch-interact")) {
    const clickedId = buttonNPC(target)?.getAttribute("data-npc-id");
    if (clickedId && clickedId !== activeIdle.dataset.npcId) {
      // A different NPC: end the idle sentence and let this same click
      // start talking to them, instead of swallowing it.
      closeIdle();
      recordIntent("npc", clickedId);
      return;
    }
    // Same NPC (or unknown): the click just ends the idle sentence.
    event.stopImmediatePropagation();
    event.preventDefault();
    closeIdle();
    resetIntent();
    return;
  }
  const npc=buttonNPC(target);
  if(npc) {
    recordIntent("npc", npc.getAttribute("data-npc-id"));
    return;
  }
  if(target.closest(".room-touch-interact,.room-approach,.taosi-desk-hotspot")) {
    recordIntent("npc");
    return;
  }
  const canvas=target.closest(".room-canvas");
  if(canvas) {
    const actor=actorNearestCanvasPoint(event,stageOf(appRoot));
    if(actor)recordIntent("npc",actor.getAttribute("data-npc-id"));
  }
}
function keyCapture(event) {
  if(!roomActive() || event.repeat) return;
  if(activeIdle?.isConnected) {
    if(event.key==="Escape" || event.code==="KeyE" || event.code==="Space"){
      closeIdle();
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (["ArrowLeft","ArrowRight","KeyA","KeyD"].includes(event.code)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    return;
  }
  if(event.code==="KeyE" && !stageOf(appRoot)?.querySelector(
      ".room-dialogue.room-dialogue--open")) {
    recordIntent("npc");
  } else if(["Enter","Space"].includes(event.code) &&
      document.activeElement?.matches?.(".room-taskbar-toggle,.room-quest-go")) {
    recordIntent("taskbook");
  }
}

export function installNpcOnlyInteraction(root) {
  if(installed||!root)return;
  installed=true;
  appRoot=root;
  // Root can already be a populated room when this module is installed.
  // Without this, the first unrelated childList/hidden mutation would reset
  // the very first NPC click intent before the book-open test runs.
  lastStage=stageOf(root);
  root.addEventListener("click",clickCapture,true);
  window.addEventListener("keydown",keyCapture,true);
  appObserver=new MutationObserver(handleMutations);
  appObserver.observe(root,{
    attributes:true,attributeFilter:["hidden"],
    childList:true,subtree:true
  });
}
