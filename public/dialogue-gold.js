// One selected authored line; reversible without changing story data or saves.
export const GOLD_LINES = [
  '孟津，日光斜照进玉匠铺。亥停在案边，看玉匠垂在玉片上刻下两种纹路。',
  '这玉片上，怎么只刻两种纹？多刻几种，不是更省事吗？',
];
export const GOLD_LINE = GOLD_LINES[0];
export function isGoldLine(text) { return GOLD_LINES.includes(text); }
const states = new WeakMap();
let styled = false;
function installStyle() {
  if (styled) return;
  styled = true;
  const style = document.createElement('link');style.rel='stylesheet';style.href='/dialogue-gold.css?v=gold-20261210-3';document.head.append(style);
}
export function clearDialogueGold(host) {
  if (!host) return;
  states.delete(host);
  host.classList.remove('dialogue-gold-line');
}
export function renderDialogueGold(host, snapshot) {
  if (!isGoldLine(snapshot.fullText)) {
    if (states.has(host)) { clearDialogueGold(host); host.replaceChildren(); }
    return false;
  }
  installStyle();
  let state = states.get(host);
  const key = `${snapshot.paragraphId}:${snapshot.lineIndex}`;
  if (!state || state.key !== key || snapshot.goldProgress < state.progress) {
    host.replaceChildren();host.classList.add('dialogue-gold-line');
    const glyphs = Array.from(snapshot.fullText, ch => {
      const el = document.createElement('span');el.className='dialogue-gold-glyph';
      el.textContent=ch;el.dataset.light=ch;host.append(el);return el;
    });
    const canvas=document.createElement('canvas');canvas.className='dialogue-gold-particles';canvas.setAttribute('aria-hidden','true');host.append(canvas);
    state={key,glyphs,canvas,motes:[],last:performance.now(),progress:0,budget:0};states.set(host,state);
  }
  const now=performance.now(),dt=Math.min(.04,Math.max(0,(now-state.last)/1000));state.last=now;
  const box=host.getBoundingClientRect();let length=0;
  const path=state.glyphs.map(el=>{const r=el.getBoundingClientRect();const p={el,start:length,w:r.width,h:r.height,x:r.left-box.left+host.scrollLeft,y:r.top-box.top+host.scrollTop};length+=r.width;return p;});
  const progress=snapshot.phase==='typing'?(snapshot.goldProgress||0):1;
  state.progress=progress;
  const front=progress*(length+180)-50;
  for(const p of path){const edge=front-p.start;const mask=progress===1?'none':`linear-gradient(to right,#000 ${edge-3}px,transparent ${edge+3}px)`;p.el.style.maskImage=mask;p.el.style.webkitMaskImage=mask;p.el.style.setProperty('--gold-edge',edge+'px');p.el.style.setProperty('--gold-on',progress===1?'0':'1');}
  const canvas=state.canvas,dpr=devicePixelRatio||1,w=host.clientWidth,h=Math.max(host.clientHeight,host.scrollHeight);
  canvas.style.width=w+'px';canvas.style.height=h+'px';
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
  const ctx=canvas.getContext('2d');if(!ctx)return true;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  if(progress<1&&!snapshot.paused){state.budget+=dt*127;while(state.budget>=1){state.budget--;const distance=front+(Math.random()-.5)*6;const p=path.find(p=>distance>=p.start&&distance<p.start+p.w);if(!p||/[，。？！、；：\s]/.test(p.el.textContent))continue;const chip=Math.random()<65/127,angle=Math.random()*Math.PI*2,speed=chip?30+Math.random()*65:10+Math.random()*18;state.motes.push({x:p.x+distance-p.start,y:p.y+p.h*(.28+Math.random()*.45),vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed*.5-18,age:0,life:chip?.425+Math.random()*.225:.275+Math.random()*.25,r:chip?.95+Math.random()*1.25:.4+Math.random()*.8,chip});}}
  state.motes=state.motes.filter(p=>{if(!snapshot.paused)p.age+=dt;if(p.age>=p.life||progress===1)return false;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.chip)p.vy+=105*dt;ctx.globalAlpha=(1-p.age/p.life)*.85;ctx.fillStyle=p.chip?'#fff8e6':'#fff3d9';ctx.shadowColor='#ecdbb6';ctx.shadowBlur=p.chip?4:5;ctx.beginPath();if(p.chip)ctx.rect(p.x,p.y,p.r*2,p.r*.7);else ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();return true;});ctx.globalAlpha=1;
  return true;
}
