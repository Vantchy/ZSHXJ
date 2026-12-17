/* ZSHXJ QUEST NAVIGATION V2 */
/* 学生游戏入口：身份认证、章节导航、进度保存与个人成绩。 */
import { cloudDescend, primeSceneArt, revealWorldMap } from "./transition.js?v=world-reveal-1";
import {renderGlossaryText, closeGlossaryPopover} from './glossary-annotator.js';
import { showCircuitResult } from "./circuit-result-overlay.js";
import { syncVisibleWallets, showCoinDeltaFloat, playCoinFeedbackSound } from "./wallet-feedback.js";
import { mountStoryFeel } from "./story-feel.js";
import { getMapStyle, syncMapStylePage } from "./map-style.js?v=cloud-fx-5";
import {
  api, hasToken, setToken, clearToken, getAuthSnapshot, isAuthSnapshotCurrent,
  downloadCsv, asBase64,
} from "./api.js";
import { createRoom } from "./room.js?v=gold-ui-20261203-c";
import { createPannableMap } from "./map-viewport.js?v=cinnabar-caption-clearance";
import { mountActiveStoryLocators } from "./story-location-marker.js?v=cinnabar";
import { mapStagePreview } from "./map-stage-preview.js";
import { getChapterOneRegion } from "./chapter-one-region-maps.js";
import { resolveMengjinStageLocation, resolveMengjinDefaultLocation } from "./mengjin-stage-route.js";
import {enterRoomLocation, captureRoomLocationPosition} from "./room-location-position.js";
import { WORLD_MAP_SITES, WORLD_MAP_INITIAL_FOCUS,
  WORLD_MAP_IMAGE_SIZE, WORLD_MAP_DRAG_BOUNDS,
  worldMapTransformOrigin } from "./world-map-sites.js";
import { mountNavigationPath } from "./navigation-path.js?v=chapter-ui-5";
import { normalizeQuestCollection, changeQuestStatus,
         questPrerequisitesSatisfied } from "./task-model.js";
import {sceneConfig,sceneHint,sceneReviewTarget,activeSceneStep} from './quest-scene.js';
import {visibleTaskEntries, selectVisibleTaskKey} from './story-task-presentation.js';
import {questBookPlainTitle,questBookDisplayTitle,questBookDescription,questBookCurrentKey,renderQuestBookGroups} from './quest-book-display.js?v=chapter-ui-7';
import {syncFlowOfficialPass} from './quest-flow.js';
import {currentMain, isOptional} from './zshxj-mainline-hud.js?v=1';
import {replayGuide, sidebarGuideModel, renderSidebarGuide, sidebarSideGuides} from './sidebar-guide.js';
import {resolveQuestDestination} from './quest-navigation.js';
import {reviewScenesAtSpot} from './story-spot-review.js';
import {makeQuestReturnContext, readQuestReturnContext,
        resolveReturnLocation} from './quest-return-context.js';
import { createProgressSaveQueue, SessionChangedError } from "./progress-save-queue.js";
import { mergeRevisionedProgress, StaleOperationError } from "./progress-read-guard.js";
import { renderAdmin, renderTeacher } from "./management.js";
import { alertDialog, confirmDialog } from "./dialog.js";
const root = document.getElementById("app");
const storyFeel = mountStoryFeel(root);
// Shared UI requests keep the existing app router and callbacks.
window.addEventListener("zshxj:ui-home-request", () => showHome());
window.addEventListener("zshxj:ui-settings-request", () => {
  if (root.classList.contains('page--auth') || root.classList.contains('page--home')) {
    showSettings();
  } else {
    openQuickSettingsModal();
  }
});
// 关卡页顶栏的成绩、排行榜与设置：保留当前进度与画布。
window.addEventListener("zshxj:circuit:settings-request", (event) => {
  event.preventDefault();
  openQuickSettingsModal();
});
window.addEventListener("zshxj:circuit:scores-request", (event) => {
  if (!currentLevelRoute) return;
  event.preventDefault();
  const { chapterId, levelId, routeOptions } = currentLevelRoute;
  pendingScoresReturnTo = () => showLevel(chapterId, levelId, routeOptions);
  showMyScores();
});
window.addEventListener("zshxj:circuit:leaderboard-request", (event) => {
  if (!currentLevelRoute) return;
  event.preventDefault();
  const { chapterId, levelId, routeOptions } = currentLevelRoute;
  showLeaderboard(() => showLevel(chapterId, levelId, routeOptions));
});

function mountSettingsControls(container) {
  for (const [label, read, update] of [
    ["玉锋光标", storyFeel.cursorEnabled, storyFeel.setCursor],
    ["环境声与互动音效", storyFeel.soundEnabled, storyFeel.setSound],
  ]) {
    const option = button(label, container, () => {
      update(!read());
      option.setAttribute("aria-pressed", String(read()));
    });
    option.setAttribute("aria-pressed", String(read()));
  }
  const volumeRow = el("label", undefined, container);
  volumeRow.className = "story-feel-volume";
  el("span", "背景音乐音量", volumeRow);
  const volumeRange = el("input", undefined, volumeRow);
  volumeRange.type = "range";
  volumeRange.min = "0";
  volumeRange.max = "100";
  volumeRange.step = "5";
  volumeRange.className = "story-feel-volume-range";
  volumeRange.value = String(Math.round((storyFeel.musicVolume?.() ?? 0.3) * 100));
  const volumeOut = el("span", `${volumeRange.value}%`, volumeRow);
  volumeOut.className = "story-feel-volume-out";
  volumeRange.addEventListener?.("input", () => {
    volumeOut.textContent = `${volumeRange.value}%`;
    storyFeel.setMusicVolume?.(Number(volumeRange.value) / 100);
  });
}

function openQuickSettingsModal() {
  const existing = document.querySelector("dialog.quick-settings-modal");
  if (existing) return;
  const dialog = document.createElement("dialog");
  dialog.className = "quick-settings-modal";
  dialog.setAttribute("aria-label", "快捷设置");
  const card = el("div", undefined, dialog);
  card.className = "quick-settings-card";
  const head = el("header", undefined, card);
  head.className = "quick-settings-header";
  el("h2", "设置", head);
  const close = () => {
    if (dialog.open) dialog.close();
    dialog.remove();
  };
  const closeBtn = button("关闭", head, close);
  closeBtn.className = "quick-settings-close";
  const panel = el("section", undefined, card);
  panel.className = "story-feel-settings";
  mountSettingsControls(panel);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  closeBtn.focus();
}

let me = null;
let currentLevelRoute = null;
let chapters = [];
let characters = {};
let roomDispose = null;
let mapDispose = null;
let activePlugin = null;
const saved = new Map();
let gameProfile = { balance: 0, inventory: {} };
function applyGameProfile(nextProfile, { showDelta = false } = {}) {
  if (!nextProfile || typeof nextProfile !== "object") return;
  const previousBalance = Number(gameProfile?.balance || 0);
  gameProfile = { ...gameProfile, ...nextProfile };
  const nextBalance = Number(gameProfile.balance || 0);
  syncVisibleWallets(nextBalance);
  const delta = nextBalance - previousBalance;
  if (showDelta && delta !== 0) {
    showCoinDeltaFloat(delta);
    if (delta > 0) playCoinFeedbackSound(storyFeel, "gain");
  }
}
// Every page replacement invalidates asynchronous work started by older pages.
let viewGeneration = 0;
// A pending route request must not invalidate the page currently on screen.
let navigationGeneration = 0;
function beginNavigation() {
  return {request:++navigationGeneration, view:viewGeneration};
}
function stillNavigating(navigation, session) {
  return navigation.request === navigationGeneration &&
    navigation.view === viewGeneration && isAuthSnapshotCurrent(session);
}
// Overlapping progress reads must not let the oldest response win.
let gameLoadGeneration = 0;
let savedWriteGeneration = 0;
const stillOnView = (generation, session) =>
  viewGeneration === generation && isAuthSnapshotCurrent(session);

function cleanupPlugin() {
  const active = activePlugin;
  if (!active) return;
  activePlugin = null;
  active.controller.abort();
  if (active.dispose) {
    try { active.dispose(); } catch (error) {
      console.error("章节清理失败：", error);
    }
  }
}
const progressQueue = createProgressSaveQueue({
  getSession:getAuthSnapshot,
  isCurrentSession:isAuthSnapshotCurrent,
  getProgress:chapterId => saved.get(chapterId),
  setProgress:(chapterId, progress) => {
    saved.set(chapterId, progress);
    savedWriteGeneration += 1;
  },
  sendProgress:(chapterId, payload, authToken) =>
    api("PUT", `/api/progress/${encodeURIComponent(chapterId)}`, payload, {authToken}),
  copy,
});
function el(tag, text, parent) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (parent) parent.append(item);
  return item;
}
function button(label, parent, onClick) {
  const item = el("button", label, parent);
  item.type = "button";
  if (/^(删除|停用|归档|移出)/.test(label)) item.className = "button--danger";
  item.addEventListener("click", async () => {
    item.disabled = true;
    try { await onClick(); } catch (error) { await showError(error); }
    finally { item.disabled = false; }
  });
  return item;
}
function textField(parent, title, type = "text", required = true) {
  const label = el("label", title + "：", parent);
  const field = el("input", undefined, label);
  field.type = type;
  field.required = required;
  if (type === "password") {
    field.minLength = 8;
    field.maxLength = 128;
  }
  return field;
}
function page(title, skin = "general") {
  if (typeof closeGlossaryPopover === 'function') closeGlossaryPopover();
  viewGeneration += 1;
  navigationGeneration += 1; // invalidate pending routes when page truly changes
  cleanupPlugin();
  if (roomDispose) { roomDispose(); roomDispose = null; }
  if (mapDispose) { mapDispose(); mapDispose = null; }
  root.replaceChildren();
  // Only add presentation classes; preserve DOM order and existing behavior.
  root.className = `page page--${skin}`;
  syncMapStylePage(root, skin.startsWith('map '));
  if (skin === "scores" || skin === "leaderboard" || skin === "shop") return root;
  const heading = el("h2", title, root);
  heading.className = "page-title";
  if (!["landing", "auth", "home", "placeholder", "settings"].includes(skin)) {
    const brand = el("button", "铸算 · 华夏纪", heading);
    brand.type = "button";
    brand.className = "brand-link";
    brand.title = "返回主界面";
    brand.addEventListener("click", () => {
      // Formal circuit editor can veto accidental navigation with unsaved work.
      if (activePlugin?.canLeave && !activePlugin.canLeave()) return;
      showHome();
    });
    if (heading.firstChild) heading.insertBefore(brand, heading.firstChild);
  }
  return root;
}
function copy(item) { return JSON.parse(JSON.stringify(item)); }
async function showError(error) {
  // A queued operation invalidated by logout belongs to an obsolete screen.
  if (error?.code === "SESSION_CHANGED" || error?.code === "STALE_OPERATION") return;
  if (error.code === "REVISION_CONFLICT") {
    await alertDialog("存档版本冲突：另一页面更新了存档。请刷新页面后重试。");
  } else if (error.code === "PASSWORD_SETUP_REQUIRED") {
    clearToken();
    me = null;
    showAuth();
  } else {
    await alertDialog(error.message || "操作失败");
  }
}
function requireChapter(id) {
  const found = chapters.find((item) => item.id === id);
  if (!found) throw new Error("章节不存在");
  return found;
}
async function loadGame() {
  const session = getAuthSnapshot();
  const role = me?.role;
  const readGeneration = ++gameLoadGeneration;
  const writtenBeforeRead = savedWriteGeneration;
  // Teachers need chapter titles for instructional filters, not personal progress.
  if (role === "admin") {
    chapters = [];
    saved.clear();
    return;
  }
  const boundGet = path => api("GET", path, undefined, {authToken:session.token});
  let chapterReply, progressReply, profileReply, characterReply, storyReply;
  try {
    [chapterReply, progressReply, profileReply, characterReply, storyReply] = await Promise.all([
      boundGet("/api/chapters"),
      role === "student" ? boundGet("/api/progress") : Promise.resolve({ progress: [] }),
      role === "student" ? boundGet("/api/game/profile").catch(() => ({ balance: 0, inventory: {} })) : Promise.resolve({ balance: 0, inventory: {} }),
      boundGet("/story/characters.json"),
      boundGet("/story/ch1.json"),
    ]);
  } catch (error) {
    if (!isAuthSnapshotCurrent(session)) throw new SessionChangedError();
    if (readGeneration !== gameLoadGeneration) throw new StaleOperationError();
    throw error;
  }
  // A previous account's delayed GET results must never clear/replace the
  // currently logged-in account's chapter, wallet or progress data.
  if (!isAuthSnapshotCurrent(session)) throw new SessionChangedError();
  // A GET may finish while an earlier PUT is still queued or in flight.
  // Let already queued writes finish before reconciling the response.
  await progressQueue.whenIdle(null, session);
  if (!isAuthSnapshotCurrent(session)) throw new SessionChangedError();
  // A slower previous load must not publish after a more recent load.
  if (readGeneration !== gameLoadGeneration) throw new StaleOperationError();
  // Static chapter content joins the original room route; no server reload or
  // alternate preview is required. Authored server dialogues take precedence.
  const locations = new Map(storyReply.locations.map(item => [item.id, item]));
  chapters = chapterReply.chapters.map(chapter => {
    if (chapter.id !== storyReply.chapterId) return chapter;
    const configured = {...chapter, questTargets: chapter.questTargets ?? storyReply.questTargets ?? {}};
    if (chapter.dialogues?.length) return configured;
    return {...configured, dialogues: storyReply.dialogues,
      locations: (chapter.locations || []).map(location => ({...location, ...locations.get(location.id)}))};
  });
  characters = Object.fromEntries([
    ...storyReply.characters, ...(characterReply.characters || []),
  ].map(item => [item.id, item]));
  // A score or quest save made while the GET was pending may also update
  // profile/rewards. Do not overwrite newer profile data with an older GET.
  if (savedWriteGeneration === writtenBeforeRead) {
    if (typeof applyGameProfile === "function") applyGameProfile(profileReply);
    else gameProfile = profileReply;
  }
  mergeRevisionedProgress(saved, progressReply.progress);
}
function defaultState(chapterId) {
  return {
    schemaVersion: 2,
    roomId: `${chapterId}-room`,
    position: { x: 180 },
    inventory: [],
    dialogues: [],
    tasks: normalizeQuestCollection(null, chapters.find(item => item.id === chapterId)?.quests),
    flags: {},
    circuits: {},
    code: "",
  };
}
function saveChapter(chapterId, state, checkpoint, ownerSession = getAuthSnapshot()) {
  // A room/editor passes the session captured when it was created. A delayed
  // callback from A cannot turn into a new B write just by starting late.
  return progressQueue.save(chapterId, state, checkpoint, ownerSession);
}
/** 进入屏只负责视觉和导航；不参与账号认证。 */
function showLanding() {
  page("铸算 · 华夏纪", "landing");
  primeSceneArt("/assets/scenes/landing-tall.webp");
  const enter = button("点击进入游戏", root, () => {
    if (me) showHome();
    else showAuth("login");
  });
  enter.className = "landing-enter";
}
function showAuth(mode = "login") {
  page(mode === "login" ? "登录" : "注册", "auth");
  root.setAttribute("data-auth-mode", mode);
  const form = el("form", undefined, root);
  const account = textField(form, "账号");
  account.minLength = 3;
  account.maxLength = 32;
  account.autocomplete = "username";
  const password = textField(form, "密码", "password");
  password.autocomplete = mode === "register" ? "new-password" : "current-password";
  if (mode === "login") password.required = false;
  const name = mode === "register" ? textField(form, "姓名/显示名") : null;
  if (name) name.maxLength = 40;
  const submit = el("button", mode === "register" ? "注册" : "登录", form);
  submit.type = "submit";
  const message = el("p", "", root);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const authView = viewGeneration;
    submit.disabled = true;
    try {
      const path = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body = { username: account.value, password: password.value };
      if (name) body.displayName = name.value;
      const reply = await api("POST", path, body);
      if (viewGeneration !== authView) return;
      if (reply.setupRequired) {
        showSetupPassword(reply.setupToken, reply.username);
        return;
      }
      setToken(reply.token);
      progressQueue.invalidatePending();
      me = reply.user;
      const loginSession = getAuthSnapshot();
      await loadGame();
      if (!stillOnView(authView, loginSession)) return;
      showHome();
    } catch (error) {
      if (viewGeneration === authView &&
          !['SESSION_CHANGED', 'STALE_OPERATION'].includes(error?.code)) {
        message.textContent = error.message;
      }
    } finally {
      submit.disabled = false;
    }
  });
  const actions = el("nav", undefined, root);
  actions.className = "auth-secondary-actions";
  actions.setAttribute("aria-label", "账号操作");
  button(mode === "login" ? "注册" : "返回登录", actions, () => {
    showAuth(mode === "login" ? "register" : "login");
  });
  if (mode === "login") button("返回", actions, showLanding);
  if (mode === "register") {
    el("p", "此处为自主练习账号注册。班级学生账号由教师批量导入。", root);
  } else {
    el("p", "班级学生首次登录或教师重置后：只填写10位学号，密码留空，登录后设置新密码。", root);
  }
}
function showSetupPassword(setupToken, username) {
  page("学生设置登录密码", "auth");
  root.setAttribute("data-auth-mode", "setup");
  el("p", `学号：${username}。不需要输入旧密码。`, root);
  const form = el("form", undefined, root);
  const newPassword = textField(form, "新密码", "password");
  newPassword.autocomplete = "new-password";
  const repeat = textField(form, "确认新密码", "password");
  repeat.autocomplete = "new-password";
  const submit = el("button", "设置并进入游戏", form);
  submit.type = "submit";
  const message = el("p", "", root);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const authView = viewGeneration;
    if (newPassword.value !== repeat.value) {
      message.textContent = "两次输入的密码不一致";
      return;
    }
    submit.disabled = true;
    try {
      const reply = await api("POST", "/api/auth/setup-password", {
        setupToken, newPassword: newPassword.value,
      });
      if (viewGeneration !== authView) return;
      setToken(reply.token);
      progressQueue.invalidatePending();
      me = reply.user;
      const loginSession = getAuthSnapshot();
      await loadGame();
      if (!stillOnView(authView, loginSession)) return;
      showHome();
    } catch (error) {
      if (viewGeneration === authView &&
          !['SESSION_CHANGED', 'STALE_OPERATION'].includes(error?.code)) {
        message.textContent = error.message;
      }
    } finally {
      submit.disabled = false;
    }
  });
  button("返回登录", root, () => showAuth());
}
async function logout() {
  const oldSession = getAuthSnapshot();
  // Invalidate queued operations *before* any network wait. A slow logout
  // must not let A's pending save use a B login session.
  clearToken();
  progressQueue.invalidatePending();
  currentLevelRoute = null;
  pendingScoresReturnTo = null;
  me = null;
  chapters = [];
  characters = {};
  gameProfile = {balance:0, inventory:{}};
  saved.clear();
  showLanding();
  // Sign out the original token only: never accidentally log out a newer B.
  try {
    if (oldSession.token) {
      await api("POST", "/api/auth/logout", {}, {authToken:oldSession.token});
    }
  } catch (_) { /* 已在本机立即注销；旧令牌的网络错误不影响新账号 */ }
}

function managementContext() {
  return {
    api, root, page,
    home: showHome,
    logout, downloadCsv, asBase64,
    chapters,
  };
}
async function showWorkshop(returnTo = showHome, initialVolumeId = null,
  recentPassId = null, returnLevelId = null) {
  const session = getAuthSnapshot();
  const navigation = beginNavigation();
  if (!session.token || me?.role !== 'student') return;
  const catalog = await api('GET', '/api/circuit/workshop', undefined,
    {authToken:session.token});
  if (!stillNavigating(navigation, session)) return;
  const {mountWorkshop} = await import('./circuit-workshop.js?v=binary-game-20261215');
  if (!stillNavigating(navigation, session)) return;
  page('机关工坊', 'workshop-page');
  const workshopView = viewGeneration;
  mountWorkshop({
    host:root, catalog, initialVolumeId, initialLevelId:returnLevelId,
    recentlyPassedLevelId: recentPassId && catalog.volumes?.some(volume =>
      volume.levels?.some(level => level.id === recentPassId && level.completed))
      ? recentPassId : null,
    wallet:gameProfile.balance || 0, onHome:showHome,
    soundEnabled:storyFeel.soundEnabled,
    onReturn: () => {
      if (stillOnView(workshopView, session)) return returnTo();
    },
    onOpen: async (level, volumeId) => {
      // Delayed callbacks from account A cannot open account B's editor.
      if (!stillOnView(workshopView, session) || level.unlocked !== true) return;
      await progressQueue.whenIdle(level.chapterId, session);
      if (!stillOnView(workshopView, session)) return;
      // A new account may enter the workshop before accepting any NPC quest.
      if (!saved.has(level.chapterId)) {
        await saveChapter(level.chapterId, defaultState(level.chapterId),
          'workshop_first_entry', session);
      }
      if (!stillOnView(workshopView, session)) return;
      return showLevel(level.chapterId, level.id, {
        workshopReturn:returnTo, workshopVolumeId:volumeId,
        workshopAlreadyCompleted:level.completed === true,
      });
    },
  });
}

function showHome() {
  if (me?.role === "admin") return renderAdmin(managementContext(), "overview");
  page("主界面", "home");
  primeSceneArt("/assets/scenes/map-style-c054/world-native-river-clean.webp");
  const role = { student: "学生", teacher: "教师", admin: "管理员" }[me.role] || me.role;
  el("p", `${me.displayName}（${role}）`, root);
  if (me.role === "student") {
    const progressCount = Object.values(gameProfile.inventory || {}).flat().length;
    const completedLevels = gameProfile.rewards?.filter(r => r.key.startsWith("level:") && r.chapterId === "ch1").length || 0;
    const summary = el("div", undefined, root); summary.className = "home-game-summary";
    const releasedLevels = chapters.find(ch => ch.id === "ch1")?.levels?.length ?? 0;
    el("span", `第一章 · 正式关卡已完成 ${completedLevels}/${releasedLevels}`, summary);
    const homeWallet = el("strong", `铜钱 ${gameProfile.balance || 0}`, summary);
    homeWallet.setAttribute("data-wallet-balance", "prefixed");
    el("small", `已收集器物 ${progressCount}`, summary);
    button("开始", root, () => revealWorldMap(() => {
        showMap();
        return root.querySelector('.map-viewport');
      }));
    button("工坊", root, () => showWorkshop()).className = "home-workshop-entry";
    button("成绩", root, showMyScores);
    button("成就", root, () => showPlaceholder("成就"));
  }
  button("排行榜", root, () => showLeaderboard());
  button("设置", root, showSettings);
  if (me.role === "teacher") button("教学管理", root, () => renderTeacher(managementContext(), "students"));
  button("退出登录", root, logout);
}
/**
 * 成绩与排行共用独立顶栏：标题仅一处，左上只有一个窄底板返回按钮，
 * 整张按钮图为专用返回键素材（窄底板加箭头）。点击回到打开本页之前的位置（来源回调）。
 */
/**
 * 成绩与排行共用顶栏：与房间、地图相同的标准顶栏——左侧品牌，
 * 功能入口（成就、成绩、排行榜、行囊、商店）在铜钱左侧、竖线分隔，
 * 右端为返回（回到来源页）与设置。顶栏下方是居中标题。
 */
async function openGameShop(returnTo = showHome) {
  const session = getAuthSnapshot();
  const view = viewGeneration;
  const {showShop} = await import("./shop.js");
  if (!stillOnView(view, session)) return;
  const host = el("section", undefined, page("商店", "shop"));
  return showShop(host, returnTo, profile => {
    applyGameProfile(profile);
  }, { sound: storyFeel });
}

async function openGameBag(returnTo = showHome) {
  const session = getAuthSnapshot();
  const view = viewGeneration;
  const {showBag} = await import("./bag.js");
  if (!stillOnView(view, session)) return;
  const host = el("section", undefined, page("行囊", "placeholder"));
  return showBag(host, returnTo, chapters, profile => {
    applyGameProfile(profile);
  }, { onOpenShop: () => openGameShop(() => openGameBag(returnTo)) });
}

function renderResultsHeader(label, returnTo = showHome) {
  const topbar = el("header", undefined, root);
  topbar.className = "results-standard-topbar";
  const brand = button("铸算·华夏纪", topbar, showHome);
  brand.className = "results-brand room-brand";
  const entries = el("nav", undefined, topbar);
  entries.className = "topbar-entries";
  entries.setAttribute("aria-label", "功能入口");
  const currentName = label === "排行" ? "排行榜" : label;
  const reopenSelf = label === "成绩"
    ? () => { pendingScoresReturnTo = returnTo; showMyScores(); }
    : () => showLeaderboard(returnTo);
  const entryDefs = [
    ["成就", () => showPlaceholder("成就", reopenSelf)],
    ["排行榜", () => showLeaderboard(returnTo)],
    ["行囊", () => openGameBag(reopenSelf)],
    ["商店", () => openGameShop(reopenSelf)],
  ];
  for (const [name, go] of entryDefs) {
    if (name === currentName) {
      const current = el("span", name, entries);
      current.className = "topbar-entry topbar-entry--current";
      current.setAttribute("aria-current", "page");
    } else {
      button(name, entries, go).className = "topbar-entry";
    }
  }
  const wallet = el("strong", undefined, topbar);
  wallet.className = "results-wallet";
  const coin = el("img", undefined, wallet);
  coin.className = "results-wallet-coin";
  coin.src = "/assets/room/bronze-coin.webp";
  coin.alt = "";
  coin.setAttribute("aria-hidden", "true");
  el("span", "铜钱", wallet).className = "room-wallet-sr";
  const resultsWalletValue = el("span", String(gameProfile.balance || 0), wallet);
  resultsWalletValue.setAttribute("data-wallet-balance", "plain");
  button("返回", topbar, returnTo).className = "results-top-action";
  const header = el("header", undefined, root);
  header.className = "results-header";
  const nav = el("nav", undefined, header);
  nav.className = "results-header-actions";
  nav.setAttribute("aria-label", "页面导航");
  const backButton = button("", nav, returnTo);
  backButton.className = "results-header-button results-header-back";
  backButton.setAttribute("aria-label", "返回");
  el("h1", label, header).className = "results-page-title";
}

function showLeaderboard(returnTo = showHome) {
  // Preserve the existing dragon background, phoenix frame and shared header.
  page("", "leaderboard");
  const generation=viewGeneration;
  renderResultsHeader("排行", returnTo);

  const board=el("section",undefined,root);
  board.className="leaderboard-board";
  board.setAttribute("aria-label","排行榜");

  const content=el("div",undefined,board);
  content.className="leaderboard-content";

  const controls=el("div",undefined,content);
  controls.className="leaderboard-controls";
  const tabs=el("div",undefined,controls);
  tabs.className="leaderboard-tabs";
  tabs.setAttribute("role","tablist");
  tabs.setAttribute("aria-label","排行榜类型");

  const overallTab=el("button","全部排行",tabs);
  const levelTab=el("button","单关排行",tabs);
  for(const tab of [overallTab,levelTab]){
    tab.type="button";
    tab.className="leaderboard-tab";
    tab.setAttribute("role","tab");
    tab.setAttribute("aria-controls","leaderboard-records");
  }

  // A quiet text trigger replaces the native select. The selected level stays
  // visible beside the label, while the actual catalogue lives in a modal.
  const levelFilter=el("div",undefined,controls);
  levelFilter.className="leaderboard-level-filter";
  const levelPicker=el("button",undefined,levelFilter);
  levelPicker.type="button";
  levelPicker.className="leaderboard-level-trigger";
  levelPicker.setAttribute("aria-haspopup","dialog");
  levelPicker.setAttribute("aria-expanded","false");
  el("span","选择关卡",levelPicker).className="leaderboard-level-trigger-label";
  const selectedLevelLabel=el("span","",levelPicker);
  selectedLevelLabel.className="leaderboard-level-current";
  const pickerChevron=el("span","⌄",levelPicker);
  pickerChevron.className="leaderboard-level-chevron";
  pickerChevron.setAttribute("aria-hidden","true");

  const scroll=el("div",undefined,content);
  scroll.className="leaderboard-scroll";
  scroll.id="leaderboard-records";
  scroll.tabIndex=0;
  scroll.setAttribute("role","region");
  scroll.setAttribute("aria-label","排行榜记录，可滚动查看");
  const table=el("table",undefined,scroll);
  table.className="leaderboard-table";
  const thead=el("thead",undefined,table);
  const tbody=el("tbody",undefined,table);
  const empty=el("div",undefined,scroll);
  empty.className="leaderboard-empty";
  empty.setAttribute("role","status");
  const emptyTitle=el("h2","",empty);
  emptyTitle.className="leaderboard-empty-title";
  const emptyCopy=el("p","",empty);
  emptyCopy.className="leaderboard-empty-copy";

  let scope="overall";
  let selectedLevelId="";
  let availableLevels=[];
  let requestId=0;
  const stillHere=()=>viewGeneration===generation
    && root.classList.contains("page--leaderboard");

  const levelTitle=(levelId)=>
    availableLevels.find(item=>item.id===levelId)?.title || levelId || "";

  const updatePickerLabel=()=>{
    const title=levelTitle(selectedLevelId);
    selectedLevelLabel.textContent=title?`· ${title}`:"";
    levelPicker.disabled=!availableLevels.length;
    levelPicker.setAttribute("aria-label",
      title?`选择关卡，当前为${title}`:"选择关卡");
  };

  const setTabs=()=>{
    levelFilter.hidden=scope!=="level";
    for(const [tab,tabScope] of [[overallTab,"overall"],[levelTab,"level"]]){
      const active=scope===tabScope;
      tab.classList.toggle("is-active",active);
      tab.setAttribute("aria-selected",String(active));
      tab.tabIndex=active?0:-1;
    }
  };

  const fillLevels=(levels)=>{
    if(!Array.isArray(levels))return;
    availableLevels=levels.filter(item=>item && typeof item.id==="string");
    if(!availableLevels.some(item=>item.id===selectedLevelId)){
      selectedLevelId=availableLevels[0]?.id||"";
    }
    updatePickerLabel();
  };

  const openLevelPicker=()=>{
    if(!availableLevels.length || !stillHere())return;
    const priorFocus=document.activeElement;
    const dialog=el("dialog",undefined,document.body);
    dialog.className="zshxj-level-intro zshxj-level-intro--leaderboard";
    dialog.setAttribute("aria-labelledby","leaderboard-level-picker-heading");
    dialog.setAttribute("aria-describedby","leaderboard-level-picker-list");

    const paper=el("section",undefined,dialog);
    paper.className="zshxj-level-intro__paper zshxj-level-intro__paper--leaderboard";
    const close=el("button","×",paper);
    close.type="button";
    close.className="zshxj-level-intro__close";
    close.setAttribute("aria-label","关闭关卡选择");
    close.title="关闭";
    const eyebrow=el("p","单关排行",paper);
    eyebrow.className="zshxj-level-intro__eyebrow";
    const heading=el("h2","选择关卡",paper);
    heading.id="leaderboard-level-picker-heading";
    heading.className="zshxj-level-intro__heading";
    const divider=el("div",undefined,paper);
    divider.className="zshxj-level-intro__rule";
    divider.setAttribute("aria-hidden","true");

    const list=el("div",undefined,paper);
    list.className="leaderboard-chapter-list";
    list.id="leaderboard-level-picker-list";
    list.tabIndex=0;
    list.setAttribute("role","region");
    list.setAttribute("aria-label","按章节选择关卡，可使用鼠标滚轮滚动");

    const chineseNumbers=["一","二","三","四","五","六","七","八","九","十"];
    const groups=new Map();
    for(const item of availableLevels){
      const key=item.volumeId||item.volumeTitle||"other";
      if(!groups.has(key))groups.set(key,{title:item.volumeTitle||"其他关卡",levels:[]});
      groups.get(key).levels.push(item);
    }

    const chapterHeading=(rawTitle,index)=>{
      const raw=String(rawTitle||"").trim();
      const converted=raw.replace(/^第([一二三四五六七八九十]+)卷/,"第$1章");
      if(converted!==raw)return converted.replace("·"," · ");
      if(/^第[一二三四五六七八九十]+章/.test(raw))return raw.replace("·"," · ");
      return `第${chineseNumbers[index]||index+1}章${raw?` · ${raw}`:""}`;
    };

    let groupIndex=0;
    for(const group of groups.values()){
      const section=el("details",undefined,list);
      section.className="leaderboard-chapter";
      const summary=el("summary",undefined,section);
      summary.className="leaderboard-chapter-heading";
      el("span",chapterHeading(group.title,groupIndex),summary)
        .className="leaderboard-chapter-title";
      const arrow=el("span","",summary);
      arrow.className="leaderboard-chapter-chevron";
      arrow.setAttribute("aria-hidden","true");

      const levelList=el("div",undefined,section);
      levelList.className="leaderboard-chapter-levels";
      for(const item of group.levels){
        const option=el("button",undefined,levelList);
        option.type="button";
        option.className="leaderboard-level-option";
        const isSelected=item.id===selectedLevelId;
        option.classList.toggle("is-selected",isSelected);
        option.setAttribute("aria-pressed",String(isSelected));
        el("span",item.title||item.id,option).className="leaderboard-level-option-name";
        // Keep the active choice recognizable through text color alone.
        // Do not add a second label, badge or rectangular selection frame.
        if(item.isSide){
          el("span","支线",option).className="leaderboard-level-side";
        }
        option.addEventListener("click",()=>{
          selectedLevelId=item.id;
          updatePickerLabel();
          dialog.close();
          void refresh();
        });
      }
      groupIndex+=1;
    }

    const closeDialog=()=>dialog.close();
    close.addEventListener("click",closeDialog);
    dialog.addEventListener("click",event=>{
      if(event.target===dialog)closeDialog();
    });
    let observer;
    dialog.addEventListener("close",()=>{
      observer?.disconnect();
      levelPicker.setAttribute("aria-expanded","false");
      dialog.remove();
      if(priorFocus?.isConnected && typeof priorFocus.focus==="function"){
        priorFocus.focus();
      }
    },{once:true});

    document.body.append(dialog);
    dialog.showModal();
    levelPicker.setAttribute("aria-expanded","true");
    close.focus();
    if(typeof MutationObserver==="function"){
      observer=new MutationObserver(()=>{
        if(!root.classList.contains("page--leaderboard") && dialog.open){
          dialog.close();
        }
      });
      observer.observe(root,{attributes:true,attributeFilter:["class"],childList:true});
    }
  };

  const durationText=(value)=>{
    if(typeof value!=="number"||!Number.isFinite(value)||value<0)
      return "未记录";
    const hundredths=Math.round(value*100);
    const h=Math.floor(hundredths/360000);
    const m=Math.floor(hundredths%360000/6000);
    const s=Math.floor(hundredths%6000/100);
    const frac=String(hundredths%100).padStart(2,"0");
    if(h)return `${h}时${m}分${String(s).padStart(2,"0")}.${frac}秒`;
    if(m)return `${m}分${String(s).padStart(2,"0")}.${frac}秒`;
    return `${s}.${frac}秒`;
  };

  const showMessage=(title,detail)=>{
    table.hidden=true;
    empty.hidden=false;
    emptyTitle.textContent=title;
    emptyCopy.textContent=detail;
  };

  const showRows=(reply)=>{
    table.hidden=false;
    empty.hidden=true;
    thead.replaceChildren();
    tbody.replaceChildren();
    const isLevel=reply.scope==="level";
    table.className="leaderboard-table "
      +(isLevel?"leaderboard-table--level":"leaderboard-table--overall");
    const row=el("tr",undefined,thead);
    for(const title of (isLevel
      ?["名次","玩家","元件数量","完成用时"]
      :["名次","玩家","已完成关卡"])){ 
      const th=el("th",title,row);
      th.scope="col";
    }

    for(const record of reply.rows){
      const tr=el("tr",undefined,tbody);
      if(record.isMe)tr.classList.add("leaderboard-row--me");
      const rank=el("td",String(record.rank),tr);
      rank.className="leaderboard-rank";
      const student=el("td",record.displayName||"未命名玩家",tr);
      student.className="leaderboard-player";
      if(record.isMe){
        const mark=el("small"," · 我",student);
        mark.className="leaderboard-me-label";
      }
      const metric=el("td",isLevel
        ?`${record.componentCount} 个`
        :`${record.completedCount} / ${reply.totalLevels}`,tr);
      metric.className="leaderboard-metric";
      if(isLevel){
        const duration=el("td",durationText(record.durationSeconds),tr);
        duration.className="leaderboard-duration";
      }
    }
  };

  async function refresh(){
    if(!stillHere())return;
    const id=++requestId;
    setTabs();
    const uri=scope==="overall"
      ?"/api/leaderboard?scope=overall"
      :"/api/leaderboard?scope=level"
        +(selectedLevelId?`&levelId=${encodeURIComponent(selectedLevelId)}`:"");
    showMessage("正在揭榜","读取正式通关成绩…");
    try{
      const reply=await api("GET",uri);
      if(!stillHere()||id!==requestId)return;
      if(!reply||!Array.isArray(reply.rows)||!Array.isArray(reply.levels))
        throw new Error("排行榜数据格式不正确");
      if(scope==="level" && reply.scope==="level" && reply.levelId){
        selectedLevelId=reply.levelId;
      }
      fillLevels(reply.levels);
      if(!reply.rows.length){
        showMessage("静候揭榜",scope==="overall"
          ?"还没有玩家完成正式电路关卡。"
          :"该关还没有可比较的正式通关成绩。");
      } else {
        showRows(reply);
      }
      scroll.scrollTop=0;
    }catch(error){
      if(!stillHere()||id!==requestId)return;
      showMessage("暂无法揭榜",error?.message||"排行榜读取失败，请重新进入。");
    }
  }

  overallTab.addEventListener("click",()=>{
    if(scope==="overall")return;
    scope="overall";
    void refresh();
  });
  levelTab.addEventListener("click",()=>{
    if(scope==="level")return;
    scope="level";
    void refresh();
  });
  for(const tab of [overallTab,levelTab]){
    tab.addEventListener("keydown",event=>{
      if(event.key!=="ArrowLeft" && event.key!=="ArrowRight")return;
      event.preventDefault();
      const other=tab===overallTab?levelTab:overallTab;
      other.focus();
      other.click();
    });
  }
  levelPicker.addEventListener("click",openLevelPicker);
  setTabs();
  void refresh();
}

function showPlaceholder(title, returnTo = showHome) {
  if (title === "排行榜") return showLeaderboard();
  page(title, "placeholder"); el("p", "待开发", root); button("返回", root, returnTo);
}
function showSettings() {
  const fromAuth = root.classList.contains('page--auth');
  if (!fromAuth && !root.classList.contains('page--home')) return;
  const authMode = root.getAttribute('data-auth-mode') || 'login';
  const returnTo = fromAuth ? () => showAuth(authMode) : showHome;
  renderSettings(returnTo);
}
function renderSettings(returnTo) {
  page('', 'settings');
  root.querySelector('.page-title')?.remove();
  el('h1', '设置', root).className = 'settings-page-title';
  const panel = el("section", undefined, root);
  panel.className = "story-feel-settings";
  for (const [label, read, update] of [
    ["玉锋光标", storyFeel.cursorEnabled, storyFeel.setCursor],
    ["环境声与互动音效", storyFeel.soundEnabled, storyFeel.setSound],
  ]) {
    const option = button(label, panel, () => {
      update(!read());
      option.setAttribute("aria-pressed", String(read()));
    });
    option.setAttribute("aria-pressed", String(read()));
  }
  // 背景音乐音量：独立于音效开关，写入 localStorage，重开浏览器仍保留。
  const volumeRow = el("label", undefined, panel);
  volumeRow.className = "story-feel-volume";
  el("span", "背景音乐音量", volumeRow);
  const volumeRange = el("input", undefined, volumeRow);
  volumeRange.type = "range";
  volumeRange.min = "0";
  volumeRange.max = "100";
  volumeRange.step = "5";
  volumeRange.className = "story-feel-volume-range";
  volumeRange.value = String(Math.round((storyFeel.musicVolume?.() ?? 0.3) * 100));
  const volumeOut = el("span", `${volumeRange.value}%`, volumeRow);
  volumeOut.className = "story-feel-volume-out";
  volumeRange.addEventListener?.("input", () => {
    volumeOut.textContent = `${volumeRange.value}%`;
    storyFeel.setMusicVolume?.(Number(volumeRange.value) / 100);
  });
  button('致谢', panel, () => showCredits(returnTo));
  button('问卷填写', panel, () => showQuestionnaire(returnTo));
  button('返回', root, returnTo).className = 'settings-page-back';
}
function showCredits(returnTo) {
  page('', 'settings');
  root.querySelector('.page-title')?.remove();
  el('h1', '致谢', root).className = 'settings-page-title credits-title';
  const panel = el('section', undefined, root);
  panel.className = 'credits-panel';
  for (const [heading, text] of [
    ['技术组第一组（唐逸川、姜栋元、吴健坤）：',
     '人物运动动画与行走跑步模型、NPC 半身像与全身像、对话跳过与自动倍速、对话进行中回顾、人物跳跃。'],
    ['技术组第二组（赵笑扬、叶宇辰）：',
     '重绘地图、侧边指引栏与支线指引、铜钱商店与行囊、塞壬配乐、关卡与章节结算、剧情名词注释。'],
    ['技术组第三组（万欣琪、夏羽仪）：',
     '游戏框架与后端、第一章内容落地、对话与任务系统、电路编辑器、界面统一与地图转场、NPC 立绘接入、合并与部署。'],
    ['剧情组：',
     '第一章《春风不度玉门关》剧情文本、人物设定、NPC 立绘素材。'],
    ['指导老师：', '魏钧宇。'],
  ]) {
    const row = el('p', undefined, panel);
    row.className = 'credits-row';
    el('strong', heading, row);
    row.append(document.createTextNode(text));
  }
  button('返回', root, () => renderSettings(returnTo)).className = 'settings-page-back';
}
function showQuestionnaire(returnTo) {
  page('', 'settings');
  root.querySelector('.page-title')?.remove();
  el('h1', '问卷填写', root).className = 'settings-page-title';
  const panel = el('section', undefined, root);
  panel.className = 'questionnaire-panel';
  el('p', '感谢您对铸算·华夏纪的宝贵意见！请填写您认为游戏需要改进的地方：', panel)
    .className = 'questionnaire-prompt';
  const box = el('textarea', undefined, panel);
  box.className = 'questionnaire-box';
  box.rows = 8;
  box.setAttribute('aria-label', '游戏改进意见');
  const status = el('p', '', panel);
  status.className = 'questionnaire-status';
  status.setAttribute('role', 'status');
  const submit = button('提交', panel, async () => {
    const content = box.value.trim();
    if (!content) { status.textContent = '请先填写意见再提交。'; return; }
    if (!hasToken()) { status.textContent = '请先登录后再提交。'; return; }
    submit.disabled = true;
    try {
      await api('POST', '/api/questionnaire', {content});
      box.value = '';
      status.textContent = '已提交，感谢您的意见！';
    } catch (error) {
      status.textContent = error.message || '提交失败，请稍后再试。';
    } finally {
      submit.disabled = false;
    }
  });
  submit.className = 'questionnaire-submit';
  const actions = el('div', undefined, panel);
  actions.className = 'questionnaire-actions';
  actions.append(submit);
  button('返回', actions, () => renderSettings(returnTo)).className = 'settings-page-back';
}
/* Map landmarks are image-relative points. 0..1 coordinates keep city
   buttons attached to the actual artwork at every zoom and viewport size. */
const MAP_LANDMARKS = Object.freeze({
  cityCenter: Object.freeze({x: .806, y: .568}),
  cityGate: Object.freeze({x: .498, y: .458}),
});
/** Map pages are true replacement scenes: never render the former header,
 * framed map card, explanatory text or footer from previous prototypes. */
function mountMapScene({type, source, width, height, marker, markers, back, backLabel,
  focus, contentBounds = null, regionName = null, mapRegionId = null,
  temporarySample = null, chapterId = 'ch1', reopen = null}) {
  const label = type === 'world' ? '大地图' : regionName ? `${regionName}小地图` : '小地图';
  page(label, `map map--${type}`);
  // A map has the same semantic header and controls as a room, rather than
  // a generic page heading or a floating old-style map HUD.
  root.querySelector('.page-title')?.remove();
  const topbar = el('header', undefined, root);
  topbar.className = 'room-topbar';
  const brand = button('铸算 · 华夏纪', topbar, showHome);
  brand.className = 'room-brand';
  const scroll = el('div', undefined, topbar);
  scroll.className = 'room-topbar-scroll';
  scroll.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.deltaX || !event.deltaY || scroll.scrollWidth <= scroll.clientWidth) return;
    const before = scroll.scrollLeft;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroll.clientWidth : 1;
    scroll.scrollLeft += event.deltaY * unit;
    if (scroll.scrollLeft !== before) event.preventDefault();
  }, {passive: false});
  mountNavigationPath(scroll, type, (destination) => {
    if (destination === 'world') cloudDescend(showMap, {
      enter: {el: () => document.querySelector('.map-camera-scene')},
    });
  }, {chapterLabel:regionName?.replace(/（.*）$/, '') || '小地图'});
  const mapEntries = el('nav', undefined, scroll);
  mapEntries.className = 'topbar-entries';
  mapEntries.setAttribute('aria-label', '功能入口');
  button('成就', mapEntries, () => showPlaceholder('成就', reopen || showHome)).className = 'topbar-entry';
  button('排行', mapEntries, () => showLeaderboard(reopen || showHome)).className = 'topbar-entry';
  button('行囊', mapEntries, () => openGameBag(reopen || showHome)).className = 'topbar-entry';
  button('商店', mapEntries, () => openGameShop(reopen || showHome)).className = 'topbar-entry';
  const wallet = el('strong', undefined, topbar);
  wallet.className = 'room-wallet';
  const coin = el('img', undefined, wallet);
  coin.className = 'room-wallet-coin';
  coin.src = '/assets/room/bronze-coin.webp';
  coin.alt = '';
  coin.setAttribute('aria-hidden', 'true');
  el('span', '铜钱', wallet).className = 'room-wallet-sr';
  const mapWalletValue = el('span', String(gameProfile.balance || 0), wallet);
  mapWalletValue.setAttribute('data-wallet-balance', 'plain');
  // Transitional access to the already playable workshop sample: NOT a
  // hypothetical story hotspot, and NOT a position on the new Mengjin art.
  if (temporarySample) {
    const sampleButton = button('进入样张', topbar, temporarySample);
    sampleButton.className = 'room-top-action';
    sampleButton.setAttribute('aria-label', '进入现有玉匠铺样张');
  }
  const backButton = button(backLabel, topbar, back);
  backButton.className = 'room-top-action';

  // Keep the actual current task in the same world-independent upper-left
  // viewport position as the room HUD (not attached to the moving map art).
  const hudChapter = chapters.find(item => item.id === chapterId) || chapters.find(item => item.id === 'ch1');
  const hudState = hudChapter ? chapterState(hudChapter.id) : null;
  const hudEntries = hudChapter && hudState ? visibleTaskEntries(hudChapter,hudState) : [];
  const mapTaskbar = el('section', undefined, root);
  mapTaskbar.className = 'room-map-taskbar';
  mapTaskbar.setAttribute('aria-label', '当前任务');
  const mapTaskToggle = button('', mapTaskbar, () => {
    if (mapTaskPanel.hidden) openMapTaskPanel();
    else closeMapTaskPanel();
  });
  mapTaskToggle.className = 'room-map-taskbar-toggle';
  mapTaskToggle.setAttribute('aria-expanded','false');
  mapTaskToggle.setAttribute('aria-controls','map-task-panel');
  const mapTaskHeading = el('span', undefined, mapTaskToggle);
  mapTaskHeading.className = 'room-map-taskbar-heading';
  el('strong','当前任务',mapTaskHeading);
  const mapRule = el('img',undefined,mapTaskToggle);
  mapRule.src='/assets/room/quest-heading-rule.webp';
  mapRule.alt='';mapRule.setAttribute('aria-hidden','true');
  const mapTaskBody = el('div',undefined,mapTaskbar);
  mapTaskBody.className='room-map-taskbar-content';
  const mapTaskTitle = el('strong', '', mapTaskBody);
  mapTaskTitle.className = 'room-map-taskbar-quest-title';
  const mapTaskHint = el('p', '', mapTaskBody);
  mapTaskHint.className = 'room-map-taskbar-hint';
  const mapGuide = el('div', undefined, mapTaskBody);
  mapGuide.dataset.sidebarGuide = '';
  let guideBusy = false;
  let renderedEntry;
  let renderedSides;
  let taskLocationId;
  let updateTaskLocator = () => {};
  function mapGuideEntry(state, entries) {
    return currentMain({chapter:hudChapter, state, entries}) ||
      entries.find(entry => !isOptional(entry) && entry.progress?.status === 'accepted') || null;
  }
  async function navigateMapGuide(questId) {
    if (guideBusy) return;
    const state = chapterState(hudChapter.id);
    const entries = visibleTaskEntries(hudChapter, state);
    const entry = questId ? entries.find(item => item.quest.id === questId)
      : mapGuideEntry(state, entries);
    const route = sidebarGuideModel(hudChapter, state, entry)?.route;
    if (!route?.target) return;
    guideBusy = true;
    let intent;
    try {
      closeMapTaskPanel();
      if (route.target.type === 'level') {
        const questGuideReturn = makeQuestReturnContext({
          chapterId:hudChapter.id, locationId:route.locationId, levelId:route.target.id,
          questId:route.questId, stepId:route.stepId,
        });
        await showLevel(hudChapter.id, route.target.id, {questGuideReturn});
      } else {
        intent = {chapterId:hudChapter.id, locationId:route.locationId,
          questId:route.questId, mode:'dialogue', sidebar:true};
        pendingRoomReview = intent;
        await showRoom(hudChapter.id, route.locationId);
      }
    } catch (error) {
      await showError(error);
    } finally {
      if (intent && pendingRoomReview === intent) pendingRoomReview = null;
      guideBusy = false;
    }
  }
  function refreshMapGuide(state, entries) {
    const current = mapGuideEntry(state, entries);
    const sides = sidebarSideGuides(hudChapter, state, entries);
    const replay = replayGuide(hudChapter, state, current);
    const sideKey = JSON.stringify([sides, replay]);
    if (type !== 'world' && current === renderedEntry && sideKey === renderedSides) return;
    renderedEntry = current;
    renderedSides = sideKey;
    mapTaskTitle.textContent = current ? questBookPlainTitle(current.quest) : replay?.title || '暂无进行中的任务';
    mapTaskHint.textContent = current ? sceneHint(hudChapter,current.quest,current.progress) : '';
    const model = sidebarGuideModel(hudChapter, state, current);
    renderSidebarGuide(mapGuide, model, {
      replay:replay && {...replay, book:openMapTaskPanel},
      navigate:navigateMapGuide, busy:() => guideBusy, sides,
    });
    taskLocationId = model?.route?.locationId || current?.quest.locationId;
    updateTaskLocator(state);
  }
  mapTaskbar.sidebarRefresh = context => {
    if (context.chapter === hudChapter) refreshMapGuide(context.state, context.entries);
  };
  refreshMapGuide(hudState, hudEntries);

  // The map uses the same real parchment task book as the rooms.  Opening it
  // never collapses the top-left task HUD or changes chapter/quest progress.
  const mapTaskPanel=el('section',undefined,root);
  mapTaskPanel.className='room-task-panel';
  mapTaskPanel.id='map-task-panel';
  mapTaskPanel.hidden=true;
  mapTaskPanel.setAttribute('role','dialog');
  mapTaskPanel.setAttribute('aria-modal','true');
  mapTaskPanel.setAttribute('aria-label','任务总览');
  let mapSelectedQuestKey=mapGuideEntry(hudState, hudEntries)?.key||'';
  let mapChapterExpanded=true;
  const mapExpandedBranches=new Set();
  function closeMapTaskPanel(){
    if(mapTaskPanel.hidden)return;
    mapTaskPanel.hidden=true;
    mapTaskToggle.setAttribute('aria-expanded','false');
    mapTaskToggle.focus();
  }
  function onMapTaskKey(event){
    if(event.key==='Escape'&&!mapTaskPanel.hidden){
      event.preventDefault();event.stopPropagation();closeMapTaskPanel();
    }
  }
  function mapBookImage(parent,file,className){
    const img=el('img',undefined,parent);
    img.className=className;img.src='/assets/quests/'+file;
    img.alt='';img.setAttribute('aria-hidden','true');return img;
  }
  function renderMapTaskPanel(){
    const tasks=hudChapter&&hudState?visibleTaskEntries(hudChapter,hudState):[];
    mapSelectedQuestKey=selectVisibleTaskKey(tasks,mapSelectedQuestKey,hudState,hudChapter,
      tasks.find(t=>t.key===mapSelectedQuestKey)?.quest?.locationId||null);
    const current=tasks.find(t=>t.key===mapSelectedQuestKey);
    const oldScroll=mapTaskPanel.querySelector('.room-quest-sections')?.scrollTop||0;
    const currentKey=questBookCurrentKey(tasks,hudChapter,hudState);
    const bookLabel=entry=>questBookDisplayTitle(entry,tasks);
    mapTaskPanel.replaceChildren();
    const dim=el('div',undefined,mapTaskPanel);dim.className='room-quest-dim';
    dim.addEventListener('click',closeMapTaskPanel);
    const shell=el('div',undefined,mapTaskPanel);shell.className='room-quest-shell';
    const book=el('div',undefined,shell);book.className='room-quest-book';
    el('span','任务',book).className='room-quest-spine-title';
    const close=button('',shell,closeMapTaskPanel);
    close.className='room-quest-close';close.setAttribute('aria-label','关闭任务');
    mapBookImage(close,'close-icon.webp','room-quest-close-icon');
    const left=el('nav',undefined,book);left.className='room-quest-left';
    left.setAttribute('aria-label','章节与任务列表');
    // Put workshop above the first chapter/map tab for instant access.
    const mapWorkshop = button('', left, () => {
      closeMapTaskPanel();
      return showWorkshop(reopen || showHome);
    });
    mapWorkshop.className='room-quest-chapter room-quest-workshop-nav';
    mapBookImage(mapWorkshop, 'quest-group-marker.webp', 'room-quest-workshop-icon');
    mapWorkshop.setAttribute('aria-label', '电路工坊 · 独立研习');
    el('span', '电路工坊', mapWorkshop).className='room-quest-chapter-name';
    const chapterButton=button('',left,()=>{
      mapChapterExpanded=!mapChapterExpanded;
      chapterButton.setAttribute('aria-expanded',String(mapChapterExpanded));
      sections.classList.toggle('is-collapsed',!mapChapterExpanded);
      sections.setAttribute('aria-hidden',String(!mapChapterExpanded));
      sections.inert=!mapChapterExpanded;
    });
    chapterButton.className='room-quest-chapter';
    chapterButton.setAttribute('aria-expanded',String(mapChapterExpanded));
    el('span',`第${hudChapter?.order||1}章 · ${hudChapter?.spaceTitle||hudChapter?.room||'当前章节'}`,
      chapterButton).className='room-quest-chapter-name';
    mapBookImage(chapterButton,'chapter-chevron.webp','room-quest-chapter-chevron');
    const sections=el('div',undefined,left);
    sections.className='room-quest-sections'+(mapChapterExpanded?'':' is-collapsed');
    sections.setAttribute('aria-hidden',String(!mapChapterExpanded));
    sections.inert=!mapChapterExpanded;
    renderQuestBookGroups({container:sections,tasks,selectedKey:mapSelectedQuestKey,
      currentKey,expandedBranches:mapExpandedBranches,onSelect:entry=>{
        mapSelectedQuestKey=entry.key;renderMapTaskPanel();
        mapTaskPanel.querySelector('.room-quest-task.is-selected')?.focus({preventScroll:true});
      }});
    sections.scrollTop=oldScroll;
    const right=el('article',undefined,book);right.className='room-quest-right';
    const header=el('div',undefined,right);header.className='room-quest-detail-header';
    el('h2',current?bookLabel(current):'暂无任务',header);
    el('p',current?questBookDescription(current.quest,hudChapter):'',header);
    mapBookImage(right,'intro-divider.webp','room-quest-ornament');
    const objectives=el('div',undefined,right);objectives.className='room-quest-objectives';
    el('h3','任务目标',objectives);
    for(const step of current?.quest?.steps||[]){
      const progress=current.progress?.steps?.[step.id];
      const active=progress?.status==='current';const done=progress?.status==='done';
      const row=el('div',undefined,objectives);
      row.className='room-quest-objective'+(active?' is-current':'')+(done?' is-done':'');
      el('span',(active?'当前 · ':'')+step.title,row).className='room-quest-objective-text';
      if(active)mapBookImage(row,'current-step-marker.webp','room-quest-current');
    }
    const footer=el('div',undefined,right);footer.className='room-quest-footer';
    const locationId=current?.quest?.locationId;
    const location=hudChapter?.locations?.find(item=>item.id===locationId);
    const accessible=Boolean(current&&location&&
      questPrerequisitesSatisfied(hudChapter,hudState,current.quest)&&
      (!location.entryPrerequisites?.length||questPrerequisitesSatisfied(
        hudChapter,hudState,{id:'map-task-destination',prerequisites:location.entryPrerequisites})));
    // 与房间任务书同一套口径：底部状态只取决于任务本身，
    // 在地图上看到的与进房间看到的一致。重温入口在地图上点了，
    // 会先进入任务所在房间，再由房间接着打开。
    const qStatus=current?.progress?.status||'not-accepted';
    const homeDest=(current&&locationId&&hudChapter)?resolveQuestDestination({
      entry:current,chapter:hudChapter,state:hudState,locationId,
      canGoToLevel:true,
      reviewTarget:sceneReviewTarget(hudChapter,current.quest,locationId)}):null;
    const recallMap=['completed','submitted'].includes(qStatus)&&
      homeDest?.target?.type==='dialogue'&&/回看|重温|回顾/.test(homeDest.target.title||'');
    const replayMap=Boolean(current&&locationId&&hudChapter&&
      sceneConfig(hudChapter,current.quest,locationId)&&
      qStatus==='submitted'&&!activeSceneStep(current.quest,current.progress)&&
      reviewScenesAtSpot(hudChapter,hudState,locationId).some(item=>item.questId===current.quest.id));
    const travelWith=(mode)=>async()=>{
      if(!accessible||!location)return;
      pendingRoomReview=mode?{chapterId:hudChapter.id,locationId,
        questId:current.quest.id,mode}:null;
      closeMapTaskPanel();
      await cloudDescend(()=>showRoom(hudChapter.id,location.id),{
        exit:{el:()=>document.querySelector('.map-camera-scene'),to:1.20},
        enter:{el:()=>document.querySelector('.room-stage')},
      });
    };
    let note;
    if(recallMap){
      note=button('重温对白',footer,travelWith('dialogue'));
    }else{
      note=el('span',!location?'请先在地图中选择任务地点':
        !accessible?'请先完成前置任务':(location?.name||''),footer);
    }
    note.className='room-quest-go-note';note.hidden=false;
    const go=button(replayMap?'重温本场':'前往',footer,travelWith(replayMap?'list':null));
    go.className='room-quest-go';go.disabled=!accessible;
  }
  function openMapTaskPanel(){
    renderMapTaskPanel();mapTaskPanel.hidden=false;
    mapTaskToggle.setAttribute('aria-expanded','true');
    mapTaskPanel.addEventListener('keydown',onMapTaskKey);
    mapTaskPanel.querySelector('.room-quest-close')?.focus();
  }

  const markerList = Array.isArray(markers) ? markers : (marker ? [marker] : []);
  const mapStyle = getMapStyle();
  const camera = mapStyle.createCamera({
    host: root, imageUrl: source, width, height, alt: label,
    focus, markers: markerList, contentBounds, terrainHighlights: true,
    ...mapStyle.cameraOptions,
    artInCore: mapStyle.id === 'redrawn' && type === 'world',
  });
  const locatorDisposers = [];
  const mountActiveStoryLocators = mapStyle.mountLocators;
  mountActiveStoryLocators(root, markerList, locatorDisposers);
  mapDispose = () => {
    for (const dispose of locatorDisposers) dispose();
    camera.dispose();
  };
  const currentMarker = markerList.find(item => item.currentLocator);
  if (currentMarker) primeSceneArt(currentMarker.previewArt);
  let taskMarker = null;
  const control = button('定位当前关卡', mapTaskBody, () => {
    if (taskMarker) camera.focusMarker(taskMarker.id);
  });
  control.className = 'room-map-taskbar-locate';
  updateTaskLocator = () => {
    const location = hudChapter?.locations?.find(item => item.id === taskLocationId);
    const regionId = location && hudChapter.id === 'ch1'
      ? regionIdForChapterOneLocation(location.id) : null;
    const markerId = type === 'world' ? regionId
      : regionId && regionId === mapRegionId && hudChapter.id === chapterId
        ? activeSpotIdForRegion(regionId, location.id) : null;
    taskMarker = markerList.find(item => item.id === markerId) || null;
    control.hidden = !taskMarker;
    if (!taskMarker) {
      control.removeAttribute('aria-label');
      control.removeAttribute('title');
      return;
    }
    const place = location.name || location.roomTitle || '';
    const region = type === 'world' ? taskMarker.label : '';
    const destination = place.startsWith(region) ? place : [region, place].filter(Boolean).join(' · ');
    control.setAttribute('aria-label', `定位当前关卡：${destination}`);
    control.title = `将地图镜头移到${region || destination}`;
  };
  updateTaskLocator();
}

function regionIdForChapterOneLocation(locationId) {
  if (!locationId) return null;
  if (locationId==='mao-jingbo-peach-return') return 'jingbo';
  if (locationId.startsWith('mao-')) return 'xilu';
  if (locationId.startsWith('yanwei-riverside-')) return 'guirui';
  if (locationId.startsWith('taosi-old-academy')) return 'taosi';
  if (locationId.startsWith('yangcheng-')) return 'yangcheng';
  if (locationId.startsWith('yin-zhongcun-')) return 'zhongcun';
  if (locationId.startsWith('yin-zhenxun-')) return 'zhenxun';
  if (locationId.startsWith('yin-jingbo-')) return 'jingbo';
  return 'mengjin';
}
function activeChapterOneRegionId() {
  return regionIdForChapterOneLocation(resolveMengjinDefaultLocation(chapterState('ch1')));
}
function activeSpotIdForRegion(regionId, locationId) {
  if (!regionId || !locationId) return null;
  if (regionId === 'xilu') return locationId==='mao-courtyard-day' ? 'mao-courtyard-dot' :
    locationId==='mao-ferry-dusk' ? 'mao-ferry-dot' : 'mao-study-dot';
  if (regionId === 'guirui') return 'yanwei-workshop-dot';
  if (regionId === 'taosi') return 'taosi-old-academy-dot';
  if (regionId === 'zhongcun') return 'yin-zhongcun-tent-dot';
  if (regionId === 'zhenxun') return locationId.startsWith('yin-zhenxun-road') ? 'yin-zhenxun-road-dot' : 'yin-zhenxun-hq-dot';
  if (regionId === 'jingbo') {
    if (locationId==='mao-jingbo-peach-return') return 'yin-jingbo-peach-dot';
    if (locationId.startsWith('yin-jingbo-meeting')) return 'yin-jingbo-meeting-dot';
    if (locationId.startsWith('yin-jingbo-accounts')) return 'yin-jingbo-accounts-dot';
    return 'yin-jingbo-peach-dot';
  }
  if (regionId === 'yangcheng') {
    if (locationId.startsWith('yangcheng-valley-')) return 'yangcheng-valley-dot';
    if (locationId.startsWith('yangcheng-camp-')) return 'yangcheng-camp-dot';
    if (locationId.startsWith('yangcheng-watch-')) return 'yangcheng-watch-dot';
  }
  if (locationId === 'mengjin-school-courtyard' || locationId === 'mengjin-school-room') return 'mengjin-inner-court';
  return 'mengjin-river-gate';
}
function showMap() {
  const mapStyle = getMapStyle();
  const currentRegion = activeChapterOneRegionId();
  const chapter = chapters.find(item => item.id === 'ch1');
  const state = chapterState('ch1');
  // 任务涉及过的地区：有任务已接取/完成，或前置已满足可以开始。
  const involvedRegions = new Set([currentRegion]);
  for (const quest of [chapter?.quests?.main, ...(chapter?.quests?.side || [])].filter(Boolean)) {
    const status = (quest.type === 'main' ? state?.tasks?.main
      : state?.tasks?.side?.[quest.id])?.status;
    if ((status && status !== 'not-accepted')
        || questPrerequisitesSatisfied(chapter, state, quest)) {
      involvedRegions.add(regionIdForChapterOneLocation(quest.locationId));
    }
  }
  const worldMarkers = mapStyle.sites.map(site => {
    const region = getChapterOneRegion(site.id);
    let preview = null;
    if (region?.hotspots?.length) {
      if (site.id === currentRegion) {
        preview = mapStagePreview(chapter, state, resolveMengjinDefaultLocation(state));
      } else {
        const stages = region.hotspots.map(spot =>
          mapStagePreview(chapter, state, resolveMengjinStageLocation(chapter, state, spot))).filter(Boolean);
        preview = stages.find(stage => !stage.locked) || stages[0];
      }
    }
    const involved = involvedRegions.has(site.id);
    return {
      ...site,
      visual: 'circle-label',
      className: 'scene-gate--world-location' + (involved ? '' : ' is-locked-dot'),
      currentLocator: site.id === currentRegion,
      cursorUnavailable: !region,
      preview,
      previewArt: mapStyle.chapterArtwork(region),
      onPreview: () => primeSceneArt(mapStyle.chapterArtwork(region)),
      ariaLabel: `地点：${site.label}`,
      onActivate: (trigger) => {
        if (region) {
          primeSceneArt(mapStyle.chapterArtwork(region));
          // Only ten authored first-chapter regions have map assets. Displaying a
          // region does not claim that its story hotspots have been published.
          cloudDescend(() => showChapterMap('ch1', region.id), {
            exit: {el: () => document.querySelector('.map-camera-scene'),
              origin: worldMapTransformOrigin(site), to: 1.42},
            fade: () => [...document.querySelectorAll('.scene-gate')],
            enter: {el: () => document.querySelector('.map-camera-scene')},
          });
          return;
        }
        // An unfinished location never remains selected after click/tap.
        // On desktop, suppress :hover until the pointer leaves the button,
        // then restore normal hover. On touch, :active ends on release.
        if (trigger && !trigger.classList.contains('is-hover-suppressed')) {
          trigger.classList.add('is-hover-suppressed');
          const restoreHover = () => {
            trigger.classList.remove('is-hover-suppressed');
            trigger.removeEventListener('pointerleave', restoreHover);
            trigger.removeEventListener('focus', restoreHover);
          };
          trigger.addEventListener('pointerleave', restoreHover);
          trigger.addEventListener('focus', restoreHover);
        }
        trigger?.blur?.();
      },
    };
  });
  const activeSite = mapStyle.sites.find(site => site.id === currentRegion);
  mountMapScene({
    type: 'world', source: mapStyle.worldArtwork,
    width: WORLD_MAP_IMAGE_SIZE.width, height: WORLD_MAP_IMAGE_SIZE.height,
    contentBounds: WORLD_MAP_DRAG_BOUNDS,
    markers: worldMarkers,
    focus: activeSite ? {x: activeSite.x, y: activeSite.y} : WORLD_MAP_INITIAL_FOCUS,
    back: showHome, backLabel: '返回主界面', reopen: () => showMap(),
  });
}
function chapterState(chapterId) { return saved.get(chapterId)?.state || defaultState(chapterId); }
function locationUnlocked(chapter, location, index) {
  return Boolean(chapter.implemented && chapter.canEnter && index === 0);
}
function showChapterMap(chapterId, regionId = 'mengjin') {
  const chapter = requireChapter(chapterId);
  const region = chapterId === 'ch1' ? getChapterOneRegion(regionId) : null;
  if (!region) {
    page(chapter.spaceTitle || `第${chapter.order}章`, 'map-empty');
    el('p', '当前地区尚未登记小地图', root);
    button('返回大地图', root, showMap);
    return;
  }
  // Two original Mengjin dots remain in place. River-gate routes by committed
  // quest progress; inner-court remains reserved for the teaching house.
  let openingSpot = false;
  async function openStorySpot(spot, trigger) {
    if (!spot.locationId) { trigger?.blur?.(); return; }
    if (openingSpot) return;
    openingSpot = true;
    const session = getAuthSnapshot();
    const mapView = viewGeneration;
    // Hide the terrain name sign before the transition starts: it lives in
    // its own layer outside the fading camera scene, so without this it
    // stays fully visible over the incoming room until the page swap.
    const terrainSign = document.querySelector('.map-terrain__name');
    if (terrainSign) { terrainSign.classList.remove('is-visible'); terrainSign.hidden = true; }
    try {
      await cloudDescend(async () => {
        await progressQueue.whenIdle(chapterId, session);
        if (!stillOnView(mapView, session)) return;
        let current = requireChapter(chapterId);
        let locationId = resolveMengjinStageLocation(current, chapterState(chapterId), spot);
        let destination = current.locations?.find(item => item.id === locationId);
        if (!destination) {
          // Recover the deployed chapter data rather than silently swallowing a click.
          await loadGame();
          if (!stillOnView(mapView, session)) return;
          current = requireChapter(chapterId);
          locationId = resolveMengjinStageLocation(current, chapterState(chapterId), spot);
          destination = current.locations?.find(item => item.id === locationId);
        }
        if (!current.canEnter || !current.implemented) {
          throw new Error('请使用学生账号进入已开放的第一章。');
        }
        if (!destination) {
          throw new Error(`孟津场景「${locationId}」不在当前 Python 服务返回的章节列表中。`
            + '新版前端与旧版章节定义不一致；请确认将覆盖包根目录的 chapters.py 覆盖到'
            + '正在运行的 server.py 所在目录，并彻底停止旧服务、从该目录重启。'
            + '此次进入已取消，不会跳到旧测试房间。');
        }
        if (destination.entryPrerequisites?.length &&
            !questPrerequisitesSatisfied(current, chapterState(chapterId),
              {id:'map-destination', prerequisites:destination.entryPrerequisites})) {
          throw new Error('尚未完成进入此场景所需的前置任务。');
        }
        primeSceneArt(destination.background);
        return showRoom(chapterId, destination.id);
      }, {
        exit: {el: () => document.querySelector('.map-camera-scene'),
               origin:`${spot.x * 100}% ${spot.y * 100}%`, to:1.42},
        fade: () => [...document.querySelectorAll('.scene-gate')],
        enter: {el: () => document.querySelector('.room-stage')},
      });
    } finally { openingSpot = false; }
  }
  const activeRegion = activeChapterOneRegionId();
  const activeSpot = activeRegion === region.id
    ? activeSpotIdForRegion(region.id, resolveMengjinDefaultLocation(chapterState(chapterId))) : null;
  const mapState = chapterState(chapterId);
  const markers = (region.hotspots || []).map((spot, index) => {
    const currentRoom = resolveMengjinStageLocation(chapter, mapState, spot);
    const previewArt = chapter.locations?.find(location => location.id === currentRoom)?.background;
    const night = spot.id === 'mengjin-river-gate' &&
      currentRoom === 'mengjin-diviner-residence';
    const yanwei = spot.id === 'yanwei-workshop-dot';
    const yanweiOpen = yanwei && chapterState(chapterId)?.tasks?.side?.['taosi-three-pages']?.status === 'submitted';
    const yanweiNight = yanwei && currentRoom === 'yanwei-riverside-night';
    const taosi = spot.id === 'taosi-old-academy-dot';
    const taosiOpen = taosi && chapterState(chapterId)?.tasks?.side?.['mengjin-school-lower']?.status === 'submitted';
    const taosiName = currentRoom === 'taosi-old-academy-night' ? '夜制与非' :
      currentRoom === 'taosi-old-academy-return' ? '重归旧学舍' : '子时算稿';
    const school = spot.id === 'mengjin-inner-court';
    const schoolOpen = school && chapterState(chapterId)?.tasks?.side?.['mengjin-diviner-mainline']?.status === 'submitted';
    return {
      id: spot.id || `${region.id}-spot-${index + 1}`,
      x: spot.x, y: spot.y,
      visual: 'circle-dot', className: 'scene-gate--chapter-entry',
      currentLocator: spot.id === activeSpot,
      preview: mapStagePreview(chapter, mapState, currentRoom),
      previewArt,
      onPreview: () => primeSceneArt(previewArt),
      cursorUnavailable: !spot.locationId || (yanwei && !yanweiOpen) ||
        (taosi && !taosiOpen) || (school && !schoolOpen),
      label: yanwei ? (!yanweiOpen ? '嫣沩 · 水畔工坊（陶寺后开放）' : yanweiNight ? '嫣沩 · 水畔工坊（夜）' : '嫣沩 · 水畔工坊（日）') :
        taosi ? (taosiOpen ? `陶寺 · ${taosiName}` : '器派旧学舍（孟津学舍后开放）') :
        night ? '河门 · 贞人居所（夜）' : school ?
        (schoolOpen ? '内城 · 授业学舍' : '内城 · 授业学舍（夜访后开放）') :
        spot.label || `${region.title}入口`,
      ariaLabel: yanwei ? (!yanweiOpen ? '请先完成陶寺算稿前三页' : yanweiNight ? '进入嫣沩夜景·子时第五与六关' : '进入嫣沩日景·子时第四关') :
        taosi ? (taosiOpen ? `进入陶寺器派旧学舍 · ${taosiName}` : '请先完成孟津学舍的知识交接') :
        night ? '进入孟津贞人居所·第二场夜景' : school ?
        (schoolOpen ? '进入孟津授业学舍' : '授业学舍尚未解锁，请先完成夜访贞人') :
        spot.ariaLabel || `${region.title}剧情入口`,
      onActivate: (trigger) => openStorySpot(spot, trigger).catch(showError),
    };
  });
  const activeMarker = markers.find(item => item.currentLocator);
  mountMapScene({
    type: 'chapter', source:getMapStyle().chapterArtwork(region),
    width:region.width, height:region.height,
    markers, focus:activeMarker ? {x:activeMarker.x, y:activeMarker.y} : {x:.5,y:.5},
    regionName:region.title, chapterId,
    mapRegionId:region.id,
    back: () => cloudDescend(showMap, {
      enter: {el: () => document.querySelector('.map-camera-scene')},
    }),
    backLabel:'返回大地图', temporarySample:null, reopen: () => showChapterMap(chapterId, regionId),
  });

}
async function showRoom(chapterId, locationId = null, resumeContext = null, replaySession = null) {
  const intent = typeof pendingRoomReview !== 'undefined' && pendingRoomReview;
  if (intent && intent.chapterId === chapterId && intent.locationId === locationId && !intent.sidebar && intent.mode) {
    replaySession ??= {origin:null, questId:intent.questId};
  }
  const roomSession = getAuthSnapshot();
  // Register a pending room route, leaving the current visible page active.
  const navigation = beginNavigation();
  const chapter = requireChapter(chapterId);
  if (!chapter.canEnter || !chapter.implemented) throw new Error("当前章节未开发");
  // Default chapter entry is a *formal* Mengjin scene, never gate-road.
  // An explicit route (including the historical circuit room) is respected.
  const requestedLocationId = locationId || (chapterId === 'ch1'
    ? resolveMengjinDefaultLocation(chapterState(chapterId)) : null);
  // Never silently mount chapter.locations[0] when an explicit scene is absent.
  // Otherwise an old Python process plus new story JSON shows new school dialogue
  // over the old gate-road demo artwork and task HUD.
  if (requestedLocationId && !chapter.locations?.some(place => place.id === requestedLocationId)) {
    throw new Error(`目标场景「${requestedLocationId}」未在服务端章节列表中登记。`
      + '已禁止自动进入旧样张；请检查正在运行 server.py 的目录与补充包 chapters.py 是否一致，然后重启服务。');
  }
  // Use committed progress for the initial score check, even if the previous
  // room/editor has a draft write still waiting in the queue.
  await progressQueue.whenIdle(chapterId, roomSession);
  if (!stillNavigating(navigation, roomSession)) return;
  // A purely narrative preview never polls or advances legacy circuit
  // results. Old sample grading is reconciled in its own playable room.
  const previewEntry = chapter.locations?.find(item => item.id === requestedLocationId)?.roomType === 'story-preview';
  if (!previewEntry && !replaySession) {
    try { await syncFirstCircuitQuestCompletion(chapterId); }
    catch (error) { console.warn('任务成绩暂未同步：', error); }
  }
  if (!stillNavigating(navigation, roomSession)) return;
  await progressQueue.whenIdle(chapterId, roomSession);
  if (!stillNavigating(navigation, roomSession)) return;
  const state = copy(saved.get(chapterId)?.state || defaultState(chapterId));
  const location = requestedLocationId
    ? chapter.locations?.find(item => item.id === requestedLocationId)
    : chapter.locations?.[0];
  if (!location) throw new Error(`目标场景不存在：${requestedLocationId || '默认房间'}`);
  // Only a dialogue started in a normal room owns a temporary session.
  let localReplay = null;
  if (replaySession && resumeContext?.reviewQuestId) replaySession.questId = resumeContext.reviewQuestId;
  function beginReplay(questId) {
    localReplay = null;
    replaySession ??= {origin:location.id, x:state.position?.x};
    if (questId) replaySession.questId = questId;
    return replaySession;
  }
  if (replaySession) state.locationId = location.id;
  else enterRoomLocation(state, location, {legacyLocationId:chapter.locations?.[0]?.id});
  if (Number.isFinite(resumeContext?.restoreX)) state.position = {x:resumeContext.restoreX};
  const roomChapter = {...chapter, npc:location.npc || chapter.npc,
    npcLine:location.npcLine ?? chapter.npcLine, room:location.roomTitle || location.name};
  function reconcileMountedRoomTasks() {
    // Score reconciliation commits only to `saved` (the canonical server
    // snapshot). Keep the *still-visible* room's task state in sync before
    // a subsequent movement/exit save captures its whole-chapter snapshot.
    // Do not overwrite local position, draft circuit data or questReturn.
    if (!stillOnView(roomView, roomSession)) return;
    const committed = saved.get(chapterId)?.state?.tasks;
    if (!committed) return;
    state.tasks = copy(committed);
    roomDispose?.refreshTaskView?.();
  }
  async function exitRoomTo(destination, {instant = false} = {}) {
    if (!stillOnView(roomView, roomSession)) return;
    if (!instant && !replaySession) {
      state.flags ??= {};
      state.flags.completedLocations ??= [];
      if (location.roomType !== 'story-preview' &&
          state.tasks?.main?.status === "submitted" &&
          !state.flags.completedLocations.includes(location.id)) {
        state.flags.completedLocations.push(location.id);
      }
    }
    const navigate = async () => {
      if (!replaySession) {
        captureRoomLocationPosition(state, location.id);
        await saveChapter(chapterId, state, "exit_room", roomSession);
      }
      if (!stillOnView(roomView, roomSession)) return;
      await loadGame();
      if (!stillOnView(roomView, roomSession)) return;
      if (destination === 'world') showMap();
      else showChapterMap(chapterId, location.id==='mao-jingbo-peach-return' ? 'jingbo' :
        location.id.startsWith('mao-') ? 'xilu' :
        location.id.startsWith('yanwei-riverside-') ? 'guirui' :
        location.id.startsWith('taosi-old-academy') ? 'taosi' :
        location.id.startsWith('yangcheng-') ? 'yangcheng' :
        location.id.startsWith('yin-zhongcun-') ? 'zhongcun' :
        location.id.startsWith('yin-zhenxun-') ? 'zhenxun' :
        location.id.startsWith('yin-jingbo-') ? 'jingbo' : 'mengjin');
    };
    if (instant) return navigate();
    await cloudDescend(navigate, {
      enter: {el: () => document.querySelector('.map-camera-scene')},
    });
  }
  // 房间内从任务书直接前往另一地点的房间：与退出房间相同的存档口径，
  // 云雾转场后直接进入目标房间，不经过地图（与地图上点「前往」一致）。
  async function travelRoomTo(targetLocationId, reviewIntent = null) {
    if (!stillOnView(roomView, roomSession)) return;
    const reviewing = reviewIntent?.mode && !reviewIntent.sidebar;
    if (reviewing) beginReplay(reviewIntent.questId);
    if (!reviewIntent?.sidebar && !replaySession) {
      state.flags ??= {};
      state.flags.completedLocations ??= [];
      if (location.roomType !== 'story-preview' &&
          state.tasks?.main?.status === "submitted" &&
          !state.flags.completedLocations.includes(location.id)) {
        state.flags.completedLocations.push(location.id);
      }
    }
    const navigate = async () => {
      if (!replaySession) {
        captureRoomLocationPosition(state, location.id);
        await saveChapter(chapterId, state, "exit_room", roomSession);
      }
      if (!stillOnView(roomView, roomSession)) return;
      await loadGame();
      if (!stillOnView(roomView, roomSession)) return;
      pendingRoomReview = reviewIntent
        ? {chapterId, locationId: targetLocationId, ...reviewIntent} : null;
      const intent = pendingRoomReview;
      try { await showRoom(chapterId, targetLocationId, null, reviewing ? replaySession : null); }
      finally {
        if (intent && pendingRoomReview === intent) pendingRoomReview = null;
      }
    };
    if (reviewIntent?.sidebar) return navigate();
    await cloudDescend(navigate, {
      exit: {el: () => document.querySelector('.room-stage'), to: 1.20},
      enter: {el: () => document.querySelector('.room-stage')},
    });
  }
  const host = page(`${chapter.spaceTitle || chapter.title} · ${location.name}`, "room");
  const roomView = viewGeneration;
  roomDispose = createRoom({
    playerId: typeof me === "undefined" ? null : (me?.id || me?.username),
    returnContext:resumeContext,
    replayQuestId:() => replaySession?.questId || null,
    onBeginReplay:questId => {
      if (!replaySession) localReplay = beginReplay(questId);
      else if (questId) replaySession.questId = questId;
    },
    onEndLocalReplay:() => {
      if (localReplay && replaySession === localReplay) replaySession = null;
      localReplay = null;
    },
    isReplaying:() => Boolean(replaySession),
    onExitReplay:() => {
      if (!replaySession || !stillOnView(roomView, roomSession)) return;
      const {origin,x} = replaySession;
      return origin ? showRoom(chapterId, origin, {restoreX:x}) : exitRoomTo('chapter');
    },
    host, chapter: roomChapter, state, location, characters, wallet: gameProfile.balance || 0, inventory: gameProfile.inventory?.[chapterId] || [],
    onSave: async (checkpoint) => {
      if (replaySession) return {profile:gameProfile};
      if (!stillOnView(roomView, roomSession)) throw new StaleOperationError();
      captureRoomLocationPosition(state, location.id);
      const result = await saveChapter(chapterId, state, checkpoint, roomSession);
      if (!stillOnView(roomView, roomSession)) throw new StaleOperationError();
      if (checkpoint !== "room_moved" && me?.role === "student") {
        const profile = await api("GET", "/api/game/profile", undefined,
          {authToken:roomSession.token}).catch(() => null);
        if (!stillOnView(roomView, roomSession)) throw new StaleOperationError();
        if (profile) {
          if (typeof applyGameProfile === "function") applyGameProfile(profile);
          else gameProfile = profile;
        }
      }
      return { result, profile: gameProfile };
    },
    onProfileChange: (profile) => {
      if (stillOnView(roomView, roomSession)) {
        if (typeof applyGameProfile === "function") applyGameProfile(profile);
        else gameProfile = profile;
      }
    },
    onGetLevelResults: async () => {
      if (!stillOnView(roomView, roomSession)) throw new StaleOperationError();
      const reply = await api('GET', '/api/circuit/results/mine', undefined,
        {authToken:roomSession.token});
      if (!stillOnView(roomView, roomSession)) throw new StaleOperationError();
      return reply.results || [];
    },
    onHome: showHome,
    onSettings: () => (typeof openQuickSettingsModal === "function" ? openQuickSettingsModal() : undefined),
    onOpenWorkshop: () => showWorkshop(() => showRoom(chapterId, location.id, null, replaySession)),
    onRevisitCircuit: async levelId => {
      if (!stillOnView(roomView, roomSession)) return;
      if (!chapter.levels?.some(item => item.id === levelId)) {
        throw new Error('当前章节没有这道正式电路');
      }
      const reply = await api('GET', '/api/circuit/results/mine', undefined,
        {authToken:roomSession.token});
      if (!stillOnView(roomView, roomSession)) return;
      if (!(reply.results || []).some(item => item.levelId === levelId &&
          item.completed === true && item.assessmentType === 'circuit_server')) {
        throw new Error('此账号还没有该电路的正式通关成绩');
      }
      beginReplay();
      if (!stillOnView(roomView, roomSession)) return;
      await cloudDescend(() => {
        if (stillOnView(roomView, roomSession)) {
          return showLevel(chapterId, levelId, {storyReviewLocationId:location.id, storyReplay:true, replaySession});
        }
      }, {durationMs:480});
    },
    onAchievements: () => showPlaceholder("成就", () => showRoom(chapterId, location.id, null, replaySession)),
    onShop: () => openGameShop(() => showRoom(chapterId, location.id, null, replaySession)),
    onLeaderboard: async () => {
      // The room already saved checkpoint room_open_ranking behind its quest
      // transaction barrier. A second unsynchronized whole-chapter PUT here
      // could capture another task's optimistic state while profile GET waits.
      if (!stillOnView(roomView, roomSession)) return;
      showLeaderboard(() => showRoom(chapterId, location.id, null, replaySession));
    },
    // The room's circuit entrance leads directly to this chapter's first formal
    // circuit. Keep the level-selection page implemented for later reuse.
    onStartLevel: async () => {
      if (replaySession) throw new Error('请先退出重温，再进入正式关卡。');
      if (!stillOnView(roomView, roomSession)) return;
      const firstLevelId = chapter.levels?.[0]?.id;
      if (!firstLevelId) throw new Error("本章暂无可进入的正式电路关卡");
      state.questReturn = makeQuestReturnContext({
        chapterId, locationId:location.id, levelId:firstLevelId,
        playerX:state.position?.x,
      });
      captureRoomLocationPosition(state, location.id);
      await saveChapter(chapterId, state, "before_circuit_demo", roomSession);
      if (!stillOnView(roomView, roomSession)) return;
      // A temporary score-service error should not block entry to the editor.
      try { await syncFirstCircuitQuestCompletion(chapterId); }
      catch (error) { console.warn("电路任务进度暂未同步：", error); }
      if (!stillOnView(roomView, roomSession)) return;
      reconcileMountedRoomTasks();
      await cloudDescend(() => {
        if (stillOnView(roomView, roomSession)) return showLevel(chapterId, firstLevelId);
      }, {durationMs: 480});
    },
    onVisitStoryAct: async (review) => {
      if (!stillOnView(roomView,roomSession)) return;

      // 正式场景回顾：电路目标是 catalogLevelId，而不是对白/题板 ID。
      // “重温本场”已要求整场交付；只核实此关卡确实登记在该场。
      if (review?.catalogLevelId) {
        const replayScene = reviewScenesAtSpot(chapter,state,location.id)
          .find(item => item.completed === true &&
            item.questId === review.questId &&
            item.locationId === review.locationId);
        const replayStep = replayScene?.entries.find(item =>
          item.kind === 'level' &&
          item.stepId === review.catalogStepId &&
          item.targetId === review.catalogLevelId);
        if (!replayStep) {
          throw new Error('此电路不属于当前已交付的场景，无法重温。');
        }

        beginReplay(review.questId);
        return cloudDescend(() => {
          if (stillOnView(roomView, roomSession)) return showLevel(chapterId,replayStep.targetId,{
            storyReplay:true, storyReviewLocationId:location.id, replaySession, reviewQuestId:review.questId,
          });
        }, {durationMs: 480});
      }

      // 原有对白、教学题板回顾保持原样。
      if (!review?.locationId || !review?.questId ||
          !(review.catalogEntryId || review.catalogBoardId)) {
        throw new Error('缺少对白或题板回顾目标，无法切换场景。');
      }
      return cloudDescend(() => {
        if (!stillOnView(roomView, roomSession)) return;
        return showRoom(chapterId,review.locationId,{
          questId:review.questId,
          ...(review.catalogBoardId ? {catalogBoardId:review.catalogBoardId} :
            {catalogEntryId:review.catalogEntryId}),
        }, beginReplay(review.questId));
      }, {durationMs: 530});
    },
    onGoToLevel: async (levelId, navigation = {}) => {
      if (!stillOnView(roomView, roomSession)) return;
      if (!chapter.levels?.some(level => level.id === levelId)) {
        throw new Error('本章没有此电路关卡');
      }
      const destinationId = navigation.instant ? navigation.locationId : location.id;
      if (!chapter.locations?.some(item => item.id === destinationId)) {
        throw new Error('任务地点尚未开放');
      }
      if (navigation.questId) {
        const quest = [chapter.quests?.main, ...(chapter.quests?.side || [])]
          .find(item => item?.id === navigation.questId);
        const progress = quest === chapter.quests?.main
          ? state.tasks?.main : state.tasks?.side?.[navigation.questId];
        const route = resolveQuestDestination({
          entry:{quest,progress}, chapter, state, locationId:destinationId,
          canGoToLevel:true,
        });
        const currentTarget = !route.reason && route.target?.type === 'level' &&
          route.target.id === levelId && route.stepId === navigation.stepId;
        // A completed workshop may be replayed without earning a second reward.
        const replayStep = quest?.steps?.find(step => step.id === navigation.stepId);
        const authorizedReplay = navigation.replay === true &&
          sceneConfig(chapter, quest, location.id)?.allowReplay === true &&
          ['completed','submitted'].includes(progress?.status) &&
          quest.locationId === location.id &&
          questPrerequisitesSatisfied(chapter, state, quest) &&
          replayStep?.condition?.type === 'level-completed' &&
          replayStep.condition.levelId === levelId &&
          chapter.questTargets?.[quest.id]?.steps?.[replayStep.id]?.id === levelId;
        if (navigation.locationId && navigation.locationId !== destinationId ||
            !currentTarget && !authorizedReplay) {
          throw new Error('当前任务、步骤、地点与关卡入口不匹配');
        }
        if (authorizedReplay) {
          return showLevel(chapterId,levelId,{
            storyReplay:true, storyReviewLocationId:location.id, replaySession:beginReplay(quest.id),
            reviewQuestId:progress.status === 'submitted' ? quest.id : null,
          });
        }
      }
      if (replaySession || navigation.replay) throw new Error('请先退出重温，再进入正式关卡。');
      // Persist the route in the existing chapter JSON before opening editor.
      // No extra database, and no user-supplied quest progress is trusted here.
      const previousReturn = state.questReturn;
      state.questReturn = makeQuestReturnContext({
        chapterId, locationId:destinationId, levelId,
        questId:navigation.questId ?? null, stepId:navigation.stepId ?? null,
        playerX:destinationId === location.id ? state.position?.x : null,
      });
      try {
        captureRoomLocationPosition(state, location.id);
        await saveChapter(chapterId, state, 'before_task_circuit', roomSession);
      } catch (error) {
        state.questReturn = previousReturn;
        throw error;
      }
      if (!stillOnView(roomView, roomSession)) return;
      if (navigation.instant) return showLevel(chapterId, levelId);
      try { await syncFirstCircuitQuestCompletion(chapterId); }
      catch (error) { console.warn('电路任务进度暂未同步：', error); }
      if (!stillOnView(roomView, roomSession)) return;
      reconcileMountedRoomTasks();
      await cloudDescend(() => {
        if (stillOnView(roomView, roomSession)) return showLevel(chapterId, levelId);
      }, {durationMs: 480});
    },
    onExit: () => exitRoomTo('chapter'),
    onWorldMap: options => exitRoomTo('world', options),
    onTravelToLocation: (targetLocationId, reviewIntent) => travelRoomTo(targetLocationId, reviewIntent),
    onError: showError,
  });
  // 从地图或别的房间带着重温意图进来时，进房后接着打开，
  // 与直接在本房间点「重温对白 / 重温本场」一致。
  if (pendingRoomReview && pendingRoomReview.chapterId === chapterId &&
      pendingRoomReview.locationId === location.id) {
    const intent = pendingRoomReview;
    pendingRoomReview = null;
    if (intent.sidebar) roomDispose?.openSidebarQuest?.(intent.questId);
    else roomDispose?.openQuestReview?.(intent.questId, intent.mode);
  }
  if (resumeContext?.reviewQuestId) roomDispose?.openQuestReview?.(resumeContext.reviewQuestId, "list");
  if (!replaySession && !saved.has(chapterId)) {
    try {
      captureRoomLocationPosition(state, location.id);
      await saveChapter(chapterId, state, "first_room_enter", roomSession);
    }
    catch (error) { await showError(error); }
  }
}

// This used to run only while opening the four-level list. Keep the task
// progression independent of that page so hiding it does not disable quests.
async function syncFirstCircuitQuestCompletion(chapterId, resultRows = null) {
  const session = getAuthSnapshot();
  if (!session.token || !isAuthSnapshotCurrent(session)) {
    throw new SessionChangedError();
  }
  const current = saved.get(chapterId)?.state;
  if (!current?.tasks) return;
  const chapter = requireChapter(chapterId);
  const definitions = [chapter.quests?.main, ...(chapter.quests?.side || [])].filter(Boolean);
  const needsScores = definitions.some(quest => {
    const progress = quest === chapter.quests.main
      ? current.tasks.main : current.tasks.side?.[quest.id];
    return quest.completion?.mode === 'official-circuit' &&
      (progress?.status === 'accepted' ||
        sceneConfig(chapter, quest)?.allowReplay === true &&
          ['completed', 'submitted'].includes(progress?.status));
  });
  if (!needsScores) return;

  // The result query can take longer than a room/editor save. Fetch with the
  // original login token; never allow a later account to supply the response.
  const rows = resultRows ??
    (await api("GET", "/api/circuit/results/mine", undefined,
      {authToken:session.token})).results ?? [];
  if (!isAuthSnapshotCurrent(session)) throw new SessionChangedError();

  // Serialize *inside* the chapter save queue. Once preceding saves have
  // settled, read the newest saved state and modify tasks only. Do not submit
  // a stale pre-GET copy containing old circuitLevels, position or questReturn.
  return progressQueue.mutateLatest(chapterId, 'official_circuit_tasks_completed', nextState => {
    if (!nextState.tasks) return false;
    let changed = false;
    for (const quest of definitions) {
      const progress = quest === chapter.quests.main
        ? nextState.tasks.main : nextState.tasks.side?.[quest.id];
      if (quest.completion?.mode !== 'official-circuit' ||
          !(progress?.status === 'accepted' ||
            sceneConfig(chapter, quest)?.allowReplay === true &&
              ['completed', 'submitted'].includes(progress?.status))) {
        continue;
      }
      if (!questPrerequisitesSatisfied(chapter, nextState, quest)) continue;
      if (quest.completion?.requireAllSteps === true) {
        const updated = syncFlowOfficialPass(progress, quest, rows);
        if (JSON.stringify(updated) !== JSON.stringify(progress)) {
          if (quest === chapter.quests.main) nextState.tasks.main = updated;
          else nextState.tasks.side[quest.id] = updated;
          changed = true;
        }
        continue; // No ordered quest is completed merely by polling scores.
      }
      const proof = rows.find(row => row.completed === true &&
        row.assessmentType === 'circuit_server' &&
        quest.completion.levelIds.includes(row.levelId));
      if (!proof) continue;
      const completed = changeQuestStatus(progress, 'completed');
      for (const step of quest.steps || []) {
        if (step.condition?.type === 'level-completed' && step.condition.levelId === proof.levelId) {
          completed.steps[step.id] = {...completed.steps[step.id], status:'done',
            updatedAt:completed.updatedAt,
            evidence:{levelId:proof.levelId, assessmentType:'circuit_server'}};
        }
      }
      if (quest === chapter.quests.main) nextState.tasks.main = completed;
      else nextState.tasks.side[quest.id] = completed;
      changed = true;
    }
    return changed;
  }, session);
}

async function showLevel(chapterId, selectedLevelId, {
  workshopReturn = null, workshopVolumeId = null, storyReviewLocationId = null,
  storyReplay = false, replaySession = null, reviewQuestId = null,
  workshopAlreadyCompleted = false, questGuideReturn = null,
} = {}) {
  // These are ephemeral per-editor return hints, never authorization flags.
  const fromWorkshop = typeof workshopReturn === 'function';
  const fromScoreReview = typeof storyReviewLocationId === 'string' &&
    storyReviewLocationId.length > 0;
  const routeOptions = {workshopReturn, workshopVolumeId, storyReviewLocationId,
    storyReplay, replaySession, reviewQuestId, workshopAlreadyCompleted, questGuideReturn};
  const levelSession = getAuthSnapshot();
  // Do not retire the current room before the level GET actually succeeds.
  const navigation = beginNavigation();
  if (!selectedLevelId) {
    throw new Error("正式电路关卡需要有效 ID");
  }
  const chapter = requireChapter(chapterId);
  const selectedLevel = chapter.levels?.find(item => item.id === selectedLevelId);
  let reply;
  try {
    reply = await api("GET", `/api/levels/${encodeURIComponent(selectedLevelId)}`,
      undefined, {authToken:levelSession.token});
  } catch (error) {
    if (!stillNavigating(navigation, levelSession)) return;
    throw error;
  }
  if (!stillNavigating(navigation, levelSession)) return;
  await progressQueue.whenIdle(chapterId, levelSession);
  if (!stillNavigating(navigation, levelSession)) return;
  const spec = reply.level;
  const host = page(
    `${selectedLevel?.lineage || "正式关卡"} · ${selectedLevel?.title || spec.title}`,
    "level circuit-level-page"
  );
  currentLevelRoute = { chapterId, levelId: selectedLevelId, routeOptions };
  const levelView = viewGeneration;
  const levelState = copy(saved.get(chapterId)?.state || defaultState(chapterId));
  const returnContext = readQuestReturnContext(questGuideReturn || levelState.questReturn, {
    chapterId, levelId:selectedLevelId, locations:chapter.locations,
  });
  const returnLocation = chapter.locations?.find(loc => loc.id === returnContext?.locationId);
  const lifetime = { controller: new AbortController(), dispose: null };
  activePlugin = lifetime;
  let lastSaved = JSON.stringify(levelState);
  let exitingLevel = false;
  const module = await import("./circuit-editor.js");
  if (activePlugin !== lifetime || lifetime.controller.signal.aborted ||
      !stillOnView(levelView, levelSession)) return;
  const ctx = Object.freeze({
    container: host, storyReplay,
    chapter: Object.freeze({ id: chapter.id, title: chapter.title, region: chapter.region }),
    level: Object.freeze({ ...spec, lineage: selectedLevel?.lineage || "器派" }),
    returnLabel: fromWorkshop ? '返回机关工坊'
      : fromScoreReview ? '返回原剧情房间'
      : selectedLevelId === 'ch1_binary_decoder' ? '返回玉匠铺'
      : returnContext?.questId && returnLocation?.name ? `返回${returnLocation.name}` : undefined,
    completionHint: fromWorkshop ? '正式成绩已经保存。返回工坊后，下一道机关将自动开放。'
      : fromScoreReview ? '重新练习已完成；返回原剧情房间即可继续任务。'
      : selectedLevelId === 'ch1_binary_decoder' ? '四种组合已通过，请返回玉匠铺，向玉匠回报。' : '',
    state: levelState,
    signal: lifetime.controller.signal,
    api: (method, path, body, options = {}) => {
      if (!stillOnView(levelView, levelSession)) throw new StaleOperationError();
      const request = api(method, path, body, {...options, authToken:levelSession.token});
      if (method !== "POST" || path !== `/api/levels/${encodeURIComponent(selectedLevelId)}/submit`) {
        return request;
      }
      return request.then(data => {
        if (!stillOnView(levelView, levelSession) || lifetime.controller.signal.aborted) return data;
        if (data.coinReward?.awarded || data.submission?.completed || data.completed) {
          api("GET", "/api/game/profile", undefined, {authToken:levelSession.token})
            .then(profile => {
              if (isAuthSnapshotCurrent(levelSession)) {
                applyGameProfile(profile, {showDelta: true});
              }
            })
            .catch(error => console.warn("铜钱余额暂未刷新", error));
        }
        // Keep the editor's native renderResult and submission cleanup intact.
        try {
          showCircuitResult({
            data, title:selectedLevel?.title || spec.title, signal:lifetime.controller.signal,
            returnLabel:fromWorkshop ? '返回机关工坊' : '返回房间',
            onDismiss:() => {
              const result = host.querySelector('.ce-result');
              if (result) result.hidden = true;
            },
            onReturn:async () => {
              if (lifetime.canLeave && !lifetime.canLeave()) return;
              try { await ctx.exit(); }
              catch (error) { window.alert(error.message || '返回失败，请重试'); }
            },
          });
        } catch (error) {
          console.warn("全屏结算不可用，保留原评测面板", error);
        }
        return data;
      });
    },
    saveProgress: async (state, checkpoint) => {
      if (!stillOnView(levelView, levelSession)) throw new StaleOperationError();
      if (storyReplay) return;
      const snapshot = JSON.stringify(state);
      const record = await saveChapter(chapterId, state, checkpoint, levelSession);
      if (!stillOnView(levelView, levelSession)) throw new StaleOperationError();
      if (state === levelState) lastSaved = snapshot;
      return record;
    },
    exit: async () => {
      if (!stillOnView(levelView, levelSession)) return;
      // circuit-editor.js has already checked canLeave() before calling this callback.
      if (exitingLevel || activePlugin !== lifetime) return;
      exitingLevel = true;
      try {
        await loadGame();
        if (!stillOnView(levelView, levelSession)) return;
        // Navigation remains available if task-status synchronization temporarily fails.
        try { if (!storyReplay) await syncFirstCircuitQuestCompletion(chapterId); }
        catch (error) { console.warn("电路任务进度暂未同步：", error); }
        if (activePlugin !== lifetime ||
            !stillOnView(levelView, levelSession)) return;
        // The saved questReturn is for NPC visits ONLY. Workshop and grade
        // replays each return to their own captured origin on this same login.
        if (fromWorkshop || fromScoreReview) {
          await cloudDescend(() => {
            if (activePlugin !== lifetime || !stillOnView(levelView, levelSession)) return;
            return fromWorkshop ? showWorkshop(workshopReturn, workshopVolumeId,
                workshopAlreadyCompleted ? null : selectedLevelId, selectedLevelId)
              : showRoom(chapterId, storyReviewLocationId, {reviewQuestId}, replaySession);
          }, {durationMs: 500});
        } else {
          // No changes to the existing, tested NPC room return path.
          const latestState = saved.get(chapterId)?.state || levelState;
          const restored = readQuestReturnContext(questGuideReturn || latestState.questReturn, {
            chapterId, levelId:selectedLevelId, locations:chapter.locations,
          });
          await cloudDescend(() => {
            if (activePlugin !== lifetime || !stillOnView(levelView, levelSession)) return;
            return showRoom(chapterId,
              (questGuideReturn && restored?.locationId) ||
                resolveReturnLocation(latestState, chapter, selectedLevelId), restored);
          }, {durationMs: 500});
        }
      } finally {
        exitingLevel = false;
      }
    },
  });
  try {
    const returned = await module.mount(ctx);
    const disposer = typeof returned === "function" ? returned :
      (returned && typeof returned.dispose === "function" ? () => returned.dispose() : null);
    if (activePlugin !== lifetime || lifetime.controller.signal.aborted ||
        !stillOnView(levelView, levelSession)) {
      if (disposer) disposer();
      return;
    }
    lifetime.dispose = disposer;
    const objective = host.querySelector?.('.ce-objective');
    if (objective) renderGlossaryText(objective, objective.textContent);
    if (returned && typeof returned.canLeave === "function") {
      lifetime.canLeave = returned.canLeave;
    }
  } catch (error) {
    if (!stillOnView(levelView, levelSession)) return;
    if (activePlugin === lifetime) {
      cleanupPlugin();
      page("电路编辑器加载失败");
      el("p", error.message || "编辑器初始化失败", root);
      button(fromWorkshop ? "返回机关工坊" : "返回房间", root,
        () => fromWorkshop ? showWorkshop(workshopReturn, workshopVolumeId,
             null, selectedLevelId)
          : fromScoreReview ? showRoom(chapterId, storyReviewLocationId, {reviewQuestId}, replaySession)
          : showRoom(chapterId, levelState.locationId));
    }
    throw error;
  }
}
function renderTable(parent, headers, items, { scoreDates = null } = {}) {
  if (!items.length) {
    el("p", "暂无记录", parent);
    return;
  }
  const table = el("table", undefined, parent);
  const tr = el("tr", undefined, el("thead", undefined, table));
  for (const title of headers) el("th", title, tr);
  const tbody = el("tbody", undefined, table);
  for (const [rowIndex, row] of items.entries()) {
    const entry = el("tr", undefined, tbody);
    for (const [columnIndex, value] of row.entries()) {
      const cell = el("td", String(value ?? ""), entry);
      if (typeof value === "number") cell.className = "number-cell";
      if (scoreDates && columnIndex === 4) cell.classList.add("score-count-centered");
      if (scoreDates && columnIndex === 5 && scoreDates[rowIndex]) {
        cell.title = `完成日期：${scoreDates[rowIndex]}`;
      }
    }
  }
  return table;
}
function gradeCountLabel(record) {
  if (!Number.isInteger(record.bestPassedCount) ||
      !Number.isInteger(record.totalCount)) {
    return "旧版演示未记录组数";
  }
  return `${record.bestPassedCount}/${record.totalCount} ${record.unit}`;
}
function formatCompletionDuration(record) {
  // The personal scores endpoint must return the duration in its FIRST reply.
  // Do not fetch again or mutate the table later.
  if (!Object.prototype.hasOwnProperty.call(record, "completionDurationSeconds")) {
    return "接口未提供";
  }
  const value = record.completionDurationSeconds;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "—"; // Old / unsuccessful result: no actual completion duration.
  }
  if (value < 1) return "不足 1 秒";
  const rounded = Math.round(value);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;
  if (hours) return `${hours} 小时 ${minutes} 分 ${seconds} 秒`;
  if (minutes) return `${minutes} 分 ${seconds} 秒`;
  return `${seconds} 秒`;
}
async function showMyScores() {
  const session = getAuthSnapshot();
  const navigation = beginNavigation();
  const returnTo = pendingScoresReturnTo || showHome;
  pendingScoresReturnTo = null;
  // One request, one render. Date remains available as a cell tooltip.
  let reply;
  try {
    reply = await api("GET", "/api/circuit/results/mine");
  } catch (error) {
    if (!stillNavigating(navigation, session)) return;
    throw error;
  }
  if (!stillNavigating(navigation, session)) return;
  const records = Array.isArray(reply.results) ? reply.results : [];
  page("", "scores");
  renderResultsHeader("成绩", returnTo);
  // 成绩直接显示在凤鸟背景上，不再创建装饰底板或纸质容器。
  // 保留真实接口、表格字段与独立滚动；仅在需要时横向滚动表格。
  const content = el("main", undefined, root);
  content.className = "scores-content";
  content.setAttribute("aria-label", "个人成绩");
  const scroller = el("div", undefined, content);
  scroller.className = "scores-scroll";
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", "关卡成绩记录（可滚动查看）");
  if (!records.length) {
    const empty = el("p", "暂无已提交成绩。", scroller);
    empty.className = "scores-empty";
  } else {
    renderTable(scroller,
      ["章节", "关卡", "状态", "最佳通过组数/步数", "提交次数", "完成用时"],
      records.map((record) => [
        record.chapterTitle, record.levelTitle, record.status,
        gradeCountLabel(record),
        record.submissionCount, formatCompletionDuration(record),
      ]), { scoreDates: records.map((record) => record.completedDate || record.completedAt || null) });
  }
}
// 顶栏跳转到成绩页时，来源页的返回目标先暂存于此（showMyScores 保持零参签名）。
// 声明紧挨 showMyScores 之后：仓库的导航生命周期测试按函数区间截取源码运行，
// 声明放远了它截不到，会误报未定义。
let pendingScoresReturnTo = null;
// 从地图任务书或别的房间点「重温对白 / 重温本场」时，先记下意图，
// 进入任务所在房间后由 showRoom 交给房间接着打开。
let pendingRoomReview = null;
async function boot() {
  // Visiting the site always starts with the scenic entry screen.
  // Existing sessions are verified before the entry button can lead to Home.
  if (!hasToken()) { showLanding(); return; }
  const session = getAuthSnapshot();
  const bootView = viewGeneration;
  try {
    const reply = await api("GET", "/api/auth/me", undefined, {authToken:session.token});
    if (!stillOnView(bootView, session)) return;
    me = reply.user;
    if (me.needsPasswordSetup) {
      clearToken();
      me = null;
      showLanding();
      return;
    }
    await loadGame();
    if (!stillOnView(bootView, session)) return;
    showLanding();
  } catch (error) {
    // Superseded reads are not authentication failures.
    if (error?.code === 'STALE_OPERATION') return;
    // A late boot failure must never clear a token or replace a newer page.
    if (!stillOnView(bootView, session)) return;
    clearToken();
    progressQueue.invalidatePending();
    me = null;
    showLanding();
  }
}
boot();
