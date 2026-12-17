import {JUMP_ENABLED} from './motion-features.js';
/**
 * Room camera and actors share 0..1024 world units. Multiple NPCs are
 * independent focusable buttons, not baked into the backdrop or a second map.
 * Older scenes still create one NPC at exactly x=583.
 */
import {createHaiJumpRig} from './hai-jump-rig.js?v=cast-motion-20261201';
import {createHaiWalkRig} from './hai-walk-rig.js?v=chou-natural-20261213';
import {createVideoMotion} from './hai-video-motion.js?v=zi';
export const ROOM_WORLD_WIDTH = 1024;
export const ROOM_NPC_X = 583;
export const ROOM_OBJECT_X = 960;
const ART_ASPECT = 1942 / 809;
const TRACK_RATE = 3.1;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// The profile varies visual height and stride within the same calibrated room.
// Files use the authored full-body stance and normal (not fast) walk artwork.
const CALIBRATED_WALKS = {
  hai: "/assets/room/actors/hai-walk-calibrated.webp",
  zi: "/assets/room/actors/zi-walk-calibrated.webp",
  chou: "/assets/room/actors/chou-walk-calibrated.webp",
  yin: "/assets/room/actors/yin-walk-calibrated.webp",
  mao: "/assets/room/actors/mao-walk-calibrated.webp",
};
const CAST = {
  亥:{role:"hai", still:"figure-hai.webp", walk:"legacy-walk-hai.webp", frames:8, height:300, stride:70, breath:".010", rest:"4.3s"},
  子:{role:"zi", still:"figure-zi.webp", walk:"legacy-walk-zi.webp", frames:8, height:280, stride:57, breath:".015", rest:"3.1s"},
  丑:{role:"chou", still:"figure-chou.webp", walk:"legacy-walk-chou.webp", frames:8, height:305, stride:78, breath:".007", rest:"5.1s"},
  寅:{role:"yin", still:"figure-yin.webp", walk:"legacy-walk-yin.webp", frames:8, height:314, stride:82, breath:".009", rest:"3.9s"},
  卯:{role:"mao", still:"figure-mao.webp", walk:"legacy-walk-mao.webp", frames:7, height:281, stride:62, breath:".006", rest:"5.4s"},
};
function dress(element, name) {
  const art = Object.hasOwn(CAST, name) ? CAST[name] : null;
  if (!art) return null;
  element.setAttribute("data-visual-actor", art.role);
  element.style?.setProperty?.("--actor-still", `url("/assets/room/actors/${art.still}")`);
  element.style?.setProperty?.("--actor-walk", `url("/assets/room/actors/${art.walk}")`);
  element.style?.setProperty?.("--actor-art-height", `${art.height}px`);
  element.style?.setProperty?.("--actor-rest-length", art.rest);
  element.style?.setProperty?.("--actor-rest-rise", art.breath);
  element.style?.setProperty?.("--actor-walk-frames", String(art.frames * 100) + "%");
  return art;
}
function element(tag, className, parent) {
  const e = document.createElement(tag);
  e.className = className;
  parent.append(e);
  return e;
}
export function createRoomWorld({stage, background, npcName, npcPlacements = null, playerName = null,
                                 getPlayerX, onNpcClick = () => {}}) {
  const world = element('div', 'room-world', stage);
  const picture = element('img', 'room-world-picture', world);
  picture.src = typeof background === 'string' && /^\/assets\/scenes\/[\w.-]+\.(png|webp|jpg)$/i.test(background)
    ? background : '/assets/scenes/workshop-background.webp';
  picture.alt = ''; picture.draggable = false;
  picture.setAttribute('aria-hidden', 'true');
  const placements = Array.isArray(npcPlacements) && npcPlacements.length
    ? npcPlacements : [{id:'legacy-npc', x:ROOM_NPC_X, name:npcName || '工匠'}];
  const multi = placements.length > 1;
  if (multi) world.className += ' room-world--multi';
  const actors = placements.map(entry => {
    const npc = element('button', 'room-actor room-actor--npc', world);
    npc.type = 'button'; npc.title = `与${entry.name || '人物'}交谈`;
    npc.setAttribute('aria-label', `靠近${entry.name || '人物'}并交谈`);
    npc.setAttribute('data-npc-id', entry.id);
    element('span', 'room-actor-shadow', npc).setAttribute('aria-hidden', 'true');
    const body = element('span', 'room-actor-body', npc);
    body.setAttribute('aria-hidden', 'true');
    const characterArt = dress(npc, entry.name);
    if(!characterArt && entry.fullArt) {
      npc.setAttribute('data-visual-actor','supporting');
      npc.style.setProperty('--actor-still', `url("${entry.fullArt}")`);
      npc.style.setProperty('--actor-art-height','300px');
    } else if (!characterArt && playerName) {
      // Preserve the original nameplate for identities without authored art.
      npc.setAttribute("data-visual-prompt", "");
    }
    // 人名标签：头部旁边的一块竖牌，与对话框里的人名牌同一样式。
    const tag = element('span', 'room-actor-nametag', npc);
    const nameText = entry.name || '人物';
    // 名字越短字号越大，让短名字也撑得起牌面；牌面大小不变，
    // 只有字体缩放。倍数与 room-visual.css 里四字名的基准字号对应。
    const nameLength = [...nameText].length;
    const fontZoom = nameLength <= 1 ? 2.0 : nameLength === 2 ? 1.6
      : nameLength === 3 ? 1.4 : 1.2;
    tag.style.setProperty('--nametag-font-zoom', String(fontZoom));
    tag.textContent = nameText;
    npc.addEventListener('click', (event) => {
      event.stopPropagation?.();
      return onNpcClick(entry.id, event);
    });
    return {element:npc, x:entry.x, id:entry.id};
  });
  const player = element('div', 'room-actor room-actor--player', world);
  player.setAttribute('aria-label', '可移动角色');
  element('span', 'room-actor-shadow', player).setAttribute('aria-hidden', 'true');
  const jumpLayer = element('span', 'room-actor-jump-layer', player);
  const playerBody=element('span', 'room-actor-body', jumpLayer);
  playerBody.setAttribute('aria-hidden', 'true');
  const playerArt = dress(player, playerName);
  // Authored players always use side skins. Never expose the front portrait
  // underneath fading/loading locomotion layers (NPC portraits are separate).
  if(playerArt)playerBody.style.display='none';
  const walkLayer = playerArt ? element('span', 'room-calibrated-walk-layer', jumpLayer) : null;
  const sideIdleLayer = playerArt ? element('span', 'room-side-idle-layer', jumpLayer) : null;
  const haiJumpLayer = JUMP_ENABLED && playerArt ? element('span', 'room-hai-jump-layer', jumpLayer) : null;
  walkLayer?.setAttribute('aria-hidden', 'true');
  sideIdleLayer?.setAttribute('aria-hidden', 'true');
  haiJumpLayer?.setAttribute('aria-hidden', 'true');
  const haiJumpRig = haiJumpLayer ? createHaiJumpRig(haiJumpLayer, playerArt.role) : null;
  const groundRig = playerArt && walkLayer ? createHaiWalkRig(walkLayer, playerArt.role) : null;
  const haiWalkRig = groundRig
    ? createVideoMotion(walkLayer, groundRig, playerArt.role, idleUrl => {
      player.style.setProperty('--actor-side-idle', `url("${idleUrl}")`);
    })
    : null;
  if (haiWalkRig) {
    // Inline override also applies when the alternative map stylesheet is active.
    walkLayer.style.background = 'none';
  }
  if (playerArt) {
    player.style.setProperty('--actor-calibrated-walk', `url("${CALIBRATED_WALKS[playerArt.role]}")`);
    player.style.setProperty('--actor-calibrated-aspect', playerArt.role === 'hai' ? String(520 / 695) : String(600 / 695));
    const side = playerArt.role === 'hai' ? 'hai-side-idle-warm.webp' : playerArt.role === 'chou' ? 'chou-side-idle-slim.webp' : `${playerArt.role}-side-idle.webp`;
    player.style.setProperty('--actor-side-idle', `url("/assets/room/actors/${side}")`);
    player.style.setProperty('--side-idle-opacity','1');
    player.style.setProperty('--hai-walk-blend','0');
    player.style.setProperty('--actor-direction','-1');
    player.setAttribute('data-hai-facing','left');
  }
  if(haiWalkRig) player.style.setProperty('--actor-calibrated-aspect', String(520/695));
  let walkBlend = 0;
  let haiJumpMode = 'standing';
  let haiJumpRunning = false;
  let haiFacing = playerArt ? 'left' : 'front', facingVersion = -1;
  let previousPlayerX = getPlayerX();
  let gaitFrame = 0, gaitElapsed = 0;

  let stride = 0;
  let gait = "idle";
  let w = 0, h = 0, sceneW = 0, units = 1, cameraX = 0;
  let artAspect = ART_ASPECT;
  let activeNpcId = placements[0].id;
  let observer;
  // 一屋子里有几个 NPC 时，只有一个能推进剧情：给这个人描一圈光，
  // 让玩家一眼知道该去找谁。ids 为空表示都不点亮。
  function setGlowNpc(ids) {
    const list = ids == null ? [] : (Array.isArray(ids) ? ids : [ids]);
    const wanted = new Set(list);
    for (const actor of actors) {
      const on = wanted.has(actor.id);
      if (actor.element.classList.contains('room-actor--glow') !== on) {
        actor.element.classList.toggle('room-actor--glow', on);
      }
    }
  }
  function activeNpcX() {
    return actors.find(actor => actor.id === activeNpcId)?.x ?? ROOM_NPC_X;
  }
  function setActiveNpc(id) {
    if (!actors.some(actor => actor.id === id)) return;
    activeNpcId = id;
    for (const actor of actors) {
      const selected = actor.id === id;
      if (multi) actor.element.setAttribute('aria-current', selected ? 'true' : 'false');
      actor.element.className = actor.element.className.replace(/ room-actor--selected/g, '') +
        (selected && multi ? ' room-actor--selected' : '');
    }
  }
  function layout(force = false) {
    const nextW = stage.clientWidth || 1600;
    const nextH = stage.clientHeight || 850;
    if (!force && w === nextW && h === nextH) return;
    w = nextW; h = nextH;
    sceneW = Math.max(w * 1.12, h * artAspect);
    units = sceneW / ROOM_WORLD_WIDTH;
    if (world.style) {
      world.style.width = `${sceneW}px`;
      world.style.height = `${h}px`;
      world.style.setProperty('--room-actor-scale', String(clamp(h / 886, .48, 1.45)));
    }
    for (const actor of actors) if (actor.element.style) {
      actor.element.style.left = `${actor.x * units}px`;
    }
    if (player.style) player.style.left = `${getPlayerX() * units}px`;
    cameraX = cameraGoal(getPlayerX());
    translate();
  }
  function cameraGoal(playerX) {
    // The same world-space player anchor is used both during dialogue and
    // after closing it. Switching to an NPC midpoint only while talking
    // previously made the entire scene slide (the player appeared to step
    // right) when the dialogue ended on narrow screens.
    const playerPx = playerX * units;
    const focus = playerPx - w * (w < 730 ? .42 : .436);
    return clamp(focus, 0, Math.max(0, sceneW - w));
  }
  function translate() {
    if (world.style) world.style.transform = `translate3d(${-cameraX}px,0,0)`;
  }
  function update(playerX, inDialogue, delta = .016, activeNpcX, motion = {}) {
    layout();
    const target = cameraGoal(playerX);
    if (player.style) player.style.left = `${playerX * units}px`;
    if (playerArt) {
      const displacement = playerX - previousPlayerX;
      previousPlayerX = playerX;
      const moving = !inDialogue && Math.abs(displacement) > .0001;
      const next = motion.jumping ? "jump" : moving ? (motion.sprinting ? "run" : "walk") : "idle";
      if (playerArt) {
        if (motion.facing && motion.facingVersion !== facingVersion) { haiFacing = motion.facing; facingVersion = motion.facingVersion; }
        if (playerArt && haiFacing === 'front') haiFacing = 'left';
        if (moving) haiFacing = displacement < 0 ? 'left' : 'right';
        player.style.setProperty('--actor-direction', haiFacing === 'left' ? '-1' : '1');
        player.setAttribute('data-hai-facing', haiFacing);
      }
      if (moving) player.style.setProperty("--actor-direction", displacement < 0 ? "-1" : "1");
      if (next !== gait) { gaitFrame = 0; gaitElapsed = 0; }
      if (moving && !motion.jumping) {
        haiWalkRig?.update(displacement, Boolean(motion.sprinting), delta);
        gaitElapsed += Math.max(0, Math.min(delta, .06));
        const duration = motion.sprinting ? .052 : .075;
        if (gaitElapsed >= duration) {
          const steps = Math.floor(gaitElapsed / duration);
          gaitFrame = (gaitFrame + steps) % playerArt.frames;
          gaitElapsed -= steps * duration;
        }
        player.style.setProperty("--actor-frame", String(gaitFrame * 100 / (playerArt.frames - 1)) + "%");
        stride += Math.abs(displacement);
        if (stride >= playerArt.stride / 2) {
          stride %= playerArt.stride / 2;
          stage.dispatchEvent?.(new Event("zshxj:room-step", {bubbles:true}));
        }
      } else {
        stride = 0;
        if(playerArt?.role==='chou' && !motion.jumping)haiWalkRig?.update(0,false,delta);
      }
      if (walkLayer) {
        const walking = moving && !motion.jumping && !inDialogue && walkLayer.dataset.skeletonReady==='true';
        const duration = playerArt?.role==='chou'?(walking?.16:.24):(walking?.12:.16);
        const step = Math.max(0, Math.min(delta, .06)) / duration;
        walkBlend = walking ? Math.min(1, walkBlend + step) : Math.max(0, walkBlend - step);
        if(walking && gait==='jump' && haiWalkRig) walkBlend=1;
        if (motion.jumping || inDialogue) walkBlend = 0;
        player.style.setProperty('--hai-walk-blend', String(walkBlend));
        const sideIdle = !motion.jumping && haiFacing !== 'front';
        player.style.setProperty('--side-idle-opacity', sideIdle ? String(1 - walkBlend) : '0');
        if (haiJumpLayer) {
          const jump = motion.jumping && !inDialogue;
          const p = Math.max(0, Math.min(1, Number(motion.progress) || 0));
          if (jump && gait !== 'jump') { haiJumpMode = motion.jumpMode || (moving ? 'moving' : 'standing'); haiJumpRunning = Boolean(motion.sprinting); }
          const flight = Number.isFinite(motion.flightProgress) ? motion.flightProgress : p;
          if (jump) haiJumpRig?.update(flight, haiJumpMode === 'standing' && haiFacing !== 'front' ? 'side-standing' : haiJumpMode, haiJumpRunning);
          haiJumpLayer.setAttribute('data-jump-mode', haiJumpMode);
          const crouch = jump && haiJumpMode === 'standing'
            ? p < .14 ? Math.sin(p / .14 * Math.PI) * .08 : p > .86 ? Math.sin((p - .86) / .14 * Math.PI) * .1 : 0 : 0;
          haiJumpLayer.style.setProperty('--hai-jump-crouch', String(1 - crouch));
          haiJumpLayer.style.setProperty('--hai-jump-opacity', jump ? '1' : '0');
          haiJumpLayer.style.setProperty('--hai-jump-tuck', jump ? String(p < .18 ? p / .18 : p > .82 ? (1 - p) / .18 : 1) : '0');
          haiJumpLayer.style.setProperty('--hai-jump-tilt', !haiWalkRig && jump && haiJumpMode === 'moving'
            ? String(p < .2 ? -2 + p * 10 : p > .8 ? 6 - (p - .8) * 20 : 6) + 'deg' : '0deg');
        }
      }
      gait = next;
      player.setAttribute('data-actor-gait', gait);
      jumpLayer.style.setProperty('--jump-height', String(motion.height || 0) + 'px');
      jumpLayer.style.setProperty('--jump-scale', '1 1');
    }
    const factor = 1 - Math.exp(-TRACK_RATE * clamp(delta, 0, .06));
    cameraX += (target - cameraX) * factor;
    if (Math.abs(target - cameraX) < .1) cameraX = target;
    translate();
  }
  function toWorld(clientX, bounds) {
    layout();
    return clamp((clientX - bounds.left + cameraX) / units, 35, ROOM_WORLD_WIDTH - 35);
  }
  function screenX(worldX) { return worldX * units - cameraX; }
  function resize() { layout(true); }
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(resize);
    observer.observe(stage);
  } else window.addEventListener('resize', resize);
  picture.addEventListener('load', () => {
    if (picture.naturalWidth && picture.naturalHeight) {
      artAspect = picture.naturalWidth / picture.naturalHeight;
      layout(true);
    }
  });
  layout(true);
  setActiveNpc(activeNpcId);
  return {
    update, toWorld, screenX, setActiveNpc, setGlowNpc,
    metrics: () => ({viewportWidth:w, viewportHeight:h, sceneWidth:sceneW, cameraX, units}),
    dispose() { haiWalkRig?.dispose(); haiJumpRig?.dispose(); observer?.disconnect(); if (!observer) window.removeEventListener('resize', resize); },
  };
}
