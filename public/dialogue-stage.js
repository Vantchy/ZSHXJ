import {protagonistId, npcArtForLocation, dialogueArtForSpeaker} from './npc-art.js';

export function fullArtForSpeaker(locationId, speaker = {}, characters = {}) {
  const actor = {...speaker, id:speaker.characterId || speaker.id};
  const identity = dialogueArtForSpeaker(locationId, actor, characters);
  if (identity.hidePortrait) return null;
  const id = protagonistId(actor);
  return {id:actor.id || actor.name, name:actor.name || '',
    src:id ? `/assets/room/actors/figure-${id}.webp` : npcArtForLocation(locationId, actor, characters)?.full};
}

// Persistent, out-of-flow layer: never changes dialogue sheet geometry.
export function createDialogueStage(stage, {locationId, characters = {},
  schedule = setTimeout, cancel = clearTimeout, reducedMotion = false} = {}) {
  const make = (tag, cls) => { const el=document.createElement(tag); el.className=cls; return el; };
  const dim=make('div','dialogue-stage-dim');
  const figure=make('div','dialogue-stage-figure');
  dim.setAttribute('aria-hidden','true');figure.setAttribute('aria-hidden','true');
  stage.append(dim,figure);
  let current=null, image=null, timer=null, generation=0;
  const duration=reducedMotion ? 0 : 260;
  function clearTimer() { if(timer!==null) cancel(timer);timer=null; }
  function show(speaker, {media = false} = {}) {
    const art=media ? null : fullArtForSpeaker(locationId,speaker,characters);
    const key=art?.src ? `${art.id}:${art.src}` : null;
    if(key===current) return;
    current=key; const token=++generation;clearTimer();
    dim.classList.toggle('is-active',Boolean(key));
    stage.classList.toggle('room-stage--portrait-active',Boolean(key));
    if(image) image.classList.toggle('is-visible',false);
    const install=()=>{
      timer=null;if(token!==generation)return;
      figure.replaceChildren(); image=null;
      if(!key)return;
      image=make('img','dialogue-stage-image'); image.alt=art.name;
      const target=image;
      const reveal=()=>{if(token===generation && image===target) target.classList.toggle('is-visible',true);};
      target.addEventListener('load',reveal);
      target.addEventListener('error',()=>{if(token===generation){target.classList.toggle('is-visible',false);dim.classList.toggle('is-active',false);stage.classList.toggle('room-stage--portrait-active',false);}});
      target.src=art.src; figure.append(target);
      // Establish opacity:0 before transition; cached assets may already be complete.
      target.getBoundingClientRect();if(target.complete)reveal();
    };
    if(image && duration)timer=schedule(install,duration);else install();
  }
  function clear(){ show({name:'旁白'}); }
  function dispose(){++generation;clearTimer();stage.classList.toggle('room-stage--portrait-active',false);dim.remove();figure.remove();}
  return {show,clear,dispose};
}
