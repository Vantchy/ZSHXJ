import {questBookPlainTitle} from './quest-book-display.js?v=chapter-ui-7';
import {firstIncompleteFlowStep} from './quest-flow.js';
import {currentTestStep, normalizeQuestProgress, questPrerequisitesSatisfied} from './task-model.js';
import {resolveQuestDestination} from './quest-navigation.js';
import {CHAPTER_ONE_REGIONS} from './chapter-one-region-maps.js';
import {isOptional} from './zshxj-mainline-hud.js?v=1';
const sideFold = new WeakMap();

function regionTitle(region) {
  return region?.title.split('（', 1)[0] || '';
}

function taskRegion(chapter, locationId, location) {
  if (chapter.id !== 'ch1' || !locationId) return '';
  const exact = CHAPTER_ONE_REGIONS.find(region =>
    region.hotspots.some(spot => spot.locationId === locationId));
  if (exact) return regionTitle(exact);

  const placePrefix = location?.name?.split(/[·：:（(]/, 1)[0];
  const named = CHAPTER_ONE_REGIONS.find(region => regionTitle(region) === placePrefix);
  if (named) return regionTitle(named);

  const parts = locationId.split('-');
  const prefix = ['yin', 'mao'].includes(parts[0]) ? parts.slice(0, 2).join('-') : parts[0];
  const byPrefix = CHAPTER_ONE_REGIONS.find(region =>
    region.id === prefix || region.hotspots.some(spot => spot.locationId.startsWith(prefix + '-')));
  return regionTitle(byPrefix);
}

function taskMeta(chapter, quest, current, route) {
  const levelId = route?.target?.type === 'level' ? route.target.id :
    quest.levelId || current?.levelId || current?.condition?.levelId || quest.completion?.levelIds?.[0];
  const levels = chapter.levels || [];
  const index = levelId ? levels.findIndex(level => level.id === levelId) : -1;
  const locationId = route?.locationId || quest.locationId;
  const location = chapter.locations?.find(item => item.id === locationId);
  const region = taskRegion(chapter, locationId, location);
  const place = location?.card || location?.name || '';
  return {
    chapter: chapter.order ? `第 ${chapter.order} 章` : chapter.title || '',
    level: index >= 0 ? `第 ${index + 1} 关` : '剧情',
    levelTitle: index >= 0 ? levels[index].title || '' : '',
    region,
    place,
  };
}


export function sidebarGuideModel(chapter, state, entry) {
  if (!entry) return null;
  const {quest} = entry;
  const progress = entry.progress || normalizeQuestProgress(null, quest);
  const steps = quest.steps || [];
  const finished = ['completed', 'submitted'].includes(progress.status);
  const current = finished ? null :
    firstIncompleteFlowStep(progress, quest) || currentTestStep(quest, progress);
  const locationId = quest.locationId;
  const location = chapter.locations?.find(item => item.id === locationId);
  const unlocked = questPrerequisitesSatisfied(chapter, state, quest) &&
    questPrerequisitesSatisfied(chapter, state, {prerequisites: location?.entryPrerequisites});
  let route = null;
  if (!unlocked) route = {reason:'请先完成前置任务'};
  else if (!finished && location) {
    route = resolveQuestDestination({
      entry:{quest, progress}, chapter, state, locationId, canGoToLevel:true,
    });
    if (route.target?.type === 'level' &&
        (progress.status !== 'accepted' || current && route.stepId !== current.id)) {
      route = {reason:'请先完成前序对话'};
    }
  }
  return {
    count: steps.filter(step => progress.steps?.[step.id]?.status === 'done').length,
    total: steps.length,
    rows: steps.map(step => ({
      title:step.title,
      done:progress.steps?.[step.id]?.status === 'done',
      current:step.id === current?.id,
    })),
    route,
    meta: taskMeta(chapter, quest, current, route),
  };
}

export function sidebarSideGuides(chapter, state, entries) {
  return entries
    .filter(entry => entry.category === 'story' && isOptional(entry) &&
      entry.progress?.status !== 'submitted' &&
      questPrerequisitesSatisfied(chapter, state, entry.quest))
    .map(entry => {
      const model = sidebarGuideModel(chapter, state, entry);
      return {
        questId:entry.quest.id,
        title:entry.quest.title,
        place:chapter.locations?.find(location => location.id === entry.quest.locationId)?.name ||
          model.meta.place,
        status:entry.progress && entry.progress.status !== 'not-accepted'
          ? `${model.count}/${model.total} 步` : '可接取',
        route:model.route,
      };
    });
}

export function replayGuide(chapter, state, current) {
  if (current) return null;
  const {main, side = []} = chapter.quests || {};
  const completed = [main, ...side].some(q => q && chapter.questTargets?.[q.id]?.scene &&
    (q === main ? state.tasks?.main : state.tasks?.side?.[q.id])?.status === 'submitted');
  return completed ? {title:'已通关 · 可重温剧情', hint:'在任务书中回顾已完成的对白与关卡。'} : null;
}

export function activeReplayGuideModel(chapter, state, scene, {currentEntryId = null} = {}) {
  if (!scene?.completed || !scene.entries?.length) return null;
  const {main, side = []} = chapter.quests || {};
  const quest = [main, ...side].find(q => q && q.id === scene.questId);
  if (!quest) return null;
  const progress = quest === main ? state.tasks?.main : state.tasks?.side?.[quest.id];
  if (progress?.status !== 'submitted') return null;
  const level = scene.entries.find(entry => entry.kind === 'level');
  return {
    title:questBookPlainTitle(quest),
    summary:'重温步骤',
    meta:taskMeta(chapter, quest, null, {locationId:scene.locationId,
      target:level && {type:'level', id:level.targetId}}),
    steps:scene.entries.map(({stepId,title,kind,targetId}) => ({
      stepId, title, kind, targetId, active:kind === 'dialogue' && targetId === currentEntryId,
    })),
  };
}

export function renderSidebarGuide(host, model, {navigate, busy = () => false, map, replay, activeReplay, sides = []} = {}) {
  const document = host.ownerDocument || globalThis.document;
  const wasOpen = host.querySelector('details.sidebar-guide')?.open ?? true;
  const previousSides = host.querySelector('details.sidebar-guide-sides');
  if (previousSides) sideFold.set(host, previousSides.open);
  const details = document.createElement('details');
  details.className = 'sidebar-guide';
  details.open = wasOpen;
  const summary = document.createElement('summary');
  summary.textContent = activeReplay ? activeReplay.summary : replay ? '剧情回顾' : model?.total ? `${model.count}/${model.total} 步` : '步骤指引';
  details.append(summary);
  const metadata = (activeReplay || model)?.meta;
  if (metadata) {
    const {chapter, level, levelTitle, region, place} = metadata;
    const meta = document.createElement('div');
    meta.className = 'sidebar-guide-meta';
    const badge = document.createElement('p');
    badge.textContent = [chapter, level].filter(Boolean).join(' · ');
    if (levelTitle) badge.title = levelTitle;
    meta.append(badge);
    if (region || place) {
      const location = document.createElement('p');
      const label = region && place && !place.startsWith(region)
        ? `${region} · ${place}` : place || region;
      location.textContent = `${region ? '地图' : '地点'}：${label}`;
      meta.append(location);
    }
    details.append(meta);
  }
  if (activeReplay) {
    const {steps, onSelectStep, onList, onExit} = activeReplay;
    const list = document.createElement('ol');
    list.className = 'sidebar-replay-steps';
    for (const step of steps) {
      const item = document.createElement('li');
      const select = action((step.kind === 'level' ? '关卡 · ' : '对白 · ') + step.title,
        () => onSelectStep(step));
      if (step.active) {
        select.className = 'is-current';
        select.setAttribute('aria-current','step');
      }
      item.append(select);
      list.append(item);
    }
    details.append(list, action('重温列表',onList), action('退出重温',onExit));
    host.replaceChildren(details);
    return;
  }
  if (model?.rows.length) {
    const list = document.createElement('ol');
    for (const row of model.rows) {
      const item = document.createElement('li');
      item.className = row.done ? 'is-done' : row.current ? 'is-current' : '';
      if (row.current) item.setAttribute('aria-current', 'step');
      item.textContent = row.done ? `✓ ${row.title}` : row.title;
      list.append(item);
    }
    details.append(list);
  }
  if (model?.route?.reason) {
    const note = document.createElement('p');
    note.textContent = model.route.reason;
    details.append(note);
  }
  function action(label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    const blocked = activeReplay ? activeReplay.busy : busy;
    button.addEventListener('click', () => { if (!blocked?.()) handler(); });
    return button;
  }
  if (replay) {
    const hint = document.createElement('p');
    hint.textContent = replay.hint;
    details.append(hint);
    if (replay.spot) details.append(action('重温本场', replay.spot));
    details.append(action('打开任务书', replay.book));
  }
  const target = model?.route?.target;
  if (target) {
    details.append(action(target.type === 'level' ? '进入关卡' : '前往剧情', navigate));
  } else if (model?.route?.reason) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '前往下一步';
    button.disabled = true;
    details.append(button);
  }
  host.replaceChildren(details);
  if (sides.length) {
    const sideDetails = document.createElement('details');
    sideDetails.className = 'sidebar-guide-sides';
    sideDetails.open = sideFold.get(host) ?? true;
    const heading = document.createElement('summary');
    heading.textContent = `支线任务 (${sides.length})`;
    sideDetails.append(heading);
    const list = document.createElement('ul');
    list.className = 'sidebar-guide-side-list';
    for (const side of sides) {
      const row = document.createElement('li');
      const text = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = side.title;
      const info = document.createElement('small');
      info.textContent = [side.place, side.status].filter(Boolean).join(' · ');
      text.append(title, info);
      row.append(text);
      const target = side.route?.target;
      if (target) {
        row.append(action(target.type === 'level' ? '进入关卡' : '前往剧情',
          () => navigate(side.questId)));
      }
      list.append(row);
    }
    sideDetails.append(list);
    host.append(sideDetails);
  }
  if (map) host.append(action('地图', map));
}
