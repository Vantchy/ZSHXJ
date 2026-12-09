import {firstIncompleteFlowStep} from './quest-flow.js';
import {currentTestStep, normalizeQuestProgress, questPrerequisitesSatisfied} from './task-model.js';
import {resolveQuestDestination} from './quest-navigation.js';
import {CHAPTER_ONE_REGIONS} from './chapter-one-region-maps.js';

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

export function renderSidebarGuide(host, model, {navigate, busy = () => false, map} = {}) {
  const document = host.ownerDocument;
  const wasOpen = host.querySelector('details')?.open ?? true;
  const details = document.createElement('details');
  details.className = 'sidebar-guide';
  details.open = wasOpen;
  const summary = document.createElement('summary');
  summary.textContent = model?.total ? `${model.count}/${model.total} 步` : '步骤指引';
  details.append(summary);
  if (model?.meta) {
    const {chapter, level, levelTitle, region, place} = model.meta;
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
    button.addEventListener('click', () => { if (!busy()) handler(); });
    return button;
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
  if (map) host.append(action('地图', map));
}
