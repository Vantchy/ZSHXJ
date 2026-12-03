/**
 * 铸算·华夏纪 · 电路工坊
 *
 * World-map-like camera: a single world coordinate plane containing both
 * wires and cards. Pointer Events + pointer capture move that plane on
 * mouse and touch; cards remain clickable unless the gesture actually drags.
 * No browser scrollbars, no progress bars, no pagination.
 *
 * All completed/unlocked flags come from the authenticated official catalog.
 * This component neither creates grades nor modifies quest progress.
 */
export function mountWorkshop({
  host, catalog, onOpen, onReturn, onHome=onReturn, wallet=0,
  initialLevelId=null, recentlyPassedLevelId=null,
}) {
  host.__workshopDispose?.();

  const volumes=(Array.isArray(catalog?.volumes)?catalog.volumes:[])
    .filter(v=>Array.isArray(v.levels));
  const levels=volumes.flatMap(v=>v.levels);
  const volumeOf=new Map(volumes.flatMap(v=>v.levels.map(l=>[l.id,v.id])));
  const nodeIds=new Set(levels.map(l=>l.id));
  const children=new Map();
  const names={
    ch1_army_not:'非门',ch1_cmos_nand:'CMOS 与非门',
    ch1_army_and:'与门',ch1_army_or:'或门',ch1_army_nor:'或非门',
    ch1_army_xor:'异或门',ch1_army_xnor:'同或门',
    ch1_yin_majority:'三人表决器',ch1_yin_mux2:'二选一选择器',
    ch1_yin_mux4:'四选一选择器',
    ch1_yin_halfadder:'半加器',ch1_yin_fulladder:'全加器',
    ch1_yin_ripple4:'四位行波进位加法器',
    ch1_yin_cla4:'四位超前进位加法器',
    ch1_yin_eightbit:'八位加法器',
    ch1_mao_rs:'RS 锁存器',ch1_mao_d_latch:'门控 D 锁存器',
    ch1_mao_edge_dff:'边沿 D 触发器',ch1_mao_register4:'四位寄存器',
  };
  const nodes=levels.map((l,index)=>{
    const parents=Array.isArray(l.parentIds)
      ? l.parentIds.filter(id=>id!==l.id && nodeIds.has(id)):[];
    const role=['main','side-left','side-right'].includes(l.routeRole)
      ? l.routeRole:'main';
    const node={...l,index,parents,role};
    parents.forEach(id=>{
      if(!children.has(id))children.set(id,[]);
      children.get(id).push(node);
    });
    return node;
  });
  const graph=new Map(nodes.map(n=>[n.id,n]));

  // Every completed card stays mounted. Only the next frontier is previewed.
  const visibleIds=new Set(nodes.filter(n=>n.completed||n.unlocked).map(n=>n.id));
  nodes.forEach(n=>{
    if(n.completed || n.unlocked)
      (children.get(n.id)||[]).forEach(child=>visibleIds.add(child.id));
  });
  const shown=nodes.filter(n=>visibleIds.has(n.id));
  // A silent, inspectable build marker lets us distinguish a cached client
  // from an unexpectedly short authenticated server catalog.
  host.dataset.workshopBuild='pan-camera-clean-20261203';
  host.dataset.workshopRendered=String(shown.length);
  host.dataset.workshopCompleted=String(nodes.filter(n=>n.completed).length);
  host.dataset.workshopPublished=String(nodes.length);
  // "Latest completed" means furthest official story/circuit order, not
  // the last node the visitor tapped to replay.
  const latestPassed=nodes.filter(n=>n.completed).at(-1)||null;
  const current=nodes.find(n=>n.id===catalog?.nextLevelId && n.unlocked)
    || nodes.find(n=>n.unlocked&&!n.completed)
    || latestPassed || nodes[0] || null;
  const focus=latestPassed || graph.get(initialLevelId) || current;
  const justPassed=graph.get(recentlyPassedLevelId);
  const justUnlocked=justPassed?.completed
    ? (children.get(justPassed.id)||[]).filter(n=>n.unlocked&&!n.completed)
    : [];
  const reduceMotion=!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const animate=justUnlocked.length>0 && !reduceMotion;
  const appearing=new Set();
  if(animate)justUnlocked.forEach(n=>{
    appearing.add(n.id);
    (children.get(n.id)||[]).forEach(child=>appearing.add(child.id));
  });

  // Stable 2D map coordinates: card ratio 480:416, three spacious lanes.
  // The oldest card is below; the main story grows upward.
  const WORLD_W=1120, CARD_W=196, CARD_H=170, STEP_Y=215;
  const laneX={'side-left':200,main:560,'side-right':920};
  const depth=new Map(),pending=[...nodes];
  while(pending.length){
    let progress=false;
    for(let i=0;i<pending.length;i++){
      const n=pending[i];
      if(n.parents.every(id=>depth.has(id))){
        const ds=n.parents.map(id=>depth.get(id));
        depth.set(n.id,ds.length?Math.max(...ds)+1:0);
        pending.splice(i--,1);progress=true;
      }
    }
    if(!progress){
      pending.forEach((n,i)=>depth.set(n.id,i));
      break;
    }
  }
  const maxDepth=Math.max(0,...shown.map(n=>depth.get(n.id)||0));
  const WORLD_H=Math.max(1550,1240+maxDepth*STEP_Y);
  const point=n=>[
    laneX[n.role]??laneX.main,
    WORLD_H-520-(depth.get(n.id)||0)*STEP_Y,
  ];
  const cardDom=new Map();
  const advancingLines=[];
  let entering=false;

  const el=(tag,parent,cls,text)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!==undefined)node.textContent=String(text);
    parent?.append(node);return node;
  };
  const btn=(parent,cls,onClick)=>{
    const node=el('button',parent,cls);
    node.type='button';
    node.addEventListener('click',onClick);return node;
  };
  const svg=(tag,parent,attrs)=>{
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    Object.entries(attrs).forEach(([k,v])=>node.setAttribute(k,String(v)));
    parent.append(node);return node;
  };
  const alive=()=>host.isConnected && host.classList.contains('page--workshop-page');
  host.replaceChildren();

  // Existing game header, with no extra subtitles, counters or labels.
  const bar=el('header',host,'wk-bar');
  btn(bar,'wk-brand',()=>onHome?.()).textContent='铸算 · 华夏纪';
  el('span',bar,'wk-location','电路工坊');
  const controls=el('div',bar,'wk-right');
  const purse=el('strong',controls,'wk-wallet');
  const coin=el('img',purse,'wk-coin');
  coin.src='/assets/room/bronze-coin.webp';coin.alt='';
  coin.draggable=false;
  coin.addEventListener('error',()=>coin.remove(),{once:true});
  el('span',purse,'',Number(wallet)||0);
  const back=btn(controls,'wk-back',()=>onReturn?.());
  back.setAttribute('aria-label','返回原处');
  back.title='返回';

  // A camera viewport, NOT a scroll container. Cards and wires pan together.
  const viewport=el('main',host,'wk-viewport');
  viewport.tabIndex=0;
  viewport.setAttribute('role','region');
  viewport.setAttribute('aria-label','电路工坊关卡地图：鼠标或手指拖动画面，方向键也可移动');
  const surface=el('div',viewport,'wk-surface');
  surface.style.width=`${WORLD_W}px`;
  surface.style.height=`${WORLD_H}px`;
  const paths=svg('svg',surface,{
    class:'wk-wires',viewBox:`0 0 ${WORLD_W} ${WORLD_H}`,
    'aria-hidden':'true',
  });

  function wirePath(from,to){
    const [ax,ay]=point(from),[bx,by]=point(to);
    if(to.role==='side-left'||to.role==='side-right'){
      const side=to.role==='side-left'?-1:1;
      // Enter from the departing card's side, curve gently, land at the
      // child's lower border. The ends sit beneath actual artwork edges.
      const sx=ax+side*(CARD_W/2-8),sy=ay-15;
      const tx=bx,ty=by+CARD_H/2-8;
      return `M${sx} ${sy} C${sx+side*64} ${sy-8}, ${tx-side*36} ${ty+58}, ${tx} ${ty}`;
    }
    const sx=ax,sy=ay-CARD_H/2+8;
    const tx=bx,ty=by+CARD_H/2-8;
    const bend=(depth.get(from.id)||0)%2 ? -16:16;
    const d=Math.max(32,(sy-ty)*.43);
    return `M${sx} ${sy} C${sx+bend} ${sy-d}, ${tx-bend} ${ty+d}, ${tx} ${ty}`;
  }

  shown.forEach(n=>n.parents.forEach(parentId=>{
    const parent=graph.get(parentId);
    if(!parent||!visibleIds.has(parentId)||!parent.completed||!n.unlocked)return;
    const line=svg('path',paths,{
      class:'wk-wire wk-wire--gold',
      d:wirePath(parent,n),
      'data-from':parent.id,'data-to':n.id,
    });
    if(animate&&parent.id===justPassed.id&&appearing.has(n.id)){
      const length=Math.max(1,Math.ceil(line.getTotalLength()));
      line.style.strokeDasharray=String(length);
      line.style.strokeDashoffset=String(length);
      advancingLines.push({line,length});
    }
  }));

  shown.forEach(n=>{
    const [x,y]=point(n);
    const locked=!n.unlocked;
    const card=btn(surface,'wk-card'
      +(locked?' wk-card--locked':n.completed?' wk-card--done':' wk-card--ready')
      +(appearing.has(n.id)?' wk-card--appearing':''),()=>openLevel(n));
    card.style.left=`${x}px`;
    card.style.top=`${y}px`;
    card.dataset.levelId=n.id;
    // Keep locked cards pointer-active for map dragging, but never launch
    // their lesson. Native disabled buttons swallow some pointer streams.
    if(locked)card.setAttribute('aria-disabled','true');
    card.setAttribute('aria-label',locked?`未解锁：${names[n.id]||n.title}`
      :`制作${names[n.id]||n.title}${n.completed?'，已完成，可重新练习':''}`);
    if(n.completed)el('small',card,'wk-completed-caption','（已完成）');
    if(!locked)el('small',card,'wk-kicker','制作');
    el('strong',card,'wk-name',names[n.id]||n.title);
    cardDom.set(n.id,card);
  });
  if(!shown.length)el('p',surface,'wk-empty','暂无正式电路');
  const feedback=el('p',host,'wk-error');
  feedback.hidden=true;
  feedback.setAttribute('role','status');

  async function openLevel(n){
    if(!alive()||entering||!n.unlocked)return;
    entering=true;
    const button=cardDom.get(n.id);
    if(button)button.disabled=true;
    try{await onOpen(n,volumeOf.get(n.id)||null);}
    catch(error){
      if(alive()){
        feedback.textContent=error?.message||'进入关卡失败，请重试';
        feedback.hidden=false;
      }
    }finally{
      entering=false;
      if(alive()&&button)button.disabled=false;
    }
  }

  // True world-map camera. The previous implementation clamped to the raw
  // 1120px canvas box: on a 1640px screen, that left just 260px of horizontal
  // travel regardless of the actual branches, and created huge dead zones.
  // Derive limits from the VISIBLE cards instead. Any finished card remains
  // reachable on both axes, regardless of viewport size or screen aspect.
  let camX=0,camY=0,ready=false;
  let viewW=0,viewH=0;
  let gesture=null,swallowClick=false;
  const clamp=(v,low,high)=>Math.max(low,Math.min(high,v));
  const centers=shown.map(point);
  const contentBounds={
    minX:centers.length?Math.min(...centers.map(p=>p[0])):WORLD_W/2,
    maxX:centers.length?Math.max(...centers.map(p=>p[0])):WORLD_W/2,
    minY:centers.length?Math.min(...centers.map(p=>p[1])):WORLD_H/2,
    maxY:centers.length?Math.max(...centers.map(p=>p[1])):WORLD_H/2,
  };
  const cameraLimits=()=>({
    // 24%-76% of the view is a generous movable band, not the tiny leftover
    // strip produced when the viewport is wider than WORLD_W.
    minX:viewW*.24-contentBounds.maxX,
    maxX:viewW*.76-contentBounds.minX,
    minY:viewH*.18-contentBounds.maxY,
    maxY:viewH*.82-contentBounds.minY,
  });
  function setCamera(x,y){
    const b=cameraLimits();
    camX=clamp(x,b.minX,b.maxX);
    camY=clamp(y,b.minY,b.maxY);
    surface.style.transform=`translate3d(${camX}px,${camY}px,0)`;
  }
  function measure(){
    viewW=viewport.clientWidth||window.innerWidth||800;
    viewH=viewport.clientHeight||window.innerHeight||600;
  }
  function focusOn(n){
    if(!n)return;
    const [x,y]=point(n);
    // Place the latest finished lesson in the UPPER third so that its
    // connected predecessor(s) are visible below on entry. A new account's
    // first lesson sits lower, with its two grey successors visible above.
    const targetY=latestPassed?viewH*.27:viewH*.68;
    setCamera(viewW/2-x,targetY-y);
  }
  function onResize(){
    if(!alive()){dispose();return;}
    const oldX=viewW/2-camX,oldY=viewH/2-camY;
    measure();
    if(ready)setCamera(viewW/2-oldX,viewH/2-oldY);
    else focusOn(focus);
  }
  function capture(pointerId){
    try{viewport.setPointerCapture(pointerId);return viewport.hasPointerCapture(pointerId);}
    catch{return false;}
  }
  function release(pointerId){
    try{if(viewport.hasPointerCapture(pointerId))viewport.releasePointerCapture(pointerId);}
    catch{ /* cancelled capture is harmless */ }
  }
  function endGesture(event,cancelled=false){
    if(!gesture||(event&&event.pointerId!==gesture.id))return;
    const old=gesture;
    gesture=null;
    viewport.classList.remove('is-panning');
    release(old.id);
    if(old.moved&&!cancelled)swallowClick=true;
  }
  function onPointerDown(event){
    if(event.isPrimary===false || (event.pointerType==='mouse'&&event.button!==0))return;
    endGesture(null,true);
    swallowClick=false;
    const startedOnCard=Boolean(event.target?.closest?.('.wk-card'));
    gesture={
      id:event.pointerId,x:event.clientX,y:event.clientY,
      lastX:event.clientX,lastY:event.clientY,
      card:startedOnCard,moved:false,
    };
    if(!startedOnCard){
      event.preventDefault();
      capture(event.pointerId);
    }
  }
  function onPointerMove(event){
    if(!gesture||event.pointerId!==gesture.id)return;
    const g=gesture;
    const dx=event.clientX-g.lastX,dy=event.clientY-g.lastY;
    if(!g.moved){
      if(Math.hypot(event.clientX-g.x,event.clientY-g.y)<6)return;
      g.moved=true;
      viewport.classList.add('is-panning');
      if(g.card)capture(event.pointerId);
    }
    g.lastX=event.clientX;
    g.lastY=event.clientY;
    setCamera(camX+dx,camY+dy);
    event.preventDefault();
  }
  function onClickCapture(event){
    if(!swallowClick || event.detail===0)return;
    swallowClick=false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function onWheel(event){
    event.preventDefault();
    const multiplier=event.deltaMode===1?18:event.deltaMode===2?viewH:1;
    const dx=event.shiftKey && !event.deltaX ? event.deltaY:event.deltaX;
    const dy=event.shiftKey && !event.deltaX ? 0:event.deltaY;
    setCamera(camX-dx*multiplier,camY-dy*multiplier);
  }
  function onKeyDown(event){
    const moves={
      ArrowLeft:[30,0],ArrowRight:[-30,0],ArrowUp:[0,30],ArrowDown:[0,-30],
      KeyA:[30,0],KeyD:[-30,0],KeyW:[0,30],KeyS:[0,-30],
    };
    if(!moves[event.code])return;
    event.preventDefault();
    setCamera(camX+moves[event.code][0],camY+moves[event.code][1]);
  }
  function onLostCapture(event){
    if(gesture?.id===event.pointerId&&!viewport.hasPointerCapture(event.pointerId))
      endGesture(event,true);
  }
  let navigationObserver=null;
  function dispose(){
    window.removeEventListener('resize',onResize);
    navigationObserver?.disconnect();
    delete host.dataset.workshopBuild;
    delete host.dataset.workshopRendered;
    delete host.dataset.workshopCompleted;
    delete host.dataset.workshopPublished;
    if(host.__workshopDispose===dispose)host.__workshopDispose=null;
  }

  viewport.addEventListener('pointerdown',onPointerDown);
  viewport.addEventListener('pointermove',onPointerMove);
  viewport.addEventListener('pointerup',e=>endGesture(e));
  viewport.addEventListener('pointercancel',e=>endGesture(e,true));
  viewport.addEventListener('lostpointercapture',onLostCapture);
  viewport.addEventListener('click',onClickCapture,true);
  viewport.addEventListener('dragstart',event=>event.preventDefault(),true);
  viewport.addEventListener('selectstart',event=>event.preventDefault(),true);
  viewport.addEventListener('wheel',onWheel,{passive:false});
  viewport.addEventListener('keydown',onKeyDown);
  window.addEventListener('resize',onResize);
  host.__workshopDispose=dispose;
  // The application reuses #app for every scene; release the camera's
  // global resize listener as soon as the workshop scene is left.
  navigationObserver=new MutationObserver(()=>{
    if(!alive())dispose();
  });
  navigationObserver.observe(host,{attributes:true,attributeFilter:['class']});

  requestAnimationFrame(()=>{
    if(!alive())return;
    measure();ready=true;
    focusOn(animate?justPassed:focus);
    if(!animate||!advancingLines.length)return;
    requestAnimationFrame(()=>{
      if(!alive())return;
      advancingLines.forEach(({line},i)=>{
        line.style.transition=`stroke-dashoffset 940ms ${i*120}ms cubic-bezier(.22,.68,.26,1)`;
        line.style.strokeDashoffset='0';
      });
    });
    setTimeout(()=>{
      if(!alive())return;
      appearing.forEach(id=>cardDom.get(id)?.classList.add('wk-card--shown'));
      // Keep the newly completed junction in view when the branching ends.
    },1150+Math.max(0,advancingLines.length-1)*120);
  });
}
