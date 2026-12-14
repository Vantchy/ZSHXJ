// Main characters always keep their own standing art and expression portraits.
const protagonists = {hai:'\u4ea5', zi:'\u5b50', chou:'\u4e11', yin:'\u5bc5', mao:'\u536f'};
export function protagonistId(actor = {}) {
  return Object.keys(protagonists).find(id => actor.id === id || actor.name === protagonists[id]) || null;
}
const characterGroups = {
  "artisan-chui": 1,
  "diviner-zhen": 2,
  "old-woman": 3,
  "yangcheng-general": 1,
  "yangcheng-officer": 2,
  "yangcheng-scout": 3,
  "yangcheng-sentry": 1,
  "yangcheng-guard": 1,
  "yangcheng-messenger": 3,
  "yin-zhong": 1,
  "yin-zhongyan": 2,
  "yin-xubo": 3,
  "yin-fangshu": 1,
  "yin-scout": 2,
  "yin-chief": 2,
  "yin-tang": 1,
  "yin-qingyi": 2,
  "yin-scribe": 3,
  "yin-guard": 1,
  "yin-messenger": 1,
  "mao-linniang": 3,
  "mao-sui": 1,
  "mao-he": 2,
  "mao-tianshen": 3,
  "mao-dubo": 1
};
const nameGroups = {
  "玉匠垂": 1,
  "老贞": 2,
  "老妇": 3,
  "将军": 1,
  "军吏": 2,
  "斥候": 2,
  "哨兵": 1,
  "守卒": 1,
  "信使": 3,
  "钟": 1,
  "仲岩": 2,
  "胥伯": 3,
  "方叔": 1,
  "一位首领": 2,
  "汤": 1,
  "青衣女子": 2,
  "书吏": 3,
  "亲兵": 1,
  "传令兵": 1,
  "蔺娘": 3,
  "穗": 1,
  "禾": 2,
  "田婶": 3,
  "渡伯": 1
};
const locationGroups = {
  "gate-road": 1,
  "mengjin-jade-courtyard": 1,
  "mengjin-diviner-residence": 2,
  "taosi-old-academy-return": 3,
  "yangcheng-valley-deception": 2,
  "yangcheng-camp-assault": 1,
  "yangcheng-camp-supply": 2,
  "yangcheng-valley-bivouac": 1,
  "yangcheng-watch-night": 1,
  "yangcheng-camp-seal": 3,
  "yin-zhongcun-tent": 1,
  "yin-zhenxun-road": 2,
  "yin-jingbo-meeting": 3,
  "yin-jingbo-peach-dusk": 2,
  "yin-jingbo-peach-night": 2,
  "yin-jingbo-accounts": 3,
  "yin-jingbo-peach-cla": 2,
  "yin-zhenxun-hq-exam": 1,
  "yin-jingbo-peach-vow": 2,
  "yin-zhenxun-hq-war": 2,
  "yin-zhenxun-hq-insight": 3,
  "yin-jingbo-peach-wait": 1,
  "yin-zhenxun-hq-death": 1,
  "mao-jingbo-peach-return": 3,
  "mao-courtyard-day": 3,
  "mao-study-day": 1,
  "mao-ferry-dusk": 1,
  "mao-study-night": 1
};
function registryRecord(actor, characters) {
  if (!actor || !characters) return null;
  const entries = Array.isArray(characters) ? characters : Object.values(characters);
  if (actor.id) {
    const byId = Array.isArray(characters) ? entries.find(item => item.id === actor.id) : characters[actor.id];
    if (byId) return byId;
  }
  if (actor.name) return entries.find(item => item.name === actor.name) || null;
  return null;
}
export function npcArtForLocation(locationId, actor, characters = {}) {
  if (protagonistId(actor)) return null;
  const record = registryRecord(actor, characters);
  if (record && record.scenePortrait) {
    return {full: record.scenePortrait, portrait: record.dialoguePortrait || undefined};
  }
  const group = (actor && (characterGroups[actor.id] || nameGroups[actor.name]))
    || locationGroups[locationId];
  if (!group) return null;
  return {full:`/assets/room/actors/npc-${group}-full${group === 2 ? ' ' : ''}.webp`,portrait:`/assets/room/actors/npc-${group}-portrait.webp`};
}
export function dialogueArtForSpeaker(locationId, speaker = {}, characters = {}) {
  const id = protagonistId(speaker);
  if (id) return {...speaker, id, hidePortrait:false};
  // 旁白、提示、算稿、旧信这类不是人物的说话人没有头像：名字既不在登记表里，
  // 也不在已知 NPC 名字表里时，直接隐藏头像，不再按地点分组硬配一张图。
  const hasIdentity = Boolean(speaker.id || speaker.characterId || speaker.portrait);
  if (!hasIdentity && speaker.name &&
      !registryRecord(speaker, characters) && !nameGroups[speaker.name]) {
    return {...speaker, hidePortrait:true};
  }
  const art = npcArtForLocation(locationId, speaker, characters);
  return {...speaker, ...(art ? {portrait:art.portrait, hidePortrait:false} : {hidePortrait:!speaker.id && !speaker.portrait})};
}
