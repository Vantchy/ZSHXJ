import assert from 'node:assert/strict';
import {createRoomWorld} from '../public/room-world.js';
class Element extends EventTarget {
  constructor() {super(); this.dataset={};this.children=[];this.attributes=new Map();this.className='';this.style={setProperty(name,value){this[name]=value;}};this.clientWidth=960;this.clientHeight=640;}
  append(x) {this.children.push(x);}
  setAttribute(k,v){this.attributes.set(k,v);}
  getAttribute(k){return this.attributes.get(k);}
  addEventListener() {return super.addEventListener(...arguments);}
}
globalThis.document={createElement:()=>{const el=new Element();el.getContext=()=>null;el.remove=()=>{};return el;}};
globalThis.ResizeObserver=class{observe(){}disconnect(){}};
let time=0;
Object.defineProperty(globalThis,'performance',{value:{now:()=>time},configurable:true});
for(const [name,role,frames] of [['亥','hai',8],['子','zi',8],['丑','chou',8],['寅','yin',8],['卯','mao',7]]){
  const stage=new Element();let x=360;let footsteps=0;
  stage.addEventListener('zshxj:room-step',()=>footsteps++);
  const scene=createRoomWorld({stage,background:'/assets/scenes/workshop-background.webp',playerName:name,getPlayerX:()=>x});
  const player=stage.children[0].children.find(e=>e.className.includes('room-actor--player'));
  assert.equal(player.getAttribute('data-visual-actor'),role);
  assert(!player.children.flatMap(e=>[e,...e.children]).some(e=>e.className==='room-hai-jump-layer'), 'disabled jump rig must not mount');
  const layers=player.children.flatMap(e=>[e,...e.children]);
  assert(layers.some(e=>e.className==='room-calibrated-walk-layer'));
  assert(layers.some(e=>e.className==='room-side-idle-layer'));
  assert(player.style['--actor-calibrated-walk'].includes(role+'-walk-calibrated.webp'));
  assert(player.style['--actor-side-idle'].includes(role+'-side-idle'));
  layers.find(e=>e.className==='room-calibrated-walk-layer').dataset.skeletonReady='true';
  const viewed=new Set();
  for(let i=0;i<155;i++){
    x+=2;time+=16;scene.update(x,false,.016);
    viewed.add(Math.round(parseFloat(player.style['--actor-frame'])/100*(frames-1)));
  }
  assert.equal(viewed.size,frames);assert(footsteps>=2);
  assert.equal(player.getAttribute('data-actor-gait'),'walk');
  assert.equal(Number(player.style['--hai-walk-blend']),1);
  for(let i=0;i<20;i++){time+=16;scene.update(x,false,.016);}
  assert.equal(player.getAttribute('data-actor-gait'),'idle');
  assert.equal(Number(player.style['--hai-walk-blend']),0);
  assert.equal(Number(player.style['--side-idle-opacity']),1);
  scene.update(x,false,.016,null,{facing:'front',facingVersion:1});
  assert.equal(Number(player.style['--side-idle-opacity']),1);
  x-=2;time+=16;scene.update(x,false,.016,null,{sprinting:true});
  assert.equal(player.getAttribute('data-actor-gait'),'run');
  assert.equal(player.style['--actor-direction'],'-1');
  scene.dispose();
  console.log(role,'PASS: calibration,',frames,'frames, walk/run, stop/facing, footsteps; no jump');
}
const s=new Element();const scene=createRoomWorld({stage:s,playerName:'亥',npcPlacements:[{id:'test',x:520,name:'玉匠垂',fullArt:'/assets/room/actors/npc-1-full.webp'}],getPlayerX:()=>320});
const npc=s.children[0].children.find(e=>e.className.includes('room-actor--npc'));
assert.equal(npc.getAttribute('data-visual-actor'),'supporting');
assert(npc.style['--actor-still'].includes('npc-1-full.webp'));
scene.dispose();console.log('NPC full-body art PASS');
