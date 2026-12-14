import {createRoom} from './room.js?v=scene-continuous-20261210';

// Use the production room renderer, not a second implementation of its dialogue UI.
const [base, story, registry] = await Promise.all([
  fetch('/gold-scene-chapter.json').then(r => r.json()),
  fetch('/story/ch1.json').then(r => r.json()),
  fetch('/story/characters.json').then(r => r.json()),
]);
const locations = new Map(story.locations.map(item => [item.id, item]));
const chapter = {...base, questTargets: base.questTargets ?? story.questTargets ?? {},
  dialogues: base.dialogues?.length ? base.dialogues : story.dialogues,
  locations: base.locations.map(item => ({...item, ...locations.get(item.id)}))};
const location = chapter.locations.find(item => item.id === 'mengjin-jade-courtyard');
const characters = Object.fromEntries([...story.characters, ...(registry.characters || [])].map(item => [item.id, item]));
const host = document.querySelector('#app');
let dispose;
function start() {
  dispose?.();
  host.replaceChildren();
  const state = {schemaVersion:2, roomId:'ch1-room', position:{x:location.spawnX ?? 180},
    inventory:[], dialogues:[], flags:{}, circuits:{}, code:''};
  dispose = createRoom({host, chapter:{...chapter, npc:location.npc || chapter.npc,
    npcLine:location.npcLine ?? chapter.npcLine, room:location.roomTitle || location.name},
    state, location, characters,
    returnContext:{catalogEntryId:'mengjin-workshop-opening'},
    // Preview state stays in memory; no player progress or account is accessed.
    onSave:async () => ({}), onHome:() => {window.location.href='/';},
    onExit:start, onWorldMap:start, onError:error => {console.error(error);},
  });
}
await document.fonts.ready;
start();
window.addEventListener('pagehide', () => dispose?.(), {once:true});
