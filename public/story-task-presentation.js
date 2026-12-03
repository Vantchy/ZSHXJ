import {questPrerequisitesSatisfied} from './task-model.js';
import {syncMainlineHud} from './zshxj-mainline-hud.js?v=1';
/** UI-only classification; quest IDs, saved progress, grades never change. */
const PLACEHOLDER_IDS=new Set(['main','side-test']);
const OPTIONAL_IDS=new Set(['taosi-nand-first','yin-cla']);
const isOptional=quest=>quest?.displayRoute==='side'||OPTIONAL_IDS.has(quest?.id);

export function isPlaceholderQuest(quest) {
  return !quest || PLACEHOLDER_IDS.has(quest.id) && quest.locationId === 'gate-road';
}
export function questDisplayCategory(quest,chapter) {
  if(isPlaceholderQuest(quest))return null;
  if(quest?.id==='binary-decoder' || quest?.locationId==='gate-road')return 'practice';
  if(chapter?.questTargets?.[quest.id]?.scene)return 'story';
  return quest?.completion?.mode==='official-circuit'?'practice':'story';
}
export function visibleTaskEntries(chapter,state) {
  const main=chapter?.quests?.main;
  const sides=chapter?.quests?.side||[];
  const entries=[...(main?[{key:'main',quest:main,progress:state?.tasks?.main}]:[]),
    ...sides.map((quest,i)=>({key:'side:'+(quest.id??i),quest,
      progress:state?.tasks?.side?.[quest.id]}))]
    .map(t=>({...t,category:questDisplayCategory(t.quest,chapter)}))
    .filter(t=>t.category==='story')
    .filter(t=>['accepted','completed','submitted'].includes(t.progress?.status) ||
      questPrerequisitesSatisfied(chapter,state,t.quest));
  syncMainlineHud(chapter,state,entries);
  return entries;
}
export function selectVisibleTaskKey(tasks,preferredKey,state,chapter,locationId) {
  if(tasks.some(t=>t.key===preferredKey))return preferredKey;
  const main=tasks.filter(t=>t.category==='story' && !isOptional(t.quest));
  const local=main.find(t=>t.quest.locationId===locationId &&
    t.progress?.status!=='submitted');
  if(local)return local.key;
  const next=main.find(t=>t.progress?.status!=='submitted' &&
    (t.quest.prerequisites||[]).every(id=>state?.tasks?.side?.[id]?.status==='submitted'));
  return (next||main[0]||tasks[0])?.key||'';
}
