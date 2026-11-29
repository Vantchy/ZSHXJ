/*
 * PearCrown/ZSHXJ source algorithm, selectively adapted to mount without
 * replacing the main project's app.js or map-viewport.js.
 * Important: highlights sample original-map pixels within hand-traced areas.
 * This is the author's FULL image/material effect, not the previous line-only SVG.
 * The original .scene-gate buttons remain untouched (no new click targets).
 */
import {landmarkTraces} from "./zshxj-pearcrown-landmarks.js?v=2";

const WORLD_CORE = Object.freeze({x:384,y:216,width:2048,height:1152});
const unit = value => Math.max(0,Math.min(1,value));

function contains(points,x,y) {
  let inside=false;
  let previous=points.at(-1);
  for(const next of points) {
    const [ax,ay]=previous, [bx,by]=next;
    if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
    previous=next;
  }
  return inside;
}
function touches({traces,bounds}, x,y) {
  const ax=x*traces.width, ay=y*traces.height;
  if(ax<bounds.x-3 || ay<bounds.y-3 ||
     ax>bounds.x+bounds.width+3 || ay>bounds.y+bounds.height+3)return false;
  for(const [weight,...points] of traces.marks) {
    if(!weight && contains(points,ax,ay))return true;
    const reach=weight/2+5;
    for(let i=1;i<points.length;i++) {
      const [x1,y1]=points[i-1];
      const dx=points[i][0]-x1,dy=points[i][1]-y1;
      const length=dx*dx+dy*dy;
      if(!length)continue;
      const t=Math.min(1,Math.max(0,((ax-x1)*dx+(ay-y1)*dy)/length));
      if(Math.hypot(ax-x1-dx*t,ay-y1-dy*t)<=reach)return true;
    }
  }
  return false;
}
function traceBounds({marks,width,height}) {
  const points=marks.flatMap(([, ...p])=>p);
  const margin=Math.max(...marks.map(([weight])=>weight/2))+3;
  const xs=points.map(([x])=>x), ys=points.map(([,y])=>y);
  const x=Math.max(0,Math.min(...xs)-margin);
  const y=Math.max(0,Math.min(...ys)-margin);
  return {
    x,y,
    width:Math.min(width,Math.max(...xs)+margin)-x,
    height:Math.min(height,Math.max(...ys)+margin)-y
  };
}
function drawGuides(canvas,traces,bounds,rim=false) {
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return null;
  const sx=canvas.width/bounds.width, sy=canvas.height/bounds.height;
  ctx.setTransform(sx,0,0,sy,-bounds.x*sx,-bounds.y*sy);
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.filter=rim?'none':'blur(.65px)';
  ctx.fillStyle='#fff';ctx.strokeStyle='#fff';
  for(const [weight, first, ...points] of traces.marks) {
    if(rim && weight)continue;
    ctx.beginPath();ctx.moveTo(...first);
    for(const point of points)ctx.lineTo(...point);
    if(!weight)ctx.closePath();
    if(rim || weight) {
      ctx.lineWidth=rim?1:weight*.83;
      ctx.stroke();
    } else ctx.fill();
  }
  ctx.resetTransform();
  return ctx;
}
function mapCrop(traces,core,width,height,bounds) {
  return {
    x:(core.x+bounds.x*core.width/traces.width)/width,
    y:(core.y+bounds.y*core.height/traces.height)/height,
    width:bounds.width*core.width/traces.width/width,
    height:bounds.height*core.height/traces.height/height
  };
}
function drawMasks(art,{traces,bounds},core,width,height) {
  if(!art.naturalWidth || !art.naturalHeight)return null;
  const crop=mapCrop(traces,core,width,height,bounds);
  const ratio=Math.min(2.55,542/Math.max(bounds.width,bounds.height));
  const canvas=document.createElement('canvas');
  const w=canvas.width=Math.max(2,Math.ceil(bounds.width*ratio));
  const h=canvas.height=Math.max(2,Math.ceil(bounds.height*ratio));
  const rimCanvas=document.createElement('canvas');
  rimCanvas.width=w;rimCanvas.height=h;
  const ctx=drawGuides(canvas,traces,bounds);
  const rimCtx=drawGuides(rimCanvas,traces,bounds,true);
  if(!ctx || !rimCtx)return null;
  const guide=ctx.getImageData(0,0,w,h);
  const contour=rimCtx.getImageData(0,0,w,h);
  const texture=document.createElement('canvas');
  texture.width=w;texture.height=h;
  const tex=texture.getContext('2d',{willReadFrequently:true});
  if(!tex)return null;
  tex.drawImage(art,
    crop.x*art.naturalWidth,crop.y*art.naturalHeight,
    crop.width*art.naturalWidth,crop.height*art.naturalHeight,
    0,0,w,h);
  const original=tex.getImageData(0,0,w,h).data;
  const luma=new Float32Array(w*h);
  for(let i=0;i<luma.length;i++) {
    const j=i*4;
    luma[i]=(original[j]*.22+original[j+1]*.67+original[j+2]*.11)/255;
  }
  for(let i=0;i<luma.length;i++) {
    const j=i*4;
    const fill=guide.data[j+3]/255;
    const line=contour.data[j+3]/255;
    if(!fill && !line)continue;
    // Exact original luminance/edge formula: brightens image pixels in a
    // substantial painted patch, instead of drawing a few disconnected lines.
    const x=i%w;
    const dx=luma[x<w-1?i+1:i]-luma[x>0?i-1:i];
    const dy=luma[i+w<luma.length?i+w:i]-luma[i>=w?i-w:i];
    const edge=unit((Math.hypot(dx,dy)-.022)*7.7);
    const lit=unit((luma[i]-.13)/.58);
    guide.data[j+3]=Math.round(255*fill*(.37+.37*lit+.13*edge));
    contour.data[j+3]=Math.round(255*Math.max(
      line*(.31+edge*.42),fill*edge*(.30+.46*lit)));
  }
  ctx.putImageData(guide,0,0);
  rimCtx.putImageData(contour,0,0);
  return {
    body:'url('+canvas.toDataURL()+')',
    rim:'url('+rimCanvas.toDataURL()+')',
    size:crop.width*100+'% '+crop.height*100+'%',
    position:crop.x/(1-crop.width)*100+'% '+crop.y/(1-crop.height)*100+'%'
  };
}
function el(parent,cls) {
  const node=document.createElement('div');
  node.className=cls;parent.append(node);return node;
}
function mount(viewport,scene,art,isWorld) {
  const width=isWorld?2816:art.naturalWidth||2048;
  const height=isWorld?1584:art.naturalHeight||1152;
  const core=isWorld?WORLD_CORE:{x:0,y:0,width,height};
  const buttons=new Map(Array.from(scene.querySelectorAll(
    '.scene-gate[data-marker-id]'),button=>[button.dataset.markerId,button]));
  const areas=new Map();
  for(const [id,button] of buttons) {
    const traces=landmarkTraces(id,isWorld);
    if(!traces)continue;
    const stops=traces.marks.flatMap(([, ...points])=>points.map(([x])=>
      (core.x+x*core.width/traces.width)/width*100));
    const left=Math.min(...stops);
    areas.set(id,{
      id, button, traces, bounds:traceBounds(traces), left,
      span:Math.max(...stops)-left, masks:null
    });
  }
  if(!areas.size)return null;
  const layer=el(scene,'map-terrain');
  layer.setAttribute('aria-hidden','true');
  layer.style.setProperty('--terrain-image','url('+JSON.stringify(art.src)+')');
  const slots=Array.from({length:2},()=>{
    const patch=el(layer,'map-terrain__patch');
    el(patch,'map-terrain__cutout');
    const rim=el(patch,'map-terrain__rim');
    el(rim,'map-terrain__sweep');
    return {patch,area:null};
  });
  let active=null,pointed=null,focused=null,slot=0,timer=null,pending=null;
  let dead=false;
  function applyMasks(entry,area) {
    if(!area.masks) {
      try { area.masks=drawMasks(art,area,core,width,height); }
      catch(error) {
        console.warn('[ZSHXJ 金色地图] 生成原画区域遮罩失败',area.id,error);
        area.masks=null;
      }
    }
    const masks=area.masks;
    entry.classList.toggle('has-material',Boolean(masks));
    entry.style.setProperty('--terrain-body-mask',masks?.body||'none');
    entry.style.setProperty('--terrain-rim-mask',masks?.rim||'none');
    if(masks) {
      entry.style.setProperty('--terrain-mask-size',masks.size);
      entry.style.setProperty('--terrain-mask-position',masks.position);
    }
  }
  function show(area) {
    if(dead || area===active)return;
    active?.button?.classList.remove('is-landmark-highlighted');
    active=area;
    slots[slot].patch.classList.remove('is-visible');
    if(!area) {layer.removeAttribute('data-terrain-marker');return;}
    const oldSlot=slots.findIndex(s=>s.area===area);
    slot=oldSlot>=0?oldSlot:1-slot;
    const entry=slots[slot];
    entry.area=area;
    applyMasks(entry.patch,area);
    entry.patch.style.setProperty('--landmark-left',area.left+'%');
    entry.patch.style.setProperty('--landmark-span',area.span+'%');
    entry.patch.classList.toggle('is-locked',
      area.button.hasAttribute('data-cursor-unavailable') || area.button.disabled);
    layer.setAttribute('data-terrain-marker',area.id);
    area.button.classList.add('is-landmark-highlighted');
    entry.patch.classList.add('is-visible');
  }
  function queue(area,delay=0) {
    if(delay && timer!==null && area===pending)return;
    clearTimeout(timer);timer=null;pending=area;
    if(!delay || area===active) {show(area);return;}
    timer=setTimeout(()=>{timer=null;show(area);},delay);
  }
  function fromButton(target) {
    const button=target?.closest?.('.scene-gate');
    if(!button||button.classList.contains('is-hover-suppressed'))return null;
    return areas.get(button.getAttribute('data-marker-id'))??null;
  }
  function onMove(event) {
    if(event.pointerType==='touch'||viewport.classList.contains('is-panning')||
       event.buttons)return;
    focused=null;
    const buttonArea=fromButton(event.target);
    if(buttonArea)pointed=buttonArea;
    else {
      const rect=scene.getBoundingClientRect();
      if(!rect.width||!rect.height){pointed=null;return;}
      const x=(event.clientX-rect.left)/rect.width;
      const y=(event.clientY-rect.top)/rect.height;
      const coreX=(x*width-core.x)/core.width;
      const coreY=(y*height-core.y)/core.height;
      let nearest=Infinity;pointed=null;
      for(const area of areas.values()) {
        if(!touches(area,coreX,coreY))continue;
        const button=area.button.getBoundingClientRect();
        const distance=Math.hypot(
          (button.left+button.width/2-event.clientX),
          (button.top+button.height/2-event.clientY));
        if(distance>=nearest)continue;
        pointed=area;nearest=distance;
      }
    }
    queue(pointed,pointed?68:125);
  }
  function onLeave(){pointed=null;queue(focused,focused?0:125);}
  function onFocus(e){focused=fromButton(e.target);queue(focused||pointed);}
  function onBlur(){focused=null;queue(pointed);}
  function onImageLoad(){
    for(const area of areas.values())area.masks=null;
    if(active)applyMasks(slots[slot].patch,active);
  }
  const listeners=[
    ['pointermove',onMove],['pointerleave',onLeave],
    ['focusin',onFocus],['focusout',onBlur]
  ];
  for(const [event,callback] of listeners)viewport.addEventListener(event,callback);
  art.addEventListener('load',onImageLoad);
  return {
    viewport,scene,layer,areas,
    dispose(){
      dead=true;clearTimeout(timer);
      art.removeEventListener('load',onImageLoad);
      for(const [event,callback] of listeners)
        viewport.removeEventListener(event,callback);
      active?.button?.classList.remove('is-landmark-highlighted');
      layer.remove();
    }
  };
}

let current=null;
export function syncPearCrownTerrain() {
  const root=document.querySelector('#app.page--map');
  const viewport=root?.querySelector('.map-viewport');
  const scene=viewport?.querySelector('.map-camera-scene');
  const art=scene?.querySelector('.map-camera-image');
  if(current && current.viewport===viewport && current.scene===scene &&
     current.viewport.isConnected)return;
  current?.dispose();current=null;
  if(!viewport||!scene||!art)return;
  current=mount(viewport,scene,art,root.classList.contains('map--world'));
}
