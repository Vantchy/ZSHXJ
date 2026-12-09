import {firstIncompleteFlowStep} from './quest-flow.js';
import {currentTestStep, normalizeQuestProgress, questPrerequisitesSatisfied} from './task-model.js';
import {resolveQuestDestination} from './quest-navigation.js';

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
