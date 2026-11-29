/** Resolve actors from authored location placements, preserving V8 lone NPC.
 *
 * Patch: when an NPC would otherwise return an empty legacy dialogue box,
 * give them one brief scene-specific fallback line. Scripted/quest/review
 * dialogue always takes precedence in room.js. Character IDs, quests,
 * positions and progress writes remain untouched.
 */
import {ROOM_NPC_X} from './room-world.js';
import {sceneConfig} from './quest-scene.js';
import {
  npcIdleRecord, registerNpcIdleFallback, installNpcIdlePortraits
} from './npc-idle-lines.js';

export function sceneQuestsAtLocation(chapter, locationId) {
  return [chapter?.quests?.main, ...(chapter?.quests?.side || [])]
    .filter(quest => sceneConfig(chapter, quest, locationId));
}

export function createRoomActors(chapter, location, characters = {}) {
  installNpcIdlePortraits();
  const quests = sceneQuestsAtLocation(chapter, location?.id);
  const slots = Array.isArray(location?.characterPlacements) &&
    location.characterPlacements.length ? location.characterPlacements : null;
  if (!slots) {
    const id = location?.characterId || 'legacy-npc';
    const name = location?.npc || chapter?.npc || '人物';
    const supplied = location?.npcLine || chapter?.npcLine || '';
    const authored = typeof supplied === 'string' ? supplied : '';
    const hasAuthored = Boolean(authored.trim());
    const idle = !hasAuthored && !location?.dialogueId
      ? npcIdleRecord(location?.id, id, name) : null;
    if (idle) registerNpcIdleFallback(location.id, id, idle);
    return [{
      id,
      name,
      x: ROOM_NPC_X,
      questId: quests.length === 1 ? quests[0].id : null,
      dialogueId: location?.dialogueId || null,
      npcLine: hasAuthored ? authored : idle?.text || '',
    }];
  }
  const bound = new Set(slots.map(slot => slot.questId).filter(Boolean));
  const unassignedScene = quests.length === 1 && !bound.has(quests[0].id)
    ? quests[0] : null;
  const primary = unassignedScene && (
    slots.find(slot => characters?.[slot.characterId]?.name === (location?.npc || chapter?.npc)) ||
    slots[0]
  );
  return slots.map(slot => {
    const id = slot.characterId;
    const name = characters?.[id]?.name || id;
    // Do not substitute for a configured story dialogue, a nonempty authored
    // line, or another active quest's dialogue. room.js still handles all
    // official dialogue and quest transitions.
    const authored = typeof slot.npcLine === 'string' ? slot.npcLine : '';
    const hasAuthored = Boolean(authored.trim());
    const idle = !hasAuthored && !slot.dialogueId
      ? npcIdleRecord(location?.id, id, name) : null;
    if (idle) registerNpcIdleFallback(location.id, id, idle);
    return {
      id,
      name,
      x: slot.x,
      questId: slot.questId || (primary === slot ? unassignedScene?.id : null),
      dialogueId: slot.dialogueId || null,
      npcLine: hasAuthored ? authored : idle?.text || '',
    };
  });
}

export function actorForQuest(actors, questId) {
  return actors.find(actor => actor.questId === questId) || null;
}

export function closestActor(actors, x, limit = Infinity) {
  let nearest = null;
  let best = limit;
  for (const actor of actors) {
    const distance = Math.abs(x - actor.x);
    if (distance <= best && (distance < best || !nearest)) {
      nearest = actor;
      best = distance;
    }
  }
  return nearest;
}
