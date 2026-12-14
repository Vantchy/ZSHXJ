import assert from 'node:assert/strict';
import {createRoomWorld} from '../public/room-world.js';
class Element extends EventTarget {
  constructor(){super();this.children=[];this.attributes=new Map();this.dataset={};this.style={setProperty(k,v){this[k]=v;}};this.clientWidth=960;this.clientHeight=640;}
  append(e){this.children.push(e);}
  setAttribute(k,v){this.attributes.set(k,v);}
  getAttribute(k){return this.attributes.get(k);}
  getContext(){return null;}
  remove(){}
}
globalThis.document={createElement:()=>new Element()};
globalThis.ResizeObserver=class{observe(){}disconnect(){}};
for(const name of ['亥','子','丑','寅','卯']){
  const stage=new Element();let x=360;
  const scene=createRoomWorld({stage,playerName:name,getPlayerX:()=>x});
  const player=stage.children[0].children.find(e=>e.className.includes('room-actor--player'));
  const layers=player.children.find(e=>e.className==='room-actor-jump-layer').children;
  const front=layers.find(e=>e.className==='room-actor-body');
  const walk=layers.find(e=>e.className==='room-calibrated-walk-layer');
  function check(){
    assert.equal(front.style.display,'none','Front portrait never enters the transition');
    const motion=Number(player.style['--hai-walk-blend']);
    const idle=Number(player.style['--side-idle-opacity']);
    assert.ok(Math.abs(motion+idle-1)<1e-9,'Side skin covers every frame of ground transitions');
  }
  check();
  // Cold load: movement starts before the canvas texture is ready.
  for(let i=0;i<10;i++){x+=2;scene.update(x,false,.016);check();assert.equal(player.style['--side-idle-opacity'],'1');}
  walk.dataset.skeletonReady='true';
  for(const sprinting of [false,true])for(const direction of [1,-1]){
    // Include the very first movement frame, quick reversal, stop, dialogue,
    // restart and the zero-delta frames browsers can produce on resuming.
    for(let i=0;i<15;i++){x+=direction*2;scene.update(x,false,i===0?0:.016,null,{sprinting});check();}
    for(let i=0;i<15;i++){scene.update(x,false,.016);check();}
    scene.update(x,true,.016);check();
  }
  scene.dispose();console.log(`${name}: cold load, walk/run start, stop, reversal and dialogue PASS`);
}
