/**
 * First chapter quest book: existing artwork, explicit 主线 / 支线 sections.
 * Serialization and official grades stay in the original tasks.side storage.
 */
import {questPrerequisitesSatisfied} from './task-model.js';

const EARTHLY_BRANCHES=['亥','子','丑','寅','卯','辰','巳','午','未','申','酉','戌'];
const NUMERALS=['零','一','二','三','四','五','六','七','八','九','十'];
const numeral=n=>n<=10?NUMERALS[n]:n<20?`十${NUMERALS[n-10]}`:String(n);
const OPTIONAL_IDS=new Set(['taosi-nand-first','yin-cla']);

export const questBookIsOptional=quest=>
  quest?.displayRoute==='side' || OPTIONAL_IDS.has(quest?.id);

function questBookSourceBranch(quest) {
  const title=String(quest?.title||'');
  if (/^孟津主线[·：:\s]/.test(title) ||
      /^mengjin-(?:jade|diviner|school)/.test(quest?.id||''))return '亥';
  const branch=title.match(/^([亥子丑寅卯辰巳午未申酉戌])时[·：:\s]/)?.[1];
  if(branch)return branch;
  if(quest?.id==='taosi-chou-handoff' || quest?.id==='taosi-nand-first')return '丑';
  if(/^(taosi-three-pages|yanwei-)/.test(quest?.id||''))return '子';
  return '其他';
}
export function questBookBranch(quest){
  const branch=quest?.displayBranch || questBookSourceBranch(quest);
  return branch==='其他'?'寅':branch;
}
export function questBookPlainTitle(quest) {
  return String(quest?.title||'未命名任务')
    .replace(/^(?:主线|支线)[：:]\s*/,'')
    .replace(/^孟津主线\s*[·：:]\s*/,'')
    .replace(/^[亥子丑寅卯辰巳午未申酉戌]时\s*结局\s*[·：:]\s*/,'')
    .replace(/^[亥子丑寅卯辰巳午未申酉戌]时\s*[·：:]\s*/,'')
    .replace(/^(?:孟津|陶寺|嫣沩|阳城|钟村|斟鄩|景亳|西麓山居)(?:[·、，:：\s]+|$)/,'')
    .replace(/^(?:器派)?旧学舍(?=重归|归来|夜制)/,'')
    .replace(/^其[零一二三四五六七八九十百千\d]+\s*[·：:]\s*/,'')
    .replace(/^第[一二三四五六七八九十百\d]+场\s*/,'')
    .replace(/[（(]\s*[日夜]\s*[）)]/g,'')
    .trim();
}
export function questBookDescription(quest,chapter) {
  const description=String(quest?.description||'').trim();
  if(!description)return '';
  const scene=chapter?.locations?.find(item=>item.id===quest?.locationId);
  const scenePlace=String(scene?.name||'').split(/[·、，:：\s（(]/,1)[0];
  const known=['孟津','陶寺','嫣沩','阳城','钟村','斟鄩','景亳','西麓山居'];
  const fromScene=known.includes(scenePlace)?scenePlace:'';
  const location=String(quest?.locationId||'');
  const fromId=Object.entries({
    'mengjin-':'孟津','taosi-':'陶寺','yanwei-':'嫣沩',
    'yangcheng-':'阳城','yin-zhongcun-':'钟村',
    'yin-zhenxun-':'斟鄩','yin-jingbo-':'景亳',
    'mao-jingbo-':'景亳','mao-':'西麓山居',
  }).find(([prefix])=>location.startsWith(prefix))?.[1];
  const city=fromScene||fromId||
    (quest?.id==='taosi-chou-handoff'?'陶寺':'')||
    (quest?.id==='binary-decoder'?'孟津':'');
  if(!city)return description;
  const body=description.replace(/^(?:孟津|陶寺|嫣沩|阳城|钟村|斟鄩|景亳|西麓山居)[，,、:：\s]+/,'');
  return `${city}，${body}`;
}

/** Preserve independent serial numbering within each branch and section. */
function grouped(tasks,optional) {
  const branches=new Map();
  const seen=new Set();
  for(const entry of tasks.filter(item=>item.category==='story' &&
        questBookIsOptional(item.quest)===optional)) {
    const identity=entry.quest?.id||entry.key;
    if(seen.has(identity))continue;
    seen.add(identity);
    const source=questBookSourceBranch(entry.quest);
    const branch=questBookBranch(entry.quest);
    if(!branches.has(branch))branches.set(branch,[]);
    const entries=branches.get(branch);
    const isEnding=!optional && (source==='其他' ||
      /^寅时\s*[·：:]\s*结局/.test(entry.quest?.title||''));
    const number=entries.filter(item=>!item.isEnding).length+1;
    const title=questBookPlainTitle(entry.quest);
    const displayTitle=isEnding?`结局·${title}`:`其${numeral(number)}·${title}`;
    entries.push({...entry,isEnding,
      displayTitle:optional?`${displayTitle}`:displayTitle});
  }
  return [...branches].sort((a,b)=>
    (EARTHLY_BRANCHES.indexOf(a[0])<0?999:EARTHLY_BRANCHES.indexOf(a[0]))-
    (EARTHLY_BRANCHES.indexOf(b[0])<0?999:EARTHLY_BRANCHES.indexOf(b[0]))
  ).map(([branch,entries])=>({branch,entries}));
}
export const questBookStoryGroups=tasks=>grouped(tasks,false);
export const questBookSideGroups=tasks=>grouped(tasks,true);
export function questBookDisplayTitle(entry,tasks){
  for(const section of [questBookStoryGroups(tasks),questBookSideGroups(tasks)]){
    for(const group of section){
      const found=group.entries.find(item=>item.key===entry?.key);
      if(found)return found.displayTitle;
    }
  }
  return questBookPlainTitle(entry?.quest);
}
/** The current-quest arrow only follows main story, never optional circuits. */
export function questBookCurrentKey(tasks,chapter,state,locationId=null){
  const story=tasks.filter(item=>item.category==='story' &&
    !questBookIsOptional(item.quest));
  const open=item=>item.progress?.status!=='submitted';
  const eligible=item=>questPrerequisitesSatisfied(chapter,state,item.quest);
  return (story.find(item=>open(item)&&item.quest.locationId===locationId&&
       ['accepted','completed'].includes(item.progress?.status)) ||
    story.find(item=>open(item)&&['accepted','completed'].includes(item.progress?.status)) ||
    story.find(item=>open(item)&&item.quest.locationId===locationId&&eligible(item)) ||
    story.find(item=>open(item)&&eligible(item)) || null)?.key||'';
}

export function renderQuestBookGroups({
  container,tasks,selectedKey,currentKey,expandedBranches,onSelect
}){
  const make=(tag,cls,text,parent)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!==undefined)node.textContent=text;
    if(parent)parent.append(node);
    return node;
  };
  const image=(parent,name,cls)=>{
    const node=make('img',cls,undefined,parent);
    node.src='/assets/quests/'+name;node.alt='';
    node.setAttribute('aria-hidden','true');
    return node;
  };
  const heading=(title,parent)=>{
    const header=make('div','room-quest-group-heading',undefined,parent);
    image(header,'quest-group-marker.webp','room-quest-group-icon');
    make('strong','',title,header);
  };
  const taskButton=(entry,parent,title)=>{
    const active=entry.key===selectedKey;
    const current=entry.key===currentKey;
    const button=make('button','room-quest-task'+(active?' is-selected':'')+
      (current?' is-current-quest':''),title,parent);
    button.type='button';button.title=title;
    button.dataset.questId=entry.quest.id;
    button.setAttribute('aria-current',String(active));
    if(current)button.setAttribute('aria-label',`${title}，当前任务`);
    button.addEventListener('click',()=>onSelect(entry));
    return button;
  };
  function drawSection(title,groups,kind){
    if(!groups.length)return;
    const block=make('section','room-quest-group '+kind,undefined,container);
    heading(title,block);
    for(const {branch,entries} of groups){
      const key=kind==='room-quest-side'?`side:${branch}`:branch;
      const wrapper=make('div','room-quest-branch',undefined,block);
      const expanded=expandedBranches.has(key);
      const isCurrent=entries.some(entry=>entry.key===currentKey);
      const toggle=make('button','room-quest-branch-button'+
        (isCurrent?' is-current-branch':''),branch,wrapper);
      toggle.type='button';toggle.setAttribute('aria-expanded',String(expanded));
      toggle.setAttribute('aria-label',`${branch}，${expanded?'收起':'展开'}任务`);
      const detail=make('div','room-quest-branch-list'+(expanded?'':' is-collapsed'),undefined,wrapper);
      detail.setAttribute('aria-hidden',String(!expanded));detail.inert=!expanded;
      toggle.addEventListener('click',()=>{
        const next=!expandedBranches.has(key);
        if(next)expandedBranches.add(key);else expandedBranches.delete(key);
        toggle.setAttribute('aria-expanded',String(next));
        toggle.setAttribute('aria-label',`${branch}，${next?'收起':'展开'}任务`);
        detail.classList.toggle('is-collapsed',!next);
        detail.setAttribute('aria-hidden',String(!next));detail.inert=!next;
      });
      for(const entry of entries)taskButton(entry,detail,entry.displayTitle);
    }
  }
  drawSection('剧情主线',questBookStoryGroups(tasks),'room-quest-story');
  drawSection('支线任务',questBookSideGroups(tasks),'room-quest-side');
  const practice=tasks.filter(entry=>entry.category==='practice');
  if(practice.length){
    const block=make('section','room-quest-group room-quest-practice',undefined,container);
    heading('教学练习',block);
    for(const entry of practice)taskButton(entry,block,questBookPlainTitle(entry.quest));
  }
}
