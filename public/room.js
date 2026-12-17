import {npcArtForLocation, dialogueArtForSpeaker, protagonistId} from './npc-art.js';
import {createDuoStage} from './dialogue-duo.js?v=duo-20261211-2';
import {createDialogueStage} from './dialogue-stage.js?v=20261210-1';
import {renderGlossaryText, closeGlossaryPopover} from './glossary-annotator.js';
import {showCoinDeltaFloat, syncVisibleWallets} from './wallet-feedback.js';
import {createDialogueHint, mainlineFinished, showCompletionCard} from './room-completion-card.js';
import {splitDialogueText,countReachableDialogueLines} from './dialogue-lines.js?v=dialogue-20261129';
/* ZSHXJ QUEST NAVIGATION V2 */
/* 房间交互、任务与对话状态由页面协调；镜头及调查物分别由独立模块负责。 */
import { createRoomWorld, ROOM_WORLD_WIDTH } from "./room-world.js?v=zi-video-motion";
import { JUMP_ENABLED } from "./motion-features.js";
import {createRoomActors, closestActor, actorForQuest, sceneQuestsAtLocation} from "./room-actors.js";
import { findRoomObject, createItemInspector } from "./room-interactions.js";
import { mountNavigationPath } from "./navigation-path.js?v=chapter-ui-5";
import { createDialoguePlayer } from "./dialogue-player.js?v=scene-continuous-20261210";
import {clearDialogueGold} from './dialogue-gold.js?v=gold-20261210-2';
import {createNarrationInk} from './narration-ink.js?v=ink-20261210-2';
import {normalizeQuestCollection, changeQuestStatus, advanceTestStep,
        currentTestStep, questPrerequisitesSatisfied} from "./task-model.js";
import {prepareQuestDialogueFinish} from './quest-dialogue-event.js';
import {normalizeFlowProgress, syncFlowOfficialPass} from './quest-flow.js';
import {sceneConfig, sceneProgress, activeSceneStep,
        sceneHint, sceneCheckpoint, sceneDialogueContext, sceneEndActions,
        sceneLevelStep, sceneReviewTarget} from './quest-scene.js';
import {currentMain, isOptional} from './zshxj-mainline-hud.js?v=1';
import {activeReplayGuideModel, replayGuide, sidebarGuideModel, renderSidebarGuide, sidebarSideGuides} from './sidebar-guide.js';
import {resolveQuestDestination} from './quest-navigation.js';
import {visibleTaskEntries, selectVisibleTaskKey} from './story-task-presentation.js';
import {questBookPlainTitle,questBookDisplayTitle,questBookDescription,questBookCurrentKey,renderQuestBookGroups} from './quest-book-display.js?v=chapter-ui-7';
import {reviewScenesAtSpot,reviewEntryRoute} from './story-spot-review.js';
const WIDTH = ROOM_WORLD_WIDTH;
const DISTANCE = 145;
const TYPEWRITER_DELAY = 30;
const MOVE_SPEED = 120; // World units per second; players found 86 too slow.
const RUN_DOUBLE_TAP_MS = 280;
export function movementSpeed(sprinting) { return MOVE_SPEED * (sprinting ? 2 : 1); }
const JUMP_DURATION = 620;
export function jumpArc(progress) { const t = Math.max(0, Math.min(1, progress)); return 4 * 82 * t * (1 - t); }
const ROOM_ART = '/assets/room/';


function node(tag, text, parent) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (parent) parent.append(item);
  return item;
}
function control(label, parent, handler) {
  const b = node("button", label, parent);
  b.type = "button";
  b.addEventListener("click", handler);
  return b;
}
function taskName(status) {
  return {
    "not-accepted": "未接取",
    accepted: "已接取",
    completed: "已完成待交付",
    submitted: "已交付",
  }[status] || status;
}
export function reviewPlan(scene, entryId, fallback = []) {
  const entries = scene?.entries || [];
  const lines = entries.filter(e => e.kind === 'dialogue');
  const ids = lines.some(e => e.targetId === entryId) ? lines.map(e => e.targetId)
    : fallback.includes(entryId) ? fallback : [entryId];
  const index = ids.indexOf(entryId);
  return {scene, previous:ids[index-1], next:ids[index+1],
    levels:entries.filter(e => e.kind === 'level'),
    title:lines.find(e => e.targetId === entryId)?.title || scene?.title || '剧情回顾',
    progress:(index+1) + '/' + ids.length};
}

export function createRoom({
  returnContext = null, playerId = null,
  host, chapter, state, location = {}, characters = {}, wallet = 0, inventory = [],
  onProfileChange = () => {}, onHome = () => {}, onSettings = () => {},
  onAchievements = () => {}, onShop = () => {}, onLeaderboard = () => {},
  onSave: saveDirect, onStartLevel: startLevelDirect,
  onVisitStoryAct = null, onBeginReplay = () => {}, onEndLocalReplay = () => {}, onExitReplay = null,
  isReplaying = () => false, replayQuestId = () => null,
  onGoToLevel: goToLevelDirect = null, onGetLevelResults = async () => [],
  onExit: exitDirect, onWorldMap: worldDirect = exitDirect, onTravelToLocation: travelDirect = null, onError,
}) {
  state.schemaVersion = Math.max(Number(state.schemaVersion) || 0, 2);
  state.roomId = `${chapter.id}-room`;
  if (!state.position || !Number.isFinite(state.position.x)) {
    state.position = { x: 445 };
  }
  // 主干旧版房间曾使用 1400 宽坐标，同学版房间使用 1024。
  // 对明显越界的旧存档按比例迁移；在 0..1024 范围内的存档不作猜测性转换。
  if (state.position.x > WIDTH) {
    state.position.x = state.position.x * WIDTH / 1400;
  }
  state.position.x = Math.min(WIDTH - 35, Math.max(35, state.position.x));
  // Old or manually edited saves may contain malformed optional fields.
  // Normalize each collection to the expected shape before using push/map.
  const asRecord = (value) =>
    value && typeof value === "object" && !Array.isArray(value) ? value : {};
  state.inventory = Array.isArray(state.inventory) ? state.inventory : [];
  state.dialogues = Array.isArray(state.dialogues) ? state.dialogues : [];
  state.flags = asRecord(state.flags);
  state.circuits = asRecord(state.circuits);
  state.code = typeof state.code === "string" ? state.code : "";
  state.tasks = normalizeQuestCollection(state.tasks, chapter.quests);
  // Script-only previews are authored dialogue, not released assessments.
  // Keep the legacy demo quests in the save, but do not offer or mutate them
  // while viewing a distinct, not-yet-graded chapter scene.
  const storyPreview = location.roomType === 'story-preview';
  // A location can opt an ordered quest into the shared narrative scene
  // controller through its authored questTargets.scene. No quest ID is special.
  const soloNarration = location.soloNarration === true;
  const soloNarratorName = location.soloPlayerName || '子';
  // Army stories have a playable protagonist AND real, distinct NPC actors.
  // An unbound supporting actor may speak in the same authored event, but may
  // never register a second task owner on the server.
  const armyDialogue = /^yangcheng-(valley|camp|watch)-/.test(location.id) ||
    location.id === 'yangcheng-watch-night' || location.id?.startsWith('yin-') ||
    location.id?.startsWith('mao-');
  const sceneQuests = sceneQuestsAtLocation(chapter, location.id);
  // For solo recollections, use virtual owners for the *existing* quest flow,
  // but never place an NPC on the canvas. The player is the speaking character.
  const soloDeskX = Number.isFinite(location.soloStationX) ? location.soloStationX : 446;
  const actors = soloNarration ? sceneQuests.map((quest,index)=>({
    id:`solo-${quest.id}`,name:'案上算稿',x:soloDeskX,questId:quest.id,
    dialogueId:null,npcLine:'',
  })) : createRoomActors(chapter, location, characters);
  const questForActor = actor => sceneQuests.find(q => q.id === actor?.questId) || null;
  const activeQuest = sceneQuests.find(quest =>
    questPrerequisitesSatisfied(chapter,state,quest) &&
    (quest === chapter.quests?.main ? state.tasks.main : state.tasks.side?.[quest.id])?.status !== 'submitted');
  let activeActor = actorForQuest(actors, returnContext?.questId) ||
    actorForQuest(actors, activeQuest?.id) || actors[0];
  let sceneQuest = questForActor(activeActor);
  let sceneHere = Boolean(sceneQuest);
  // Each character-bound quest has independent state; never normalize only the
  // first NPC's quest and accidentally mutate a second NPC's progress later.
  for (const quest of sceneQuests) {
    const progress = sceneProgress(state, chapter, quest);
    const normalized = normalizeFlowProgress(progress, quest);
    if (quest === chapter.quests?.main) state.tasks.main = normalized;
    else state.tasks.side[quest.id] = normalized;
  }

  // Real-world operation is still keyboard/canvas; the four lower buttons
  // are navigation controls, not movement/interaction surrogates.
  const topbar = node('header', undefined, host); topbar.className = 'room-topbar';
  control('铸算 · 华夏纪', topbar, () => perform(async () => {
    clearTimeout(saveTimer);
    await onSave('room_return_home');
    onHome();
  })).className = 'room-brand';
  const scroll = node('div', undefined, topbar);
  scroll.className = 'room-topbar-scroll';
  scroll.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.deltaX || !event.deltaY || scroll.scrollWidth <= scroll.clientWidth) return;
    const before = scroll.scrollLeft;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroll.clientWidth : 1;
    scroll.scrollLeft += event.deltaY * unit;
    if (scroll.scrollLeft !== before) event.preventDefault();
  }, {passive: false});
  mountNavigationPath(scroll, 'room', (destination) => {
    if (destination === 'world') return perform(onWorldMap);
    if (destination === 'chapter') return perform(onExit);
    return undefined;
  }, {chapterLabel: /^(孟津|陶寺|嫣沩|妫汭|阳城|钟村|斟鄩|景亳|西麓山居)[·（\s]/.exec(location.name||'')?.[1] || (chapter.id==='ch1'?'孟津':'小地图')});
  // 顶栏文字入口：成就、排行、行囊、商店，位于铜钱左侧；处理与原底部快捷入口相同。
  const topbarEntries = node('nav', undefined, scroll);
  topbarEntries.className = 'topbar-entries';
  topbarEntries.setAttribute('aria-label', '功能入口');
  control('成就', topbarEntries, async () => {
    clearTimeout(saveTimer);
    closeDialogue();
    await onSave('room_open_achievements');
    await onAchievements();
  }).className = 'topbar-entry';
  control('排行', topbarEntries, async () => {
    clearTimeout(saveTimer);
    closeDialogue();
    await onSave('room_open_ranking');
    await afterQuestStability(() => onLeaderboard());
  }).className = 'topbar-entry';
  const topbarBagButton = control('行囊', topbarEntries, async () => {
    itemInspector.close();
    closeTaskPanel();
    if (inventoryBar.hidden) openBagPanel(); else closeBagPanel();
  });
  topbarBagButton.className = 'topbar-entry topbar-entry--bag';
  control('商店', topbarEntries, async () => {
    clearTimeout(saveTimer);
    closeDialogue();
    await onSave('room_open_shop');
    await onShop();
  }).className = 'topbar-entry';
  const walletNode = node('strong', undefined, topbar); walletNode.className = 'room-wallet';
  const walletCoin = node('img', undefined, walletNode);
  walletCoin.className = 'room-wallet-coin';
  walletCoin.src = ROOM_ART + 'bronze-coin.webp';
  walletCoin.alt = '';
  walletCoin.setAttribute('aria-hidden', 'true');
  node('span', '铜钱', walletNode).className = 'room-wallet-sr';
  const walletValue = node('span', String(wallet), walletNode);
  walletValue.setAttribute('data-wallet-balance', 'plain');
  control('小地图', topbar, () => perform(onExit)).className = 'room-top-action room-mini-map';
  control('设置', topbar, () => perform(async () => {
    clearTimeout(saveTimer);
    await onSave('room_open_settings');
    onSettings();
  })).className = 'room-top-action';

  const stage = node('main', undefined, host);
  stage.className = 'room-stage' + (storyPreview ? ' room-stage--story-preview' : '') +
    (soloNarration ? ' room-stage--solo-narration' : '');
  stage.setAttribute('data-visual-location', location.id);
  const dialogueStage = createDialogueStage(stage, {locationId:location.id, characters,
    reducedMotion:Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)});
  if (soloNarration && !document.querySelector('link[data-taosi-scene]')) {
    const css=document.createElement('link');css.rel='stylesheet';
    css.href='/taosi-scene.css?v=1';css.dataset.taosiScene='true';
    document.head.append(css);
  }
  if (storyPreview) {
    const note = node('div', '第一场 · 玉匠铺　｜　剧情对白预览', stage);
    note.className = 'room-story-preview-note';
    note.setAttribute('aria-label', '剧情预览，教学题板尚未制作，不产生通关成绩');
  }
  stage.setAttribute('aria-label', `${location.name || chapter.room} · 房间场景`);
  const atmosphere = node('div', undefined, stage);
  atmosphere.className = 'room-atmosphere';
  atmosphere.setAttribute('aria-hidden', 'true');
  const canvas = node('canvas', undefined, stage);
  canvas.width = 1600; canvas.height = 900;
  canvas.className = 'room-canvas';
  canvas.setAttribute('aria-label', '点击地面寻路，WASD 或方向键移动，E 与人物交谈');
  const roomPlayerName = location.soloPlayerName ||
    (location.id === 'taosi-old-academy-return' ? '丑' : '亥');
  const scene = !stage.style ? {
    update(){}, setActiveNpc(){}, dispose(){}, metrics:() => ({viewportWidth:WIDTH}),
    screenX:x => x, toWorld:x => x,
  } : createRoomWorld({
    stage, background: location.background, npcName: location.npc || chapter.npc,
    playerName: canvas.getContext ? roomPlayerName : null,
    npcPlacements:actors.map(actor=>({...actor,fullArt:npcArtForLocation(location.id, actor, characters)?.full})), getPlayerX: () => state.position.x,
    onNpcClick: actorId => {
      if (dialogOpen || sceneBusy || actionBusy || questMutationPending) return;
      return approachActor(actors.find(item => item.id === actorId));
    },
  });
  // 同一场景里有多个 NPC 时，只有能开启正式对白的那个周身发亮；
  // 人人可聊或人人没得聊，就不点亮，免得误导。
  if (actors.length > 1) {
    const hasDialogue = actors.filter(actor => actor.dialogueId);
    const questBound = actors.filter(actor => actor.questId);
    const glow = hasDialogue.length && hasDialogue.length < actors.length
      ? hasDialogue
      : questBound.length === 1 ? questBound : [];
    if (glow.length) scene.setGlowNpc(glow.map(actor => actor.id));
  }
  if (soloNarration) {
    // Hide synthetic owners; keep their step identity for the task book.
    stage.querySelectorAll('.room-actor--npc').forEach(element=>{
      element.hidden=true;element.tabIndex=-1;element.setAttribute('aria-hidden','true');
    });
    const playerElement=stage.querySelector('.room-actor--player');
    if (playerElement) {
      playerElement.setAttribute('aria-label',`玩家角色：${location.soloPlayerName || '子'}`);
      const badge=node('span',location.soloPlayerName || '子',playerElement);
      badge.className='taosi-player-name';
    }
  }
  if (armyDialogue) {
    const playerElement=stage.querySelector('.room-actor--player');
    if (playerElement) {
      playerElement.setAttribute('aria-label',`玩家角色：${location.soloPlayerName||'丑'}`);
      const badge=node('span',location.soloPlayerName||'丑',playerElement);
      badge.className='yangcheng-player-name';
    }
  }
  scene.setActiveNpc(activeActor.id);

  const soloDeskButton = soloNarration ?
    node('button','翻阅案上算稿',stage.querySelector('.room-world')) : null;
  if (soloDeskButton) {
    soloDeskButton.type='button';soloDeskButton.className='taosi-desk-hotspot';
    soloDeskButton.setAttribute('aria-label','翻阅案上算稿，听子自述');
    soloDeskButton.addEventListener('click',event=>{
      event.stopPropagation();
      if (dialogOpen || sceneBusy || actionBusy || questMutationPending) return;
      return approachActor(activeActor);
    });
  }
  const itemInspector = createItemInspector(stage);
  const roomObject = findRoomObject(location.id);
  let objectSavePending = false;

  const toastRack = node('div', undefined, stage);
  toastRack.className = 'room-toast-rack';
  toastRack.setAttribute('aria-live', 'polite');

  // Task HUD is composed from live text and independent ornaments.
  // Its height follows the number of visible task rows; no fixed-size panel image.
  // Keep the quest HUD outside the scene camera: entrance zooms must never move it.
  const taskbar = node('section', undefined, host);
  taskbar.className = 'room-taskbar';
  const taskToggle = control('', taskbar, () => {
    if (!taskPanel.hidden) { closeTaskPanel(); return; }
    // 对话等进行中的状态下，点任务书不作任何反应：不打开任务书，
    // 也不像从前那样顺带把对话关掉。拦截只放在这一处入口，
    // 任务书内部不再另设忙碌时禁止前往的判断。
    if (dialogOpen || sceneBusy || actionBusy || questMutationPending) return;
    openTaskPanel();
  });
  taskToggle.className = 'room-taskbar-toggle';
  taskToggle.setAttribute('aria-expanded', 'false');
  taskToggle.setAttribute('aria-controls', 'room-task-panel');
  const taskHeading = node('span', undefined, taskToggle);
  taskHeading.className = 'room-taskbar-heading';
  const headingLabel = node('strong', sceneHere ? '当前任务' : '主线任务', taskHeading);
  const taskOrnament = node('img', undefined, taskToggle);
  taskOrnament.src = ROOM_ART + 'quest-heading-rule.webp';
  taskOrnament.alt = ''; taskOrnament.setAttribute('aria-hidden', 'true');
  const taskContent = node('div', undefined, taskbar);
  taskContent.className = 'room-taskbar-content';
  const taskText = node('strong', '', taskContent);
  taskText.className = 'room-taskbar-quest-title';
  const taskHint = node('p', '', taskContent);
  taskHint.className = 'room-taskbar-hint';
  const taskRows = node('div', undefined, taskContent);
  taskRows.className = 'room-taskbar-rows';
  taskRows.setAttribute('data-sidebar-guide', '');
  // A full-viewport modal belongs to the room root, not the clipped world stage.
  // This puts one flat dark backdrop behind the central parchment book, never on it.
  const taskPanel = node('section', undefined, host);
  taskPanel.id = 'room-task-panel'; taskPanel.className = 'room-task-panel'; taskPanel.hidden = true;
  taskPanel.setAttribute('role', 'dialog');
  taskPanel.setAttribute('aria-label', '任务总览');
  taskPanel.setAttribute('aria-modal', 'true');
  let selectedQuestKey = sceneHere && sceneQuest !== chapter.quests?.main ? `side:${sceneQuest.id}` : 'main';
  // After a task-linked circuit, reopen the same task when the book is opened.
  if (returnContext?.questId === chapter.quests?.main?.id) selectedQuestKey = 'main';
  else if ((chapter.quests?.side || []).some(q => q.id === returnContext?.questId)) {
    selectedQuestKey = `side:${returnContext.questId}`;
  }
  let chapterExpanded = true;
  const expandedQuestBranches = new Set();
  // Set when a quest is submitted: the book opens on the finished quest,
  // strikes it through, then the next quest dissolves into the list.
  let questCelebration = null;
  let selectedSpotReviewQuestId = returnContext?.catalogEntryId
    ? (returnContext?.questId || null) : null;

const inventoryBar = node('section', undefined, host);
inventoryBar.className = 'room-bag-panel'; inventoryBar.hidden = true;
inventoryBar.setAttribute('role', 'dialog');
inventoryBar.setAttribute('aria-label', '行囊');
inventoryBar.setAttribute('aria-modal', 'true');

const bagShell = node('div', undefined, inventoryBar);
bagShell.className = 'game-bag room-game-bag';
const bagHeader = node('header', undefined, bagShell);
bagHeader.className = 'game-bag-header';
const bagHeaderLeft = node('div', undefined, bagHeader);
bagHeaderLeft.className = 'game-bag-header-left';
const bagClose = control('关闭行囊', bagHeaderLeft, () => {
  closeBagPanel();
  itemInspector.close();
});
bagClose.className = 'game-bag-close';
const bagCloseIcon = node('img', undefined, bagClose);
bagCloseIcon.src = '/assets/quests/close-icon.webp';
bagCloseIcon.alt = '';
node('h2', '行囊', bagHeaderLeft).className = 'game-bag-title';
const bagHeaderRight = node('div', undefined, bagHeader);
bagHeaderRight.className = 'game-bag-header-right';
const bagWallet = node('strong', undefined, bagHeaderRight);
bagWallet.className = 'game-bag-wallet';
const bagWalletCoin = node('img', undefined, bagWallet);
bagWalletCoin.src = ROOM_ART + 'bronze-coin.webp';
bagWalletCoin.alt = '';
const bagWalletValue = node('span', `铜钱 ${wallet}`, bagWallet);
bagWalletValue.setAttribute('data-wallet-balance', 'prefixed');
const bagShopLink = control('前往商店', bagHeaderRight, async () => {
  closeBagPanel();
  itemInspector.close();
  clearTimeout(saveTimer);
  closeDialogue();
  await onSave('room_open_shop');
  await onShop();
});
bagShopLink.className = 'game-bag-shop-link';
const bagContents = node('div', undefined, bagShell);
function renderRoomBag() {
  perform(async () => {
    const {renderBagContents} = await import('./bag.js');
    if (running && !inventoryBar.hidden) renderBagContents(bagContents, {[chapter.id]: inventory}, [chapter]);
  });
}

function closeBagPanel() {
  if (inventoryBar.hidden) return;
  inventoryBar.hidden = true;
  stage.inert = false;
  topbar.inert = false;
  keys.clear();
  bagButton?.focus();
}
function openBagPanel() {
  closeDialogue();
  itemInspector.close();
  closeTaskPanel();
  inventoryBar.hidden = false;
  stage.inert = true;
  topbar.inert = false; // The fixed header stays clickable above either overlay.
  renderRoomBag();
  bagClose.focus?.();
}

  const line = node('p', '', stage); line.className = 'room-status';
  const approachButton = control('', stage, () => approachActor(activeActor));
  approachButton.className = 'room-approach';
  approachButton.hidden = true;
  line.setAttribute('aria-live', 'polite');
  const commands = node('nav', undefined, stage);
  commands.className = 'room-commands room-control-pad';
  commands.setAttribute('aria-label', '房间快捷入口');
  const dialogue = node('section', undefined, stage);
  dialogue.className = 'room-dialogue';
  dialogue.setAttribute('role', 'dialog');
  dialogue.setAttribute('aria-label', `与${chapter.npc}对话`);
  dialogue.setAttribute('aria-modal', 'false');

  let running = true;
  let dialogOpen = false;
  let saveTimer = null;
  let walletTimer = null;
  const toastTimers = new Set();
  let lastFrame = 0;
  let sprinting = false, runningFast = false, jumpElapsed = JUMP_DURATION;
  let jumpMode = 'standing';
  let haiFacing = 'front', facingVersion = 0;
  const lastTapByKey = new Map();
  function resetMotion() { runningFast = sprinting = false; jumpElapsed = JUMP_DURATION; lastTapByKey.clear(); }
  function movementAllowed() { return !closeCompletion && !dialogOpen && taskPanel.hidden && inventoryBar.hidden && !sceneBusy && !actionBusy && !questMutationPending && !questNavigationBusy && !itemInspector.isOpen(); }
  let frameHandle = 0;
  let typingTimer = null;
  let dialogueGeneration = 0;
  let lineComplete = true;
  let lineCharacters = [];
  let lineIndex = 0;
  let lineNode = null;
  let optionsHost = null;
  let storyBackButton = null;
  let optionButtons = [];
  const unavailableOptions = new WeakSet();
  let focusIndex = -1;
  let actionBusy = false;
  // A task mutation optimistically updates shared chapter state. All unrelated
  // saves must wait until its PUT succeeds or the rollback has finished,
  // BEFORE their own save queue snapshots are captured.
  let questMutationPending = null;
  let questNavigationBusy = false;
  let storyPlayer = null;
  let embedNode = null;
  let embedImg = null;
  let embedDim = null;
  let dialogueLayout=null,autoButton=null,skipButton=null;
  let dialogueToolbar=null,playbackHost=null;
  let currentDialogueEntry=null;
  let recallPanel=null,recallButton=null,recallPlayback=null,recallReturnFocus=null;
  let recallTaskbarWasHidden=false;
  let recallDim=null;
  let legacyAuto=false, legacySpeed=1, legacyAutoTimer=null, legacyMenu=false;

  let legacyLines=[],legacyIndex=0;
  function legacySnapshot() {return {auto:legacyAuto,speed:legacySpeed,phase:legacyMenu?'end':lineComplete?'line':'typing',terminal:legacyIndex>=legacyLines.length-1};}
  function playbackControls(snapshot) {
    if(!autoButton)return;
    autoButton.textContent=snapshot.auto?snapshot.speed.toFixed(1)+'x':'自动';
    autoButton.setAttribute('data-story-icon','play');
    if(playbackHost)playbackHost.hidden=snapshot.phase==='choices'||!playbackHost.children.length;
    autoButton.setAttribute('aria-pressed',String(snapshot.auto));
    autoButton.disabled=snapshot.phase==='choices'||sceneBusy||Boolean(questMutationPending);
    if(skipButton)skipButton.disabled=actionBusy||sceneBusy||Boolean(questMutationPending);
  }
  function mountPlayback(snapshot) {
    playbackHost.replaceChildren();
    const nextButton=optionButtons.find(button=>button.getAttribute('aria-label')==='继续');
    if(nextButton){
      nextButton.setAttribute('data-story-icon','next');
      playbackHost.append(nextButton);
    }
    if(snapshot.phase!=='choices') {
      playbackHost.append(autoButton);
      skipButton=dialogueAction('跳过',skipDialogue,{duringTyping:true});
      skipButton.setAttribute('data-story-icon','skip');
      playbackHost.append(skipButton);
      skipButton.title=canSkipToExercise()?'跳过并进入练习':'跳过整段对白';
    }
    playbackControls(snapshot);
  }
  function applyAuto(speed,on) {
    if(storyPlayer){if(on){storyPlayer.setSpeed(speed);storyPlayer.setAuto(true);}else storyPlayer.setAuto(false);}
    else if(on){legacySpeed=speed;legacyAuto=true;planLegacyAuto();}
    else{legacyAuto=false;clearTimeout(legacyAutoTimer);}
  }
  function createPlayback(short) {
    // One combined auto/speed button carrying the dialogue option class, so
    // it is styled and sized exactly like the neighbouring option buttons.
    // Each click cycles: 自动 -> 1.0x -> 2.0x -> 3.0x -> 自动.
    autoButton=control('自动',undefined,()=>{
      const snapshot=storyPlayer?.getState()||legacySnapshot();
      if(!snapshot.auto)applyAuto(1,true);
      else if(snapshot.speed<2)applyAuto(2,true);
      else if(snapshot.speed<3)applyAuto(3,true);
      else applyAuto(snapshot.speed,false);
      playbackControls(storyPlayer?.getState()||legacySnapshot());
    });
    autoButton.className='npc-dialogue-option npc-dialogue-auto';
    autoButton.setAttribute('aria-label','自动播放与播放速度');
    autoButton.hidden=short;
  }
  function planLegacyAuto() {
    clearTimeout(legacyAutoTimer);legacyAutoTimer=null;
    if(!legacyAuto||!dialogOpen||legacyMenu)return;
    if(legacyIndex>=legacyLines.length-1){legacyAuto=false;playbackControls(legacySnapshot());return;}
    if(lineComplete)legacyAutoTimer=setTimeout(legacyNext,Math.max(1000,Math.min(6000,700+lineCharacters.length*70))/legacySpeed);
  }
  async function skipDialogue() {
    if(sceneBusy||questMutationPending)return;
    if(storyPlayer){
      if (storyPlayer.getState().canGoForward) storyPlayer.resumeLatest();
      if (!storyPlayer.skipToEnd()) {
        const message = '此处有分支或循环，请继续对白并选择剧情。';
        notify(message);
        if (!optionsHost.querySelector?.('.skip-feedback')) {
          const feedback = node('span', message, optionsHost);
          feedback.className = 'skip-feedback';
          feedback.setAttribute('role','status');
        }
        return;
      }
      if(canSkipToExercise())await finishSceneDialogue('complete-and-level');else await finishStoryText();
    }else{cancelDialogueTimers();legacyAuto=false;legacyIndex=legacyLines.length-1;lineComplete=true;finishLegacyText();}
  }
  function canSkipToExercise() {
    return storyContext?.kind==='scene-flow'&&sceneEndActions(chapter,sceneQuest,currentSceneProgress(),storyContext).some(a=>a.action==='complete-and-level');
  }
  function returnToRoom() {
    clearTimeout(saveTimer);
    tapTarget=null;tapInteract=null;keys.clear();resetMotion();
    closeDialogue();closeTaskPanel();renderTaskPanel();refreshTaskbar();scene.update(state.position.x,false);
  }
  function legacyNext() {
    if(!lineComplete){finishTyping();return;}
    if(legacyIndex>=legacyLines.length-1){finishLegacyText();return;}
    legacyIndex++;cancelDialogueTimers();dialogueGeneration++;
    lineCharacters=Array.from(legacyLines[legacyIndex]);lineIndex=0;lineComplete=false;
    closeGlossaryPopover();
    lineNode.textContent='';renderDialogueOptions();startTyping();
  }

  let speakerNode = null;
  let storyRenderKey = '';
  let storyContext = null;
  let sceneBusy = false;
  let shortcutReservedWidth = 0;
  const keys = new Set();
  let tapTarget = null;
  let tapInteract = null;


  function afterQuestStability(action) {
    // In the common idle case, invoke immediately: an unnecessary await
    // would allow a new optimistic task change before the save snapshot.
    if (!questMutationPending) return running ? action() : null;
    return (async () => {
      while (questMutationPending) await questMutationPending;
      return running ? action() : null;
    })();
  }
  function onSave(checkpoint) {
    return afterQuestStability(() => saveDirect(checkpoint));
  }
  function onExit() {
    return afterQuestStability(() => exitDirect?.());
  }
  function onWorldMap() {
    return afterQuestStability(() => worldDirect?.());
  }
  async function onStartLevel() {
    if (!running || questMutationPending) {
      if (running) notify('任务保存中，请稍后再进入关卡。');
      return;
    }
    return startLevelDirect?.();
  }
  async function onGoToLevel(levelId, options) {
    if (!running || questMutationPending) {
      if (running) notify('任务保存中，请稍后再前往。');
      return;
    }
    return goToLevelDirect?.(levelId, options);
  }

  async function saveAndRefresh(checkpoint, {questMutation = false} = {}) {
    const previousBalance = Number(walletValue.textContent) || 0;
    // The owning task transaction calls saveDirect to avoid self-deadlock;
    // all other entry points wait on its barrier before taking a snapshot.
    const reply = questMutation ? await saveDirect(checkpoint) : await onSave(checkpoint);
    refreshTaskbar();
    const profile = reply?.profile;
    if (profile) {
      const nextBalance = Number(profile.balance) || 0;
      const delta = nextBalance - previousBalance;
      walletValue.textContent = String(nextBalance);
      bagWalletValue.textContent = `铜钱 ${nextBalance}`;
      syncVisibleWallets(nextBalance);
      if (delta !== 0) {
        walletNode.className = "room-wallet wallet-bump";
        clearTimeout(walletTimer);
        walletTimer = setTimeout(() => { walletNode.className = "room-wallet"; }, 420);
        showCoinDeltaFloat(delta);
        if (delta > 0) notify(`获得铜钱 +${delta}`);
      }
      onProfileChange(profile);
      const items = profile.inventory?.[chapter.id] || [];
      inventory = items;
      if (!inventoryBar.hidden) renderRoomBag();
      renderTaskPanel();
      refreshBagBadge();
    }
    return reply;
  }
  function notify(message) {
    if (!running) return;
    const isReward = /铜钱|獲得铜钱|获得铜钱|\+\s*\d+\s*铜钱/.test(message);
    const tip = node('div', undefined, toastRack);
    tip.className = 'room-paper-toast' + (isReward ? ' room-paper-toast--reward' : ' room-paper-toast--plain');
    tip.setAttribute('role', 'status');
    const text = node('span', message, tip);
    text.className = 'room-reward-text';
    const flourish = node('span', undefined, tip);
    flourish.className = 'room-toast-flourish';
    const rule = node('img', undefined, flourish);
    rule.src = ROOM_ART + 'toast-rule.webp';
    // Reserve the original ornament's intrinsic aspect ratio before image load.
    // The intact image is sized by the text-width toast, never clipped.
    rule.width = 2106;
    rule.height = 232;
    rule.alt = '';
    rule.setAttribute('aria-hidden', 'true');
    const timer = setTimeout(() => {
      tip.remove?.();
      toastTimers.delete(timer);
    }, 3200);
    toastTimers.add(timer);
  }
  async function perform(fn) {
    try { return await fn(); } catch (error) { return onError(error); }
  }
  function pendingSave(checkpoint = "room_moved") {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (running) perform(() => onSave(checkpoint));
    }, 850);
  }
  function near(actor = activeActor) {
    return Boolean(actor) && Math.abs(state.position.x - actor.x) <= DISTANCE;
  }
  function setActiveActor(actorId, {focusTask = true, allowSubmittedTransition = false} = {}) {
    const actor = actors.find(item => item.id === actorId);
    // Only the trusted post-submit transition may swap scene owners while the
    // dialogue action is still busy. Ordinary player input stays locked.
    if (!actor || (activeActor?.id !== actorId && !allowSubmittedTransition &&
        (sceneBusy || actionBusy || questMutationPending))) return false;
    activeActor = actor;
    sceneQuest = questForActor(actor);
    sceneHere = Boolean(sceneQuest);
    scene.setActiveNpc(actor.id);
    headingLabel.textContent = sceneHere ? '当前任务' : '主线任务';
    if (focusTask && sceneQuest) {
      selectedQuestKey = sceneQuest === chapter.quests?.main
        ? 'main' : `side:${sceneQuest.id}`;
    }
    refreshTaskbar();
    if (!taskPanel.hidden) renderTaskPanel();
    return true;
  }
  function nearObject() {
    return Boolean(roomObject && Math.abs(state.position.x - roomObject.x) <= DISTANCE);
  }

  async function inspectRoomObject() {
    if (!roomObject) return;
    itemInspector.open({
      id: roomObject.id,
      title: roomObject.title,
      description: roomObject.description,
    });
    // Repeated clicks may reopen the description, but never create another
    // save for an already-investigated object.
    if (objectSavePending || state.flags[roomObject.flag] === true) return;

    objectSavePending = true;
    state.flags[roomObject.flag] = true;
    try {
      await saveAndRefresh(roomObject.checkpoint);
      if (running) notify(`已调查：${roomObject.title}`);
    } catch (error) {
      state.flags[roomObject.flag] = false;
      refreshTaskbar();
      throw error;
    } finally {
      objectSavePending = false;
    }
  }
  function closeTaskPanel() {
    if (taskPanel.hidden) return;
    taskPanel.hidden = true;
    taskPanel.removeAttribute?.('data-requested-open');
    stage.inert = false;
    topbar.inert = false;
    taskToggle.setAttribute('aria-expanded', 'false');
    keys.clear();
    taskToggle.focus();
    syncHint();
  }
  function openTaskPanel({requested = Boolean(selectedSpotReviewQuestId)} = {}) {
    closeDialogue();
    itemInspector.close();
    closeBagPanel();
    keys.clear();
    tapTarget = null;
    tapInteract = null;
    renderTaskPanel();
    // The interaction guard dismisses book opens the player did not ask
    // for; a post-completion open is deliberate, so mark it before showing.
    if (requested) taskPanel.setAttribute('data-requested-open', '1');
    taskPanel.hidden = false;
    syncHint();
    stage.inert = true;
    topbar.inert = false; // Task book never disables the independent header.
    taskToggle.setAttribute('aria-expanded', 'true');
    taskPanel.querySelector('.room-quest-close')?.focus();
    // A completion celebration that could not play yet (the player opened
    // the book first, escaped the dialogue during the save, or a chained
    // dialogue intervened) plays on this open instead of being dropped.
    if (questCelebration) runQuestCelebration();
  }
  function setupQuestCelebration(completedQuest) {
    // Stay on the finished quest's page: its objectives get struck
    // through, then the next quest dissolves into the list. The book
    // does not switch to the new quest on its own.
    const entries = visibleTaskEntries(chapter,state);
    const finishedEntry = entries.find(item => item.quest.id === completedQuest.id);
    if (finishedEntry) selectedQuestKey = finishedEntry.key;
    const upcoming = entries.find(item =>
      item.quest.id !== completedQuest.id &&
      item.progress?.status !== 'submitted' &&
      questPrerequisitesSatisfied(chapter,state,item.quest));
    questCelebration = {completedId: completedQuest.id,
      nextId: upcoming?.quest.id || null};
  }
  // One review entry point for this physical map spot. NPC interactions,
  // the completed quest's '重温本场' button and review-dialogue return all open
  // the SAME task-book page; none creates a second modal or writes quest state.
  function openSpotReviewInTaskBook(preferredQuestId = sceneQuest?.id) {
    if (!running) return;
    const available=reviewScenesAtSpot(chapter,state,location.id);
    const chosen=available.find(item=>item.questId===preferredQuestId) || available[0];
    if (!chosen) {
      notify('本光点暂无已完成的可回顾内容。');
      openTaskPanel();
      return;
    }
    chapterExpanded=true;
    selectedSpotReviewQuestId=chosen.questId;
    openTaskPanel();
    taskPanel.querySelector('.room-quest-close')?.focus();
  }
  // 一个任务的全部对白都在同一个房间里发生（场景锚定在任务的地点上，
  // 对白条目本身不带地点）。重温时按任务步骤的顺序把对白排成一张表：
  // 开场对白、各步对白、关卡步的陪衬对白，最后是结尾对白，去重保序。
  function sceneReviewPlaylist(quest) {
    const targets = chapter.questTargets?.[quest?.id];
    if (!targets) return [];
    const scene = targets.scene || {};
    const ids = [];
    const push = id => { if (id && !ids.includes(id)) ids.push(id); };
    push(scene.reviewEntryId || targets.review?.id);
    for (const step of quest?.steps || []) {
      const target = targets.steps?.[step.id];
      if (target?.type === 'dialogue') push(target.id);
      push(scene.supportingDialogues?.[step.id]);
    }
    push(targets.review?.id);
    return ids;
  }
  function taskDestination(entry) {
    return resolveQuestDestination({
      entry, chapter, state, locationId:location.id,
      canGoToLevel:Boolean(goToLevelDirect),
      reviewTarget:sceneReviewTarget(chapter, entry?.quest, location.id),
    });
  }
  // Dissolve filter for the newly unlocked quest entry: fractal noise plus
  // a left-to-right gradient, thresholded so the entry materializes with
  // an irregular edge (burning-paper shape in reverse, without the fire).
  const dissolveSvg = document.createElementNS?.('http://www.w3.org/2000/svg', 'svg') || document.createElement('span');
  dissolveSvg.setAttribute('width', '0');
  dissolveSvg.setAttribute('height', '0');
  if (dissolveSvg.style) dissolveSvg.style.position = 'absolute';
  dissolveSvg.setAttribute('aria-hidden', 'true');
  const gradientSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#fff" stop-opacity="1"/>' +
    '<stop offset="1" stop-color="#fff" stop-opacity="0"/>' +
    '</linearGradient></defs><rect width="100" height="100" fill="url(#g)"/></svg>';
  dissolveSvg.innerHTML =
    '<defs><filter id="zshxj-quest-dissolve" x="-5%" y="-40%" width="110%" height="180%">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.038" numOctaves="3" seed="7" result="noise"/>' +
    '<feColorMatrix in="noise" type="matrix" ' +
    'values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.2 0 0 0 -0.1" result="noiseAlpha"/>' +
    `<feImage preserveAspectRatio="none" href="data:image/svg+xml;charset=utf-8,${encodeURIComponent(gradientSvg)}" result="grad"/>` +
    '<feComposite operator="arithmetic" k1="0" k2="0.5" k3="0.5" k4="0" in="noiseAlpha" in2="grad" result="field"/>' +
    '<feComponentTransfer in="field" result="mask">' +
    '<feFuncA type="linear" slope="4" intercept="-4.4"/></feComponentTransfer>' +
    '<feComposite operator="in" in="SourceGraphic" in2="mask"/>' +
    '</filter></defs>';
  stage.append(dissolveSvg);
  const dissolveThreshold = dissolveSvg.querySelector?.('feFuncA');
  const dissolveTurb = dissolveSvg.querySelector?.('feTurbulence');

  function runQuestCelebration() {
    const celebration = questCelebration;
    questCelebration = null;
    if (!celebration || taskPanel.hidden || !running) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    // Strike every finished objective at once; the quest title and its
    // list entry stay untouched. Each objective gets an overlay copy of
    // its text carrying the static done style, revealed left to right
    // by clip-path, so the line seen animating is the real strikethrough.
    const objectiveTexts = taskPanel.querySelectorAll(
      '.room-quest-objectives.celebrating .room-quest-objective.is-done ' +
      '.room-quest-objective-text');
    for (const element of objectiveTexts) {
      element.classList.add('has-strike');
      const overlay = node('span', element.textContent, element);
      overlay.className = 'room-quest-strike-overlay';
      overlay.setAttribute('aria-hidden', 'true');
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const element of objectiveTexts) element.classList.add('is-struck');
    }));
    // Once revealed, drop the overlays and the celebrating state; the
    // static done style underneath is identical, so nothing visibly
    // changes, and the strike persists on every later render.
    setTimeout(() => {
      const objectives = taskPanel.querySelector('.room-quest-objectives.celebrating');
      if (!objectives) return;
      objectives.classList.remove('celebrating');
      for (const element of objectiveTexts) {
        element.classList.remove('has-strike', 'is-struck');
        element.querySelector('.room-quest-strike-overlay')?.remove();
      }
    }, 750);
    if (!celebration.nextId) return;
    const nextEntry = taskPanel.querySelector(
      `.room-quest-task[data-quest-id="${celebration.nextId}"]`);
    if (!nextEntry) return;
    // Make sure the branch holding the new quest is open and visible.
    const collapsed = nextEntry.closest('.room-quest-branch-list.is-collapsed');
    if (collapsed) {
      collapsed.closest('.room-quest-branch')
        ?.querySelector('.room-quest-branch-button')?.click();
    }
    nextEntry.scrollIntoView({block:'nearest'});
    setTimeout(() => {
      if (!nextEntry.isConnected || taskPanel.hidden) {
        nextEntry.style.visibility = '';
        return;
      }
      dissolveTurb.setAttribute('seed', String(Math.floor(Math.random() * 100)));
      nextEntry.style.visibility = '';
      nextEntry.style.filter = 'url(#zshxj-quest-dissolve)';
      const total = 1500;
      const start = performance.now();
      const frame = now => {
        if (!nextEntry.isConnected) return;
        const t = Math.min(1, (now - start) / total);
        const eased = t * t * (3 - 2 * t);
        dissolveThreshold.setAttribute('intercept', String(-4.4 + eased * 5.0));
        if (t < 1) requestAnimationFrame(frame);
        else nextEntry.style.filter = '';
      };
      requestAnimationFrame(frame);
    }, 950);
  }

  function replayBusy() {
    return !running || sceneBusy || actionBusy || questMutationPending || questNavigationBusy;
  }

  function selectReplayStep(questId, entry) {
    if (replayBusy()) return;
    return perform(async () => {
      // Use fresh scene entries so a stale button cannot authorize a new route.
      const fresh = reviewScenesAtSpot(chapter,state,location.id).find(s => s.questId === questId);
      const allowed = fresh?.entries.find(item => item.stepId === entry.stepId &&
        item.kind === entry.kind && item.targetId === entry.targetId);
      const route = reviewEntryRoute(fresh,allowed);
      if (!route) {notify('本段尚未完成，不能回顾。');return;}
      questNavigationBusy = true;
      try {
        closeTaskPanel();
        clearTimeout(saveTimer);
        closeDialogue();
        if (route.catalogEntryId && route.locationId === location.id) {
          openDialogue(false, {kind:'catalog-review', questId:route.questId, entryId:route.catalogEntryId});
        } else {
          await onVisitStoryAct(route);
        }
      } finally {questNavigationBusy = false;}
    });
  }

  function renderTaskPanel() {
    if (!taskPanel.querySelector) return;
    // Narrative quests remain stored in tasks.side for historical compatibility,
    // but are displayed as the chapter's genuine story mainline. Old placeholder
    // tasks exist in saved data but never clutter this task book.
    const tasks = visibleTaskEntries(chapter,state);
    selectedQuestKey = selectVisibleTaskKey(tasks, selectedQuestKey, state, chapter, location.id);
    const current = tasks.find(t => t.key === selectedQuestKey);
    const spotReviews = reviewScenesAtSpot(chapter,state,location.id);
    const chosenReview = spotReviews.find(item=>item.questId===selectedSpotReviewQuestId) || null;
    if (!chosenReview) selectedSpotReviewQuestId=null;
    const oldScroll=taskPanel.querySelector('.room-quest-sections')?.scrollTop||0;
    const currentKey=questBookCurrentKey(tasks,chapter,state,location.id);
    const label=entry=>questBookDisplayTitle(entry,tasks);
    const img = (parent, name, className) => {
      const pic = node('img', undefined, parent);
      pic.className = className;
      pic.src = '/assets/quests/' + name;
      pic.alt = '';
      pic.setAttribute('aria-hidden', 'true');
      return pic;
    };

    taskPanel.replaceChildren();
    const dim = node('div', undefined, taskPanel);
    dim.className = 'room-quest-dim';
    dim.addEventListener('click', closeTaskPanel);

    // A neutral positioning shell lets the close symbol live OUTSIDE the
    // clipped book artwork while keeping the book centered responsively.
    const shell = node('div', undefined, taskPanel);
    shell.className = 'room-quest-shell';
    const book = node('div', undefined, shell);
    book.className = 'room-quest-book';
    node('span', '任务', book).className = 'room-quest-spine-title';

    const close = control('', shell, closeTaskPanel);
    close.className = 'room-quest-close';
    close.setAttribute('aria-label', '关闭任务');
    img(close, 'close-icon.webp', 'room-quest-close-icon');

    const left = node('nav', undefined, book);
    left.className = 'room-quest-left';
    left.setAttribute('aria-label', '章节与任务列表');
    const chapterButton = control('', left, () => {
      // Preserve the existing list nodes while the collapse motion runs.
      // Re-rendering here would remove the list immediately and kill the animation.
      chapterExpanded = !chapterExpanded;
      chapterButton.setAttribute('aria-expanded', String(chapterExpanded));
      sections.classList.toggle('is-collapsed', !chapterExpanded);
      sections.setAttribute('aria-hidden', String(!chapterExpanded));
      sections.inert = !chapterExpanded;
    });
    chapterButton.className = 'room-quest-chapter';
    chapterButton.setAttribute('aria-expanded', String(chapterExpanded));
    node('span', `第${chapter.order || 1}章 · ${chapter.spaceTitle || chapter.room || '当前章节'}`, chapterButton)
      .className = 'room-quest-chapter-name';
    img(chapterButton, 'chapter-chevron.webp', 'room-quest-chapter-chevron');

    const sections = node('div', undefined, left);
    sections.className = 'room-quest-sections' + (chapterExpanded ? '' : ' is-collapsed');
    sections.setAttribute('aria-hidden', String(!chapterExpanded));
    sections.inert = !chapterExpanded;
    const selectEntry = entry => {
      selectedQuestKey = entry.key;
      selectedSpotReviewQuestId = null;
      renderTaskPanel();
      taskPanel.querySelector('.room-quest-task.is-selected')?.focus({preventScroll:true});
    };
    if (sections.dataset) {
      renderQuestBookGroups({container:sections,tasks,selectedKey:selectedQuestKey,
        currentKey,expandedBranches:expandedQuestBranches,onSelect:selectEntry});
    } else {
      for (const entry of tasks) {
        control(entry.quest.title, sections, () => selectEntry(entry)).className = 'room-quest-task';
      }
    }
    sections.scrollTop=oldScroll;
    // The newly unlocked quest stays hidden until its dissolve-in runs,
    // so it does not flash fully formed when the book first opens.
    if (questCelebration?.nextId) {
      const pending = sections.querySelector(
        `.room-quest-task[data-quest-id="${questCelebration.nextId}"]`);
      if (pending) pending.style.visibility = 'hidden';
    }

    const right = node('article', undefined, book);
    right.className = 'room-quest-right';
    const header = node('div', undefined, right);
    header.className = 'room-quest-detail-header';
    node('h2', chosenReview ? `回顾 · ${chosenReview.title}` :
      current ? label(current) : '暂无任务', header);
    node('p', chosenReview ? '选择已完成的对白或题板。' :
      current ? questBookDescription(current.quest,chapter) : '', header);

    // The ornament remains in layout flow: long introductions push it down.
    img(right, 'intro-divider.webp', 'room-quest-ornament');

    const objectives = node('div', undefined, right);
    objectives.className = 'room-quest-objectives' +
      (questCelebration ? ' celebrating' : '');
    node('h3', chosenReview ? '已完成内容' : '任务目标', objectives);
    if (chosenReview) {
      for (const entry of chosenReview.entries) {
        const stepButton=control('',objectives,()=>selectReplayStep(chosenReview.questId,entry));
        stepButton.className='room-quest-review-step';
        node('span',entry.title,stepButton).className='room-quest-objective-text';
        node('small',entry.kind==='level'?'关卡':'对白',stepButton);
      }
    } else if (current) {
      // Only defined steps are displayed. Test data uses plain 步骤一/步骤二;
      // no story text or completed steps are inferred from the quest status.
      for (const step of current.quest.steps || []) {
        const progress = current.progress?.steps?.[step.id];
        const row = node('div', undefined, objectives);
        const active = progress?.status === 'current';
        row.className = 'room-quest-objective' + (active ? ' is-current' : '');
        const done = progress?.status === 'done';
        const prefix = sceneConfig(chapter, current.quest) ? (active ? '当前 · ' : '') : '';
        node('span', prefix + step.title, row).className = 'room-quest-objective-text';
        if (done) row.className += ' is-done';
        if (active) img(row, 'current-step-marker.webp', 'room-quest-current');
      }
    }

    const footer = node('div', undefined, right);
    footer.className = 'room-quest-footer';
    if (isReplaying() && onExitReplay) control('退出重温',footer,() => perform(onExitReplay));
    if (chosenReview) {
      const back=control('返回任务',footer,()=>{
        selectedSpotReviewQuestId=null;
        renderTaskPanel();
      });
      back.className='room-quest-go';
      return;
    }
    const destination = taskDestination(current);
    const status = current?.progress?.status || 'not-accepted';
    // 底部这一行的状态只取决于任务本身，与玩家当前站在哪个房间无关：
    // 另按任务自己的地点算一份目的地，重温相关的判断都以它为准，
    // 这样在别的房间、以及地图上看到的，都与在本房间一致。
    const questHomeId = current?.quest?.locationId || location.id;
    const homeDestination = questHomeId === location.id ? destination
      : resolveQuestDestination({entry: current, chapter, state, locationId: questHomeId,
          canGoToLevel: Boolean(goToLevelDirect),
          reviewTarget: sceneReviewTarget(chapter, current?.quest, questHomeId)});
    const recallTask = ['completed','submitted'].includes(status) && homeDestination.target?.type==='dialogue' && /回看|重温|回顾/.test(homeDestination.target.title||'');
    // 任务在其它地点时不再拦：小字显示目标地点名，「前往」直接进对应房间。
    // 前置未完成等其它原因仍按原样拦住（解析器先判前置、后判地点）。
    const travelTargetId = current?.quest?.locationId;
    const travelable = Boolean(travelTargetId && travelTargetId !== location.id &&
      destination.reason === '请先前往任务对应地点');
    const note = recallTask ? control('重温对白',footer,()=>{
      const targets=chapter.questTargets?.[current.quest.id];
      const entryId=targets?.scene?.reviewEntryId||targets?.review?.id||homeDestination.target.id;
      if (travelable) {
        // 人不在任务的房间：先前往，进房间后自动接着播放重温对白。
        questNavigationBusy = true;
        renderTaskPanel();
        return perform(async () => {
          closeTaskPanel();
          await travelDirect?.(travelTargetId, {questId: current.quest.id, mode: 'dialogue'});
        }).finally(() => {
          questNavigationBusy = false;
          if (running) renderTaskPanel();
        });
      }
      closeTaskPanel();closeDialogue();
      openDialogue(false,{kind:'scene-review',questId:current.quest.id,entryId});
    }) : node('span', travelable
        ? (chapter.locations?.find(item => item.id === travelTargetId)?.name || destination.reason)
        : (destination.reason || destination.target.title || destination.level.title), footer);
    note.className = 'room-quest-go-note';
    note.hidden = false;
    const homeSpotReviews = questHomeId === location.id ? spotReviews
      : reviewScenesAtSpot(chapter, state, questHomeId);
    const replayThisScene=Boolean(current &&
      sceneConfig(chapter,current.quest,questHomeId) &&
      status === 'submitted' &&
      !activeSceneStep(current.quest,current.progress) &&
      homeSpotReviews.some(item=>item.questId===current.quest.id));
    const labelGo = replayThisScene ? '重温本场'
      : sceneConfig(chapter,current?.quest,location.id) ? '前往'
      : status === 'not-accepted' && !destination.reason ? '接取并前往'
      : ['completed', 'submitted'].includes(status) && !destination.reason ? '重做关卡' : '前往';
    const go = control(labelGo, footer, () => {
      if (!running || questMutationPending || questNavigationBusy ||
          sceneBusy || actionBusy || !current) return;
      if (replayThisScene) {
        if (questHomeId !== location.id) {
          // 人不在任务的房间：先前往，进房间后自动打开本场重温列表。
          questNavigationBusy = true;
          renderTaskPanel();
          return perform(async () => {
            closeTaskPanel();
            await travelDirect?.(questHomeId, {questId: current.quest.id, mode: 'list'});
          }).finally(() => {
            questNavigationBusy = false;
            if (running) renderTaskPanel();
          });
        }
        openSpotReviewInTaskBook(current.quest.id);
        return;
      }
      if (travelable) {
        questNavigationBusy = true;
        renderTaskPanel();
        return perform(async () => {
          closeTaskPanel();
          await travelDirect?.(travelTargetId);
        }).finally(() => {
          questNavigationBusy = false;
          if (running) renderTaskPanel();
        });
      }
      if (destination.reason) return;
      questNavigationBusy = true;
      renderTaskPanel();
      return perform(async () => {
        // The selected quest determines its NPC, not whichever actor the
        // player last spoke with. Other NPCs cannot hijack this route.
        const owner = actorForQuest(actors, current.quest.id);
        if (owner) setActiveActor(owner.id, {focusTask:false});
        if (sceneHere && current.quest.id === sceneQuest.id) {
          if (!activeSceneStep(sceneQuest, currentSceneProgress())) {
            openSpotReviewInTaskBook(sceneQuest.id);
            return;
          }
          if (destination.target.type === 'level') await beginSceneExercise();
          else {
            closeTaskPanel();
            await walkToActor(owner || activeActor, startSceneConversation);
          }
          return;
        }
        if (current.progress.status === 'not-accepted') {
          await persistQuestStatus(current.progress, 'accepted', `quest_${current.quest.id}_accepted`);
        }
        if (!running || taskPanel.hidden) return;
        const fresh = taskDestination(current);
        if (fresh.reason || fresh.target?.id !== destination.target.id ||
            fresh.stepId !== destination.stepId) return;
        if (destination.target.type === 'dialogue') {
          closeTaskPanel();
          const owner = actorForQuest(actors, current.quest.id) || activeActor;
          setActiveActor(owner.id, {focusTask:false});
          const context = {entryId:destination.target.id, kind:'quest-target',
            questId:current.quest.id, stepId:destination.stepId};
          await walkToActor(owner, () => interact(owner.id, context));
          return;
        }
        clearTimeout(saveTimer);
        await onGoToLevel(destination.target.id, {
          questId:current.quest.id, stepId:destination.stepId, locationId:location.id,
        });
        if (running) closeTaskPanel();
      }).finally(() => {
        questNavigationBusy = false;
        if (running) renderTaskPanel();
      });
    });
    go.className = 'room-quest-go';
    go.disabled = (!replayThisScene && Boolean(destination.reason) && !travelable) ||
      Boolean(questMutationPending) || questNavigationBusy;
  }
  function sidebarBusy() {
    return !running || dialogOpen || sceneBusy || actionBusy ||
      questMutationPending || questNavigationBusy;
  }

  function sidebarEntry(entries) {
    return currentMain({chapter, state, entries}, location.id) ||
      entries.find(item => !isOptional(item) && item.progress?.status === 'accepted') || null;
  }

  function navigateSidebar(questId) {
    if (sidebarBusy()) return;
    const entries = visibleTaskEntries(chapter, state);
    const entry = questId ? entries.find(item => item.quest.id === questId) : sidebarEntry(entries);
    const route = sidebarGuideModel(chapter, state, entry)?.route;
    if (!route?.target) return;
    questNavigationBusy = true;
    return perform(async () => {
      closeTaskPanel();
      stopForInteraction();
      const {target, locationId, stepId} = route;
      if (target.type === 'level') {
        clearTimeout(saveTimer);
        await onGoToLevel(target.id, {questId:route.questId, stepId, locationId, instant:true});
        return;
      }
      if (locationId !== location.id) {
        clearTimeout(saveTimer);
        await travelDirect?.(locationId, {questId:route.questId, mode:'dialogue', sidebar:true});
        return;
      }
      const owner = actorForQuest(actors, route.questId) ||
        (soloNarration && sceneQuest?.id === route.questId ? activeActor : null);
      if (!owner || !setActiveActor(owner.id, {focusTask:false})) return;
      const isScene = sceneHere && sceneQuest.id === route.questId;
      const context = {entryId:target.id, kind:'quest-target', questId:route.questId, stepId};
      await walkToActor(owner, isScene ? startSceneConversation : () => openDialogue(false, context));
    }).finally(() => { questNavigationBusy = false; });
  }

  let closeCompletion = null;
  const dialogueHint = createDialogueHint(stage, navigateSidebar);
  let hintTarget = null;
  function syncHint() {
    dialogueHint.update(hintTarget, !running || sidebarBusy() || !taskPanel.hidden ||
      !inventoryBar.hidden || Boolean(closeCompletion) || itemInspector.isOpen());
  }
  function presentCompletion(quest) {
    if (!running) return;
    closeDialogue();
    closeTaskPanel();
    stopForInteraction();
    closeCompletion?.();
    if (sceneConfig(chapter, quest)) setupQuestCelebration(quest);
    const entries = visibleTaskEntries(chapter, state);
    refreshTaskbar(entries);
    renderTaskPanel();
    const current = sidebarEntry(entries);
    const next = [current, ...entries.filter(e => !isOptional(e)), ...entries.filter(isOptional)]
      .find(e => e && e.quest.id !== quest.id && sidebarGuideModel(chapter, state, e)?.route?.target);
    closeCompletion = showCompletionCard(host, {
      title:questBookPlainTitle(quest),
      chapterDone:mainlineFinished(chapter, state, quest),
      onNext:next ? () => navigateSidebar(next.quest.id) : null,
      onWorld:() => perform(onWorldMap),
      onClose:() => { closeCompletion = null; syncHint(); },
    });
    syncHint();
  }

  function activeReviewScene() {
    if (!storyContext?.reviewPlan && !isReplaying()) return null;
    const scenes = reviewScenesAtSpot(chapter,state,location.id);
    for (const id of [storyContext?.questId, replayQuestId(), returnContext?.reviewQuestId, returnContext?.questId]) {
      const scene = scenes.find(s => s.questId === id);
      if (scene) return scene;
    }
    return null;
  }

  function guideKey(sides, scene) {
    return JSON.stringify([sides, scene?.questId, scene?.entries, scene && storyContext?.entryId]);
  }

  let renderedSidebarEntry;
  let renderedSidebarSides;
  function refreshTaskbar(entries = visibleTaskEntries(chapter, state),
                          sides = sidebarSideGuides(chapter, state, entries)) {
    const current = sidebarEntry(entries);
    renderedSidebarEntry = current;
    const scene = activeReviewScene();
    renderedSidebarSides = guideKey(sides, scene);
    const active = activeReplayGuideModel(chapter,state,scene,{currentEntryId:storyContext?.entryId});
    if (active) {
      headingLabel.textContent = '重温中';
      taskbar.hidden = Boolean(recallPanel);
      taskText.textContent = active.title;
      taskHint.textContent = '不影响进度与成绩';
      hintTarget = null;
      syncHint();
      if (taskRows.querySelector) renderSidebarGuide(taskRows, null, {activeReplay:{
        ...active, busy:replayBusy,
        onSelectStep:entry => selectReplayStep(scene.questId, entry),
        onList:() => {closeDialogue(); openSpotReviewInTaskBook(scene.questId);},
        onExit:() => onExitReplay ? perform(onExitReplay) : returnToRoom(),
      }});
      return;
    }
    headingLabel.textContent = current ? '当前任务' : '任务';
    taskbar.hidden = dialogOpen || Boolean(recallPanel);
    const replay = replayGuide(chapter, state, current);
    taskText.textContent = current ? questBookPlainTitle(current.quest) : replay?.title || '暂无进行中的任务';
    taskHint.textContent = current ? sceneHint(chapter,current.quest,current.progress) : '';
    const model = sidebarGuideModel(chapter, state, current);
    hintTarget = null;
    for (const entry of [current, ...entries]) {
      if (entry?.progress?.status !== 'accepted') continue;
      const route = (entry === current ? model : sidebarGuideModel(chapter, state, entry))?.route;
      if (route?.target?.type !== 'dialogue' || route.locationId !== location.id) continue;
      const owner = actorForQuest(actors, entry.quest.id);
      if (owner && !soloNarration) {
        hintTarget = {name:owner.name, questId:entry.quest.id};
        break;
      }
    }
    syncHint();
    if (taskRows.querySelector) renderSidebarGuide(taskRows, model, {
      replay:replay && {...replay, book:() => openTaskPanel({requested:true}),
        spot:reviewScenesAtSpot(chapter,state,location.id).length ? () => openSpotReviewInTaskBook() : null},
      busy:sidebarBusy,
      navigate:navigateSidebar,
      sides,
      map:() => {
        questNavigationBusy = true;
        clearTimeout(saveTimer);
        return perform(() => worldDirect?.({instant:true}))
          .finally(() => { questNavigationBusy = false; });
      },
    });
  }
  taskbar.sidebarRefresh = context => {
    if (context.chapter !== chapter || context.state !== state) return;
    const sides = sidebarSideGuides(chapter, state, context.entries);
    if (sidebarEntry(context.entries) !== renderedSidebarEntry ||
        guideKey(sides, activeReviewScene()) !== renderedSidebarSides) {
      refreshTaskbar(context.entries, sides);
    }
  };
  function draw(delta = .016) {
    if (!running) return;
    syncHint();
    if (!movementAllowed()) resetMotion();
    else jumpElapsed = Math.min(JUMP_DURATION, jumpElapsed + Math.max(0, delta) * 1000);
    const progress = jumpElapsed / JUMP_DURATION;
    const standingJump = ['\u4ea5','\u5b50','\u4e11','\u5bc5','\u536f'].includes(roomPlayerName) && jumpMode === 'standing';
    const flightProgress = standingJump ? Math.max(0, Math.min(1, (progress - .14) / .72)) : progress;
    scene.update(state.position.x, dialogOpen, delta, activeActor?.x, {
      sprinting, jumping: jumpElapsed < JUMP_DURATION, progress,
      flightProgress, jumpMode, facingVersion,
      facing: ['\u4ea5','\u5b50','\u4e11','\u5bc5','\u536f'].includes(roomPlayerName) ? haiFacing : undefined,
      height: jumpArc(flightProgress),
    });
    const metrics = scene.metrics();
    const taskbarRight = !taskbar.hidden && typeof taskbar.getBoundingClientRect === 'function'
      ? Math.max(0, taskbar.getBoundingClientRect().right) : 0;
    const deskScreenX = soloDeskButton ? scene.screenX(soloDeskX) : 0;
    const deskOccluded = Boolean(soloDeskButton) && (
      deskScreenX < Math.max(36, taskbarRight + 32) || deskScreenX > metrics.viewportWidth - 36
    );
    if (soloDeskButton) {
      soloDeskButton.hidden = !sceneHere || deskOccluded;
      soloDeskButton.style.left = `${soloDeskX * metrics.units}px`;
    }
    const hint = soloNarration && near() ? '按 E 翻阅算稿，听子自述'
      : near() || nearObject() ? '按 E 交谈 / 调查'
      : 'A/D 或 ←/→ 移动，双击方向键奔跑，S/↓ 正面站立，E 交谈；点击地面行走';
    if (line.textContent !== hint) line.textContent = hint;
    const actorScreenX = activeActor ? scene.screenX(activeActor.x) : 0;
    const leftSafe = Math.max(16, taskbarRight ? taskbarRight + 12 : 16);
    const offscreen = actorScreenX < leftSafe || actorScreenX > metrics.viewportWidth - 24;
    const showApproach = sceneHere && activeActor && !near(activeActor) && tapTarget == null &&
      !dialogOpen && taskPanel.hidden && (soloNarration ? deskOccluded : offscreen);
    approachButton.hidden = !showApproach;
    if (!approachButton.hidden) {
      approachButton.textContent = soloNarration ? '前往案前翻阅算稿' : `与${activeActor.name}交谈`;
    }
  }
  const standSpacing = Math.min(DISTANCE * .65, 84);
  function standPositionInFrontOf(actor) {
    const side = Math.sign(state.position.x - actor.x) || (actor.x > WIDTH * .5 ? -1 : 1);
    const x = actor.x + side * standSpacing;
    // At a wall, use the other side if clamping would leave the player too close.
    const clamped = Math.min(WIDTH - 35, Math.max(35, x));
    return Math.abs(clamped - actor.x) >= standSpacing * .6
      ? clamped : Math.min(WIDTH - 35, Math.max(35, actor.x - side * standSpacing));
  }
  function walkToActor(actor, interactOnArrival, directClick = false) {
    stopForInteraction();
    function arrive() {
      haiFacing = state.position.x < actor.x ? 'right' : 'left';
      facingVersion++;
      draw(0);
      return interactOnArrival();
    }
    if (near(actor) && (directClick || Math.abs(state.position.x - actor.x) >= standSpacing * .6)) {
      return arrive();
    }
    tapTarget = standPositionInFrontOf(actor);
    tapInteract = arrive;
  }
  function approachActor(actor) {
    if (!actor || dialogOpen || !taskPanel.hidden ||
        sceneBusy || actionBusy || questMutationPending) return;
    return walkToActor(actor, () => interact(actor.id), true);
  }
  function stopForInteraction() {
    keys.clear();
    resetMotion();
    tapTarget = null;
    tapInteract = null;
  }
  function move(delta, redraw = true) {
    if (!running || dialogOpen) return;
    const previous = state.position.x;
    state.position.x = Math.min(WIDTH - 35, Math.max(35, state.position.x + delta));
    if (previous !== state.position.x) {
      itemInspector.close();
      pendingSave();
    }
    if (redraw) draw();
  }

  function addShortcut(label, id, asset, handler) {
    const b = control('', commands, () => perform(handler));
    b.className = `room-pad-key room-shortcut room-shortcut--${id}`;
    b.title = label;
    b.setAttribute('aria-label', label);
    const icon = node('img', undefined, b); icon.src = ROOM_ART + asset;
    icon.alt = ''; icon.setAttribute('aria-hidden', 'true');
    node('span', label, b).className = 'room-shortcut-label';
    return b;
  }
  // 行囊入口已移至顶栏，角标挂在顶栏按钮上。
  const bagButton = topbarBagButton;
  const bagBadge = node('span', '', bagButton); bagBadge.className = 'room-bag-badge';
  function refreshBagBadge() {
    const count = inventory.filter(Boolean).length;
    bagBadge.textContent = String(count);
    bagBadge.hidden = count === 0;
  }
  refreshBagBadge();

  function cancelDialogueTimers() {
    clearTimeout(typingTimer);
    clearTimeout(legacyAutoTimer);legacyAutoTimer=null;
    typingTimer = null;
  }
  function closeRecall(resume = true) {
    if (!recallPanel) return;
    recallPanel.remove();recallPanel=null;
    recallDim?.remove();recallDim=null;
    taskbar.hidden=recallTaskbarWasHidden;
    dialogue.classList.remove('room-dialogue--recalling');
    if(dialogueLayout){dialogueLayout.hidden=false;dialogueLayout.inert=false;}
    if(playbackHost){playbackHost.inert=false;playbackHost.removeAttribute('aria-disabled');}
    recallButton?.setAttribute('aria-expanded','false');
    const saved=recallPlayback;recallPlayback=null;
    if(resume&&dialogOpen){
      if(storyPlayer&&saved&&!saved.paused){
        storyPlayer.resume();
        storyPlayer.setSpeed(saved.speed);
        storyPlayer.setAuto(saved.auto);
      }else if(!storyPlayer){
        legacyAuto=Boolean(saved?.auto);
        if(!lineComplete)startTyping();else planLegacyAuto();
      }
      recallReturnFocus?.focus?.();
    }
    recallReturnFocus=null;
  }
  function scriptedRecall() {
    if(!storyPlayer)return legacyLines.slice(0,legacyIndex+1).map((text,lineIndex)=>({
      name:speakerNode?.textContent||'旁白',text,lineIndex,section:0,current:true,
    }));
    const playback=storyPlayer.getState();
    const history=playback.history.slice(0,playback.historyIndex+1);
    const paragraphs=new Map((chapter.dialogues||[]).map(p=>[p.id,p]));
    const roots=[];
    const add=id=>{if(paragraphs.has(id)&&!roots.includes(id))roots.push(id);};
    for(const quest of [chapter.quests?.main,...(chapter.quests?.side||[])]){
      if(!quest||!(quest.locationId===location.id||sceneQuests.some(q=>q.id===quest.id)))continue;
      for(const id of sceneReviewPlaylist(quest))add(id);
    }
    for(const actor of actors)add(actor.dialogueId);
    if(actors.length===1)add(location.dialogueId);
    add(currentDialogueEntry);
    const chain=(root,active=false)=>{
      const result=[],visited=new Set();let paragraph=paragraphs.get(root);
      while(paragraph&&!visited.has(paragraph.id)){
        visited.add(paragraph.id);result.push(paragraph);
        const options=paragraph.options||[];
        let next=options.length===1?options[0].target:null;
        if(options.length>1){
          // 只采用当前游标之前实际走过的分支，不能拼接互斥选项。
          const at=history.findIndex(e=>e.paragraphId===paragraph.id);
          const selected=history.slice(at+1).find(e=>e.paragraphId!==paragraph.id);
          next=at>=0?options.find(o=>o.target?.id===selected?.paragraphId)?.target:null;
          // “再说一次”自循环不是互斥剧情分支；前段可沿唯一出口补齐收尾。
          if(!next){
            const exits=options.filter(o=>o.target?.type==='dialogue'&&o.target.id!==paragraph.id);
            if(exits.length===1&&options.every(o=>o.target?.id===paragraph.id||o===exits[0]))next=exits[0].target;
          }
        }
        paragraph=next?.type==='dialogue'&&(active||!roots.includes(next.id))?paragraphs.get(next.id):null;
      }
      return result;
    };
    const current=roots.indexOf(currentDialogueEntry);
    const entries=[],visited=new Set();
    for(const [section,root] of roots.slice(0,current+1).entries()){
      for(const paragraph of chain(root,section===current)){
        if(visited.has(paragraph.id))continue;
        visited.add(paragraph.id);
        let index=0;
        for(const line of paragraph.lines||[]){
          const name=line.speaker?.name||characters[line.speaker?.characterId]?.name||'旁白';
          for(const text of splitDialogueText(line.text)){
            if(section===current&&paragraph.id===playback.paragraphId&&index>playback.lineIndex)break;
            entries.push({name,text,paragraphId:paragraph.id,lineIndex:index,section,current:section===current});index++;
          }
          if(section===current&&paragraph.id===playback.paragraphId&&index>playback.lineIndex)break;
        }
        if(section===current&&paragraph.id===playback.paragraphId)break;
      }
    }
    return entries;
  }
  function openRecall(event) {
    event?.stopPropagation?.();
    if(!running||!dialogOpen||recallPanel||sceneBusy||actionBusy||questMutationPending)return;
    recallReturnFocus=document.activeElement;
    recallTaskbarWasHidden=taskbar.hidden;taskbar.hidden=true;
    recallPlayback=storyPlayer?.getState()||legacySnapshot();
    storyPlayer?.pause();cancelDialogueTimers();keys.clear();resetMotion();
    dialogueLayout.inert=true;
    if(playbackHost){playbackHost.inert=true;playbackHost.setAttribute('aria-disabled','true');}
    dialogue.classList.add('room-dialogue--recalling');
    recallButton.setAttribute('aria-expanded','true');
    recallDim=node('div',undefined,stage);
    recallDim.className='npc-dialogue-recall-dim';
    recallPanel=node('section',undefined,stage);
    recallPanel.className='npc-dialogue-recall-panel';
    recallPanel.setAttribute('role','dialog');recallPanel.setAttribute('aria-modal','true');
    recallPanel.setAttribute('aria-label','本房间对话回顾');
    const close=control('关闭回顾',recallPanel,()=>closeRecall());
    close.className='npc-dialogue-recall-back';close.setAttribute('aria-label','关闭回顾');close.title='返回对话（Esc）';
    const heading=node('div',undefined,recallPanel);heading.className='npc-dialogue-recall-heading';
    node('h2','剧情回顾',heading);node('span','LOG',heading);
    const list=node('div',undefined,recallPanel);list.className='npc-dialogue-recall-list';list.tabIndex=0;
    list.setAttribute('aria-label','已读剧情记录');
    let previousSection,previousName,currentStart=null;
    const recallEntries=scriptedRecall();
    for(const [entryIndex,entry] of recallEntries.entries()){
      if(previousSection!==undefined&&entry.section!==previousSection){
        const divider=node('hr',undefined,list);divider.className='npc-dialogue-recall-divider';
      }
      const continued=previousSection===entry.section&&previousName===entry.name;
      previousSection=entry.section;previousName=entry.name;
      const item=node('article',undefined,list);item.className='npc-dialogue-recall-entry';
      if(entry.current&&!currentStart){currentStart=item;item.classList.add('npc-dialogue-recall-current-start');}
      if(continued){
        item.classList.add('npc-dialogue-recall-continuation');
      }else{
        const marker=control('跳到对白',item,()=>{
          closeRecall(false);
          if(storyPlayer){
            storyPlayer.seekHistory(entryIndex,recallEntries);
          }else{
            cancelDialogueTimers();dialogueGeneration++;
            legacyAuto=false;legacyMenu=false;legacyIndex=entry.lineIndex;
            lineCharacters=Array.from(legacyLines[legacyIndex]);lineIndex=lineCharacters.length;lineComplete=true;
            lineNode.textContent=lineCharacters.join('');renderDialogueOptions();
          }
          recallButton?.focus?.();
        });
        marker.className='npc-dialogue-recall-marker';marker.title='返回这句对白，从这里继续';
        marker.setAttribute('aria-label',`跳到${entry.name}的对白`);
        node('strong',`${entry.name}：`,item);
      }
      node('p',entry.text,item);
    }
    node('small','显示至当前句，向上滚动查看前段对白',recallPanel);
    close.focus?.();
    if(currentStart)list.scrollTop=Math.max(0,currentStart.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop);
  }
  function guardRecallInput(event) {
    if(!recallPanel)return;
    const inside=recallPanel.contains(event.target);
    if(event.type==='keydown'||event.type==='keyup'){
      event.stopImmediatePropagation();
      if(event.type==='keydown'&&event.code==='Escape'){event.preventDefault();closeRecall();return;}
      if(event.type==='keydown'&&event.code==='Tab'){
        event.preventDefault();
        const targets=[...recallPanel.querySelectorAll('button,[tabindex="0"]')];
        const index=targets.indexOf(document.activeElement);
        targets[(index+(event.shiftKey?-1:1)+targets.length)%targets.length]?.focus();
      }else if(!inside)event.preventDefault();
    }else if(!inside){event.preventDefault();event.stopImmediatePropagation();}
  }
  function closeDialogue() {
    closeGlossaryPopover();
    if (!dialogOpen) return;
    clearDialogueGold(lineNode);
    const wasReview = Boolean(storyContext?.reviewPlan);
    if (wasReview) onEndLocalReplay();
    closeRecall(false);recallButton=null;
    dialogueToolbar?.remove();dialogueToolbar=null;playbackHost=null;
    stage.classList.remove('room-stage--cinematic');
    stage.classList.remove('room-stage--narration');
    stage.classList.remove('room-stage--duo');
    duoStage?.dispose();
    duoStage = null;
    narrationKey = '';
    narrationInk?.hide();
    legacyAuto=false;
    storyPlayer?.dispose();
    storyPlayer = null;
    dialogueStage.clear();
    embedNode?.remove();
    embedDim?.remove();
    embedNode = null;
    embedImg = null;
    embedDim = null;
    storyRenderKey = '';
    storyContext = null;
    dialogOpen = false;
    refreshTaskbar();
    dialogueGeneration += 1; // 使尚未执行的旧定时回调失效。
    cancelDialogueTimers();
    keys.clear();
    // Visibility changes must not cancel the in-flight task save lock.
    optionButtons = [];
    focusIndex = -1;
    optionsHost = null;
    storyBackButton = null;
    lineNode = null;
    dialogue.className = "room-dialogue";
    dialogue.replaceChildren();
    if (dialogue.style) dialogue.style.left = '';
    window.NPCDialogueDisplay?.clearSpeaker();
    scene.update(state.position.x, false);
    syncHint();
    if (running && wasReview) refreshTaskbar();
  }

  function dialogueAction(label, handler, {duringTyping = false, disabled = false} = {}) {
    const visible = label.startsWith('接取主线') ? '接取任务' :
      label.startsWith('接取支线：') ? label.replace(/^接取支线：/, '') :
      label.startsWith('交付主线') ? '交付任务' :
      label.startsWith('交付支线：') ? label.replace('交付支线：', '交付 · ') : label;
    const item = control(visible, optionsHost, () => {
      if (!running || !dialogOpen || actionBusy || questMutationPending || disabled ||
          (storyPlayer && !lineComplete && !duringTyping)) return;
      actionBusy = true;
      for (const button of optionButtons) button.disabled = true;
      return perform(handler).finally(() => {
        actionBusy = false;
        if (dialogOpen) {
          for (const button of optionButtons) button.disabled = unavailableOptions.has(button);
          playbackControls(storyPlayer?.getState()||legacySnapshot());
        }
      });
    });
    item.className = 'npc-dialogue-option';
    item.setAttribute('aria-label', label);
    item.title = label;
    if (label.startsWith('接取主线') || label.startsWith('交付主线')) item.className += ' npc-dialogue-option--primary';
    optionButtons.push(item);
    item.disabled = disabled || actionBusy;
    if (disabled) unavailableOptions.add(item);
    return item;
  }

  async function persistQuestProgress(progress, updated, checkpoint) {
    if (isReplaying()) throw new Error('请先退出重温，再推进任务。');
    if (questMutationPending) {
      throw new Error('任务正在保存中，请在当前操作结束后重试。');
    }
    let release;
    // Resolve this barrier only after success OR rollback has finished, so a
    // movement timer, exit button, inventory action or task-book navigation
    // cannot snapshot a failed optimistic state into the next queued PUT.
    questMutationPending = new Promise(resolve => { release = resolve; });
    const previous = JSON.parse(JSON.stringify(progress));
    try {
      Object.assign(progress, updated);
      await saveAndRefresh(checkpoint, {questMutation:true});
    } catch (error) {
      for (const field of Object.keys(progress)) delete progress[field];
      Object.assign(progress, previous);
      refreshTaskbar();
      renderTaskPanel();
      throw error;
    } finally {
      questMutationPending = null;
      release();
      // Task-book actions were intentionally disabled while the save was
      // pending. Re-render now so the player can proceed or retry immediately.
      if (running) renderTaskPanel();
    }
  }
  async function persistQuestStatus(progress, status, checkpoint) {
    return persistQuestProgress(progress, changeQuestStatus(progress, status), checkpoint);
  }

  // Ordered-quest scene controller. The authored scene policy chooses button
  // labels, dialogue entry, checkpoint names and replay; quest-flow plus the
  // standard dialogue event adapter own every state transition.
  const currentSceneProgress = () => sceneProgress(state, chapter, sceneQuest);

  async function acceptSceneQuest() {
    const progress = currentSceneProgress();
    if (sceneConfig(chapter, sceneQuest)?.autoAccept &&
        progress.status === 'not-accepted') {
      clearTimeout(saveTimer);
      await persistQuestStatus(progress, 'accepted',
        sceneCheckpoint(chapter, sceneQuest, 'accept'));
    }
  }

  async function refreshScenePass() {
    const resultRows = await onGetLevelResults();
    if (!running) return;
    const progress = currentSceneProgress();
    const updated = syncFlowOfficialPass(progress, sceneQuest, resultRows);
    if (JSON.stringify(progress) !== JSON.stringify(updated)) {
      await persistQuestProgress(progress, updated,
        sceneCheckpoint(chapter, sceneQuest, 'officialPass'));
    }
  }

  function showSceneConversation({review = false, playback = null} = {}) {
    if (!running || !sceneHere) return;
    const context = sceneDialogueContext(chapter, sceneQuest,
      currentSceneProgress(), {review});
    if (!context) { notify('此任务暂未配置当前阶段的对白。'); return; }
    closeTaskPanel();
    closeDialogue();
    openDialogue(false, context);
    if(playback?.auto && storyPlayer){storyPlayer.setSpeed(playback.speed);storyPlayer.setAuto(true);}
  }

  async function enterSceneLevel({replay = false} = {}) {
    await acceptSceneQuest();
    // Previous official grades may satisfy a level step, including a historic
    // score. Never overwrite or issue a replacement grade in order to move on.
    if (!replay) await refreshScenePass();
    if (!running) return;
    const progress = currentSceneProgress();
    const step = sceneLevelStep(sceneQuest, progress, {replay});
    if (!step) {
      closeTaskPanel();
      closeDialogue();
      await walkToActor(activeActor, showSceneConversation);
      return;
    }
    if (replay && !sceneConfig(chapter, sceneQuest)?.allowReplay) return;
    await onGoToLevel(step.condition.levelId, {
      questId:sceneQuest.id, stepId:step.id, locationId:location.id, replay,
    });
    if (running) { closeDialogue(); closeTaskPanel(); }
  }

  async function beginSceneExercise({replay = false} = {}) {
    if (sceneBusy || !running || !sceneHere) return;
    sceneBusy = true;
    try {
      clearTimeout(saveTimer);
      await enterSceneLevel({replay});
    } finally {
      sceneBusy = false;
    }
  }

  async function startSceneConversation() {
    if (sceneBusy || !running || !sceneHere) return;
    if (!questPrerequisitesSatisfied(chapter,state,sceneQuest)) {
      notify('本段授业尚未解锁，请先完成上一段并交付任务。'); return;
    }
    sceneBusy = true;
    try {
      await acceptSceneQuest();
      const progress = currentSceneProgress();
      if (!activeSceneStep(sceneQuest, progress) && progress.status === 'completed' &&
          sceneConfig(chapter, sceneQuest)?.autoSubmit) {
        await persistQuestStatus(progress, 'submitted',
          sceneCheckpoint(chapter, sceneQuest, 'submit'));
        presentCompletion(sceneQuest);
        return;
      }
      if (running) {
        if (!activeSceneStep(sceneQuest,currentSceneProgress())) {
          openSpotReviewInTaskBook(sceneQuest.id);
        } else showSceneConversation();
      }
    } finally {
      sceneBusy = false;
    }
  }

  async function finishSceneDialogue(action) {
    if (sceneBusy || !running || !dialogOpen || storyContext?.kind !== 'scene-flow') return;
    const generation = dialogueGeneration;
    const context = storyContext;
    const playback = storyPlayer?.getState();
    sceneBusy = true;
    try {
      clearTimeout(saveTimer);
      const finalParagraphId = storyPlayer?.getState()?.paragraphId;
      const event = prepareQuestDialogueFinish({
        chapter, state, locationId:location.id,
        context:{...context, kind:'quest-target'},
        finalParagraphId,
        allowHistorical:true,
      });
      // A report can have TWO server writes: record its final dialogue step,
      // then submit the completed quest. If the second PUT fails, keep the
      // dialogue's "完成本场" button usable without replaying the first write.
      // This is generic for any authored final dialogue + autoSubmit scene.
      const lastStep = sceneQuest.steps.at(-1);
      const progressBefore = currentSceneProgress();
      const retryPendingSubmit = action === 'complete-and-submit' && !event &&
        lastStep?.id === context.stepId &&
        lastStep.condition?.type === 'dialogue-finished' &&
        lastStep.condition.dialogueId === finalParagraphId &&
        progressBefore.steps?.[lastStep.id]?.status === 'done' &&
        progressBefore.status === 'completed' &&
        sceneConfig(chapter, sceneQuest)?.autoSubmit;
      if (!event && !retryPendingSubmit) {
        notify('对白进度已经变化，请重新打开当前任务。');
        return;
      }
      // All newly finished scene steps use the SAME evidence-producing path
      // as a newly authored quest; only a failed second PUT retries submission.
      if(action==='complete-and-submit')context.pendingSubmitAction=action;
      if (event) {
        await persistQuestProgress(event.progress, event.updated,
          sceneCheckpoint(chapter, sceneQuest, 'step', event.stepId));
      }
      const finishedCondition = event && sceneQuest.steps.find(step => step.id === event.stepId)?.condition;
      if (finishedCondition?.type === 'dialogue-finished' &&
          activeSceneStep(sceneQuest, currentSceneProgress())?.condition?.type === 'level-completed') {
        try { await refreshScenePass(); }
        catch (error) {
          if (error.code === 'REVISION_CONFLICT') throw error;
          notify('说明已保存，成绩核对暂未成功；可稍后从任务书重试。');
        }
      }
      const progress = currentSceneProgress();
      if (action === 'complete-and-submit' &&
          progress.status === 'completed' && sceneConfig(chapter, sceneQuest)?.autoSubmit) {
        await persistQuestStatus(progress, 'submitted',
          sceneCheckpoint(chapter, sceneQuest, 'submit'));
        const finishedQuest = sceneQuest;
        const nextQuest = sceneQuests.find(q => q.id !== finishedQuest.id &&
          questPrerequisitesSatisfied(chapter, state, q) &&
          sceneProgress(state, chapter, q)?.status === 'not-accepted' &&
          q.steps.some(step => step.condition?.type === 'level-completed'));
        const nextActor = actorForQuest(actors, nextQuest?.id);
        if (nextActor && sceneConfig(chapter, nextQuest, location.id)?.autoAccept) {
          closeDialogue();
          if (setActiveActor(nextActor.id, {allowSubmittedTransition:true})) {
            await acceptSceneQuest();
            if (running && !dialogOpen && taskPanel.hidden && dialogueGeneration === generation + 1) {
              showSceneConversation({playback});
            }
            return;
          }
        }
        presentCompletion(finishedQuest);
        return;
      }
      if (!running || !dialogOpen || generation !== dialogueGeneration) return;
      closeDialogue();
      renderTaskPanel();
      if (action === 'complete-and-submit') {
        refreshTaskbar();
      } else if (action === 'complete-and-level') {
        // The current dialogue's save and score checks are finished. Navigate
        // using the next authored step, never a fixed workshop level ID.
        sceneBusy = false;
        await beginSceneExercise();
      } else if (activeSceneStep(sceneQuest, progress)?.condition?.type ===
          'dialogue-finished') {
        // Consecutive dialogues with the same NPC play through in one
        // interaction; do not make the player click the NPC again between
        // story beats of the same scene.
        showSceneConversation({playback});
      }
      // Otherwise the taskbar hint already names the next step; the
      // top-right toast stays reserved for coin gains.
    } finally {
      sceneBusy = false;
      if(dialogOpen)playbackControls(storyPlayer?.getState()||legacySnapshot());
    }
  }

  function sceneEndOptions() {
    const progress = currentSceneProgress();
    const actions = sceneEndActions(chapter, sceneQuest, progress, storyContext);
    for (const entry of actions) {
      const operation = entry.action;
      const handler = {
        complete: () => finishSceneDialogue(operation),
        'complete-and-level': () => finishSceneDialogue(operation),
        'complete-and-submit': () => finishSceneDialogue(operation),
        level: () => beginSceneExercise(),
        review: () => openSpotReviewInTaskBook(sceneQuest.id),
        'replay-level': () => beginSceneExercise({replay:true}),
        current: () => activeSceneStep(sceneQuest,currentSceneProgress())
          ? showSceneConversation() : openSpotReviewInTaskBook(sceneQuest.id),
        exit: async () => { closeDialogue(); await onExit(); },
        close: closeDialogue,
      }[operation];
      if (handler) dialogueAction(entry.label, handler);
    }
    if (!actions.length) dialogueAction('结束对话', closeDialogue);
  }

  async function openFormalLevels() {
    clearTimeout(saveTimer);
    closeDialogue();
    await onStartLevel();
  }

  function questOption(quest, object, main) {
    // In a multi-actor room, an NPC only exposes its OWN configured scene.
    if (actors.length > 1 && sceneConfig(chapter, quest, location.id) &&
        quest?.id !== activeActor.questId) return;
    if (sceneHere && quest?.id === sceneQuest.id) {
      dialogueAction(sceneHint(chapter, sceneQuest, currentSceneProgress()),
        () => startSceneConversation());
      return;
    }
    if (!quest || !object || (object.status === "submitted" && !main)) return;
    // The retired scaffolding quests remain in the save and server registry;
    // story NPCs must not advertise their unrelated circuit/sample actions.
    if (location.roomType === 'story' &&
        (quest.id === 'main' || quest.id === 'side-test' || quest.id === 'binary-decoder')) return;
    // NPC must not expose an acceptance or submission path that the task book
    // and the server would reject for unmet prerequisites.
    if (!questPrerequisitesSatisfied(chapter, state, quest)) return;
    if (object.status === "not-accepted") {
      dialogueAction("接取" + quest.title, async () => {
        await persistQuestStatus(object, "accepted", `quest_${quest.id}_accepted`);
        renderDialogueOptions(); renderTaskPanel(); notify(`已接取任务：${quest.title}`);
      });
    } else if (object.status === "accepted") {
      if (main) {
        dialogueAction("进入电路关卡", openFormalLevels);
      } else if (quest.completion?.mode === 'test-only') {
        // Explicit test-only step progression. Never treats a placeholder as a
        // formal achievement or grants an undeveloped story reward.
        const step = currentTestStep(quest, object);
        if (step) {
          dialogueAction(step.title + '（测试）', async () => {
            const next = advanceTestStep(object, quest);
            await persistQuestProgress(object, next, `test_step_${quest.id}_${step.id}`);
            renderDialogueOptions();
            renderTaskPanel();
          });
        }
      }
    } else if (object.status === "completed") {
      dialogueAction("交付" + quest.title, async () => {
        await persistQuestStatus(object, "submitted", `quest_${quest.id}_submitted`);
        presentCompletion(quest);
      });
      if (main) {
        dialogueAction("进入电路关卡", openFormalLevels);
      }
    } else if (object.status === "submitted" && main) {
      dialogueAction("进入电路关卡", openFormalLevels);
    }
  }

  function finishLegacyText() {
    legacyAuto=false;cancelDialogueTimers();
    legacyMenu=true;optionsHost.replaceChildren();optionButtons=[];
    playbackHost?.replaceChildren();if(playbackHost)playbackHost.hidden=true;
    questOption(chapter.quests?.main,state.tasks.main,true);
    for(const quest of chapter.quests?.side??[])questOption(quest,state.tasks.side[quest.id],false);
    const canReview = reviewScenesAtSpot(chapter,state,location.id).length > 0;
    if(!optionButtons.length && !canReview){returnToRoom();return;}
    if(lineNode && !canReview)lineNode.textContent='';
    dialogueAction('返回房间',returnToRoom);
    if (canReview) dialogueAction('重温本场', () => {
      closeDialogue();
      openSpotReviewInTaskBook();
    });
  }
  function renderDialogueOptions() {
    if(!running||!dialogOpen||!optionsHost)return;
    optionsHost.replaceChildren();optionButtons=[];
    if (!location.id) {
      // Legacy single-room chapters expose their task menu alongside the line.
      legacyMenu = true;
      questOption(chapter.quests?.main, state.tasks.main, true);
      for (const q of chapter.quests?.side || []) questOption(q, state.tasks.side[q.id], false);
      dialogueAction('结束对话', closeDialogue);
      optionButtons[0]?.focus();
      return;
    }
    dialogueAction('继续',legacyNext,{duringTyping:true});
    optionsHost.className='npc-dialogue-options npc-dialogue-options--ready';
    mountPlayback(legacySnapshot());
  }

  function finishTyping() {
    if (storyPlayer) { storyPlayer.advance(); return; }
    if (!dialogOpen || lineComplete) return;
    clearTimeout(typingTimer);
    typingTimer = null;
    lineIndex = lineCharacters.length;
    if (lineNode) renderGlossaryText(lineNode, lineCharacters.join(""));
    lineComplete = true;
    if (optionsHost) optionsHost.className += " npc-dialogue-options--ready";
    planLegacyAuto();
  }
  function startTyping() {
    const generation = dialogueGeneration;
    function tick() {
      if (!running || !dialogOpen || generation !== dialogueGeneration || lineComplete) return;
      lineIndex += 1;
      lineNode.textContent = lineCharacters.slice(0, lineIndex).join("");
      if (lineIndex < lineCharacters.length) {
        typingTimer = setTimeout(tick, TYPEWRITER_DELAY/(legacyAuto?legacySpeed:1));
      } else {
        finishTyping();
      }
    }
    typingTimer = setTimeout(tick, TYPEWRITER_DELAY/(legacyAuto?legacySpeed:1));
  }
  function alignStoryDialogue() {
    // The cinematic panel spans the stage; no right-side shortcut reservation.
    if(dialogue.style)dialogue.style.left='';
  }
  let narrationInk = null;
  let narrationKey = '';
  let duoStage = null;
  // 只认「旁白」这种没有角色的台词，正式角色对话一律不进这套逻辑。
  function wantsNarration(snapshot) {
    return Boolean(snapshot) && snapshot.speaker?.name === '旁白' && !snapshot.speaker?.characterId;
  }
  function narrationBusy() {
    return Boolean(narrationInk) && narrationInk.busy &&
      stage.classList.contains('room-stage--narration');
  }
  function syncNarration(snapshot) {
    const narrating = wantsNarration(snapshot);
    stage.classList.toggle('room-stage--narration', narrating);
    if (!narrating) {
      narrationKey = '';
      narrationInk?.hide();
      return;
    }
    // 关掉动效偏好的人直接看静态文字，不做书写动画。
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      narrationInk?.hide();
      return;
    }
    if (!narrationInk) {
      narrationInk = createNarrationInk(stage);
      window.addEventListener('resize', () => narrationInk?.relayout());
    }
    const key = `${snapshot.paragraphId}:${snapshot.lineIndex}`;
    if (key === narrationKey) return;   // 同一句不重播
    narrationKey = key;
    narrationInk.show(snapshot.fullText || snapshot.text || '', {speed: snapshot.auto ? 14 : 7});
  }
  function renderStory(snapshot) {
    playbackControls(snapshot);
    lineComplete = snapshot.phase !== 'typing';
    const oldText = lineNode.textContent;
    if (!lineComplete) {
      closeGlossaryPopover();
      lineNode.textContent = snapshot.text;
    } else if (oldText !== snapshot.text || !lineNode.querySelector?.('.glossary-term')) {
      renderGlossaryText(lineNode, snapshot.text);
    }
    syncNarration(snapshot);
    duoStage?.show(snapshot.speaker);
    // Keep new lines visible; do not fight a reader scrolling an already complete line.
    if (oldText !== snapshot.text && !lineComplete) lineNode.scrollTop = lineNode.scrollHeight;
    // 剧情接口的 embed 媒体：只在带媒体的那一句显示于屏幕中央，
    // 其余画面（顶栏与对话框除外）压暗；下一句没有媒体时自动收起，
    // 对话播放不中断。
    if (embedNode) {
      const media = snapshot.media;
      const showing = media?.display === 'embed' && media.type === 'image' && Boolean(media.path);
      if (showing && embedImg.getAttribute('src') !== media.path) embedImg.src = media.path;
      embedNode.hidden = !showing;
      if (embedDim) embedDim.hidden = !showing;
      dialogue.classList.toggle?.('room-dialogue--showcase', showing);
    }
    const controlsPhase = !snapshot.terminal && ['typing','line'].includes(snapshot.phase)
      ? 'playback' : snapshot.phase;
    const renderKey = `${snapshot.paragraphId}:${snapshot.lineIndex}:${controlsPhase}:${snapshot.canGoBack}:${snapshot.canGoForward}`;
    if (renderKey === storyRenderKey) return;
    storyRenderKey = renderKey;
    // History navigation only changes the dialogue player's view, never saves a quest.
    // Do not tie the arrow to transient room/save locks during the story.
    if (storyBackButton) storyBackButton.disabled = !snapshot.canGoBack;
    speakerNode.textContent = snapshot.speaker.name;
    dialogue.setAttribute('aria-label', `与${snapshot.speaker.name}对话`);
    lineNode.setAttribute('aria-label', `${snapshot.speaker.name}：${snapshot.fullText}`);
    window.NPCDialogueDisplay?.setSpeaker(dialogueArtForSpeaker(location.id, snapshot.speaker, characters));
    dialogueStage.show(snapshot.speaker, {media:snapshot.media?.display === 'embed'});
    const restoreFocus=autoButton&&document.activeElement===autoButton?autoButton:null;
    optionsHost.replaceChildren();
    optionButtons = [];
    skipButton=null;
    focusIndex = 0;
    optionsHost.className = 'npc-dialogue-options npc-dialogue-options--ready';
    if (snapshot.phase === 'end' && storyContext?.kind === 'scene-flow' &&
        sceneEndActions(chapter, sceneQuest, currentSceneProgress(), storyContext).filter(a => !/\u7a0d\u540e/.test(a.label || '')).length > 1) {
      sceneEndOptions();
    } else if (snapshot.phase === 'choices') {
      snapshot.options.forEach((option,index)=>dialogueAction(option.text,()=>storyPlayer?.choose(index)));
    } else {
      dialogueAction('继续',()=>snapshot.phase==='end'?finishStoryText():storyPlayer?.advance(),{duringTyping:true});
      mountPlayback(snapshot);
    }
    if(restoreFocus?.isConnected)restoreFocus.focus?.();
    lineNode.tabIndex = 0;
    if (snapshot.phase === 'choices') optionButtons[0]?.focus?.();
  }
  async function finishStoryText() {
    if (storyContext?.reviewPlan) {
      const {questId, reviewPlan:plan} = storyContext;
      optionsHost.replaceChildren();
      optionButtons = [];
      focusIndex = -1;
      optionsHost.className = 'npc-dialogue-options npc-dialogue-options--ready review-actions';
      const play = entryId => {
        const kind = storyContext.kind;
        closeDialogue();
        openDialogue(false, {kind, questId, entryId});
      };
      if (plan.previous) dialogueAction('上一段剧情', () => play(plan.previous));
      if (plan.next) dialogueAction('下一段剧情', () => play(plan.next));
      for (const entry of plan.levels) {
        const label = plan.levels.length === 1 ? '重温本场电路' : '重温电路 · ' + entry.title;
        dialogueAction(label, () => onVisitStoryAct(reviewEntryRoute(plan.scene, entry)));
      }
      dialogueAction('返回重温列表', () => {closeDialogue(); openSpotReviewInTaskBook(questId);});
      dialogueAction('退出重温', onExitReplay || returnToRoom);
      return;
    }
    if(storyContext?.kind==='scene-flow'){
      if(storyContext.pendingSubmitAction && currentSceneProgress()?.status==='completed'){
        await finishSceneDialogue(storyContext.pendingSubmitAction);return;
      }
      const actions=sceneEndActions(chapter,sceneQuest,currentSceneProgress(),storyContext).filter(a=>!/稍后/.test(a.label||''));
      const required=actions.filter(a=>['complete','complete-and-level','complete-and-submit'].includes(a.action));
      if(required.length===1){await finishSceneDialogue(required[0].action);return;}
      if(lineNode)lineNode.textContent='';
      optionsHost.replaceChildren();optionButtons=[];
      playbackHost?.replaceChildren();if(playbackHost)playbackHost.hidden=true;
      sceneEndOptions();return;
    }
    storyPlayer?.advance();
  }
  function finishActiveStory() {
    // Capture before disposing the player. '上一句', replay and early Escape
    // never invoke the player's terminal onFinish callback.
    const finalParagraphId = storyPlayer?.getState()?.paragraphId;
    const context = storyContext;
    const event = prepareQuestDialogueFinish({
      chapter, state, locationId:location.id, context, finalParagraphId,
    });
    // Start the mutation BEFORE closing the dialogue: its room-level barrier
    // must protect an immediate move/exit auto-save from optimistic state.
    const save = event
      ? persistQuestProgress(event.progress, event.updated, event.checkpoint)
      : null;
    closeDialogue();
    if (save) perform(async () => {
      await save;
      if (!running) return;
      // Same rule as scene dialogues: a following dialogue step with the
      // same NPC in this room continues immediately instead of sending the
      // player back to the task book between story beats.
      const quest = [chapter.quests?.main, ...(chapter.quests?.side || [])]
        .find(item => item?.id === context?.questId);
      const progress = quest === chapter.quests?.main
        ? state.tasks?.main : state.tasks?.side?.[quest?.id];
      const destination = quest && quest.locationId === location.id
        ? taskDestination({quest, progress}) : null;
      if (destination && !destination.reason &&
          destination.target?.type === 'dialogue') {
        openDialogue(false, {kind:'quest-target', questId:quest.id,
          stepId:destination.stepId, entryId:destination.target.id});
        return;
      }
      renderTaskPanel();
      refreshTaskbar();
    });
  }

  function openDialogue(legacy = false, context = null) {
    storyContext = context;
    if (['scene-review','catalog-review'].includes(context?.kind)) {
      clearTimeout(saveTimer);
      onBeginReplay(context.questId);
      const scene = reviewScenesAtSpot(chapter,state,location.id).find(s => s.questId === context.questId);
      const quest = [chapter.quests?.main, ...(chapter.quests?.side || [])].find(q => q?.id === context.questId);
      const fallback = quest ? sceneReviewPlaylist(quest) : [];
      storyContext = {...context, reviewPlan:reviewPlan(scene, context.entryId, fallback)};
    }
    const paragraphId = legacy ? null : context?.entryId || activeActor?.dialogueId ||
      (actors.length === 1 ? location.dialogueId : null);
    autoButton=skipButton=null;
    legacyAuto=false;legacySpeed=1;legacyMenu=false;
    storyRenderKey="";
    currentDialogueEntry=paragraphId;
    const scripted = Boolean(paragraphId);
    itemInspector.close();
    closeBagPanel();
    tapTarget = null;
    tapInteract = null;
    taskPanel.hidden = true;
    inventoryBar.hidden = true;
    taskToggle.setAttribute('aria-expanded', 'false');
    dialogOpen = true;
    taskbar.hidden = true;
    syncHint();
    dialogueGeneration += 1;
    cancelDialogueTimers();
    keys.clear();
    // Visibility changes must not cancel the in-flight task save lock.
    optionButtons = [];
    focusIndex = -1;
    lineCharacters = Array.from(activeActor?.npcLine ||
      (actors.length === 1 ? (location.npcLine || chapter.npcLine || '') : ''));
    legacyLines=splitDialogueText(lineCharacters.join(''));legacyIndex=0;
    lineCharacters=Array.from(legacyLines[0]);
    lineIndex = 0;
    lineComplete = lineCharacters.length === 0;
    dialogue.className = "room-dialogue room-dialogue--open" + (scripted ? ' room-dialogue--story' : '');
    dialogue.replaceChildren();
    embedNode = node('figure', undefined, stage);
    embedNode.className = 'npc-dialogue-embed';
    embedNode.hidden = true;
    embedImg = node('img', undefined, embedNode);
    embedImg.alt = '';
    embedImg.setAttribute('aria-hidden', 'true');
    embedDim = node('div', undefined, stage);
    embedDim.className = 'npc-dialogue-embed-dim';
    embedDim.hidden = true;
    const layout = node('div', undefined, dialogue);
    layout.className = 'npc-dialogue-layout';
    dialogueLayout=layout;
    const portrait = node('div', undefined, layout);
    portrait.className = 'npc-dialogue-portrait';
    portrait.setAttribute('aria-label', '预留角色立绘区域');
    const actorArt = npcArtForLocation(location.id, activeActor || {name:location.npc}, characters);
    if(actorArt) {
      const image=node('img',undefined,portrait);
      image.className='npc-dialogue-portrait-image';
      image.src=actorArt.portrait;
      image.alt=activeActor?.name || location.npc || 'NPC';
      portrait.classList.add('npc-dialogue-portrait--has-image');
      dialogue.setAttribute('data-npc-art','true');
      window.NPCDialogueDisplay?.setSpeaker({name:activeActor?.name || location.npc,portrait:image.src,hidePortrait:false});
    } else {
      dialogue.removeAttribute?.('data-npc-art');
      window.NPCDialogueDisplay?.setSpeaker(dialogueArtForSpeaker(location.id, activeActor || {name:location.npc}, characters));
    }
    const speaker = node('span', activeActor?.name || chapter.npc, layout);
    speaker.className = 'npc-dialogue-speaker';
    speakerNode = speaker;
    const body = node('div', undefined, layout);
    body.className = 'npc-dialogue-body';
    if (storyContext?.reviewPlan) {
      const {title, progress} = storyContext.reviewPlan;
      node('div', '剧情重温中 · 不影响进度与成绩 ｜ ' + title + ' · ' + progress, body)
        .className = 'story-review-badge';
    }
    if (!lineComplete || scripted) {
      lineNode = node('p', '', body);
      lineNode.className = 'npc-dialogue-line';
      lineNode.setAttribute('aria-label', 'NPC 台词');
    } else {
      lineNode = null;
      layout.className += ' npc-dialogue-layout--no-line';
    }
    const controlsRow = node('div', undefined, body);
    controlsRow.className = 'npc-dialogue-controls-row';
    stage.classList.add('room-stage--cinematic');
    // 双人立绘：只要这场对话里有 NPC 参与，就切成「左 NPC / 右主角」的参考图样式。
    // 主角单独说话（独白、没有 NPC 在场）不加这个类，保持原来的单人居中。
    const duoEligible = Boolean(activeActor) && !soloNarration && !protagonistId(activeActor);
    if (duoEligible) {
      duoStage = createDuoStage(stage, {
        locationId: location.id, characters, protagonist: roomPlayerName,
      });
      duoStage.setNpcFallback(npcArtForLocation(location.id, activeActor, characters)?.full);
      stage.classList.add('room-stage--duo');
    }
    dialogueToolbar?.remove();
    dialogueToolbar=node('nav',undefined,stage);
    dialogueToolbar.className='npc-dialogue-toolbar';
    dialogueToolbar.setAttribute('aria-label','剧情播放控件');
    recallButton=control('对话回顾',dialogueToolbar,openRecall);
    recallButton.className='npc-dialogue-recall-button';
    recallButton.setAttribute('aria-label','对话回顾');
    recallButton.title='对话回顾';
    recallButton.setAttribute('aria-expanded','false');
    playbackHost=node('div',undefined,dialogueToolbar);
    playbackHost.className='npc-dialogue-playback-top';
    optionsHost = node('div', undefined, controlsRow);
    optionsHost.className = "npc-dialogue-options";
    optionsHost.setAttribute("aria-label", "对话选项");
    createPlayback(false);
    if (scripted) {
      // A separate art-only control on the dialogue sheet's text-side edge.
      // It does not consume a choice slot or overlap the portrait/nameplate.
      storyBackButton = control('', layout, () => {
        if (!dialogOpen || !storyPlayer || !storyPlayer.getState().canGoBack) return;
        storyPlayer.previous();
      });
      storyBackButton.className = 'npc-dialogue-back-arrow';
      storyBackButton.setAttribute('aria-label','回到上一句');
      storyBackButton.title = '回到上一句';
      const backArtwork = node('img',undefined,storyBackButton);
      backArtwork.src = '/assets/room/dialogue-back-arrow.webp';
      backArtwork.alt = '';backArtwork.setAttribute('aria-hidden','true');
      storyBackButton.disabled = true;
      try {
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        storyPlayer = createDialoguePlayer({
          dialogues: chapter.dialogues, entryId: paragraphId, characters,
          delay: reducedMotion ? 0 : TYPEWRITER_DELAY,
          seamless: true,
          onBoundary: () => {
            if(running&&dialogOpen&&!recallPanel&&!sceneBusy&&!actionBusy&&!questMutationPending)
              perform(finishStoryText);
          },
          onChange: renderStory, onFinish: finishActiveStory,
        });
        storyPlayer.start();
        // 旁白书写还没走完时，点一下先补完文字，再点才进下一句。
        const rawAdvance = storyPlayer.advance.bind(storyPlayer);
        storyPlayer.advance = (...args) => {
          if (narrationBusy()) { narrationInk.finish(); return true; }
          return rawAdvance(...args);
        };
        if (storyContext?.reviewPlan) refreshTaskbar();
        alignStoryDialogue();
        lineNode.focus?.();
      } catch (error) {
        closeDialogue();
        perform(() => { throw error; });
      }
    } else {
      dialogueStage.show(activeActor || {name:location.npc});
      renderDialogueOptions();
      if (!lineComplete) startTyping();
    }
  }

  function reviewActionsOpen() {
    return Boolean(optionsHost?.classList?.contains('review-actions'));
  }

  function interact(actorId = null, context = null) {
    if (!running || sceneBusy || actionBusy || questMutationPending) return;
    if (dialogOpen) {
      if (storyPlayer) {
        if (reviewActionsOpen()) return;
        if (storyContext && storyPlayer.getState().phase === 'end') optionButtons[0]?.click();
        else storyPlayer.advance();
        return;
      }
      if (!lineComplete) finishTyping();
      return;
    }
    if (!actorId && nearObject()) {
      perform(inspectRoomObject);
      return;
    }
    const actor = actorId ? actors.find(item => item.id === actorId)
      : soloNarration ? activeActor : closestActor(actors, state.position.x, DISTANCE);
    if (!actor || (!actorId && !near(actor))) {
      dialogue.className = "room-dialogue room-dialogue--notice";
      dialogue.replaceChildren();
      node("p", soloNarration ? "请靠近书案，再翻阅算稿。" : "请靠近 NPC 再交互。", dialogue);
      return;
    }
    setActiveActor(actor.id);
    if (context) {
      const quest = [chapter.quests?.main, ...(chapter.quests?.side || [])]
        .find(item => item?.id === context.questId);
      const progress = quest === chapter.quests?.main
        ? state.tasks?.main : state.tasks?.side?.[context.questId];
      const currentTarget = taskDestination({quest,progress});
      if (currentTarget.reason || currentTarget.target?.type !== 'dialogue' ||
          currentTarget.target.id !== context.entryId ||
          currentTarget.stepId !== context.stepId) {
        notify('任务目标已更新，请从任务书重新选择前往。');
        return;
      }
      openDialogue(false, context);
      return;
    }
    if (sceneHere) { return perform(startSceneConversation); }
    if (!storyPreview && actors.length === 1 && !state.dialogues.includes("npc_first_interaction")) {
      state.dialogues.push("npc_first_interaction");
      perform(() => onSave("npc_first_dialogue"));
    }
    openDialogue();
  }

  function onDialogueClick(event) {
    if (reviewActionsOpen()) return;
    if (!dialogOpen || recallPanel || sceneBusy || actionBusy || questMutationPending) return;
    if(event?.target?.closest?.('button,select,label,input'))return;
    if (storyPlayer) {
      // Button handlers own their click; bubbling must not advance the next line.
      if (event?.target?.closest?.('button')) return;
      if (storyPlayer.getState().phase === 'choices') return;
      event?.preventDefault?.();
      if (storyContext && storyPlayer.getState().phase === 'end') optionButtons[0]?.click();
      else if(storyPlayer.getState().phase==='end')optionButtons[0]?.click();
      else storyPlayer.advance();
      return;
    }
    if(lineComplete&&!legacyMenu){legacyNext();return;}
    if (!lineComplete) {
      // 冒泡到面板上的点击补完台词，不会误触发任务。
      event?.preventDefault?.();
      finishTyping();
    }
  }
  function onCanvasClick(event) {
    if (!running || dialogOpen || !canvas.getBoundingClientRect) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const cssX = event.clientX - bounds.left;
    const cssY = event.clientY - bounds.top;
    const worldX = scene.toWorld(event.clientX, bounds);
    const clickedActor = !soloNarration && actors.find(actor =>
      Math.abs(cssX - scene.screenX(actor.x)) < 42 &&
      cssY > bounds.height * .45 && cssY < bounds.height * .85);
    if (clickedActor) {
      approachActor(clickedActor);
      return;
    }
    if (soloNarration &&
        Math.abs(cssX - scene.screenX(soloDeskX)) < 76 &&
        cssY > bounds.height*.44 && cssY < bounds.height*.82) {
      approachActor(activeActor);
      return;
    }
    if (roomObject && Math.abs(cssX - scene.screenX(roomObject.x)) < 34 && cssY > bounds.height * .45) {
      stopForInteraction();
      perform(inspectRoomObject);
      return;
    }
    // Pointer coordinates are mapped through the very same camera as the scene and NPC.
    if (cssY > bounds.height * .30) {
      tapTarget = worldX;
      tapInteract = null;
    }
  }
  function onKeyDown(event) {
    const isInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if (!running || closeCompletion || (!dialogOpen && isInput)) return;
    const code = event.code;
    if(dialogOpen && code!=='Escape' && document.activeElement?.closest?.('.npc-dialogue-auto,.npc-dialogue-back-arrow'))return;
    if (movementAllowed() && ['ArrowLeft','KeyA','ArrowRight','KeyD'].includes(code) && !event.repeat) {
      const now = performance.now();
      if (now - (lastTapByKey.get(code) ?? -Infinity) <= RUN_DOUBLE_TAP_MS) runningFast = true;
      lastTapByKey.set(code, now);
    }
    if (code === "Escape" && itemInspector.isOpen() && taskPanel.hidden && inventoryBar.hidden && !dialogOpen) {
      event.preventDefault();
      itemInspector.close();
      return;
    }
    if (!inventoryBar.hidden) {
      if (code === 'Escape') {
        event.preventDefault();
        if (bagContents.querySelector?.('.bag-inspect-overlay')) {
          bagContents.querySelector('.bag-inspect-close')?.click();
          return;
        }
        closeBagPanel();
        return;
      }
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyA','KeyD','KeyE','Space'].includes(code)) {
        event.preventDefault();
      }
      return;
    }
    if (!taskPanel.hidden) {
      if (code === 'Escape') { event.preventDefault(); closeTaskPanel(); return; }
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyA','KeyD','KeyE','Space'].includes(code)) {
        event.preventDefault();
      }
      return;
    }
    if (dialogOpen) {
      if (['Enter','Space'].includes(code) && document.activeElement === recallButton) {
        event.preventDefault();
        if (!event.repeat) openRecall();
        return;
      }
      if(!storyPlayer&&!legacyMenu&&['KeyE','Space','Enter'].includes(code)){event.preventDefault();if(!event.repeat)legacyNext();return;}
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyA", "KeyD", "KeyE", "Escape"].includes(code)) {
        event.preventDefault();
      }
      if (code === "Escape") { closeDialogue(); return; }
      if (storyPlayer) {
        if (['KeyE', 'Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(code)) event.preventDefault();
        if (event.repeat) return;
        if (['Enter', 'Space'].includes(code) && document.activeElement?.classList?.contains('npc-dialogue-option--leave')) {
          closeDialogue(); return;
        }
        const phase = storyPlayer.getState().phase;
        if (sceneBusy || actionBusy || questMutationPending) return;
        if (['KeyE', 'Space', 'Enter'].includes(code)) {
          const focused = optionButtons.includes(document.activeElement) ? document.activeElement : null;
          if (reviewActionsOpen()) {
            if (focused && !focused.disabled) focused.click();
            return;
          }
          if (phase === 'choices' || (phase === 'end' && storyContext) || (code !== 'KeyE' && focused)) {
            const target = focused && !focused.disabled ? focused : optionButtons.find(button => !button.disabled);
            target?.click();
          } else storyPlayer.advance();
        } else if (['ArrowUp', 'ArrowDown'].includes(code) && lineComplete && optionButtons.length) {
          const enabled = optionButtons.filter(button => !button.disabled);
          const current = enabled.indexOf(document.activeElement);
          const step = code === 'ArrowDown' ? 1 : -1;
          const base = current >= 0 ? current : (step === 1 ? -1 : 0);
          const next = enabled[(base + step + enabled.length) % enabled.length];
          focusIndex = optionButtons.indexOf(next);
          next?.focus?.();
        }
        return;
      }
      if (event.repeat) return;
      if (code === 'Enter' && !lineComplete) { event.preventDefault(); finishTyping(); return; }
      if ((code === "KeyE" || code === "Space") && !lineComplete) {
        event.preventDefault();
        finishTyping();
        return;
      }
      if (code === "KeyE" || code === "Space") return;
      if ((code === "ArrowUp" || code === "ArrowDown") && optionButtons.length) {
        const step = code === "ArrowDown" ? 1 : -1;
        const current = optionButtons.indexOf(document.activeElement);
        const index = current >= 0 ? current : focusIndex;
        focusIndex = (index + step + optionButtons.length) % optionButtons.length;
        optionButtons[focusIndex].focus?.();
        return;
      }
      if (code === "Enter" && optionButtons.length) {
        event.preventDefault();
        const current = optionButtons.indexOf(document.activeElement);
        optionButtons[current >= 0 ? current : Math.max(focusIndex, 0)].click();
      }
      return; // 交谈中不再把左右键加入移动按键集合。
    }
    if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "KeyE"].includes(code)) {
      event.preventDefault();
    }
    if (JUMP_ENABLED && ['\u4ea5','\u5b50','\u4e11','\u5bc5','\u536f'].includes(roomPlayerName) && movementAllowed()) {
      if (['KeyW','ArrowUp'].includes(code)) {
        event.preventDefault();
        if (!event.repeat && jumpElapsed >= JUMP_DURATION) {
          jumpMode = keys.has('left') !== keys.has('right') || tapTarget != null ? 'moving' : 'standing';
          jumpElapsed = 0;
        }
        return;
      }
      if (['KeyS','ArrowDown'].includes(code)) {
        event.preventDefault(); haiFacing = 'front'; facingVersion++; keys.clear(); tapTarget = null; tapInteract = null;
        runningFast = sprinting = false; return;
      }
      if (['KeyA','ArrowLeft'].includes(code)) { haiFacing = 'left'; facingVersion++; }
      if (['KeyD','ArrowRight'].includes(code)) { haiFacing = 'right'; facingVersion++; }
    }
    if (code === "KeyE" && !event.repeat) { interact(); return; }
    if (["ArrowLeft", "KeyA"].includes(code)) { keys.add('left'); tapTarget = null; tapInteract = null; }
    if (["ArrowRight", "KeyD"].includes(code)) { keys.add('right'); tapTarget = null; tapInteract = null; }
  }
  function onKeyUp(event) {
    if (["ArrowLeft", "KeyA"].includes(event.code)) keys.delete("left");
    if (["ArrowRight", "KeyD"].includes(event.code)) keys.delete("right");
    if (!keys.size) runningFast = sprinting = false;
  }
  function onBlur() { keys.clear(); resetMotion(); }
  function frame(time) {
    if (!running) return;
    const dt = lastFrame ? Math.min(0.05, (time - lastFrame) / 1000) : 0;
    lastFrame = time;
    const dir = Number(keys.has("right")) - Number(keys.has("left"));
    const allowed = movementAllowed();
    sprinting = Boolean(dir && runningFast && allowed);
    if (!allowed) { keys.clear(); resetMotion(); }
    if (dir && allowed) move(dir * movementSpeed(sprinting) * dt, false);
    let onArrival;
    if (!dir && tapTarget != null && allowed) {
      const distance = tapTarget - state.position.x;
      if (Math.abs(distance) <= Math.max(1, MOVE_SPEED * dt)) {
        state.position.x = tapTarget;
        tapTarget = null;
        onArrival = tapInteract;
        tapInteract = null;
      } else move(Math.sign(distance) * MOVE_SPEED * dt, false);
    }
    draw(dt);
    // Apply idle facing after the last walking displacement, before dialogue.
    if (onArrival) perform(onArrival);
    frameHandle = requestAnimationFrame(frame);
  }

  const touchControls = node('nav', undefined, stage);
  touchControls.className = 'room-touch-controls';
  touchControls.setAttribute('aria-label', '移动与交互');
  control('向左', touchControls, () => move(-45)).className = 'room-touch-move';
  control('向右', touchControls, () => move(45)).className = 'room-touch-move';
  control('与 NPC 交互', touchControls, () => interact()).className = 'room-touch-interact';

  dialogue.addEventListener("click", onDialogueClick);
  canvas.addEventListener("click", onCanvasClick);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener('resize', alignStoryDialogue);
  const recallInputEvents=['pointerdown','pointerup','click','dblclick','contextmenu','keydown','keyup'];
  for(const type of recallInputEvents)window.addEventListener(type,guardRecallInput,true);
  const dialogueAlignmentObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(alignStoryDialogue);
  dialogueAlignmentObserver?.observe(stage);
  dialogueAlignmentObserver?.observe(commands);
  renderTaskPanel(); refreshTaskbar();
  frameHandle = requestAnimationFrame(frame);
  // A chapter-directory visit is read-only: no quest progress or scores change.
  if (returnContext?.catalogEntryId) {
    queueMicrotask(() => {
      if (!running) return;
      if (chapter.dialogues?.some(item => item.id === returnContext.catalogEntryId)) {
        openDialogue(false, {kind:'catalog-review', questId:returnContext.questId, entryId:returnContext.catalogEntryId});
      }
    });
  }
  function dispose() {
    running = false;
    dialogueStage.dispose();
    closeCompletion?.();
    dialogueHint.dispose();
    stage.inert = false;
    topbar.inert = false;
    closeDialogue();
    cancelDialogueTimers();
    cancelAnimationFrame(frameHandle);
    clearTimeout(saveTimer);
    clearTimeout(walletTimer);
    for (const timer of toastTimers) clearTimeout(timer);
    toastTimers.clear();
    keys.clear();
    itemInspector.dispose();
    scene.dispose();
    dialogue.removeEventListener("click", onDialogueClick);
    canvas.removeEventListener("click", onCanvasClick);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener('resize', alignStoryDialogue);
    for(const type of recallInputEvents)window.removeEventListener(type,guardRecallInput,true);
    dialogueAlignmentObserver?.disconnect();
  }
  // Keep this callback on the existing disposer instead of changing
  // createRoom's public return type or introducing a new UI dependency.
  dispose.refreshTaskView = () => {
    if (running) { renderTaskPanel(); refreshTaskbar(); }
  };
  // 地图任务书与房间内跨地点重温的落点：进入房间后由 app.js 调用，
  // 把玩家刚才点的「重温对白 / 重温本场」接着打开，
  // 行为与直接在本房间里点这两个入口相同。
  dispose.openSidebarQuest = navigateSidebar;
  dispose.openQuestReview = (questId, mode) => {
    if (!running) return;
    if (mode === 'dialogue') {
      const targets = chapter.questTargets?.[questId];
      const entryId = targets?.scene?.reviewEntryId || targets?.review?.id;
      if (entryId) openDialogue(false, {kind:'scene-review', questId, entryId});
      return;
    }
    openSpotReviewInTaskBook(questId);
    refreshTaskbar();
  };
  return dispose;
}
