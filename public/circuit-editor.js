import { transitionEditorMode, checkConnection } from "./circuit-interactions.js";
import { routeOrthogonal, compactPath, pointsToPath, pathIsOrthogonal, projectToPath, splitPathAt, shiftSegment, reanchorPath, pathHitsObstacles, occupiedSegments, unrelatedOverlap, collinearOverlap, junctionReanchorCandidates, electricalJunctionPoints, firstSharedNetworkOverlap, nearbyTrunkTaps, routeCongestion, nearParallelForkCandidates, respectsTerminalSides, junctionForkTrunks, junctionForkBranches, routeClarityPenalty, routeInteractionMetrics, clarifyForeignParallel } from "./circuit-routing.js";
import { componentPhysicalObstacle } from "./circuit-geometry.js";
import { liveDraftPath, commitDraftWaypoint, assessDraftPath, alignFixedWaypoints } from "./circuit-drafting.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const LABELS = {
  input:"输入开关", output:"输出灯", vdd:"电源", gnd:"地", junction:"接点",
  nmos:"NMOS", pmos:"PMOS", not:"非门", nand:"与非门", nor:"或非门",
  and:"与门", or:"或门", xor:"异或门", xnor:"同或门", mux2:"二选一选择器",
  sr_latch:"SR锁存器", dff:"D触发器"
};
const FAMILY_ORDER = ["input","output","vdd","gnd","junction","nmos","pmos","not","nand","nor","and","or","xor","xnor","mux2","sr_latch","dff"];
const $ = (tag, cls, parent, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  if (parent) parent.append(n);
  return n;
};
const svgEl = (tag, attrs={}, parent) => {
  const n = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k,v]) => n.setAttribute(k, String(v)));
  if (parent) parent.append(n);
  return n;
};
const deep = x => JSON.parse(JSON.stringify(x));

export const mount = async ctx => {
  const {container, api, chapter, level, state, saveProgress, exit, signal} = ctx;
  const levelId = level.id;
  // Lets players verify that a hard reload actually loaded this repair.
  if(typeof window!=='undefined')window.__ZSHXJWireFixVersion='2026-11-29-component-fork-v6';
  const registryReply = await api("GET", "/api/circuit/components");
  if (signal?.aborted) return;
  container.setAttribute('data-level-description', level.description || '');
  const registry = registryReply.types || {};
  const packages = registryReply.packages || [];
  const packageByType = new Map(packages.map(p => [p.type,p]));
  const shapes = type => {
    if (registry[type]) return registry[type];
    const pkg = packageByType.get(type);
    return pkg ? {name:pkg.name,family:"package",pins:pkg.pins} : {name:type,family:"package",pins:[]};
  };
  const allowed = new Set(level.allowedTypes || []);
  const allowedPackages = new Set(level.allowedPackages || []);
  const paletteTypes = FAMILY_ORDER.filter(t => allowed.has(t));
  const palettePackages = packages.filter(p => allowedPackages.has(p.symbol) && p.isCurrent);
  const saved = state.circuitLevels?.[levelId];
  let graph = deep(saved?.graph || level.initialGraph || {schemaVersion:1,components:[],wires:[]});
  let simState = deep(saved?.simulationState || {});
  let inputValues = {};
  let pinValues = {};
  let outputValues = {};
  let selected = null;
  let selectedPalette = null;
  let wireStart = null;
  // Temporary, user-authored path; only a completed connection changes graph.wires.
  let draftPoints = [];
  let horizontalFirst = true;
  let hoverEndpoint = null;
  let hoverWire = null;
  // One immutable preview plan is reused by the click transaction. A pointer
  // event must never make a second, different routing decision for the same
  // start, target and fixed waypoints.
  // Small LRU: going back and forth between nearby terminals must not rerun
  // expensive same-network tap searches on every hover frame.
  const draftProposalCache = new Map();
  let displayedWireCandidate = null;
  let pointerWorld = null;
  // An explicit 'insert junction' mode never mutates topology before the user
  // points to the desired position. Geometry is versioned separately from the
  // schema-1 electrical netlist (which remains authoritative for evaluation).
  let tapWireKey = null;
  let tapPreview = null;
  const routeCache = new Map();
  const undoStack = [], redoStack = [];
  let committedGraph = deep(graph);
  const endpointId = p => `${p.comp}:${p.pin}`;
  const wireKey = w => [endpointId(w.from),endpointId(w.to)].sort().join('|');
  const ensureEditorLayout = () => {
    if (!graph.editorLayout || graph.editorLayout.version !== 1 ||
        !graph.editorLayout.paths || typeof graph.editorLayout.paths !== 'object' ||
        Array.isArray(graph.editorLayout.paths)) graph.editorLayout = {version:1,paths:{}};
    if(!graph.editorLayout.manualPaths || typeof graph.editorLayout.manualPaths !== "object")
      graph.editorLayout.manualPaths={};
    return graph.editorLayout.paths;
  };
  ensureEditorLayout();
  let zoom = 1, panX = 0, panY = 0;
  // A finite 7200 × 4500 work surface supports advanced circuits.
  // Its minimum zoom is calculated from the surface size, so even at the
  // smallest scale there is NEVER a visible outer margin or paper frame.
  const VIEW_WIDTH=1600, VIEW_HEIGHT=1000, MAX_ZOOM=2;
  const COMPONENT_PADDING=84, GRID_STEP=12;
  const workspace={minX:-2800,minY:-1750,maxX:4400,maxY:2750};
  let drag = null;
  let contextMenu = null;
  let dirty = false; // merely opening a level is not an unsaved change
  let submitting = false;
  let best = null;
  let resultData = null;
  let lastSimError = null;
  let simWarnings = [];
  let blockedRoutes = 0;
  let simTimer = 0;
  let previewRaf = 0;
  let junctionDragRaf = 0;
  let wireDragRaf = 0;
  let componentDragRaf = 0;
  let simEpoch = 0; // only newest request updates visual status
  let simGeneration = 0; // topology changes or reset invalidate old requests
  let simQueue = Promise.resolve(); // serialize input switch ticks to preserve latch memory
  let changeSerial = 0; // keep unsaved edits dirty if saving overlaps an edit
  let saveInProgress = null;
  let disposed = false;
  let debugging = false;
  let debugSerial = 0;

  const host = container;
  host.classList.add("circuit-editor-host");
  const top = $("section","ce-top",host);
  if (ctx.storyReplay) {
    $("div","ce-replay-note",top,"重温练习模式 · 已保留原通关成绩与首次完成时间；「运行」可自由调试，再次「提交」不会取消通关、不重复发放铜钱（仅记录练习提交次数）。保存仅本次练习有效。");
  }
  const heading = $("div","ce-heading",top);
  const titleWrap = $("div","",heading);
  $("p","ce-kicker",titleWrap,`${chapter.title} · ${level.layer === "transistor" ? "晶体管层" : level.layer === "gate" ? "逻辑门层" : "时序逻辑层"}`);
  $("h2","",titleWrap,level.title);
  $("p","ce-objective",titleWrap,level.description || `搭建电路，使 ${level.interface.inputs.map(x=>x.name).join("、")} 对应正确的 ${level.interface.outputs.map(x=>x.name).join("、")} 输出。`);
  const bestText=$("p","ce-best",heading,"最佳记录：读取中…");
  const actions=$("div","ce-actions",top);
  const saveBtn=$("button","ce-button ce-button--primary",actions,"保存进度");
  const runBtn=$("button","ce-button",actions,"▶ 运行电路");
  const submitBtn=$("button","ce-button ce-button--accent",actions,"提交评测");
  const clearBtn=$("button","ce-button",actions,"清空画布");
  const backBtn=$("button","ce-button",actions,ctx.returnLabel || "返回关卡列表");

  const feedback=$("p","ce-feedback",host);
  feedback.setAttribute("role","status");
  feedback.setAttribute("aria-live","polite");
  feedback.textContent="拖入元件，点击数字 0/1 切换输入；点击端子画线，移动鼠标预览，单击固定拐点。空格切方向，Esc 取消。";
  feedback.title=feedback.textContent;
  const layout=$("div","ce-layout",host);
  const palette=$("aside","ce-palette",layout);
  $("h3","ce-section-title",palette,"元件道具栏");
  const builtinGroup=$("div","ce-palette-group",palette);
  $("h4","",builtinGroup,"本层元件");
  const paletteList=$("div","ce-palette-list",builtinGroup);
  const pkgGroup=palettePackages.length ? $("div","ce-palette-group",palette) : null;
  if (pkgGroup) { $("h4","",pkgGroup,"我的封装"); }
  const pkgList=pkgGroup ? $("div","ce-palette-list",pkgGroup) : null;

  const stage=$("main","ce-stage",layout);
  const toolbar=$("div","ce-toolbar",stage);
  const toolHint=$("span","ce-toolbar-label",toolbar,"接线编辑");
  const undoBtn=$("button","ce-icon-button",toolbar,"↶ 撤销");
  const redoBtn=$("button","ce-icon-button",toolbar,"↷ 重做");
  const directionBtn=$("button","ce-icon-button ce-dir-toggle",toolbar,"横向优先");
  directionBtn.title="接线中按空格键切换转弯方向";
  const deleteBtn=$("button","ce-icon-button ce-tool-danger",toolbar,"删除选中");
  deleteBtn.title="删除当前元件或连线（Delete）";
  deleteBtn.disabled=true;
  undoBtn.disabled=true;redoBtn.disabled=true;
  const toolSpacer=$("span","ce-toolbar-spacer",toolbar);
  const zoomOut=$("button","ce-icon-button",toolbar,"−");
  const zoomLabel=$("span","ce-zoom-label",toolbar,"100%");
  const zoomIn=$("button","ce-icon-button",toolbar,"＋");
  const fitBtn=$("button","ce-icon-button",toolbar,"定位电路");
  const canvasWrap=$("div","ce-canvas-wrap",stage);
  const svg=svgEl("svg",{class:"ce-canvas",viewBox:"0 0 1600 1000",
    preserveAspectRatio:"xMidYMid slice",role:"img","aria-label":"电路设计画布"},canvasWrap);
  const defs=svgEl("defs",{},svg);
  const pattern=svgEl("pattern",{id:"ce-grid",width:24,height:24,patternUnits:"userSpaceOnUse"},defs);
  svgEl("circle",{cx:2,cy:2,r:1.15,class:"ce-grid-dot"},pattern);
  const world=svgEl("g",{class:"ce-world"},svg);
  // The paper and grid move together. The workspace remains bounded in
  // world coordinates, but its outer edge is never drawn on screen.
  const paper=svgEl("rect",{class:"ce-workspace-paper","pointer-events":"none"},world);
  const paperGrid=svgEl("rect",{class:"ce-workspace-grid",fill:"url(#ce-grid)",
    "pointer-events":"none"},world);
  const wiresLayer=svgEl("g",{class:"ce-wires"},world);
  const previewLayer=svgEl("g",{class:"ce-wire-preview","pointer-events":"none"},world);
  const compsLayer=svgEl("g",{class:"ce-components"},world);
  // The drag ghost is deliberately independent of the main renderer. Pointer
  // motion must never run full-circuit A* searches or replace the entire SVG.
  const junctionDragLayer=svgEl("g",{class:"ce-junction-drag-overlay",
    "pointer-events":"none","aria-hidden":"true"},world);
  // Segment edits are a pure visual transaction until pointerup. They must
  // never change saved/manual routes in response to intermediate pointermoves.
  const wireDragLayer=svgEl("g",{class:"ce-segment-drag-overlay",
    "pointer-events":"none","aria-hidden":"true"},world);
  const componentDragLayer=svgEl("g",{class:"ce-component-drag-overlay",
    "pointer-events":"none","aria-hidden":"true"},world);
  const right=$("aside","ce-inspector",layout);
  $("h3","ce-section-title",right,"状态与提示");
  const detail=$("section","ce-detail",right);
  const warnings=$("section","ce-warnings",right);
  const legend=$("section","ce-legend",right);
  $("h4","",legend,"电平图例");
  const highLegend=$("p","ce-legend-item ce-high",legend,"● 高电平（1）");
  const lowLegend=$("p","ce-legend-item ce-low",legend,"● 低电平（0）");
  $("p","ce-legend-item ce-unknown",legend,"◆ 未知 / 冲突（X）");
  $("p","ce-legend-item ce-floating",legend,"○ 悬空 / 高阻（Z）");
  const resetSim=$("button","ce-button",right,"复位模拟");
  const result=$("section","ce-result",host);
  result.hidden=true;
  // Debug uses an independent, non-modal lower-left paper slip. The formal
  // submission's .ce-result and its full-screen veil remain unchanged.
  const debugPanel=$("section","ce-debug-result",host);
  debugPanel.hidden=true;
  debugPanel.setAttribute("role","status");
  debugPanel.setAttribute("aria-live","polite");

  const pinInfo=(type,name)=>shapes(type).pins.find(p=>p.name===name);
  const pinLookup = endpoint => {
    const component=graph.components.find(c=>c.id===endpoint.comp);
    return component ? pinInfo(component.type,endpoint.pin) : null;
  };
  const status=(message,kind="info")=>{
    feedback.textContent=message;
    feedback.title=message; // full text remains available when status bar is truncated
    feedback.dataset.kind=kind;
  };
  /** 所有 UI 入口通过同一模式转换，禁止放置与连线状态并存。 */
  function intent(type,value=null){
    const transition=transitionEditorMode(
      {palette:selectedPalette,pin:wireStart,selection:selected},
      {type,value});
    selectedPalette=transition.state.palette;
    wireStart=transition.state.pin;
    selected=transition.state.selection;
    palette.querySelectorAll(".ce-palette-item").forEach(item=>{
      const active=item.dataset.type===selectedPalette;
      item.classList.toggle("is-active",active);
      item.setAttribute("aria-pressed",String(active));
    });
    if (type !== "SELECT" && type !== "WIRE_DONE" && type !== "PLACED") {
      tapWireKey=null;tapPreview=null;
    }
    if(!wireStart){draftPoints=[];hoverEndpoint=null;hoverWire=null;}
    stage.dataset.mode=tapWireKey?"junction":wireStart?"wire":selectedPalette?"place":"select";
    deleteBtn.disabled=!selected;
    undoBtn.disabled=!undoStack.length; redoBtn.disabled=!redoStack.length;
    toolHint.textContent=tapWireKey?"选择接点位置":wireStart?"实时布线 · 单击固定拐点":selectedPalette?"放置元件":"接线编辑";
    return transition.effect;
  }
  function recordHistory(){
    const next=JSON.stringify(graph);
    if(next!==JSON.stringify(committedGraph)){
      undoStack.push(committedGraph);if(undoStack.length>70)undoStack.shift();
      committedGraph=deep(graph);redoStack.length=0;
    }
    undoBtn.disabled=!undoStack.length;redoBtn.disabled=!redoStack.length;
  }
  function markChanged({resetState=true}={}){
    recordHistory();routeCache.clear();
    changeSerial++;
    simGeneration++;
    dirty=true;
    result.hidden=true; // prior submission is not the score of the edited graph
    ++debugSerial;
    debugPanel.hidden=true; // never display diagnostics for an older graph
    pinValues={};outputValues={};simWarnings=[];lastSimError=null;
    if(resetState) simState={};
  }
  function markGeometryChanged(){
    recordHistory();routeCache.clear();changeSerial++;dirty=true;
    ++debugSerial;
    debugPanel.hidden=true;
  }
  const nodeById=()=>new Map(graph.components.map(c=>[c.id,c]));
  const baseDims=comp=>{
    const shape=shapes(comp.type);
    if (comp.type==="junction") return {w:28,h:28};
    const n=Math.max(shape.pins.filter(p=>p.direction==="in").length,
                     shape.pins.filter(p=>p.direction==="out").length);
    const w=comp.type==="input"||comp.type==="output"?128:
      comp.type==="vdd"||comp.type==="gnd"?116:156;
    return {w,h:Math.max(76,n*28+34)};
  };
  const dims=comp=>{
    const base=baseDims(comp),rotation=comp.rotation||0;
    return rotation%180===90?{w:base.h,h:base.w}:base;
  };
  // The actual symbol, including rotation, is the obstacle. UI hit rectangles
  // and captions are not electrical geometry. Always include BOTH endpoint
  // components: a terminal is a legal entry, not an immunity for its body.
  // Glyph geometry is identical until a component is translated/rotated.
  // Pointermove may evaluate many local candidates; don't rebuild expensive
  // Bézier polygon approximations for all unrelated components each frame.
  const physicalShapeCache=new Map();
  const componentObstacle=c=>{
    const d=baseDims(c);
    const signature=`${c.type}|${c.x}|${c.y}|${c.rotation||0}|${d.w}|${d.h}`;
    const cached=physicalShapeCache.get(c.id);
    if(cached?.signature===signature)return cached.geometry;
    const geometry=componentPhysicalObstacle(c,d,shapes(c.type).pins||[]);
    physicalShapeCache.set(c.id,{signature,geometry});
    return geometry;
  };
  const physicalObstacles=()=>graph.components.filter(c=>c.type!=="junction")
    .map(componentObstacle).filter(Boolean);
  const foreignJunctionObstacles=ids=>graph.components
    .filter(c=>c.type==='junction'&&!ids.has(c.id))
    .map(c=>({x:c.x+7,y:c.y+7,w:14,h:14}));

  // Old saves may already contain components outside the new default sheet.
  // Enlarge ONCE to fit those saved components without moving or losing data.
  for(const c of graph.components){
    if(!Number.isFinite(c.x)||!Number.isFinite(c.y))continue;
    const box=dims(c);
    workspace.minX=Math.min(workspace.minX,Math.floor((c.x-420)/GRID_STEP)*GRID_STEP);
    workspace.minY=Math.min(workspace.minY,Math.floor((c.y-420)/GRID_STEP)*GRID_STEP);
    workspace.maxX=Math.max(workspace.maxX,Math.ceil((c.x+box.w+420)/GRID_STEP)*GRID_STEP);
    workspace.maxY=Math.max(workspace.maxY,Math.ceil((c.y+box.h+420)/GRID_STEP)*GRID_STEP);
  }
  for(const rect of [paper,paperGrid]){
    rect.setAttribute("x",workspace.minX);
    rect.setAttribute("y",workspace.minY);
    rect.setAttribute("width",workspace.maxX-workspace.minX);
    rect.setAttribute("height",workspace.maxY-workspace.minY);
  }
  const restrictComponent=(comp,x,y)=>{
    const {w,h}=dims(comp);
    const minX=Math.ceil((workspace.minX+COMPONENT_PADDING)/GRID_STEP)*GRID_STEP;
    const minY=Math.ceil((workspace.minY+COMPONENT_PADDING)/GRID_STEP)*GRID_STEP;
    const maxX=Math.floor((workspace.maxX-w-COMPONENT_PADDING)/GRID_STEP)*GRID_STEP;
    const maxY=Math.floor((workspace.maxY-h-COMPONENT_PADDING)/GRID_STEP)*GRID_STEP;
    return {x:Math.max(minX,Math.min(maxX,Math.round(x/GRID_STEP)*GRID_STEP)),
      y:Math.max(minY,Math.min(maxY,Math.round(y/GRID_STEP)*GRID_STEP))};
  };
  const withinWorkspace=point=>point&&
    point.x>=workspace.minX&&point.x<=workspace.maxX&&
    point.y>=workspace.minY&&point.y<=workspace.maxY;
  // Cover, not "contain": the lowest scale makes the paper fill the whole
  // viewport, and higher scales allow panning only while paper still covers it.
  // The default 7200x4500 sheet fits exactly at 2/9 (≈22.2%).
  const minZoom=()=>Math.max(
    VIEW_WIDTH/(workspace.maxX-workspace.minX),
    VIEW_HEIGHT/(workspace.maxY-workspace.minY));
  const constrainPan=()=>{
    const clampAxis=(value,screen,min,max)=>{
      const low=screen-zoom*max,high=-zoom*min;
      if(low>high)return (low+high)/2; // floating point rounding safeguard
      return Math.max(low,Math.min(high,value));
    };
    panX=clampAxis(panX,VIEW_WIDTH,workspace.minX,workspace.maxX);
    panY=clampAxis(panY,VIEW_HEIGHT,workspace.minY,workspace.maxY);
  };
  const zoomText=()=>`${Number((zoom*100).toFixed(1))}%`;

  const rotateVector=(x,y,rotation)=>{
    if(rotation===90)return {x:-y,y:x};
    if(rotation===180)return {x:-x,y:-y};
    if(rotation===270)return {x:y,y:-x};
    return {x,y};
  };
  const rotateSide=(side,rotation)=>{
    const order=["right","bottom","left","top"];
    return side==="any"?side:order[(order.indexOf(side)+rotation/90)%4];
  };
  const getPinPoint=(comp,pin)=>{
    const base=baseDims(comp),box=dims(comp);
    if(comp.type==="junction")return {x:comp.x+box.w/2,y:comp.y+box.h/2,side:"any"};
    const shape=shapes(comp.type),inputs=shape.pins.filter(p=>p.direction==="in"),
      outputs=shape.pins.filter(p=>p.direction==="out");
    const group=pin.direction==="in"?inputs:outputs;
    const index=group.findIndex(p=>p.name===pin.name);
    let px=pin.direction==="in"?0:base.w;
    let py=base.h/2+(index-(group.length-1)/2)*28;
    let side=pin.direction==="in"?"left":"right";
    // The electrical endpoint is the visible end of the circuit symbol's lead,
    // never an invisible corner of an enclosing UI card.
    if((comp.type==="nmos"||comp.type==="pmos")&&pin.name==="gate"){
      px=0;py=base.h/2;side="left";
    }else if((comp.type==="nmos"||comp.type==="pmos")&&pin.name==="source"){
      px=base.w/2+34;py=0;side="top";
    }else if((comp.type==="nmos"||comp.type==="pmos")&&pin.name==="drain"){
      px=base.w/2+34;py=base.h;side="bottom";
    }else if(comp.type==="vdd"){
      px=base.w/2;py=base.h;side="bottom";
    }else if(comp.type==="gnd"){
      px=base.w/2;py=0;side="top";
    }
    const rotation=comp.rotation||0;
    const vec=rotateVector(px-base.w/2,py-base.h/2,rotation);
    return {x:comp.x+box.w/2+vec.x,y:comp.y+box.h/2+vec.y,
            side:rotateSide(side,rotation)};
  };
  const toWorld=e=>{
    const p=svg.createSVGPoint(); p.x=e.clientX; p.y=e.clientY;
    const m=world.getScreenCTM(); return m ? p.matrixTransform(m.inverse()) : {x:0,y:0};
  };

  // Snap distances are measured in on-screen pixels, not SVG viewBox units.
  // This keeps terminals usable when the whole 1600x1000 canvas is scaled down.
  const PIN_START_SNAP_PX=10;
  const PIN_FINISH_SNAP_PX=12;
  const WIRE_SNAP_PX=9;
  const SNAP_TIE_PX=2.5;
  const worldUnitsPerScreenPixel=()=>{
    const matrix=world.getScreenCTM();
    const scale=matrix?Math.hypot(matrix.a??1,matrix.b??0):zoom;
    return 1/Math.max(scale,0.0001);
  };
  const pinSnapAt=(point,maxPx=PIN_FINISH_SNAP_PX,target=null)=>{
    if(!point)return null;
    const explicit=target?.closest?.("[data-pin-comp]");
    if(explicit){
      const component=nodeById().get(explicit.dataset.pinComp);
      const pin=component&&pinInfo(component.type,explicit.dataset.pin);
      if(pin){
        const position=getPinPoint(component,pin);
        return {endpoint:{comp:component.id,pin:pin.name},
          point:position,side:position.side,distance:0,explicit:true};
      }
    }
    const unit=worldUnitsPerScreenPixel(),radius=maxPx*unit;
    let best=null,second=Infinity;
    for(const comp of graph.components){
      const allPins=shapes(comp.type).pins||[];
      // Historical junction pins a/b/c/d/out have one *visible* terminal.
      const pins=comp.type==="junction"?allPins.filter(p=>p.name==="out"):allPins;
      for(const pin of pins){
        const position=getPinPoint(comp,pin);
        const distance=Math.hypot(position.x-point.x,position.y-point.y);
        if(distance>radius)continue;
        if(!best||distance<best.distance){
          if(best)second=Math.min(second,best.distance);
          best={endpoint:{comp:comp.id,pin:pin.name},point:position,
            side:position.side,distance};
        }else second=Math.min(second,distance);
      }
    }
    // Close, equally plausible terminals must not silently choose the wrong pin.
    return best&&second-best.distance>SNAP_TIE_PX*unit?best:null;
  };
  const wireSnapAt=(point,onlyIndex=null)=>{
    if(!point)return null;
    const unit=worldUnitsPerScreenPixel(),radius=WIRE_SNAP_PX*unit;
    let best=null,second=Infinity;
    graph.wires.forEach((wire,index)=>{
      if(onlyIndex!==null&&index!==onlyIndex)return;
      const projected=projectToPath(point,getWireLayout(wire,index).points);
      if(!projected||projected.distance>radius)return;
      if(!best||projected.distance<best.distance){
        if(best)second=Math.min(second,best.distance);
        best={index,point:projected.point,distance:projected.distance};
      }else second=Math.min(second,projected.distance);
    });
    // A visual crossing does not imply an electrical junction.
    return best&&second-best.distance>SNAP_TIE_PX*unit?best:null;
  };
  const wiringSnapAt=(point,target=null,altKey=false)=>{
    const pin=altKey?null:pinSnapAt(point,PIN_FINISH_SNAP_PX,target);
    // The actual pointer target disambiguates visually adjacent conductors.
    // Nearest-distance ties alone used to show a valid preview and then
    // discard the click on the very conductor the user was touching.
    const explicit=target?.closest?.('[data-wire]');
    const selectedIndex=explicit&&Number(explicit.dataset.wire);
    const chosen=Number.isInteger(selectedIndex)&&selectedIndex>=0&&
      selectedIndex<graph.wires.length?wireSnapAt(point,selectedIndex):null;
    const wire=chosen||wireSnapAt(point);
    const unit=worldUnitsPerScreenPixel();
    if(!pin&&wire){
      // A click just inside a conductor's first few units is a connection
      // to its existing terminal, NOT an unsplittable miniature branch.
      // Do this in the shared hover/click resolver so a green preview can
      // never turn into an endpoint-distance rejection on pointerdown.
      const w=graph.wires[wire.index],ends=w&&wireEndpoints(w);
      if(ends){
        const endsWithPins=[{endpoint:w.from,point:ends.a},
          {endpoint:w.to,point:ends.b}];
        const near=endsWithPins.find(item=>
          Math.hypot(item.point.x-wire.point.x,item.point.y-wire.point.y)<10.01);
        if(near)return {pin:{...near,side:near.point.side,distance:0},wire:null};
      }
    }
    // A directly clicked or visibly close terminal wins over a nearby wire.
    if(pin&&(pin.explicit||!wire||pin.distance<=6*unit||pin.distance<=wire.distance+2*unit))
      return {pin,wire:null};
    return {pin:null,wire};
  };
  function electricalNets(){
    // Union-find includes the five equivalent pins of a junction component.
    const parent=new Map();
    const find=x=>{if(!parent.has(x))parent.set(x,x);const p=parent.get(x);
      if(p!==x)parent.set(x,find(p));return parent.get(x);};
    const union=(a,b)=>{const ra=find(a),rb=find(b);if(ra!==rb)parent.set(rb,ra);};
    graph.components.filter(c=>c.type==="junction").forEach(c=>{
      const pins=shapes(c.type).pins;
      for(const pin of pins)union(`${c.id}:out`,`${c.id}:${pin.name}`);
    });
    graph.wires.forEach(w=>union(endpointId(w.from),endpointId(w.to)));
    return {ids:graph.wires.map(w=>find(endpointId(w.from))),
      endpointNet:p=>find(endpointId(p))};
  }
  const electricalNetIds=()=>electricalNets().ids;
  function wireEndpoints(wire,nodes=nodeById()){
    const a=nodes.get(wire.from.comp),b=nodes.get(wire.to.comp);
    const ap=a&&pinInfo(a.type,wire.from.pin),bp=b&&pinInfo(b.type,wire.to.pin);
    return a&&b&&ap&&bp?{a:getPinPoint(a,ap),b:getPinPoint(b,bp)}:null;
  }
  const sameXY=(a,b)=>a&&b&&Math.abs(a.x-b.x)<0.01&&Math.abs(a.y-b.y)<0.01;
  function ensureRoutes(){
    if(routeCache.size===graph.wires.length &&
       graph.wires.every(w=>routeCache.has(wireKey(w))))
      return graph.wires.map(w=>routeCache.get(wireKey(w)));
    const paths=ensureEditorLayout(),nodes=nodeById();
    const nets=electricalNetIds();const occupied=[];const layouts=[];
    const allObstacles=physicalObstacles();
    graph.wires.forEach((w,i)=>{
      const key=wireKey(w),ends=wireEndpoints(w,nodes);
      if(!ends){layouts.push({points:[],path:"",avoided:false,overlaps:0});return;}
      let points=paths[key];
      const otherObstacles=allObstacles;
      if(pathIsOrthogonal(points)){
        points=compactPath(points);
        if(!sameXY(points[0],ends.a)||!sameXY(points[points.length-1],ends.b))
          points=reanchorPath(points,ends.a,ends.b);
        // The player owns a manually drawn path. Never silently reroute it.
        // Existing routes do not get re-laid merely because the rest of the
        // circuit became denser. Only an actual component penetration (not a
        // legal wire crossing) makes an automatically generated path stale.
        if(points && !graph.editorLayout.manualPaths[key] && drag?.kind!=="component" &&
          pathHitsObstacles(points,otherObstacles,2))points=null;
      } else points=null;
      if(!points){
        const generated=routeOrthogonal(ends.a,ends.b,allObstacles,
          {occupied,net:nets[i],clearance:3,preferSparse:true});
        points=generated.points;
      }
      paths[key]=points;
      const overlap=occupiedSegments(points,nets[i]);
      const overlapCount=unrelatedOverlap(points,occupied,nets[i]);
      const clear=pathIsOrthogonal(points)&&!pathHitsObstacles(points,otherObstacles,2)&&
        respectsTerminalSides(points,ends.a.side,ends.b.side);
      const layout={points,path:pathIsOrthogonal(points)?pointsToPath(points):'',
        avoided:clear,overlaps:overlapCount};
      occupied.push(...overlap);
      layouts.push(layout);
      routeCache.set(key,layout);
    });
    // Do not carry orphan geometry across deletions or edge rewrites.
    const active=new Set(graph.wires.map(wireKey));
    for(const key of Object.keys(paths))if(!active.has(key)){
      delete paths[key];delete graph.editorLayout.manualPaths[key];
    }
    return layouts;
  }
  const getWireLayout=(wire,index)=>routeCache.get(wireKey(wire)) || ensureRoutes()[index] ||
    {path:"",points:[],avoided:false};
  function insertWirePath(w,points){
    ensureEditorLayout()[wireKey(w)]=compactPath(points);
    graph.editorLayout.manualPaths[wireKey(w)]=true;
    routeCache.clear();
  }
  const setWorldTransform=()=>{
    constrainPan();
    const spacing=zoom<.35?96:zoom<.7?48:24;
    pattern.setAttribute("width",spacing);
    pattern.setAttribute("height",spacing);
    world.setAttribute("transform",`translate(${panX} ${panY}) scale(${zoom})`);
  };
  // One lightweight menu for both object types. It lives in the unscaled
  // canvas wrapper, so zooming never shrinks the buttons or moves their hitbox.
  const closeContextMenu=()=>{
    if(!contextMenu)return;
    contextMenu.remove();
    contextMenu=null;
  };
  const onContextPointerDown=e=>{
    if(contextMenu&&!contextMenu.contains(e.target))closeContextMenu();
  };
  const onContextViewportChange=()=>closeContextMenu();
  host.addEventListener("pointerdown",onContextPointerDown,true);
  window.addEventListener("resize",onContextViewportChange);

  function showContextMenu(e,target){
    closeContextMenu();
    const menu=$("div","ce-context-menu",canvasWrap);
    contextMenu=menu;
    menu.setAttribute("role","menu");
    menu.setAttribute("aria-label",target.kind==="wire"?"导线快捷操作":"元件快捷操作");
    // Do not let the browser's own context menu replace ours.
    menu.addEventListener("contextmenu",event=>event.preventDefault());
    menu.addEventListener("keydown",event=>{
      if(!["ArrowDown","ArrowUp","Home","End"].includes(event.key))return;
      const items=[...menu.querySelectorAll("button")];
      const current=items.indexOf(document.activeElement);
      if(!items.length)return;
      const index=event.key==="Home"?0:event.key==="End"?items.length-1:
        (current+(event.key==="ArrowDown"?1:-1)+items.length)%items.length;
      items[index].focus({preventScroll:true});
      event.preventDefault();event.stopPropagation();
    });

    const addAction=(label,icon,danger,activate)=>{
      const item=$("button","ce-context-action"+(danger?" is-danger":""),menu);
      item.type="button";
      item.setAttribute("role","menuitem");
      item.setAttribute("data-context-action",activate);
      const graphic=$("span","ce-context-icon",item,icon);
      graphic.setAttribute("aria-hidden","true");
      $("span","ce-context-label",item,label);
      item.addEventListener("click",event=>{
        event.preventDefault();event.stopPropagation();
        closeContextMenu();
        if(submitting||disposed)return;
        if(target.kind==="component"){
          if(!nodeById().has(target.id))return;
          intent("SELECT",{kind:"component",id:target.id});
          if(activate==="rotate")rotateSelected();
          else deleteSelected();
        }else{
          const index=graph.wires.findIndex(w=>wireKey(w)===target.key);
          if(index<0)return;
          intent("SELECT",{kind:"wire",index});
          if(activate==="junction")branchFromWire(index,target.point);
          else deleteSelected();
        }
      });
      return item;
    };
    if(target.kind==="component"){
      const c=nodeById().get(target.id);
      if(!c){closeContextMenu();return;}
      if(c.type!=="junction")addAction("顺时针旋转 90°","↻",false,"rotate");
      addAction("删除元件","×",true,"delete");
    }else{
      addAction("添加连接点","⊕",false,"junction");
      addAction("删除导线","×",true,"delete");
    }
    // Use client coordinates (not SVG world units) and clamp to the viewport.
    const rect=canvasWrap.getBoundingClientRect();
    const width=menu.offsetWidth||196,height=menu.offsetHeight||98;
    const left=e.clientX-rect.left+3,top=e.clientY-rect.top+3;
    menu.style.left=`${Math.max(6,Math.min(left,Math.max(6,rect.width-width-6)))}px`;
    menu.style.top=`${Math.max(6,Math.min(top,Math.max(6,rect.height-height-6)))}px`;
    menu.querySelectorAll("button")[0]?.focus?.({preventScroll:true});
  }
  const freshId=type=>{
    const idBase=type.startsWith("pkg:")?"pkg":type.replace(/[^a-z0-9]/gi,"");
    let i=1,id=`${idBase}${i}`;
    const used=new Set(graph.components.map(c=>c.id));
    while(used.has(id))id=`${idBase}${++i}`;
    return id;
  };
  const addComponent=(type,point)=>{
    if(graph.components.length>=300){status("画布最多允许300个元件，请先删除不用的元件。","error");return;}
    const id=freshId(type);
    const sample={type},d=dims(sample);
    const c={id,type,x:Math.round((point.x-d.w/2)/12)*12,y:Math.round((point.y-d.h/2)/12)*12};
    if(type==="input") { const names=level.interface.inputs.map(x=>x.name); const name=names.find(n=>!graph.components.some(x=>x.type==="input"&&x.name===n)); if(!name){status("本关所需输入开关已全部放置");return;} c.name=name; }
    if(type==="output") { const names=level.interface.outputs.map(x=>x.name); const name=names.find(n=>!graph.components.some(x=>x.type==="output"&&x.name===n)); if(!name){status("本关所需输出灯已全部放置");return;} c.name=name; }
    Object.assign(c,restrictComponent(c,c.x,c.y));
    graph.components.push(c);
    intent("PLACED",{kind:"component",id});
    markChanged();
    status(`已放置 ${shapes(type).name || LABELS[type] || type}（${id}）${selectedPalette?"；继续点击空白处可放置，点引脚将切换为接线。":"。"}`,"success");
    render(); scheduleSim();
  };
  const renderPaletteItem=(type,name,parent,packageItem)=>{
    const item=$("div","ce-palette-item",parent);
    item.setAttribute("role","button");
    item.setAttribute("tabindex","0");
    item.setAttribute("aria-pressed","false");
    item.draggable=true; item.dataset.type=type;
    const icon=$("span","ce-mini-symbol",item);
    const preview=svgEl("svg",{viewBox:"0 0 160 100",class:"ce-palette-symbol",
      role:"img","aria-label":`${name || LABELS[type] || type} 符号`},icon);
    drawSymbol(preview,{type,name:""},shapes(type),160,100);
    $("span","",item,name || LABELS[type] || type);
    const arm=()=>{
      if(submitting)return;
      intent("PALETTE",type);
      status(selectedPalette?`正在连续放置「${name||LABELS[type]||type}」：点击空白处落子，Esc 取消；点引脚自动开始接线。`:"已退出元件放置模式。");
      render();
    };
    item.addEventListener("click",arm);
    item.addEventListener("keydown",e=>{
      if(e.target===item&&(e.key==="Enter"||e.key===" ")){
        e.preventDefault(); e.stopPropagation(); arm();
      }
    });
    item.addEventListener("dragstart",e=>{
      if(submitting){e.preventDefault();return;}
      e.dataTransfer.setData("text/circuit-type",type);
      e.dataTransfer.effectAllowed="copy";
    });
    if(packageItem){
      const inspect=$("button","ce-package-inspect",item,"内");
      inspect.title="查看封装内部"; inspect.addEventListener("click",e=>{e.stopPropagation();showPackage(packageItem);});
      item.addEventListener("contextmenu",e=>{e.preventDefault();showPackage(packageItem);});
    }
  };
  paletteTypes.forEach(t=>renderPaletteItem(t,registry[t]?.name||LABELS[t],paletteList));
  palettePackages.forEach(p=>renderPaletteItem(p.type,p.name,pkgList,p));

  /** IEC/ANSI-inspired diagrammatic glyphs, constructed from native SVG paths.
   * The visible leads end at the SAME coordinates as getPinPoint(); there is no
   * permanent decorative component card. The familiar rectangular IEC block is
   * kept only for complex / packaged function units, where it is the symbol.
   */
  function drawSymbol(group,c,shape,w,h){
    const type=c.type,cx=w/2,cy=h/2;
    const inputs=(shape.pins||[]).filter(p=>p.direction==="in");
    const outputs=(shape.pins||[]).filter(p=>p.direction==="out");
    const pinY=(i,count)=>cy+(i-(count-1)/2)*28;
    const path=(d,cls="ce-symbol-stroke")=>svgEl("path",{d,class:cls},group);
    const dot=(x,y)=>svgEl("circle",{cx:x,cy:y,r:4.4,class:"ce-symbol-terminal"},group);
    const text=(x,y,value,cls="ce-symbol-label",anchor="middle")=>
      {svgEl("text",{x,y,"text-anchor":anchor,class:cls},group).textContent=value;};
    if(type==="junction"){
      svgEl("circle",{cx,cy,r:5.3,class:"ce-junction-dot"},group);
      return;
    }
    if(type==="input"){
      // A clickable single-bit digital source (actual value is live, not an icon).
      svgEl("rect",{x:12,y:cy-24,width:82,height:48,rx:2,class:"ce-digital-display"},group);
      const bit=inputValues[c.name]??0;
      text(53,cy+14,String(bit),`ce-symbol-value ce-digit ${bit===1?"is-high":"is-low"}`);
      path(`M 94 ${cy} H ${w}`);
      dot(w,cy);
      return;
    }
    if(type==="output"){
      // A digital output probe, drawn as the traditional circle-with-cross lamp.
      const lampX=cx+3,r=23;
      path(`M 0 ${cy} H ${lampX-r}`);
      svgEl("circle",{cx:lampX,cy,r,class:`ce-lamp ${outputValues[c.name]===1?"is-on":outputValues[c.name]==="X"?"is-unknown":outputValues[c.name]==="Z"?"is-floating":""}`},group);
      path(`M ${lampX-15} ${cy-15} L ${lampX+15} ${cy+15} M ${lampX+15} ${cy-15} L ${lampX-15} ${cy+15}`,"ce-lamp-cross");
      dot(0,cy);
      return;
    }
    if(type==="vdd"){
      // Power symbol: upward voltage arrow, terminal below.
      path(`M ${cx} ${h} V ${cy-18} M ${cx-14} ${cy-4} L ${cx} ${cy-20} L ${cx+14} ${cy-4}`);
      dot(cx,h);text(cx,cy-29,"VDD");
      return;
    }
    if(type==="gnd"){
      // Conventional earth ground, terminal above.
      path(`M ${cx} 0 V ${cy} M ${cx-19} ${cy} H ${cx+19} M ${cx-12} ${cy+9} H ${cx+12} M ${cx-5} ${cy+18} H ${cx+5}`);
      dot(cx,0);return;
    }
    if(["nmos","pmos"].includes(type)){
      const gx=cx-9,channel=cx+10,sx=cx+34;
      const upper=cy-25,lower=cy+25;
      // Gate and insulated channel, drain/source pins are at x=cx+34 and y=0/h.
      path(`M 0 ${cy} H ${gx-6} M ${gx} ${upper} V ${lower} M ${channel} ${upper} V ${lower} M ${channel} ${upper} H ${sx} V 0 M ${channel} ${lower} H ${sx} V ${h}`);
      if(type==="pmos")svgEl("circle",{cx:gx-13,cy,r:5.3,class:"ce-invert-bubble"},group);
      // Small body arrow, a recognizable MOSFET distinction without extra leads.
      path(type==="nmos"?`M ${channel} ${cy+11} l 9 -5 l -1 6`:`M ${channel+10} ${cy-7} l -10 5 l 0 -7`,"ce-transistor-arrow");
      dot(0,cy);dot(sx,0);dot(sx,h);
      return;
    }
    if(["not","and","nand","or","nor","xor","xnor"].includes(type)){
      const half=Math.max(29,(inputs.length-1)*14+15);
      const left=52,top=cy-half,bottom=cy+half;
      inputs.forEach((p,i)=>{
        const y=pinY(i,inputs.length);
        // Curved OR/XOR bodies meet the input at about x=59, not x=52.
        const leadEnd=["or","nor","xor","xnor"].includes(type)?60:left;
        path(`M 0 ${y} H ${leadEnd}`,"ce-symbol-lead");dot(0,y);
      });
      if(type==="not"){
        path(`M ${left} ${top} L 115 ${cy} L ${left} ${bottom} Z`,"ce-gate-shape");
      }else if(type==="and"||type==="nand"){
        path(`M ${left} ${top} H 82 A 34 ${half} 0 0 1 82 ${bottom} H ${left} Z`,"ce-gate-shape");
      }else{
        path(`M ${left} ${top} Q 84 ${cy-half*.85} 116 ${cy} Q 84 ${cy+half*.85} ${left} ${bottom} Q 70 ${cy} ${left} ${top} Z`,"ce-gate-shape");
        if(type==="xor"||type==="xnor")path(`M 43 ${top} Q 61 ${cy} 43 ${bottom}`,"ce-gate-extra");
      }
      let outFrom=116;
      if(["not","nand","nor","xnor"].includes(type)){
        svgEl("circle",{cx:123,cy,r:7,class:"ce-invert-bubble"},group);
        outFrom=130;
      }
      path(`M ${outFrom} ${cy} H ${w}`,"ce-symbol-lead");dot(w,cy);
      return;
    }
    // A trapezoid for the multi-input selection unit.
    if(type==="mux2"){
      const top=14,bottom=h-14;
      path(`M 52 ${top} L 113 ${top+14} L 113 ${bottom-14} L 52 ${bottom} Z`,"ce-iec-block");
      inputs.forEach((p,i)=>{const y=pinY(i,inputs.length);
        path(`M 0 ${y} H 52`,"ce-symbol-lead");dot(0,y);
        });
      path(`M 113 ${cy} H ${w}`,"ce-symbol-lead");dot(w,cy);
      text(85,cy+6,"MUX","ce-block-mark");return;
    }
    // IEC rectangular function symbol for latches, flip-flops, custom packages.
    const pad=11,left=49,right=w-40;
    svgEl("rect",{x:left,y:pad,width:right-left,height:h-2*pad,rx:1,class:"ce-iec-block"},group);
    inputs.forEach((p,i)=>{
      const y=pinY(i,inputs.length);
      path(`M 0 ${y} H ${left}`,"ce-symbol-lead");dot(0,y);
      if(p.name==="clk")path(`M ${left} ${y-8} l 8 8 l -8 8`,"ce-clock-mark");
    });
    outputs.forEach((p,i)=>{
      const y=pinY(i,outputs.length);
      path(`M ${right} ${y} H ${w}`,"ce-symbol-lead");dot(w,y);
    });
    const mark=type==="dff"?"D FF":type==="sr_latch"?"SR":(shape.name||LABELS[type]||type);
    text(cx,cy+5,mark,"ce-block-mark");
  }
  function isConnected(component,pin){
    return graph.wires.some(w=>[w.from,w.to].some(e=>e.comp===component&&e.pin===pin));
  }
  function startDraft(endpoint){
    const c=nodeById().get(endpoint.comp),pin=c&&pinInfo(c.type,endpoint.pin);
    if(!c||!pin){draftPoints=[];return;}
    const pt=getPinPoint(c,pin);
    draftPoints=[{x:pt.x,y:pt.y}];
    horizontalFirst=pt.side!=="top"&&pt.side!=="bottom";
    hoverEndpoint=null;hoverWire=null;
    directionBtn.textContent=horizontalFirst?"横向优先":"纵向优先";
  }
  function draftRouteTo(target,targetSide=null,exact=false,alignTerminal=true){
    if(!wireStart||!draftPoints.length)return null;
    return liveDraftPath(draftPoints,target,{horizontalFirst,grid:12,
      startSide:wireStart?getPinPoint(nodeById().get(wireStart.comp),
        pinInfo(nodeById().get(wireStart.comp).type,wireStart.pin)).side:null,
      endSide:targetSide,exactTarget:exact,alignTerminal});
  }
  /**
   * Convert a redundant run into one actual electrical trunk and a branch.
   * A connection may share its SOURCE (fan-out), DESTINATION (fan-in), or an
   * already-connected piece of either electrical net. Never use geometric
   * proximity to decide connectivity: all eligible wires are first checked
   * against graph union-find. The other endpoint is kept on the new branch.
   *
   * For automatically drawn lines, small near-parallel same-net corridors can
   * be joined at a clear interior point of the old trunk. Manually fixed
   * waypoints are only shortened at a PROVEN exact overlap; never guessed.
   */
  function sharedNetworkJoin(points,endpoint){
    if(!wireStart||!endpoint||!pathIsOrthogonal(points)||
       !checkConnection(wireStart,endpoint,pinLookup).valid)return null;
    const alreadyLinked=graph.wires.some(w=>
      (sameEndpoint(w.from,wireStart)&&sameEndpoint(w.to,endpoint))||
      (sameEndpoint(w.from,endpoint)&&sameEndpoint(w.to,wireStart)));
    if(alreadyLinked)return null;
    const {ids,endpointNet}=electricalNets();
    const startNet=endpointNet(wireStart),endNet=endpointNet(endpoint);
    // An existing closed net should not acquire decorative internal loops.
    if(startNet===endNet)return null;
    const oldRoutes=ensureRoutes(),tapPin=pinInfo('junction','out');
    const physical=physicalObstacles();
    if(!tapPin)return null;
    const occupied=oldRoutes.flatMap((layout,i)=>occupiedSegments(layout.points,ids[i]));
    const candidates=[];
    const distanceOf=p=>p.slice(1).reduce((n,pt,i)=>n+
      Math.abs(pt.x-p[i].x)+Math.abs(pt.y-p[i].y),0);
    // Adjacent low-level blue wires are not evidence of one net. A tap that
    // hugs an independent vertical rail should lose to a clear same-net tap.
    const extent={minX:Math.min(...points.map(p=>p.x))-64,
      maxX:Math.max(...points.map(p=>p.x))+64,
      minY:Math.min(...points.map(p=>p.y))-64,
      maxY:Math.max(...points.map(p=>p.y))+64};
    const foreign=occupied.filter(s=>s.net!==startNet&&s.net!==endNet&&
      Math.max(s.a.x,s.b.x)>=extent.minX &&
      Math.min(s.a.x,s.b.x)<=extent.maxX &&
      Math.max(s.a.y,s.b.y)>=extent.minY &&
      Math.min(s.a.y,s.b.y)<=extent.maxY);
    const visualCost=p=>distanceOf(p)+Math.max(0,p.length-2)*19+
      collinearOverlap(p,occupied)*4;
    // Only rank candidate taps by adjacent FOREIGN copper. Do not inflate
    // the original baseline cost and thereby manufacture extra taps simply
    // to improve the aesthetic score of an otherwise valid direct route.
    const foreignLaneCost=p=>routeClarityPenalty(p,foreign,startNet,
      {corners:false})*1.8;
    const baselineCost=visualCost(points),baselineLength=distanceOf(points);
    for(const side of ['target','source']){
      // If the source is already a junction with room for another distinct
      // ray, never insert a second dot along its outgoing wire. That would
      // turn the user's original dot into a decorative two-way node.
      if(side==='source'&&nodeById().get(wireStart.comp)?.type==='junction'&&
         graph.wires.filter(w=>w.from.comp===wireStart.comp||
           w.to.comp===wireStart.comp).length<=2)continue;
      const common=side==='target'?endpoint:wireStart;
      const attach=side==='target'?wireStart:endpoint;
      const net=side==='target'?endNet:startNet;
      const attachPin=pinLookup(attach),attachComp=nodeById().get(attach.comp);
      if(!attachPin||attachPin.width!==tapPin.width||!attachComp)continue;
      const attachPosition=getPinPoint(attachComp,attachPin);
      const commonComp=nodeById().get(common.comp),commonPin=pinLookup(common);
      const commonPosition=commonComp&&commonPin&&getPinPoint(commonComp,commonPin);
      const oriented=side==='target'?points:[...points].reverse();
      const eligible=(wire,i)=>ids[i]===net &&
        Boolean(wire&&pinLookup(wire.from)?.width===tapPin.width &&
          pinLookup(wire.to)?.width===tapPin.width);
      const record=(candidate,kind)=>{
        if(!candidate)return;
        const oldWire=graph.wires[candidate.wireIndex];
        if(!oldWire||!eligible(oldWire,candidate.wireIndex))return;
        const oldLayout=oldRoutes[candidate.wireIndex]?.points;
        const split=candidate.split||null,reuseEndpoint=candidate.reuseEndpoint||null;
        if(!split&&!reuseEndpoint)return;
        // A junction may only replace an interior point of this existing wire
        // or reuse a real endpoint. Never insert a visually detached dot.
        if(!pathIsOrthogonal(candidate.prefix)||candidate.prefix.length<2||
           !sameXY(candidate.prefix[0],attachPosition)||
           !sameXY(candidate.prefix.at(-1),candidate.point)||
           !candidate.prefix.every(withinWorkspace))return;
        if(reuseEndpoint){
          if(sameEndpoint(attach,reuseEndpoint)||
             !checkConnection(attach,reuseEndpoint,pinLookup).valid||
             graph.wires.some(w=>(sameEndpoint(w.from,attach)&&sameEndpoint(w.to,reuseEndpoint))||
               (sameEndpoint(w.to,attach)&&sameEndpoint(w.from,reuseEndpoint))))return;
        }
        if(split && oldRoutes.some((layout,k)=>ids[k]!==net&&
          projectToPath(candidate.point,layout.points)?.distance<6))return;
        const verdict=draftAssessment(candidate.prefix,null,oldWire,attach);
        if(!verdict.ok)return;
        // The existing route must be truly at the pinned wire endpoints;
        // stale geometry from a component drag is never safe to split.
        const ends=wireEndpoints(oldWire);
        if(!ends||!sameXY(oldLayout[0],ends.a)||
           !sameXY(oldLayout.at(-1),ends.b))return;
        const oldEnd=split?Math.min(distanceOf(split.before),distanceOf(split.after)):0;
        // Junctions crowded against a component pin read like extra solder
        // balls. Prefer a short shared trunk with its fork in open space.
        const pinCrowding=split&&oldEnd<40?Math.max(0,40-oldEnd)*2.8:0;
        const commonDistance=commonPosition?
          Math.abs(candidate.point.x-commonPosition.x)+Math.abs(candidate.point.y-commonPosition.y):Infinity;
        const positionPenalty=commonDistance<40&&!reuseEndpoint?36:0;
        const structuralBonus=kind==='existing-elbow'?44:
          kind==='same-net-crossing'?26:kind==='existing-junction'?33:0;
        const cost=visualCost(candidate.prefix)+foreignLaneCost(candidate.prefix)+
          positionPenalty+pinCrowding+(reuseEndpoint?-8:15)-structuralBonus;
        candidates.push({...candidate,attach,side,kind,verdict,cost,
          sharedOrigin:sameEndpoint(oldWire.from,common)||sameEndpoint(oldWire.to,common),
          oldEnd});
      };
      // For source-side joins the route is REVERSED: its earliest shared point
      // is the visible fork farthest from the source, not a dot beside the pin.
      record(firstSharedNetworkOverlap(oriented,graph.wires,oldRoutes,eligible,22),'overlap');
      if(draftPoints.length!==1)continue;
      // For near-parallel runs, sample only the already-connected net. Exact
      // same-terminal fan-outs are allowed a slightly longer common trunk,
      // even if auto-drafting initially placed a corner 24 units from the pin.
      // Cheap discovery first; never run a full obstacle-aware A* search for
      // every eligible wire in a large fan-out merely because the pointer
      // moved over a pin. Sort by proximity so a limited search still chooses
      // meaningful taps. This is a visual optimization, not a correctness
      // prerequisite: the original valid direct route always remains usable.
      const tapQueue=[];
      for(let i=0;i<graph.wires.length;i++){
        const oldWire=graph.wires[i];
        if(!eligible(oldWire,i))continue;
        const samePin=sameEndpoint(oldWire.from,common)||sameEndpoint(oldWire.to,common);
        for(const tap of nearbyTrunkTaps(points,oldRoutes[i]?.points,
          samePin?commonPosition:null,18)){
          if(tap.reason==='shared-terminal'&&!samePin)continue;
          const lane=Math.abs(tap.point.x-attachPosition.x)+
            Math.abs(tap.point.y-attachPosition.y);
          tapQueue.push({i,tap,lane,score:lane+Math.max(0,tap.gap||0)*6});
        }
      }
      tapQueue.sort((a,b)=>a.score-b.score||a.i-b.i);
      let autoTapAttempts=0;
      const seenTaps=new Set();
      for(const {i,tap} of tapQueue){
        if(autoTapAttempts>=6)break;
        const dedup=`${i}:${tap.point.x}:${tap.point.y}`;
        if(seenTaps.has(dedup))continue;
        seenTaps.add(dedup);
        // Never install an apparent solder dot on a crossing from another net.
        if(oldRoutes.some((layout,k)=>ids[k]!==net&&
          projectToPath(tap.point,layout.points)?.distance<7))continue;
        autoTapAttempts++;
        const endpointA=attachPosition,endpointB=tap.point;
        const direct=[
          [endpointA,{x:endpointB.x,y:endpointA.y},endpointB],
          [endpointA,{x:endpointA.x,y:endpointB.y},endpointB]
        ];
        let prefix=null;
        for(const candidate of direct){
          const compact=compactPath(candidate);
          if(pathIsOrthogonal(compact)&&
             draftAssessment(compact,null,graph.wires[i],attach).ok){
            prefix=compact;break;
          }
        }
        if(!prefix){
          const routed=routeOrthogonal({...tap.point,side:'any'},attachPosition,
            physical,{occupied,net,clearance:4,stubLength:24});
          prefix=compactPath([...routed.points].reverse());
        }
        if(!pathIsOrthogonal(prefix)||!sameXY(prefix[0],attachPosition)||
           !sameXY(prefix.at(-1),tap.point))continue;
        const candidateCost=visualCost(prefix);
        if(distanceOf(prefix)>baselineLength*1.14+24||
           candidateCost>baselineCost+36)continue;
        record({wireIndex:i,point:tap.point,split:tap.split,
          reuseEndpoint:null,prefix,distance:distanceOf(prefix),gap:tap.gap},tap.reason);
      }
      // Once a fan-out has a genuine junction, new branches should consider
      // that existing fork even when the newly planned wire runs 12–40 units
      // beside the short A->junction lead. This avoids a second identical
      // outgoing conductor with no dot at its point of divergence.
      if(draftPoints.length===1){
        for(const node of graph.components){
          if(node.type!=='junction'||endpointNet({comp:node.id,pin:'out'})!==net)continue;
          const oldIndex=graph.wires.findIndex((w,i)=>eligible(w,i)&&
            (w.from.comp===node.id||w.to.comp===node.id));
          if(oldIndex<0)continue;
          const pinPoint=getPinPoint(node,tapPin);
          const near=projectToPath(pinPoint,points);
          if(!near||near.distance>92||
             Math.abs(pinPoint.x-attachPosition.x)+
             Math.abs(pinPoint.y-attachPosition.y)<36)continue;
          const routed=routeOrthogonal({...pinPoint,side:'any'},attachPosition,
            physical,{occupied,net,clearance:4,stubLength:24});
          const prefix=compactPath([...routed.points].reverse());
          if(!pathIsOrthogonal(prefix)||
             distanceOf(prefix)>baselineLength*1.15+24||
             visualCost(prefix)>baselineCost+30)continue;
          record({wireIndex:oldIndex,point:pinPoint,
            reuseEndpoint:{comp:node.id,pin:'out'},prefix},'existing-junction');
        }
      }
    }
    if(!candidates.length)return null;
    const exact=candidates.filter(c=>c.kind==='overlap');
    const soft=candidates.filter(c=>c.kind!=='overlap');
    // Preserve the proven same-target join when no suitable source trunk
    // exists, and prefer existing junctions over inventing near-identical ones.
    const sort=(a,b)=>a.cost-b.cost||
      Number(Boolean(b.reuseEndpoint))-Number(Boolean(a.reuseEndpoint))||
      a.wireIndex-b.wireIndex;
    exact.sort(sort);soft.sort(sort);
    const bestExact=exact[0],bestSoft=soft[0];
    if(bestSoft&&(!bestExact ||
        (bestSoft.side==='source'&&bestSoft.sharedOrigin&&
         bestSoft.cost<=bestExact.cost+45&&
         (bestExact.side!=='source'||bestExact.oldEnd<40)) ||
        bestSoft.cost+18<bestExact.cost))return bestSoft;
    return bestExact||bestSoft;
  }
  // Terminal correction is unlimited in distance. Confirm its geometric
  // safety before choosing it; fallback keeps the user's earlier waypoints.
  // For a snapped target, an obstacle-aware suffix may also route around
  // an existing wire instead of superimposing two coincident conductors.
  function safeDraftRoute(target,targetSide,exact,endpoint=null,targetWire=null){
    let route=draftRouteTo(target,targetSide,exact);
    let verdict=route&&draftAssessment(route,endpoint,targetWire);
    if(exact&&targetSide&&draftPoints.length>1&&verdict&&!verdict.ok){
      const unaligned=draftRouteTo(target,targetSide,exact,false);
      const originalVerdict=unaligned&&draftAssessment(unaligned,endpoint,targetWire);
      if(originalVerdict?.ok){route=unaligned;verdict=originalVerdict;}
    }
    if(!exact||!route||!wireStart||!target)return {route,verdict};
    // Same destination: reuse the shared tail, inserting an actual electrical
    // node at the earliest overlap. Different destinations still use the
    // normal overlap-aware avoidance route below.
    if(endpoint && !targetWire && (verdict?.ok||draftPoints.length===1)){
      const join=sharedNetworkJoin(route,endpoint);
      if(join)return {route:join.prefix,verdict:join.verdict,join};
    }
    const {ids,endpointNet}=electricalNets();
    const occupied=ensureRoutes().flatMap((layout,i)=>occupiedSegments(layout.points,ids[i]));
    // The old early-return accepted every non-overlapping path, even one
    // running 12 px beside an unrelated signal for 200 px. For automatic
    // (no fixed-waypoint) connections, compare a few clean orthogonal lanes
    // first. Foreign networks are identified by netlist, not by wire color.
    if(draftPoints.length===1 && pathIsOrthogonal(route) && (endpoint||targetWire)){
      const own=endpointNet(wireStart);
      const targetNet=endpoint?endpointNet(endpoint):endpointNet(targetWire.from);
      const foreign=occupied.filter(s=>s.net!==own&&s.net!==targetNet);
      const source=nodeById().get(wireStart.comp),pin=source&&pinInfo(source.type,wireStart.pin);
      const firstSide=source&&pin?getPinPoint(source,pin).side:'any';
      const forbiddenFirstRays=[];
      if(source?.type==='junction'){
        for(const w of graph.wires){
          if(w.from.comp!==source.id&&w.to.comp!==source.id)continue;
          const index=graph.wires.indexOf(w),pts=getWireLayout(w,index).points;
          if(!pathIsOrthogonal(pts))continue;
          const outward=w.from.comp===source.id?pts:[...pts].reverse();
          const a=outward[0],b=outward[1];
          forbiddenFirstRays.push(Math.abs(a.x-b.x)>.01?
            (b.x>a.x?'R':'L'):(b.y>a.y?'D':'U'));
        }
      }
      const candidate=clarifyForeignParallel(route,foreign,own,{
        startSide:firstSide,endSide:targetSide||'any',forbiddenFirstRays,
        validate:points=>points.every(withinWorkspace)&&
          draftAssessment(points,endpoint,targetWire).ok
      });
      if(candidate!==route){route=candidate;verdict=draftAssessment(route,endpoint,targetWire);}
    }
    const cost=points=>points.slice(1).reduce((n,p,i)=>
      n+Math.abs(p.x-points[i].x)+Math.abs(p.y-points[i].y),0)+
      Math.max(0,points.length-2)*19+collinearOverlap(points,occupied)*4;
    const baselineOverlap=collinearOverlap(route,occupied);
    if(verdict?.ok&&baselineOverlap<0.01)return {route,verdict};
    const omitted=new Set([wireStart.comp,endpoint?.comp]);
    if(targetWire){omitted.add(targetWire.from.comp);omitted.add(targetWire.to.comp);}
    const obstacles=physicalObstacles();
    const source=nodeById().get(wireStart.comp);
    const sourcePin=source&&pinInfo(source.type,wireStart.pin);
    const startSide=sourcePin&&getPinPoint(source,sourcePin).side;
    // Preserve manually chosen legs unless a segment is proven to retrace
    // itself. The endpoint-aware prefix may move the nearest existing elbow.
    const aligned=targetSide?alignFixedWaypoints(draftPoints,target,targetSide):null;
    // Once a snapped terminal can safely absorb a clicked elbow, that
    // correction is part of the user's intention. Never let a slightly
    // cheaper autoroute resurrect the old overshoot or short zigzag.
    const alignedPath=aligned?compactPath([...aligned,target]):null;
    const alignedSafe=alignedPath&&draftAssessment(alignedPath,endpoint,targetWire).ok;
    const prefixes=aligned?(alignedSafe?[aligned]:[aligned,draftPoints]):[draftPoints];
    for(const fixed of prefixes){
      const last=fixed[fixed.length-1];
      const autorouted=routeOrthogonal({...last,side:fixed.length===1?startSide:"any"},
        {...target,side:targetSide||"any"},obstacles,
        {occupied,net:endpointNet(wireStart),clearance:4,stubLength:24});
      const candidate=compactPath([...fixed.slice(0,-1),...autorouted.points]);
      if(candidate.length<2||!candidate.every(withinWorkspace))continue;
      // Automatic avoidance must not attach to the wrong side of a terminal.
      if(targetSide){
        const lastStep=candidate[candidate.length-2],end=candidate.at(-1);
        const legal=targetSide==="left"?lastStep.y===end.y&&lastStep.x<end.x:
          targetSide==="right"?lastStep.y===end.y&&lastStep.x>end.x:
          targetSide==="top"?lastStep.x===end.x&&lastStep.y<end.y:
          lastStep.x===end.x&&lastStep.y>end.y;
        if(!legal)continue;
      }
      const assessment=draftAssessment(candidate,endpoint,targetWire);
      if(!assessment.ok)continue;
      if(!verdict?.ok||cost(candidate)<cost(route)-0.01){
        route=candidate;verdict=assessment;
      }
    }
    return {route,verdict};
  }
  function draftAssessment(points,endpoint=null,targetWire=null,attachPin=null){
    const nodes=nodeById();
    const omitted=new Set([wireStart?.comp,endpoint?.comp,attachPin?.comp]);
    if(targetWire){omitted.add(targetWire.from.comp);omitted.add(targetWire.to.comp);}
    const obstacles=physicalObstacles();
    const {ids,endpointNet}=electricalNets();
    const allowed=new Set([endpointNet(wireStart)]);
    if(endpoint)allowed.add(endpointNet(endpoint));
    if(attachPin)allowed.add(endpointNet(attachPin));
    if(targetWire)allowed.add(endpointNet(targetWire.from));
    const others=ensureRoutes().flatMap((layout,i)=>occupiedSegments(layout.points,ids[i]));
    const result=assessDraftPath(points,obstacles,others,allowed);
    if(!result.ok||!wireStart)return result;
    const source=nodes.get(wireStart.comp),fromPin=pinLookup(wireStart);
    const sourceSide=source&&fromPin&&getPinPoint(source,fromPin).side;
    const targetComponent=endpoint&&nodes.get(endpoint.comp);
    const targetPin=endpoint&&pinLookup(endpoint);
    const targetSide=targetComponent&&targetPin&&getPinPoint(targetComponent,targetPin).side;
    if(!respectsTerminalSides(points,sourceSide,targetSide))
      return {ok:false,message:'接线方向穿入元件，请从端子的朝外方向连接'};
    return result;
  }
  function fallbackDirectRoute(target,targetSide,endpoint=null,targetWire=null){
    if(!wireStart||draftPoints.length!==1||!target)return null;
    const source=graph.components.find(c=>c.id===wireStart.comp);
    const p=source&&pinInfo(source.type,wireStart.pin);
    if(!p)return null;
    const omitted=new Set([wireStart.comp,endpoint?.comp]);
    if(targetWire){omitted.add(targetWire.from.comp);omitted.add(targetWire.to.comp);}
    const rects=physicalObstacles();
    const {ids,endpointNet}=electricalNets();
    const allowable=new Set([endpointNet(wireStart)]);
    if(endpoint)allowable.add(endpointNet(endpoint));
    if(targetWire)allowable.add(endpointNet(targetWire.from));
    const occupied=ensureRoutes().flatMap((layout,i)=>occupiedSegments(layout.points,
      allowable.has(ids[i])?endpointNet(wireStart):ids[i]));
    const route=routeOrthogonal(getPinPoint(source,p),{...target,side:targetSide||"any"},
      rects,{occupied,net:endpointNet(wireStart)});
    return route.points.length>=2&&draftAssessment(route.points,endpoint,targetWire).ok?route.points:null;
  }
  /** Exactly the same *validated* proposal drives paint and mouse commit.
   * A graph edit/waypoint/target change invalidates it via the stable key.
   * Cache one proposal only: no unbounded maps or stale hidden targets.
   */
  function draftProposalFor(target,targetSide,endpoint=null,targetWire=null,exact=true){
    if(!target||!wireStart)return {route:null,verdict:{ok:false}};
    const key=JSON.stringify([
      changeSerial,wireStart.comp,wireStart.pin,horizontalFirst,
      draftPoints.map(p=>[p.x,p.y]),target.x,target.y,targetSide,
      endpoint&&endpointId(endpoint),targetWire&&wireKey(targetWire),exact
    ]);
    if(draftProposalCache.has(key)){
      const cached=draftProposalCache.get(key);
      draftProposalCache.delete(key);draftProposalCache.set(key,cached);
      return cached;
    }
    let proposal=safeDraftRoute(target,targetSide,exact,endpoint,targetWire);
    if(proposal.verdict&&!proposal.verdict.ok&&draftPoints.length===1){
      const fallback=fallbackDirectRoute(target,targetSide,endpoint,targetWire);
      if(fallback)proposal={route:fallback,verdict:{ok:true},join:null};
    }
    if(targetWire&&proposal.verdict?.ok){
      const index=graph.wires.indexOf(targetWire);
      const old=index>=0?getWireLayout(targetWire,index).points:null;
      const split=old&&splitPathAt(old,target,10);
      if(!split){
        // A line endpoint cannot be split into a three-way node. The nearby
        // real pin is resolved separately by branchFromWire on click.
        proposal={...proposal,verdict:{ok:false,message:'请直接连接已有端子或稍微远离端点'}};
      }else{
        const clear=clearBranchApproach(proposal.route,split,targetWire);
        if(clear)proposal={...proposal,route:clear};
        else proposal={...proposal,verdict:{ok:false,message:'正在寻找真实分叉的接入方向'}};
      }
    }
    const cached={key,...proposal};
    draftProposalCache.set(key,cached);
    if(draftProposalCache.size>32)draftProposalCache.delete(draftProposalCache.keys().next().value);
    return cached;
  }
  /** A branch dot is physical, not a bend symbol. Two legs of the split
   * trunk occupy different rays; the newly attached conductor must use a
   * third ray. Explore only short, orthogonal terminal approach variants.
   */
  function clearBranchApproach(route,split,oldWire){
    if(!pathIsOrthogonal(route))return null;
    const tap=split.point;
    const ray=(a,b)=>Math.abs(a.x-b.x)>0.01?(b.x>a.x?'R':'L'):(b.y>a.y?'D':'U');
    const trunk=new Set([ray(tap,split.before.at(-2)),ray(tap,split.after[1])]);
    const good=path=>pathIsOrthogonal(path)&&sameXY(path.at(-1),tap)&&
      !trunk.has(ray(tap,path.at(-2)))&&
      draftAssessment(path,null,oldWire).ok;
    const candidates=[];
    const add=(candidate)=>{
      const compact=compactPath(candidate);
      if(good(compact)&&!candidates.some(c=>pointsToPath(c)===pointsToPath(compact)))
        candidates.push(compact);
    };
    add(route);
    if(!candidates.length){
      // Do not disturb user waypoints farther away than the last approach.
      const source=route.at(-2);
      if(source)for(const n of [18,30,48,72]){
        for(const sign of [-1,1]){
          const vertical={x:tap.x,y:tap.y+sign*n};
          const horizontal={x:tap.x+sign*n,y:tap.y};
          for(const target of [vertical,horizontal]){
            add([...route.slice(0,-1),{x:source.x,y:target.y},target,tap]);
            add([...route.slice(0,-1),{x:target.x,y:source.y},target,tap]);
          }
          // A direct horizontal approach to a horizontal rail cannot become
          // a real T merely by adding a point ON the existing copper. Shift
          // the last leg into a short parallel lane and enter perpendicularly.
          // Likewise for the vertical-rail case. This also preserves the
          // outward approach from a source pin on the same horizontal level.
          for(const ratio of [0.25,0.5,0.75]){
            if(split.before.at(-2)?.y===tap.y&&split.after[1]?.y===tap.y){
              const mid=source.x+(tap.x-source.x)*ratio;
              add([...route.slice(0,-1),{x:mid,y:source.y},
                {x:mid,y:tap.y+sign*n},vertical,tap]);
            }else if(split.before.at(-2)?.x===tap.x&&split.after[1]?.x===tap.x){
              const mid=source.y+(tap.y-source.y)*ratio;
              add([...route.slice(0,-1),{x:source.x,y:mid},
                {x:tap.x+sign*n,y:mid},horizontal,tap]);
            }
          }
        }
      }
    }
    candidates.sort((a,b)=>
      (a.length-2)*26+pathDistance(a)-((b.length-2)*26+pathDistance(b)));
    return candidates[0]||null;
  }
  function commitCorner(point){
    if(!wireStart||!draftPoints.length||submitting)return;
    const c=nodeById().get(wireStart.comp);
    const pin=c&&pinInfo(c.type,wireStart.pin);
    const proposed=commitDraftWaypoint(draftPoints,point,{grid:12,horizontalFirst,
      startSide:pin&&getPinPoint(c,pin).side});
    if(!proposed){status("请在另一处指定转折点；点击端子可完成连线。","info");return;}
    draftPoints=proposed;
    const a=draftPoints[draftPoints.length-2],b=draftPoints[draftPoints.length-1];
    horizontalFirst=Math.abs(a.y-b.y)<0.01?false:true;
    directionBtn.textContent=horizontalFirst?"横向优先":"纵向优先";
    status("转折点已固定；继续移动鼠标，单击空白确定下一点，点击端子或已有导线完成。","success");
    renderPreview();
  }
  function renderPreview(){
    previewLayer.replaceChildren();
    displayedWireCandidate=null;
    if(tapWireKey && pointerWorld){
      const index=graph.wires.findIndex(w=>wireKey(w)===tapWireKey);
      const hit=index>=0?wireSnapAt(pointerWorld,index):null;
      tapPreview=hit?{index,point:hit.point}:null;
      if(hit){
        const pixel=worldUnitsPerScreenPixel();
        svgEl("circle",{cx:hit.point.x,cy:hit.point.y,r:6*pixel,class:"ce-tap-preview"},previewLayer);
        svgEl("circle",{cx:hit.point.x,cy:hit.point.y,r:12*pixel,class:"ce-tap-preview-ring"},previewLayer);
      }
    } else tapPreview=null;
    if(wireStart&&draftPoints.length){
      const target=hoverEndpoint?hoverEndpoint.point:hoverWire?hoverWire.point:pointerWorld;
      const targetSide=hoverEndpoint?.side||null;
      const endpoint=hoverEndpoint?.endpoint||null;
      const wire=hoverWire?graph.wires[hoverWire.index]:null;
      const exact=Boolean(hoverEndpoint||hoverWire);
      let route=null,verdict=null,join=null;
      if(target){
        ({route,verdict,join}=draftProposalFor(target,targetSide,endpoint,wire,exact));
      }
      // Draw ONE full route: painting the old fixed trace *under* the corrected
      // route leaves a hanging tail after an overshot anchor, even if the
      // corrected path has already been compacted perfectly.
      const shown=route?.length>=2?route:draftPoints;
      if(shown.length>=2){
        svgEl("path",{d:pointsToPath(shown),class:route?
          `ce-wire ce-wire--preview ${verdict?.ok?"":"is-invalid"}`:
          "ce-wire ce-wire--fixed"},previewLayer);
      }
      const aligned=exact&&targetSide?
        alignFixedWaypoints(draftPoints,target,targetSide):null;
      const fixedMarkers=aligned&&route&&
        pointsToPath(route)===pointsToPath([...aligned,target])?aligned:draftPoints;
      for(const point of fixedMarkers.slice(1)){
        // A clicked point erased by a retrace must not remain as a floating
        // marker below/above the visible conductor.
        if(route&&projectToPath(point,route)?.distance>0.01)continue;
        svgEl("rect",{x:point.x-3.5/zoom,y:point.y-3.5/zoom,
          width:7/zoom,height:7/zoom,class:"ce-waypoint"},previewLayer);
      }
      if(route?.length>=2&&exact){
        if(hoverWire&&wire && verdict?.ok){
          displayedWireCandidate={index:hoverWire.index,
            target:{...hoverWire.point}, pointer:pointerWorld?{...pointerWorld}:null,
            route:route.map(p=>({...p})),
            from:wireStart&&endpointId(wireStart),changeSerial,
            draftKey:JSON.stringify(draftPoints),
            wireKey:wireKey(wire)};
        }
        const p=route[route.length-1];
        if(join)svgEl("circle",{cx:p.x,cy:p.y,r:5.3,
          class:"ce-electrical-junction ce-electrical-junction--preview",
          "pointer-events":"none"},previewLayer);
        svgEl("circle",{cx:p.x,cy:p.y,r:9/zoom,
          class:`ce-draft-target ${verdict?.ok?"is-valid":"is-invalid"}`},previewLayer);
        // A real collinear conflict can be visually hidden beneath another
        // copper trace of the same colour. Mark exactly the reported span,
        // instead of leaving the user guessing why an apparently clean line
        // was rejected on pointerdown.
        const collision=verdict?.conflict;
        if(!verdict.ok&&collision?.from&&collision?.to){
          svgEl("path",{d:pointsToPath([collision.from,collision.to]),
            class:"ce-draft-overlap-conflict",fill:"none",stroke:"#c74b3c",
            "stroke-width":7/zoom,"stroke-linecap":"round",
            "stroke-dasharray":`${4/zoom} ${3/zoom}`,
            "pointer-events":"none"},previewLayer);
        }
      }
    }
  }
  function queuePreview(){
    if(previewRaf)return;
    if(typeof requestAnimationFrame!=="function"){renderPreview();return;}
    previewRaf=requestAnimationFrame(()=>{
      previewRaf=0;
      if(!disposed)renderPreview();
    });
  }
  function render(){
    undoBtn.disabled=!undoStack.length;redoBtn.disabled=!redoStack.length;
    setWorldTransform();
    wiresLayer.replaceChildren();compsLayer.replaceChildren();previewLayer.replaceChildren();
    // Moving a component must never reroute or mutate its stored wire geometry.
    // The last committed routes stay cached until pointerup/pointercancel.
    const movingId=(drag?.kind==="component"||drag?.kind==="junction") && drag.moved ? drag.id : null;
    const movingIds=new Set(movingId?[movingId]:[]);
    if(drag?.kind==='component'&&drag.moved)
      for(const f of drag.activeFollowers||[])movingIds.add(f.id);
    const layouts=movingId
      ? graph.wires.map(w=>routeCache.get(wireKey(w)))
      : ensureRoutes();
    blockedRoutes=0;
    let overlappingRoutes=0;
    graph.wires.forEach((w,i)=>{
      // Hide connected wires, including their pointer hit areas, during drag.
      if(movingIds.has(w.from.comp)||movingIds.has(w.to.comp)||
         (drag?.kind==='component'&&drag.previewPlan?.affected?.has(i)))return;
      const layout=layouts[i];
      if(!layout?.avoided)blockedRoutes++;
      if(!layout?.path)return;
      if(layout?.overlaps>0)overlappingRoutes++;
      const from=pinValues[w.from.comp]?.[w.from.pin];
      const to=pinValues[w.to.comp]?.[w.to.pin];
      const bit=from??to;
      const colour=bit===1?"is-high":bit===0?"is-low":bit==="X"?"is-unknown":bit==="Z"?"is-floating":"";
      svgEl("path",{d:layout.path,
        class:`ce-wire ${selected?.kind==="wire"&&selected.index===i?"is-selected":""} ${colour} ${layout.avoided?"":"has-obstacle"}`,
        "data-wire":i},wiresLayer);
      svgEl("path",{d:layout.path,class:"ce-wire-hit-area","data-wire":i},wiresLayer);
    });
    // Component dragging has its own persistent overlay. Never duplicate the
    // candidate into the committed-copper layer during an unrelated re-render.
    renderPreview();
    graph.components.forEach(c=>{
      const shape=shapes(c.type), {w,h}=dims(c),base=baseDims(c);
      const floating=shape.pins.some(p=>p.direction==="in" && !isConnected(c.id,p.name) && c.type!=="junction");
      const g=svgEl("g",{class:`ce-component ${selected?.kind==="component"&&selected.id===c.id?"is-selected":""} ${floating?"has-floating":""}`,
        "data-component":c.id,transform:`translate(${c.x} ${c.y})`},compsLayer);
      if(c.type!=="junction")svgEl("rect",{x:0,y:0,width:w,height:h,rx:3,class:"ce-component-hit"},g);
      const rotation=c.rotation||0;
      const symbol=rotation?svgEl("g",{transform:`translate(${w/2} ${h/2}) rotate(${rotation}) translate(${-base.w/2} ${-base.h/2})`},g):g;
      drawSymbol(symbol,c,shape,base.w,base.h);
      if(c.type!=="junction"){
        // Captions sit OUTSIDE the electrical symbol; never put the symbol in a UI box.
        const caption=c.name||((shape.family==="package"||["sr_latch","dff","mux2"].includes(c.type))?"":(LABELS[c.type]||shape.name||c.type));
        if(caption)svgEl("text",{x:w/2,y:h+15,"text-anchor":"middle",class:"ce-component-label ce-component-caption"},g).textContent=caption;
      }
      if(c.type==="input"){
        g.classList.add("ce-input-component");
        g.setAttribute("role","button");g.setAttribute("tabindex","0");
        g.setAttribute("aria-label",`输入 ${c.name||c.id}，当前 ${inputValues[c.name]??0}，点击切换`);
        g.setAttribute("title","点击数字 0 / 1 切换输入；拖动空白区域移动开关");
      }
      if(c.type==="junction"){
        // Old saved junction.a/b/c/d/out all meet at the same visual point.
        // The single hit target exposes junction.out for arbitrary new taps.
        const bit=pinValues[c.id]?.out;
        const selectedHere=wireStart?.comp===c.id;
        svgEl("circle",{cx:w/2,cy:h/2,r:17,class:`ce-junction-hit ${selectedHere?"is-start":""} ${drag?.kind==='junction'&&drag.id===c.id&&drag.moved?'is-dragging':''} ${bit===1?"is-high":bit===0?"is-low":bit==="X"?"is-unknown":""}`,
          "data-pin-comp":c.id,"data-pin":"out","aria-label":`接点 ${c.id}：单击接线；按住沿线路拖动；拖到同一电气网络的另一接点可合并`},g);
        return;
      }
      shape.pins.forEach(p=>{
        const pos=getPinPoint(c,p),px=pos.x-c.x,py=pos.y-c.y;
        const isStart=wireStart&&wireStart.comp===c.id&&wireStart.pin===p.name;
        const legal=wireStart&&checkConnection(wireStart,{comp:c.id,pin:p.name},pinLookup).valid;
        const bit=pinValues[c.id]?.[p.name];
        const pinFloating=p.direction==="in"&&!isConnected(c.id,p.name);
        const signal=bit===1?"is-high":bit===0?"is-low":bit==="X"?"is-unknown":bit==="Z"?"is-undriven":"";
        const pinG=svgEl("g",{class:`ce-pin ${p.direction==="in"?"is-input":"is-output"} ${legal?"is-legal":""} ${isStart?"is-start":""} ${pinFloating?"is-floating":""} ${signal}`,
          "data-pin-comp":c.id,"data-pin":p.name},g);
        svgEl("circle",{cx:px,cy:py,r:14,class:"ce-pin-hit"},pinG);
        svgEl("circle",{cx:px,cy:py,r:4.8,class:"ce-pin-dot"},pinG);
        const side=pos.side;
        const textX=px+(side==="left"?12:side==="right"?-12:0);
        const textY=py+(side==="top"?18:side==="bottom"?-13:-10);
        svgEl("title",{},pinG).textContent=`${shape.name||LABELS[c.type]||c.type} · ${p.name}`;
        // Standard gate terminals are unambiguous, so leave their stubs clean.
        // Advanced blocks keep concise G/S/D, S/R/Q and clock identifiers.
        if(!["input","output","vdd","gnd","not","and","nand","or","nor","xor","xnor"].includes(c.type)){
          const short={gate:"G",source:"S",drain:"D",qbar:"Q'",sel:"SEL",clk:"CLK"};
          const label=short[p.name]||p.name.toUpperCase();
          svgEl("text",{x:textX,y:textY,"text-anchor":side==="left"?"start":side==="right"?"end":"middle",class:"ce-pin-label"},pinG).textContent=label;
        }
      });
    });
    // A painted crossing is not an electrical connection. Mark only real
    // netlist junctions: explicit junction components (drawn above) or pins
    // to which at least two distinct wires have actually been connected.
    for(const joint of electricalJunctionPoints(graph.components,graph.wires,(c,pinName)=>{
      const pin=pinInfo(c.type,pinName);
      return pin?getPinPoint(c,pin):null;
    })){
      const bit=pinValues[joint.componentId]?.[joint.pin];
      const signal=bit===1?"is-high":bit===0?"is-low":bit==="X"?"is-unknown":"";
      const active=wireStart?.comp===joint.componentId&&wireStart.pin===joint.pin;
      svgEl("circle",{cx:joint.x,cy:joint.y,r:5.3,
        class:`ce-electrical-junction ${active?"is-start":signal}`,
        "data-electrical-node":`${joint.componentId}:${joint.pin}`,
        "pointer-events":"none","aria-hidden":"true"},compsLayer);
    }
    renderDetail();renderWarnings();
    if(drag?.kind==='junction'&&drag.moved)queueJunctionDragVisual();
    if(overlappingRoutes){$("p","ce-warning",warnings,`${overlappingRoutes} 条线与其他电气网络存在重叠。请移动元件或拖动线段整理。`);}
  }
  function renderDetail(){
    detail.replaceChildren();
    if(tapWireKey){$("p","ce-status-message",detail,"移动鼠标到选中的导线上，预览出现后在你指定的位置单击，才会创建接点。按 Esc 取消。");return;}
    if(wireStart){$("p","ce-status-message",detail,`正在从 ${wireStart.comp}.${wireStart.pin} 接线。鼠标移动实时预览；单击空白确定转折点；点击另一端子或已有线路完成。`);
      $("p","ce-help",detail,"空格：切换走线方向 · Esc / 右键：取消。未完成的线路不会进入存档或仿真。");return;}
    if(selectedPalette){$("p","ce-status-message",detail,`放置模式：${shapes(selectedPalette).name || LABELS[selectedPalette] || selectedPalette}`);$("p","ce-help",detail,"点击画布空白处连续放置；拖动空白处平移视图。点引脚即切换为连线模式。");return;}
    if(!selected){$("p","ce-muted",detail,"选择元件或连线查看信息。");$("p","ce-help",detail,"单击引脚开始连线；导线可创建分支，交叉不自动连接。拖动元件可以重新走线，R 旋转元件。");return;}
    if(selected.kind==="wire"){
      $("strong","",detail,`连线 ${selected.index+1}`);
      $("p","ce-muted",detail,"拖动导线可调整整段折线；交叉默认不连接，添加分支时不会改变原路径。");
      const branch=$("button","ce-button",detail,"在导线上添加分支");
      branch.addEventListener("click",()=>{
        const w=graph.wires[selected.index];if(!w)return;
        tapWireKey=wireKey(w);tapPreview=null;wireStart=null;selectedPalette=null;
        stage.dataset.mode="junction";toolHint.textContent="选择接点位置";
        status("请移动到这根导线上的目标位置，看到接点预览后单击确认。Esc 取消。","info");
        render();
      });
      const del=$("button","ce-button ce-button--danger",detail,"删除连线（Delete）");del.addEventListener("click",deleteSelected);return;
    }
    const c=nodeById().get(selected.id);if(!c)return;
    $("strong","",detail,`${c.id} · ${shapes(c.type).name||LABELS[c.type]||c.type}`);
    if(c.type==="input"){
      const toggle=$("button","ce-button",detail,`输入 ${inputValues[c.name]??0} · 点击翻转`);toggle.addEventListener("click",()=>toggleInput(c));
    }
    if(c.type==='junction')$("p","ce-help",detail,
      "单击接点可开始接线；按住可沿原导线滑动，拖到同网络的另一接点会合并。接近的平行分支只在明显减少重复线路时整理。");
    if(c.type!=="junction"){
      const rotate=$("button","ce-button",detail,"顺时针旋转 90°（R）");
      rotate.addEventListener("click",()=>rotateSelected());
    }
    const del=$("button","ce-button ce-button--danger",detail,"删除元件");del.addEventListener("click",deleteSelected);
  }
  function countInvalidWireRoutes(){
    // This uses the very same physical glyphs and pin directions as routing.
    // A painted path from an old/manual save is NOT exempt from validation.
    const shapes=physicalObstacles(),layouts=ensureRoutes(),nodes=nodeById();
    return graph.wires.reduce((invalid,wire,index)=>{
      const ends=wireEndpoints(wire,nodes),points=layouts[index]?.points;
      return invalid+Number(!ends||!pathIsOrthogonal(points)||
        !sameXY(points[0],ends.a)||!sameXY(points.at(-1),ends.b)||
        !respectsTerminalSides(points,ends.a.side,ends.b.side)||
        pathHitsObstacles(points,shapes,2));
    },0);
  }
  function renderWarnings(){
    warnings.replaceChildren();$("h4","",warnings,"模拟警告");
    if(lastSimError)$("p","ce-warning",warnings,lastSimError);
    if(blockedRoutes)$("p","ce-warning",warnings,
      `有 ${blockedRoutes} 条导线穿过元件实际轮廓、接入方向错误或尚未找到安全路径。请调整对应线路，避免提交不合法的几何布线。`);
    const list=simWarnings;
    if(!list.length && !lastSimError && !blockedRoutes){$("p","ce-muted",warnings,"暂无模拟警告。");return;}
    list.forEach(w=>$("p","ce-warning",warnings,w.message||String(w)));
  }
  function toggleInput(component){
    if(submitting || !component || component.type!=="input")return;
    inputValues[component.name]=1-(inputValues[component.name]??0);
    status(`输入开关 ${component.name} 已切换到 ${inputValues[component.name]}；正在模拟。`);
    render(); scheduleSim(true);
  }
  /** Remove redundant branch markers after explicit wire/component deletion.
   * An ordinary two-way junction must not leave a visual dot or extra elbows.
   */
  function tidyDanglingJunctions(){
    const paths=ensureEditorLayout();
    let repeat=true;
    while(repeat){
      repeat=false;
      const nodes=graph.components.filter(c=>c.type==="junction");
      for(const junction of nodes){
        const id=junction.id;
        const edges=graph.wires.map((w,i)=>({w,i})).filter(o=>
          o.w.from.comp===id||o.w.to.comp===id);
        if(edges.length>2)continue;
        if(edges.length===2){
          const [a,b]=edges.map(o=>o.w);
          const aEnd=a.from.comp===id?a.to:a.from;
          const bEnd=b.from.comp===id?b.to:b.from;
          const aPts=paths[wireKey(a)],bPts=paths[wireKey(b)];
          const one=a.from.comp===id?[...(aPts||[])].reverse():[...(aPts||[])];
          const two=b.to.comp===id?[...(bPts||[])].reverse():[...(bPts||[])];
          const joined=compactPath([...one,...two.slice(1)]);
          const duplicate=graph.wires.some(w=>w!==a&&w!==b&&
            ((sameEndpoint(w.from,aEnd)&&sameEndpoint(w.to,bEnd))||
             (sameEndpoint(w.from,bEnd)&&sameEndpoint(w.to,aEnd))));
          const newEdge={from:{...aEnd},to:{...bEnd}};
          const wasManual=[a,b].some(e=>graph.editorLayout.manualPaths[wireKey(e)]);
          for(const old of [a,b]){delete paths[wireKey(old)];delete graph.editorLayout.manualPaths[wireKey(old)];}
          graph.wires=graph.wires.filter(w=>w!==a&&w!==b);
          if(!sameEndpoint(aEnd,bEnd)&&!duplicate){
            graph.wires.push(newEdge);
            if(pathIsOrthogonal(joined)){paths[wireKey(newEdge)]=joined;
              if(wasManual)graph.editorLayout.manualPaths[wireKey(newEdge)]=true;}
          }
        }else{
          edges.forEach(({w})=>delete paths[wireKey(w)]);
          graph.wires=graph.wires.filter(w=>!edges.some(e=>e.w===w));
        }
        graph.components=graph.components.filter(c=>c.id!==id);
        repeat=true;break;
      }
    }
    routeCache.clear();
  }
  /**
   * Normalize only COPPER involved in the latest explicit edit.  This is not
   * routing: it replaces proven same-net duplicate geometry with the SAME
   * visible copper, stored as one trunk and real junction legs.
   *
   * Two strictly limited transforms:
   *  A) two wires sharing a *physical* terminal have an identical outgoing
   *     prefix -> split at its last shared point into E--J, J--B, J--C;
   *  B) a three-leg junction has two coincident outgoing prefixes -> relocate
   *     the existing J to their real divergence, extending its third leg on
   *     the *original* shared copper (no invented bend / crossing).
   *
   * Both preserve terminal nets, existing exterior geometry and remote wires.
   * The result is a single atomic edit within the caller's history action.
   */
  function normalizeLocalCopper(touchedKeys,{createForks=true,maxChanges=3,
    maxJunctionShift=280,allowNearParallel=true}={}){
    const watched=new Set(touchedKeys||[]);
    if(!watched.size)return {changes:0,topology:false};
    const out={changes:0,topology:false};
    const ray=(a,b)=>b.x>a.x+.01?'R':b.x<a.x-.01?'L':
      b.y>a.y+.01?'D':b.y<a.y-.01?'U':null;
    const initialRay=path=>pathIsOrthogonal(path)?ray(path[0],path[1]):null;
    const cleanLegs=legs=>{
      if(legs.some(p=>!pathIsOrthogonal(p)||p.length<2))return false;
      const rays=legs.map(initialRay);
      if(rays.some(r=>!r)||new Set(rays).size!==legs.length)return false;
      // Avoid a later second shared copper corridor or coincident branch.
      for(let a=0;a<legs.length;a++)for(let b=a+1;b<legs.length;b++){
        if(collinearOverlap(legs[a],occupiedSegments(legs[b],'shared'))>.01)
          return false;
      }
      return true;
    };
    const foreignAt=(point,excluded)=>{
      const layouts=ensureRoutes(),{ids}=electricalNets();
      const excludedNets=new Set([...excluded].map(i=>ids[i]));
      return layouts.some((layout,i)=>!excludedNets.has(ids[i])&&
        (projectToPath(point,layout.points)?.distance??Infinity)<6);
    };
    const legOut=(wire,index,endpoint)=>{
      const p=getWireLayout(wire,index).points;
      if(!pathIsOrthogonal(p))return null;
      return sameEndpoint(wire.from,endpoint)?p:
        sameEndpoint(wire.to,endpoint)?[...p].reverse():null;
    };
    // The common 12px 'almost parallel' defect: one outgoing route first
    // sidesteps a tiny amount, runs beside a longer straight trunk, and then
    // turns away. Collapse ONLY that short local sidestep onto the proved
    // same-terminal trunk. Do not re-route its remote suffix or invent A*.
    const pullNearPrefix=(straight,offset)=>{
      if(!pathIsOrthogonal(straight)||!pathIsOrthogonal(offset)||
         offset.length<4||!sameXY(straight[0],offset[0]))return null;
      const from=straight[0],to=straight[1],sidestep=offset[1],run=offset[2];
      const horizontal=Math.abs(from.y-to.y)<.01;
      const longAxis=horizontal?'x':'y',shortAxis=horizontal?'y':'x';
      if(Math.abs(sidestep[longAxis]-from[longAxis])>.01||
         Math.abs(run[shortAxis]-sidestep[shortAxis])>.01)return null;
      const gap=Math.abs(sidestep[shortAxis]-from[shortAxis]);
      const lead=Math.abs(run[longAxis]-sidestep[longAxis]);
      const trunk=Math.abs(to[longAxis]-from[longAxis]);
      if(gap<.1||gap>14||lead<64||trunk<64||
         Math.sign(run[longAxis]-from[longAxis])!==
           Math.sign(to[longAxis]-from[longAxis])||
         lead>trunk+.01)return null;
      const point=horizontal?{x:run.x,y:from.y}:{x:from.x,y:run.y};
      const candidate=compactPath([from,point,...offset.slice(3)]);
      if(!pathIsOrthogonal(candidate)||!sameXY(candidate.at(-1),offset.at(-1))||
         !candidate.every(withinWorkspace)||
         pathHitsObstacles(candidate,physicalObstacles(),3))return null;
      return candidate;
    };
    // A) Most common layout defect: duplicate fan-out from the very same pin.
    const tryCommonTerminal=()=>{
      if(!createForks||graph.components.length>=300||graph.wires.length>=1198)
        return false;
      // Scan only wires involved in this edit against their siblings, not
      // all O(wires²) pairs in a large circuit or every drag preview frame.
      const touchedIndices=graph.wires.map((w,i)=>watched.has(wireKey(w))?i:-1)
        .filter(i=>i>=0);
      for(const i of touchedIndices){
        const first=graph.wires[i],firstKey=wireKey(first);
        for(let j=0;j<graph.wires.length;j++){
          if(i===j)continue;
          const second=graph.wires[j],secondKey=wireKey(second);
          const common=[first.from,first.to].find(e=>
            sameEndpoint(e,second.from)||sameEndpoint(e,second.to));
          if(!common||nodeById().get(common.comp)?.type==='junction')continue;
          let left=legOut(first,i,common),right=legOut(second,j,common);
          if(!left||!right)continue;
          let fork=sharedOutgoingFork(left,right);
          if(!fork&&allowNearParallel){
            const pulledRight=pullNearPrefix(left,right);
            const pulledLeft=pulledRight?null:pullNearPrefix(right,left);
            if(pulledRight){
              const found=sharedOutgoingFork(left,pulledRight);
              if(found){right=pulledRight;fork=found;}
            }else if(pulledLeft){
              const found=sharedOutgoingFork(pulledLeft,right);
              if(found){left=pulledLeft;fork=found;}
            }
          }
          if(!fork||fork.length<24||!withinWorkspace(fork.point))continue;
          const a=splitPathAt(left,fork.point,12),b=splitPathAt(right,fork.point,12);
          if(!a||!b||!sameRoute(a.before,b.before))continue;
          const legs=[a.before.slice().reverse(),a.after,b.after];
          if(!cleanLegs(legs)||foreignAt(fork.point,new Set([i,j])))continue;
          // Near-parallel snapping is aesthetic, but must pass the SAME hard
          // collision and net-separation rules as any ordinary connection.
          const {ids}=electricalNets();
          const stationary=graph.wires.flatMap((w,k)=>k===i||k===j?[]:
            occupiedSegments(getWireLayout(w,k).points,ids[k]));
          if([left,right].some((path,k)=>pathHitsObstacles(path,physicalObstacles(),2)||
             unrelatedOverlap(path,stationary,ids[k===0?i:j])>.01))continue;
          const remoteA=sameEndpoint(first.from,common)?first.to:first.from;
          const remoteB=sameEndpoint(second.from,common)?second.to:second.from;
          if(sameEndpoint(remoteA,remoteB)||
             [common,remoteA,remoteB].some(e=>!pinLookup(e)))continue;
          if(pinLookup(common).width!==pinInfo('junction','out')?.width||
             pinLookup(remoteA).width!==pinLookup(common).width||
             pinLookup(remoteB).width!==pinLookup(common).width)continue;
          const newId=freshId('junction'),junctionPin={comp:newId,pin:'out'};
          const candidates=[
            {from:{...common},to:{...junctionPin},path:a.before},
            {from:{...junctionPin},to:{...remoteA},path:a.after},
            {from:{...junctionPin},to:{...remoteB},path:b.after}
          ];
          // Keep driver orientation wherever the electrical pin contract
          // requires it; always serialize paths in the matching orientation.
          const converted=candidates.map(({from,to,path})=>{
            const result=checkConnection(from,to,e=>
              e.comp===newId?pinInfo('junction','out'):pinLookup(e));
            if(!result.valid)return null;
            return {wire:{from:result.from,to:result.to},
              path:sameEndpoint(result.from,from)?path:[...path].reverse()};
          });
          if(converted.some(c=>!c)||new Set(converted.map(c=>wireKey(c.wire))).size!==3)
            continue;
          const oldKeys=[firstKey,secondKey],paths=ensureEditorLayout();
          // All new routes are subsets of already drawn physical copper.
          // No A* search, new crossing, pin penetration, or netlist short.
          for(const key of oldKeys){delete paths[key];delete graph.editorLayout.manualPaths[key];}
          for(const idx of [i,j].sort((a,b)=>b-a))graph.wires.splice(idx,1);
          graph.components.push({id:newId,type:'junction',
            x:fork.point.x-14,y:fork.point.y-14});
          for(const {wire,path} of converted){
            graph.wires.push(wire);const key=wireKey(wire);
            paths[key]=compactPath(path);
            graph.editorLayout.manualPaths[key]=true;
            watched.add(key);
          }
          routeCache.clear();out.changes++;out.topology=true;
          return true;
        }
      }
      return false;
    };
    // B) Existing black dot must represent the *true* fork rather than the
    // starting point of two duplicated adjacent legs.
    const tryRelocateJunction=()=>{
      const layouts=ensureRoutes(),{ids,endpointNet}=electricalNets();
      const affectedJunctions=new Set();
      for(const w of graph.wires)if(watched.has(wireKey(w))){
        for(const e of [w.from,w.to])
          if(nodeById().get(e.comp)?.type==='junction')affectedJunctions.add(e.comp);
      }
      for(const id of affectedJunctions){
        const node=nodeById().get(id);
        if(!node)continue;
        const edges=junctionEdges(node.id);
        if(edges.length!==3)continue;
        const centre=junctionCentre(node),outward=edges.map(e=>
          e.w.from.comp===node.id?layouts[e.index]?.points:
            [...(layouts[e.index]?.points||[])].reverse());
        if(outward.some(p=>!pathIsOrthogonal(p)))continue;
        let best=null;
        for(let a=0;a<3;a++)for(let b=a+1;b<3;b++){
          let firstLeg=outward[a],secondLeg=outward[b];
          let overlap=sharedOutgoingFork(firstLeg,secondLeg);
          if(!overlap&&allowNearParallel){
            const movedSecond=pullNearPrefix(firstLeg,secondLeg);
            const movedFirst=movedSecond?null:pullNearPrefix(secondLeg,firstLeg);
            if(movedSecond){
              const found=sharedOutgoingFork(firstLeg,movedSecond);
              if(found){secondLeg=movedSecond;overlap=found;}
            }else if(movedFirst){
              const found=sharedOutgoingFork(movedFirst,secondLeg);
              if(found){firstLeg=movedFirst;overlap=found;}
            }
          }
          if(!overlap||overlap.length<24||overlap.length>maxJunctionShift||
             !withinWorkspace(overlap.point))continue;
          const first=splitPathAt(firstLeg,overlap.point,10);
          const second=splitPathAt(secondLeg,overlap.point,10);
          if(!first||!second||!sameRoute(first.before,second.before))continue;
          const other=3-a-b;
          const third=compactPath([...first.before.slice().reverse(),
            ...outward[other].slice(1)]);
          const legs=[first.after,second.after,third];
          if(!cleanLegs(legs))continue;
          const ownNet=endpointNet({comp:node.id,pin:'out'});
          const stationary=graph.wires.flatMap((w,i)=>
            edges.some(e=>e.index===i)?[]:occupiedSegments(layouts[i].points,ids[i]));
          if([firstLeg,secondLeg].some(path=>
            pathHitsObstacles(path,physicalObstacles(),2)||
            unrelatedOverlap(path,stationary,ownNet)>.01))continue;
          if(layouts.some((layout,i)=>ids[i]!==ownNet&&
             (projectToPath(overlap.point,layout.points)?.distance??Infinity)<6))
            continue;
          // Visible geometry is identical before and after. The shared lead
          // is now only part of the third wire, instead of being painted twice.
          if(!best||overlap.length>best.length)
            best={a,b,other,legs,length:overlap.length,point:overlap.point};
        }
        if(!best)continue;
        const paths=ensureEditorLayout();
        for(let k=0;k<3;k++){
          const {w}=edges[k],outPath=k===best.a?best.legs[0]:
            k===best.b?best.legs[1]:best.legs[2];
          const path=w.from.comp===node.id?outPath:[...outPath].reverse();
          const key=wireKey(w);paths[key]=compactPath(path);
          graph.editorLayout.manualPaths[key]=true;watched.add(key);
        }
        node.x=best.point.x-14;node.y=best.point.y-14;
        routeCache.clear();out.changes++;
        return true;
      }
      return false;
    };
    // Only a handful of adjacent wires may change within this edit. Never
    // normalize the complete historical level or cascade across remote nets.
    for(let round=0;round<maxChanges;round++){
      if(tryRelocateJunction())continue;
      if(tryCommonTerminal())continue;
      break;
    }
    return out;
  }

  function restoreHistory(direction){
    if(submitting)return;
    const from=direction==="undo"?undoStack:redoStack;
    const to=direction==="undo"?redoStack:undoStack;
    if(!from.length)return;
    to.push(deep(graph));graph=deep(from.pop());ensureEditorLayout();
    committedGraph=deep(graph);routeCache.clear();
    intent("RESET");tapWireKey=null;tapPreview=null;
    changeSerial++;simGeneration++;dirty=true;simState={};pinValues={};outputValues={};simWarnings=[];
    result.hidden=true;
    status(direction==="undo"?"已撤销上一步编辑。":"已恢复下一步编辑。","success");
    render();scheduleSim();
  }
  function deleteSelected(){
    if(!selected || submitting)return;
    if(selected.kind==="wire") graph.wires.splice(selected.index,1);
    else {
      const required=graph.components.find(c=>c.id===selected.id);
      if((required?.type==="input"||required?.type==="output")
        && !window.confirm("这是本关必需的输入/输出端口，删除后必须重新放置才能保存。确定删除吗？"))return;
      const id=selected.id;
      graph.components=graph.components.filter(c=>c.id!==id);
      graph.wires=graph.wires.filter(w=>w.from.comp!==id&&w.to.comp!==id);
    }
    tidyDanglingJunctions();
    intent("RESET"); markChanged();
    status("已删除选中对象及其关联连线，并自动清理多余的接点。","success");
    render(); scheduleSim();
  }
  function rotateSelected(){
    if(submitting||selected?.kind!=="component")return;
    const component=graph.components.find(c=>c.id===selected.id);
    if(!component||component.type==="junction")return;
    const routes=ensureRoutes().map(layout=>({points:deep(layout.points)}));
    const prior=component.rotation||0;
    component.rotation=(prior+90)%360;
    if(!component.rotation)delete component.rotation;
    const active={id:component.id,origin:{x:component.x,y:component.y,rotation:prior},
      originRoutes:routes,activeFollowers:[]};
    const plan=planLocalComponentRoutes(active);
    if(!plan.valid){
      if(prior)component.rotation=prior;else delete component.rotation;
      status('旋转后暂未找到不穿过元件的安全走线，保持原来方向。','error');
      render();return;
    }
    applyLocalComponentRoutes(active,plan);
    // Component proposals already include any safe, local junction repair.
    // A second unpreviewed normalization here would jump the dot after click.
    markChanged({resetState:false});
    status(`已旋转 ${component.id}，仅检查并更新 ${plan.affected.size} 条相连或被遮挡的导线。`,"success");
    render();scheduleSim();
  }
  const sameEndpoint=(a,b)=>a.comp===b.comp&&a.pin===b.pin;
  function connect(a,b){
    const outcome=checkConnection(a,b,pinLookup);
    if(!outcome.valid){
      status(`${outcome.message}。保留原起点；请选择其他合法端口或按 Esc 取消。`,"error");
      render();return;
    }
    const {from,to}=outcome;
    const existing=graph.wires.some(w=>(sameEndpoint(w.from,from)&&sameEndpoint(w.to,to))||
                                       (sameEndpoint(w.from,to)&&sameEndpoint(w.to,from)));
    if(existing){
      intent("WIRE_DONE");status("这两个引脚已经相连，不需要重复接线。");render();return;
    }
    if(graph.wires.length>=1200){status("画布最多允许1200条线。","error");return;}
    const target=getPinPoint(nodeById().get(b.comp),pinLookup(b));
    const {route:newPath,verdict,join}=draftProposalFor(target,target.side,b,null,true);
    if(!verdict?.ok||!pathIsOrthogonal(newPath)){
      status((verdict?.message||"尚未找到不穿过元件的安全线路")+"。已保留起点，可继续指定绕行位置。","error");
      renderPreview();return;
    }
    if(join){
      // An old endpoint may already be a real junction/device pin. Reuse it;
      // otherwise split the old wire and attach to the new three-way node.
      // The preview has already stopped at the first common point.
      if(join.reuseEndpoint){
        const outcome=checkConnection(join.attach,join.reuseEndpoint,pinLookup);
        if(outcome.valid && !graph.wires.some(w=>
          (sameEndpoint(w.from,outcome.from)&&sameEndpoint(w.to,outcome.to))||
          (sameEndpoint(w.to,outcome.from)&&sameEndpoint(w.from,outcome.to)))){
          const edge={from:outcome.from,to:outcome.to};
          graph.wires.push(edge);
          insertWirePath(edge,sameEndpoint(outcome.from,join.attach)?join.prefix:[...join.prefix].reverse());
          normalizeLocalCopper([wireKey(edge)],{
            maxChanges:1,maxJunctionShift:36});
          intent("WIRE_DONE");markChanged();
          status("已连到现有汇流点，未增加重复节点或重合导线。","success");
          render();scheduleSim();return;
        }
      }else if(branchFromWire(join.wireIndex,join.point,join.attach,join.prefix,true))return;
      status("汇流节点自动建立失败，原接线仍保留；请调整线路重试。","error");
      renderPreview();return;
    }
    const newWire={from,to};graph.wires.push(newWire);
    if(newPath){
      const oriented=sameEndpoint(from,a)?newPath:[...newPath].reverse();
      insertWirePath(newWire,oriented);
    }
    const localTidy=normalizeLocalCopper([wireKey(newWire)],{
      allowNearParallel:draftPoints.length<=1,maxChanges:1,
      maxJunctionShift:36});
    intent("WIRE_DONE");markChanged();
    status(localTidy.changes?
      '连线已建立，并在本次连接附近整理了公共主干和真实分叉。':
      '连线已建立。多根线可以连接同一端子；若多个输出发生驱动冲突，模拟器将给出警告。',"success");
    render();scheduleSim();
  }
  /** A freshly AUTO-created fork may start at the end of a 12-18-unit wide
   * duplicated corridor.  Consolidate only that local near-parallel case.
   * A user who deliberately clicked a wire to place a node retains the exact
   * location of their click (no unsolicited global "tidy" operation).
   */
  function consolidateAutomaticFork(id){
    const joint=nodeById().get(id);
    if(joint?.type!=='junction')return false;
    const layouts=ensureRoutes().map(r=>({points:r.points.map(p=>({...p}))}));
    const paths=new Map();
    for(const {w,index} of junctionEdges(id))
      if(pathIsOrthogonal(layouts[index]?.points))
        paths.set(wireKey(w),layouts[index].points);
    const origin={point:junctionCentre(joint),paths,snapWireIndex:-1};
    const refined=absorbJunctionOverlaps(id,layouts,origin);
    return refined?.kind==='absorbed-near-parallel'&&
      !sameXY(refined.point,origin.point)&&applyJunctionMove(id,refined);
  }
  function captureWireFailure(stage,index,point,path,verdict){
    // Opt-in support snapshot for a failure we could not reproduce locally.
    // The default game neither collects nor sends anything. Only circuit
    // geometry is included (no account state, inputs, progress or API data).
    if(typeof window==='undefined'||window.__ZSHXJWireDebugEnabled!==true)return;
    window.__ZSHXJWireFailure={
      stage,reason:verdict?.message||'unknown',
      conflict:verdict?.conflict||null,
      source:wireStart?{...wireStart}:null,
      pointer:pointerWorld?{...pointerWorld}:null,
      target:index>=0&&graph.wires[index]?{index,wire:deep(graph.wires[index]),
        point:point?{...point}:null}:null,
      displayed:displayedWireCandidate?{
        index:displayedWireCandidate.index,
        target:{...displayedWireCandidate.target},
        route:displayedWireCandidate.route.map(p=>({...p}))}:null,
      attempted:path?.map(p=>({...p}))||null,
      components:graph.components.map(({id,type,x,y,rotation})=>({id,type,x,y,rotation})),
      wires:deep(graph.wires),editorLayout:deep(graph.editorLayout)
    };
  }
  function showRejectedWireCandidate(path,verdict,point){
    // A validation failure during pointerdown must replace the old green
    // preview immediately. Merely showing an error message leaves a stale
    // green dot on-screen, making the same click look inexplicably rejected.
    previewLayer.replaceChildren();
    displayedWireCandidate=null;
    if(path?.length>=2 && pathIsOrthogonal(path))svgEl('path',{
      d:pointsToPath(path),class:'ce-wire ce-wire--preview is-invalid'
    },previewLayer);
    const section=verdict?.conflict;
    if(section?.from&&section?.to){
      svgEl('path',{d:pointsToPath([section.from,section.to]),
        class:'ce-draft-overlap-conflict',fill:'none',stroke:'#c74b3c',
        'stroke-width':Math.max(5,7/zoom),'stroke-linecap':'round',
        'stroke-dasharray':`${4/zoom} ${3/zoom}`,'pointer-events':'none'},
        previewLayer);
    }
    if(point)svgEl('circle',{cx:point.x,cy:point.y,r:9/zoom,
      class:'ce-draft-target is-invalid','pointer-events':'none'},previewLayer);
  }
  /** Insert a tap at the EXACT projected click location. Never reroute the
   * original path, never snap a point off its segment, never pre-create a node.
   */
  function branchFromWire(index,point,attach=null,preparedPath=null,autoSharedJoin=false){
    if(submitting||index<0||index>=graph.wires.length||!point)return false;
    if(graph.components.length>=300||graph.wires.length>=1199){
      status("元件或连线达到上限，请先整理画布。","error");return false;
    }
    const source=graph.wires[index],layout=getWireLayout(source,index);
    let attachPath=null;
    if(attach){
      const info=pinLookup(attach),jpin=shapes("junction").pins.find(p=>p.name==="out");
      if(!info||!jpin||info.width!==jpin.width){
        status("接线引脚的位宽不一致，无法接入当前导线。","error");return false;
      }
    }
    const projection=projectToPath(point,layout.points);
    if(!projection||projection.distance>WIRE_SNAP_PX*worldUnitsPerScreenPixel()){
      status("请靠近导线选择接点位置。","error");return false;
    }
    const halves=splitPathAt(layout.points,projection.point,10);
    if(!halves){
      // A pin is a legal existing electrical endpoint. Do not demand a tiny
      // decorative junction just because the user clicked 1-9 units away.
      const terminals=wireEndpoints(source);
      const near=terminals&&[
        {endpoint:source.from,point:terminals.a},
        {endpoint:source.to,point:terminals.b}
      ].find(e=>Math.hypot(e.point.x-projection.point.x,e.point.y-projection.point.y)<10.01);
      if(near){
        if(attach){
          if(sameEndpoint(attach,near.endpoint))return false;
          const count=graph.wires.length;
          connect(attach,near.endpoint);
          return graph.wires.length>count;
        }
        handlePin(near.endpoint);return true;
      }
      status("请沿导线稍微远离接线柱，或直接点击接线柱。","info");
      return false;
    }
    if(attach){
      let verdict;
      if(preparedPath){
        // A shared-terminal join reuses the exact geometry shown in preview.
        // Do not call auto-routing again or accidentally paint the shared tail.
        attachPath=compactPath(preparedPath);
        const originComp=nodeById().get(attach.comp),originPin=pinLookup(attach);
        const origin=originComp&&originPin&&getPinPoint(originComp,originPin);
        if(!origin||!pathIsOrthogonal(attachPath)||
           !sameXY(attachPath[0],origin)||!sameXY(attachPath.at(-1),halves.point)){
          status("自动汇流路径已经变化，请重新连接。","error");return false;
        }
        verdict=draftAssessment(attachPath,null,source,attach);
      }else{
        ({route:attachPath,verdict}=safeDraftRoute(halves.point,"any",true,null,source));
        if(verdict&&!verdict.ok&&draftPoints.length===1){
          const fallback=fallbackDirectRoute(halves.point,"any",null,source);
          if(fallback){attachPath=fallback;verdict={ok:true};}
        }
      }
      if(!verdict?.ok){
        captureWireFailure('branch-attach',index,halves.point,attachPath,verdict);
        showRejectedWireCandidate(attachPath,verdict,halves.point);
        status((verdict?.message||"线路无效")+"；请调整走线路径后再连接。","error");
        return false;
      }
    }
    // Keep the original netlist as an atomic rollback point. A wire split is
    // not allowed to leave a decorative dot on a non-fork when the new branch
    // happens to approach along the existing trunk.
    const beforeSplit=attach?deep(graph):null;
    const id=freshId("junction"),oldKey=wireKey(source);
    const junction={id,type:"junction",x:halves.point.x-14,y:halves.point.y-14};
    const first={from:{...source.from},to:{comp:id,pin:"a"}};
    const second={from:{comp:id,pin:"out"},to:{...source.to}};
    graph.components.push(junction);
    graph.wires.splice(index,1,first,second);
    const paths=ensureEditorLayout();
    const wasManual=Boolean(graph.editorLayout.manualPaths[oldKey]);
    delete paths[oldKey];delete graph.editorLayout.manualPaths[oldKey];
    paths[wireKey(first)]=halves.before;
    paths[wireKey(second)]=halves.after;
    if(wasManual){graph.editorLayout.manualPaths[wireKey(first)]=true;graph.editorLayout.manualPaths[wireKey(second)]=true;}
    if(attach){
      const outcome=checkConnection(attach,{comp:id,pin:"out"},pinLookup);
      if(outcome.valid && !graph.wires.some(w=>
        (sameEndpoint(w.from,outcome.from)&&sameEndpoint(w.to,outcome.to))||
        (sameEndpoint(w.to,outcome.from)&&sameEndpoint(w.from,outcome.to))))
      { const edge={from:outcome.from,to:outcome.to};
        graph.wires.push(edge);
        if(attachPath)insertWirePath(edge,sameEndpoint(outcome.from,attach)?attachPath:[...attachPath].reverse());
      }
    }
    // A directly clicked tap already has an exact, previewed target. Do not
    // execute the expensive automatic-fanout optimizer for that ordinary
    // click: it could move a perfectly good fork away from the cursor and
    // make the click feel unresponsive. Shared-tail auto-joins still use it.
    if(attach&&preparedPath&&autoSharedJoin){
      routeCache.clear();
      consolidateAutomaticFork(id);
    }
    if(attach){
      const forkOk=()=>{
        routeCache.clear();
        const base=ensureRoutes().map(x=>({points:x.points}));
        const joint=nodeById().get(id);
        if(!joint)return false;
        const edges=junctionEdges(id),plans=new Map();
        for(const {w,index} of edges)plans.set(wireKey(w),base[index]?.points);
        return edges.length>=3&&junctionHasVisibleFork(id,junctionCentre(joint),plans,edges);
      };
      if(!forkOk()){
        const layouts=ensureRoutes().map(x=>({points:x.points}));
        const joint=nodeById().get(id);
        const centre=joint&&junctionCentre(joint);
        // Only a short local snap is permitted here. Never relocate an
        // automatic connection half-way across the finished circuit.
        const alternate=centre&&junctionMovePlan(id,centre,layouts,{snap:true});
        if(!alternate||Math.hypot(alternate.point.x-centre.x,
          alternate.point.y-centre.y)>36||!applyJunctionMove(id,alternate)||!forkOk()){
          graph=beforeSplit;
          routeCache.clear();
          status('该接入角度无法形成真实分叉；请靠近主干另一侧或调整最后一段走线。','info');
          renderPreview();return false;
        }
      }
    }
    if(attach)normalizeLocalCopper([wireKey(first),wireKey(second),
      ...graph.wires.filter(w=>w.from.comp===id||w.to.comp===id).map(wireKey)],
      {maxChanges:1,maxJunctionShift:36});
    intent("RESET");
    markChanged({resetState:false});
    if(!attach){intent("PIN",{comp:id,pin:"out"});startDraft({comp:id,pin:"out"});}
    status(attach?(preparedPath?"已在导线最早重合点建立真实电气汇流节点，公共线段仅保留一份。":"已将端口准确接入选定的导线位置。原线路保持不变。"):
      "已在指定位置插入接点，原线保持原样；点击另一端口可拉出分支。","success");
    render();scheduleSim();return true;
  }
  function handlePin(endpoint){
    if(submitting)return;
    const effect=intent("PIN",endpoint);
    if(effect==="wire-start"){
      startDraft(endpoint);
      status(`从 ${endpoint.comp}.${endpoint.pin} 开始布线；移动鼠标预览，单击空白固定转折点，点击端子完成。`);
    }
    else if(effect==="wire-cancel") status("已取消这根未完成的连线，未向电路写入任何数据。");
    else if(effect && effect.type==="wire-attempt"){
      const targetComp=nodeById().get(endpoint.comp),targetPin=targetComp&&pinInfo(targetComp.type,endpoint.pin);
      const target=targetPin&&getPinPoint(targetComp,targetPin);
      connect(effect.from,effect.to);return;
    }
    render();
  }
  function renderResult(data){
    result.hidden=false;result.replaceChildren();
    const sub=data.submission||data;
    const line=$("div","ce-result-score",result,`通过 ${sub.passedCount} / 共 ${sub.totalCount} ${sub.unit||"组"}`);
    if(sub.completed) $("span","ce-complete-tag",line,"全部通过");
    if(sub.firstFailure){
      const f=sub.firstFailure;const box=$("div","ce-failure",result);
      $("h4","",box,"第一组失败");
      $("p","",box,`${f.kind==="step"?"时序脚本":"测试组"} ${f.groupNumber||f.stepNumber||""} · 输入：${JSON.stringify(f.inputs||{})}`);
      const table=$("div","ce-output-compare",box);
      Object.keys(f.expectedOutputs||{}).forEach(name=>$("p","",table,`${name}：期望 ${f.expectedOutputs[name]} / 实际 ${f.actualOutputs?.[name]??"无法稳定"}`));
    }
    (sub.warnings||[]).forEach(w=>$("p","ce-warning",result,w.message||String(w)));
    const count=$("p","",result,`本次元件数 ${sub.componentCount} · 最简元件数 ${sub.minimalComponentCount}`);
    if(sub.componentCount===sub.minimalComponentCount)$("span","ce-complete-tag",count,"精简");
    if(sub.completed){$("p","ce-success",result,"关卡完成！");if(data.package?.fresh)$("p","ce-success",result,`你封装了新元件：${data.package.name}`);}
    resultData=data;
  }
  function renderDebug(data, requestError = null) {
    debugPanel.replaceChildren();
    debugPanel.hidden = false;
    const close = $("button","ce-debug-close",debugPanel,"×");
    close.type="button";
    close.setAttribute("aria-label","关闭运行结果");
    close.addEventListener("click",()=>{debugPanel.hidden=true;});
    $("h3","ce-debug-title",debugPanel,"运行结果");

    if(requestError) {
      $("p","ce-debug-verdict ce-debug-verdict--failed",debugPanel,
        "电路暂无法运行");
      $("p","ce-debug-error",debugPanel,requestError);
    } else {
      const passed=data.passed===true;
      const count=`${data.passedCount} / ${data.totalCount} ${data.unit||"组"}`;
      $("p","ce-debug-total",debugPanel,`通过 ${count}`);
      $("p",`ce-debug-verdict ${passed?"ce-debug-verdict--passed":"ce-debug-verdict--failed"}`,
        debugPanel,passed?"已通过所有检查":"发现未通过的测试");

      const failure=data.firstFailure;
      if(!passed && failure) {
        const location=failure.kind==="step"
          ? `${failure.scriptName||`时序脚本 ${failure.scriptNumber||1}`} · 第 ${failure.stepNumber||1} 步`
          : `第 ${failure.groupNumber||1} 组测试`;
        $("p","ce-debug-location",debugPanel,location);
        const inputs=Object.entries(failure.inputs||{});
        if(inputs.length) $("p","ce-debug-input",debugPanel,
          `输入：${inputs.map(([key,val])=>`${key}=${val}`).join("，")}`);
        const expected=failure.expectedOutputs||{};
        const actual=failure.actualOutputs||{};
        const mismatches=Object.keys(expected).filter(key=>
          actual[key]!==expected[key] || failure.unstable===true);
        for(const name of mismatches.slice(0,5)) {
          const output=Object.prototype.hasOwnProperty.call(actual,name)
            ? String(actual[name]):"未知 / 不稳定";
          const row=$("p","ce-debug-mismatch",debugPanel,
            `${name}：期望 ${expected[name]}，实际 ${output}`);
          row.setAttribute("aria-label",`错误输出 ${name}`);
        }
        if(!mismatches.length)
          $("p","ce-debug-mismatch",debugPanel,
            failure.unstable?"输出尚未稳定，请检查接线和时序状态":"请检查该组测试的输出");
      }
      for(const warning of (data.warnings||[]).slice(0,2)) {
        const detail=warning.message||String(warning);
        $("p","ce-debug-warning",debugPanel,detail);
      }
    }
    $("p","ce-debug-disclaimer",debugPanel,"仅用于调试 · 不记录正式成绩");
  }

  async function runDebug() {
    if(submitting || debugging || disposed) return;
    // The same physical routing check as formal submission. A geometry
    // violation is reported locally, without an attempt or any DB write.
    const invalid=countInvalidWireRoutes();
    if(invalid) {
      renderDebug(null,`有 ${invalid} 条导线穿过元件或接入方向错误，请先修复接线。`);
      return;
    }
    const request=++debugSerial;
    const snapshot=deep(graph);
    debugging=true;runBtn.disabled=true;
    runBtn.textContent="运行中…";
    debugPanel.hidden=true;
    try {
      const data=await api("POST",
        `/api/levels/${encodeURIComponent(levelId)}/debug`,{
          levelVersion:level.levelVersion,graph:snapshot,
        });
      if(disposed || debugSerial!==request) return;
      if(data.mode!=="debug" || data.nonGraded!==true)
        throw new Error("服务器没有返回只读调试结果，已停止显示，避免误认正式成绩");
      renderDebug(data);
      status(data.passed?"调试检查全部通过；没有提交成绩。":
        "调试发现错误；左下角显示首次失败测试及输出差异。",
        data.passed?"success":"info");
    } catch(error) {
      if(disposed || debugSerial!==request) return;
      renderDebug(null,error.message||"运行失败，请重试");
      status(`调试失败：${error.message||"请重试"}`,"error");
    } finally {
      debugging=false;
      if(!disposed) {
        runBtn.disabled=submitting;
        runBtn.textContent="▶ 运行";
      }
    }
  }

  function scheduleSim(advance=false){
    clearTimeout(simTimer);
    const epoch=++simEpoch;
    const generation=simGeneration;
    const graphSnapshot=deep(graph),inputSnapshot=deep(inputValues);
    const enqueue=()=>{
      // Input changes are simulated in click order, not merged away by debounce.
      // Topology edits invalidate older requests, but ordinary input toggles don't.
      simQueue=simQueue.catch(()=>{}).then(()=>simulate(epoch,generation,graphSnapshot,inputSnapshot,advance));
    };
    if(advance)enqueue();
    else simTimer=setTimeout(enqueue,160);
  }
  async function simulate(epoch,generation,graphSnapshot,inputSnapshot,advance){
    if(disposed||generation!==simGeneration)return;
    try{
      const r=await api("POST",`/api/levels/${encodeURIComponent(levelId)}/simulate`,{
        levelVersion:level.levelVersion,graph:graphSnapshot,inputs:inputSnapshot,
        state:deep(simState),cycles:advance?1:0,
      });
      if(disposed || generation!==simGeneration)return;
      // Even if a newer click happened, its simulation must inherit this state.
      simState=r.state||simState;
      if(epoch!==simEpoch)return;
      pinValues=r.pins||{};outputValues=r.outputs||{};
      simWarnings=r.warnings||[];lastSimError=null;
      render();
    }catch(e){
      if(disposed || generation!==simGeneration || epoch!==simEpoch)return;
      lastSimError=e.message||"模拟失败";simWarnings=[];pinValues={};outputValues={};
      if(e.code==="SHORT_CIRCUIT")lastSimError="电源短路："+lastSimError;
      render();
    }
  }
  async function save(){
    if(saveInProgress)return saveInProgress;
    const atSerial=changeSerial;
    const snapshot=deep(graph);
    const progress=deep(state);
    progress.circuitLevels??={};
    progress.circuitLevels[levelId]={levelVersion:level.levelVersion,graph:snapshot};
    saveBtn.disabled=true;
    const pending=(async()=>{
      try{
        await saveProgress(progress,"circuit_level_save");
        state.circuitLevels=progress.circuitLevels;
        dirty=changeSerial!==atSerial;
        status(ctx.storyReplay ? "电路图仅暂存于本次练习。" : dirty?"已保存提交时的版本；此后仍有新修改需要再次保存。":"电路图已保存。调试开关值不进入存档。","success");
        return true;
      }catch(e){
        status(e.code==="REVISION_CONFLICT"?"存档冲突：另一端已修改进度。为避免覆盖，请返回并刷新后重新进入。":`保存失败：${e.message||"请稍后重试"}`,"error");
        throw e;
      }finally{saveBtn.disabled=false;saveInProgress=null;}
    })();
    saveInProgress=pending;
    return pending;
  }
  async function submit(){
    if(submitting)return;
    // Submitting invalid copper is never a success fallback: the electrical
    // graph may be sound while the drawing penetrates a physical component.
    const invalid=countInvalidWireRoutes();
    if(invalid){
      blockedRoutes=invalid;
      status(`有 ${invalid} 条导线穿过元件实体或接入方向错误。请先修复，不能提交。`,"error");
      renderWarnings();return;
    }
    ++debugSerial;debugPanel.hidden=true;
    submitting=true;submitBtn.disabled=true;saveBtn.disabled=true;runBtn.disabled=true;
    clearBtn.disabled=true;backBtn.disabled=true;
    submitBtn.textContent="评测中…";
    try{
      await save();
      if(dirty)await save(); // 手动保存与本次提交交错时，不提交尚未落库的新图
      const submittedGraph=deep(graph);
      const attempt=await api("POST",`/api/levels/${encodeURIComponent(levelId)}/attempts/start`,{levelVersion:level.levelVersion});
      const data=await api("POST",`/api/levels/${encodeURIComponent(levelId)}/submit`,{
        attemptId:attempt.attemptId,levelVersion:level.levelVersion,graph:submittedGraph
      });
      if(disposed)return;
      renderResult(data);
      status("评测完成。通过组数与首次失败详情均来自服务端。","success");
      if(data.record)bestText.textContent=`最佳记录：${data.record.bestPassedCount??data.passedCount}/${data.record.totalCount??"—"} ${data.record.unit||"组"}`;
      if(data.package?.fresh)status(`评测通过！你封装了新元件：${data.package.name}。`,"success");
      if(data.submission?.completed && ctx.completionHint)status(ctx.completionHint,"success");
    }catch(e){if(!disposed && e.code!=="REVISION_CONFLICT")status(`提交失败：${e.message||"请稍后重试"}`,"error");}
    finally{
      if(!disposed){submitting=false;submitBtn.disabled=false;saveBtn.disabled=false;runBtn.disabled=false;clearBtn.disabled=false;backBtn.disabled=false;submitBtn.textContent="提交评测";}
    }
  }
  function showPackage(pkg){
    api("GET",`/api/circuit/components/${encodeURIComponent(pkg.symbol)}/${pkg.version}`).then(reply=>{
      if(disposed)return;
      const overlay=$("div","ce-modal",host),panel=$("section","ce-modal-panel",overlay);
      $("h3","",panel,`封装内部：${reply.component.name}`);
      $("p","ce-muted",panel,"只读视图 · 引脚顺序与封装定义保持一致");
      const preview=svgEl("svg",{class:"ce-package-preview",viewBox:"0 0 1100 680",role:"img","aria-label":"封装内部电路只读预览"},panel);
      const inner=reply.component.graph;
      const nodes=new Map(inner.components.map(c=>[c.id,c]));
      const getInnerPoint=(comp,pin)=>getPinPoint(comp,pin);
      const offsetX=100,offsetY=80;
      inner.wires.forEach(w=>{
        const a=nodes.get(w.from.comp),b=nodes.get(w.to.comp);if(!a||!b)return;
        const pa=getInnerPoint(a,{...pinInfo(a.type,w.from.pin),name:w.from.pin});
        const pb=getInnerPoint(b,{...pinInfo(b.type,w.to.pin),name:w.to.pin});
        const layout=routeOrthogonal(pa,pb,inner.components.map(c=>({x:c.x,y:c.y,...dims(c)})));
        svgEl("path",{d:layout.path,class:"ce-wire",transform:`translate(${offsetX} ${offsetY})`},preview);
      });
      inner.components.forEach(c=>{
        const shape=shapes(c.type),d=dims(c),g=svgEl("g",{transform:`translate(${c.x+offsetX} ${c.y+offsetY})`,class:"ce-component"},preview);
        if(c.type!=="junction")svgEl("rect",{x:0,y:0,width:d.w,height:d.h,rx:8,class:"ce-component-hit"},g);
        const base=baseDims(c),angle=c.rotation||0;
        const symbol=angle?svgEl("g",{transform:`translate(${d.w/2} ${d.h/2}) rotate(${angle}) translate(${-base.w/2} ${-base.h/2})`},g):g;
        drawSymbol(symbol,c,shape,base.w,base.h);
        if(c.type!=="junction")svgEl("text",{x:d.w/2,y:d.h-4,"text-anchor":"middle",class:"ce-component-label"},g).textContent=shape.name||LABELS[c.type]||c.type;
        if(c.type!=="junction")shape.pins.forEach(pin=>{
          const pos=getInnerPoint(c,pin);
          svgEl("circle",{cx:pos.x-c.x,cy:pos.y-c.y,r:4,class:"ce-pin-dot"},g);
          svgEl("text",{x:pos.x-c.x+(pos.side==="left"?10:pos.side==="right"?-10:0),y:pos.y-c.y-8,
            "text-anchor":pos.side==="left"?"start":pos.side==="right"?"end":"middle",class:"ce-pin-label"},g).textContent=pin.name;
        });
      });
      const close=$("button","ce-button",panel,"关闭");close.addEventListener("click",()=>overlay.remove());
    }).catch(e=>status(e.message||"封装读取失败"));
  }
  function clearCanvas(){
    if(submitting)return;
    if(!window.confirm("确定清空画布？所有连线与内部元件将被移除，关卡要求的输入/输出端口会保留。"))return;
    const initialPorts=(level.initialGraph?.components||[]).filter(c=>c.type==="input"||c.type==="output");
    graph={schemaVersion:level.circuitSchemaVersion||1,components:deep(initialPorts),wires:[]};
    arrangePorts();
    intent("RESET"); markChanged();
    status("画布已清空。已保留关卡必需的输入/输出端口，以便继续保存和提交。","success");
    render();scheduleSim();
  }

  saveBtn.addEventListener("click",()=>{void save().catch(()=>{});});
  runBtn.addEventListener("click",()=>{void runDebug();});
  deleteBtn.addEventListener("click",()=>deleteSelected());
  undoBtn.addEventListener("click",()=>restoreHistory("undo"));
  redoBtn.addEventListener("click",()=>restoreHistory("redo"));
  directionBtn.addEventListener("click",()=>{
    horizontalFirst=!horizontalFirst;
    directionBtn.textContent=horizontalFirst?"横向优先":"纵向优先";
    status("已切换布线方向；移动鼠标查看折线预览。","info");renderPreview();
  });
  submitBtn.addEventListener("click",()=>{void submit();});
  clearBtn.addEventListener("click",clearCanvas);
  const canLeave=()=>!(submitting || saveInProgress)
    && (!dirty || window.confirm("当前电路尚未保存，仍要退出吗？"));
  backBtn.addEventListener("click",async()=>{
    if(!canLeave())return;
    try{await exit();}catch(e){status(`退出失败：${e.message||"请重试"}`,"error");}
  });
  resetSim.addEventListener("click",()=>{
    if(submitting)return;
    simGeneration++;simState={};pinValues={};outputValues={};
    status("已清零时序状态，正在重新模拟。");scheduleSim();render();
  });
  function changeZoom(next,point){
    const target=Math.max(minZoom(),Math.min(MAX_ZOOM,Math.round(next*100)/100));
    if(target===zoom)return;
    const svgPoint=svg.createSVGPoint();
    if(point){svgPoint.x=point.clientX;svgPoint.y=point.clientY;}
    else{const bounds=svg.getBoundingClientRect();svgPoint.x=bounds.left+bounds.width/2;svgPoint.y=bounds.top+bounds.height/2;}
    const inv=svg.getScreenCTM()?.inverse();
    const canvasPoint=inv?svgPoint.matrixTransform(inv):{x:800,y:500};
    const worldPoint={x:(canvasPoint.x-panX)/zoom,y:(canvasPoint.y-panY)/zoom};
    zoom=target;panX=canvasPoint.x-worldPoint.x*zoom;panY=canvasPoint.y-worldPoint.y*zoom;
    zoomLabel.textContent=zoomText();setWorldTransform();
  }
  // Relocate all circuit components after exploring a large, bounded page.
  function fitCircuit(){
    if(!graph.components.length){
      zoom=1;panX=0;panY=0;
    }else{
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      for(const c of graph.components){
        const {w,h}=dims(c);
        minX=Math.min(minX,c.x);minY=Math.min(minY,c.y);
        maxX=Math.max(maxX,c.x+w);maxY=Math.max(maxY,c.y+h);
      }
      const width=Math.max(maxX-minX,200),height=Math.max(maxY-minY,140);
      const candidate=Math.min((VIEW_WIDTH-320)/width,(VIEW_HEIGHT-280)/height);
      zoom=Math.max(minZoom(),Math.min(1.25,Math.round(candidate*100)/100));
      panX=VIEW_WIDTH/2-zoom*(minX+maxX)/2;
      panY=VIEW_HEIGHT/2-zoom*(minY+maxY)/2;
    }
    zoomLabel.textContent=zoomText();
    setWorldTransform();
  }
  fitBtn.title="定位全部元件（快捷键 F）";
  zoomIn.addEventListener("click",()=>changeZoom(zoom+.1));
  zoomOut.addEventListener("click",()=>changeZoom(zoom-.1));
  fitBtn.addEventListener("click",fitCircuit);
  canvasWrap.addEventListener("dragover",e=>{e.preventDefault();e.dataTransfer.dropEffect="copy";});
  canvasWrap.addEventListener("drop",e=>{
    e.preventDefault();if(submitting)return;
    const type=e.dataTransfer.getData("text/circuit-type");
    if(!type || !(paletteTypes.includes(type)||palettePackages.some(p=>p.type===type)))return;
    intent("DROP");addComponent(type,toWorld(e));
  });
  /** A real junction is a movable electrical vertex, not a decorative dot.
   * Moving it must reanchor *every* incident wire in one transaction, while
   * keeping unrelated nets and the far ends of those wires unchanged.
   */
  const junctionCentre=c=>({x:c.x+14,y:c.y+14});
  const junctionEdges=id=>graph.wires.map((w,index)=>({w,index}))
    .filter(({w})=>w.from.comp===id||w.to.comp===id);
  /** A component owns nearby junctions only when the connection visibly
   * forms a short escape from that component.  Distant shared trunks and
   * junctions sitting beside ANOTHER component remain stationary.
   */
  function componentFollowerCandidates(id,layouts){
    const component=nodeById().get(id);
    if(!component||component.type==='junction')return [];
    const candidates=[];
    for(const {w,index} of graph.wires.map((w,index)=>({w,index}))){
      const source=w.from.comp===id?w.from:w.to.comp===id?w.to:null;
      if(!source)continue;
      const other=w.from.comp===id?w.to:w.from;
      const joint=nodeById().get(other.comp),pin=pinLookup(source);
      if(joint?.type!=='junction'||!pin)continue;
      const centre=junctionCentre(joint),out=getPinPoint(component,pin),
        distance=Math.hypot(centre.x-out.x,centre.y-out.y);
      if(distance>114||distance<15||junctionEdges(joint.id).length<3)continue;
      const route=layouts[index]?.points;
      if(!pathIsOrthogonal(route)||pathDistance(route)>180)continue;
      // Do not drag a junction that has already become another device's
      // connector.  Such shared structure belongs to the stationary circuit.
      const anotherNearbyDevice=junctionEdges(joint.id).some(({w:edge})=>{
        const neighbour=edge.from.comp===joint.id?edge.to:edge.from;
        if(neighbour.comp===id)return false;
        const c=nodeById().get(neighbour.comp),p=pinLookup(neighbour);
        if(!c||c.type==='junction'||!p)return false;
        const at=getPinPoint(c,p);
        return Math.hypot(at.x-centre.x,at.y-centre.y)<85;
      });
      if(anotherNearbyDevice)continue;
      // A real T junction is usually part of a larger STATIONARY trunk.
      // Moving the gate must not silently haul a distant branch along with it
      // and generate long rectangular detours in that branch.  Only genuinely
      // local junctions (short legs to every other fixed endpoint) may follow
      // the moved device.  Larger junctions remain independently draggable.
      const remoteLeg=junctionEdges(joint.id).some(({w:edge,index:edgeIndex})=>{
        const neighbour=edge.from.comp===joint.id?edge.to:edge.from;
        if(neighbour.comp===id)return false;
        const original=layouts[edgeIndex]?.points;
        return !pathIsOrthogonal(original)||pathDistance(original)>90;
      });
      if(remoteLeg)continue;
      if(!candidates.some(x=>x.id===joint.id))
        candidates.push({id:joint.id,origin:{x:joint.x,y:joint.y},distance});
    }
    return candidates.sort((a,b)=>a.distance-b.distance).slice(0,2);
  }
  /** Check prospective follower centres without mutating topology. */
  function followersCanMove(followers,offset,componentId,baseLayouts){
    if(!followers.length)return false;
    const moving=new Set([componentId,...followers.map(f=>f.id)]);
    const {ids,endpointNet}=electricalNets();
    return followers.every(f=>{
      const point={x:f.origin.x+14+offset.x,y:f.origin.y+14+offset.y};
      if(!withinWorkspace(point))return false;
      if(graph.components.some(c=>!moving.has(c.id)&&
        (c.type==='junction'?Math.hypot(c.x+14-point.x,c.y+14-point.y)<22:
          point.x>c.x-12&&point.x<c.x+dims(c).w+12&&
          point.y>c.y-12&&point.y<c.y+dims(c).h+12)))return false;
      const net=endpointNet({comp:f.id,pin:'out'});
      return !graph.wires.some((w,i)=>!moving.has(w.from.comp)&&
        !moving.has(w.to.comp)&&ids[i]!==net&&
        (projectToPath(point,baseLayouts[i]?.points||[])?.distance??Infinity)<8);
    });
  }
  /** Commit a component+junction translation only if *every* changed leg can
   * reconnect safely. Otherwise the component still moves on its own, while
   * the follower nodes and their old geometry remain untouched.
   */
  function componentFollowerPaths(active){
    const followers=active.activeFollowers||[];
    if(!followers.length)return null;
    const moved=new Set([active.id,...followers.map(f=>f.id)]);
    const {ids}=electricalNets(),old=active.originRoutes;
    const untouched=graph.wires.flatMap((w,i)=>moved.has(w.from.comp)||moved.has(w.to.comp)?[]:
      occupiedSegments(old[i]?.points||[],ids[i]));
    const planned=new Map(),occupied=[...untouched];
    const byId=nodeById();
    for(let i=0;i<graph.wires.length;i++){
      const w=graph.wires[i];
      if(!moved.has(w.from.comp)&&!moved.has(w.to.comp))continue;
      const previous=old[i]?.points;
      if(!pathIsOrthogonal(previous))return null;
      const fromComponent=byId.get(w.from.comp),toComponent=byId.get(w.to.comp);
      const fp=pinLookup(w.from),tp=pinLookup(w.to);
      const from=fromComponent&&fp&&getPinPoint(fromComponent,fp);
      const to=toComponent&&tp&&getPinPoint(toComponent,tp);
      if(!from||!to||sameXY(from,to))return null;
      // Exclude both true terminal components; all other devices and copper
      // nodes remain physical obstacles.
      const rects=[...physicalObstacles(),...foreignJunctionObstacles(new Set([w.from.comp,w.to.comp]))];
      const isBoth=moved.has(w.from.comp)&&moved.has(w.to.comp);
      const dx=from.x-previous[0].x,dy=from.y-previous[0].y;
      const translated=isBoth&&Math.abs(to.x-previous.at(-1).x-dx)<0.01&&
        Math.abs(to.y-previous.at(-1).y-dy)<0.01?
        previous.map(p=>({x:p.x+dx,y:p.y+dy})):null;
      const candidate=translated||reanchorPath(previous,from,to);
      let route=safeLegPath(candidate,from,to,rects,occupied,ids[i])?candidate:null;
      if(!route){
        const rerouted=routeOrthogonal(from,to,rects,{occupied,net:ids[i],
          clearance:8,preferSparse:true,forbidForeignOverlap:true,forceSearch:true});
        if(rerouted.avoided&&safeLegPath(rerouted.points,from,to,rects,occupied,ids[i]))
          route=rerouted.points;
      }
      // Do not translate the node if doing so would badly rearrange another
      // existing route; that is a normal component drag, not a safe follower.
      if(!route)return null;
      planned.set(wireKey(w),compactPath(route));
      occupied.push(...occupiedSegments(route,ids[i]));
    }
    return planned;
  }
  /** A component pin is NOT a remembered waypoint.  On every frame consider
   * reconnecting the new pin to several stable portions of the pointer-down
   * path, dropping obsolete corners left around the OLD pin position.
   * This does not change electrical topology or any stationary remote route.
   *
   * Candidates are ordered only after geometric validation.  In particular,
   * an old end stub must never be kept merely because reanchorPath() can
   * create a legal (but visually doubled) U-shaped connector around it.
   */
  function componentPinReconnectCandidates(oldPath,newStart,newEnd,moveFrom,moveTo){
    if(!pathIsOrthogonal(oldPath))return [];
    const candidates=[];
    const add=(route,preserve=0,kind='local')=>{
      const clean=compactPath(route);
      if(!pathIsOrthogonal(clean)||!sameXY(clean[0],newStart)||
         !sameXY(clean.at(-1),newEnd))return;
      if(candidates.some(c=>sameRoute(c.path,clean)))return;
      candidates.push({path:clean,preserve,kind});
    };
    // Both endpoints of the wire travelled together.  Preserve its entire
    // geometry exactly by translation rather than introducing new corners.
    if(moveFrom&&moveTo){
      const dx=newStart.x-oldPath[0].x,dy=newStart.y-oldPath[0].y;
      if(sameXY({x:oldPath.at(-1).x+dx,y:oldPath.at(-1).y+dy},newEnd))
        add(oldPath.map(p=>({x:p.x+dx,y:p.y+dy})),0,'translate');
    }
    if(moveFrom!==moveTo){
      const reverse=moveTo;
      const old=reverse?[...oldPath].reverse():oldPath;
      const fresh=reverse?newEnd:newStart;
      const final=reverse?newStart:newEnd;
      const canonical=path=>reverse?[...path].reverse():path;
      const connect=(a,b,via)=>via==='horizontal'?
        [a,{x:b.x,y:a.y},b]:[a,{x:a.x,y:b.y},b];
      // k identifies a still-meaningful OLD anchor.  Skipping 2 or more
      // corners removes the old input-lead dogleg instead of painting around
      // it.  The last anchor also provides a clean direct replacement.
      const limit=Math.min(old.length-1,8);
      const anchorIndices=new Set([1,2,3,4,limit]);
      for(const k of [...anchorIndices].filter(k=>k<=limit).sort((a,b)=>a-b)){
        const anchor=old[k],tail=old.slice(k+1);
        for(const via of ['horizontal','vertical']){
          add(canonical([...connect(fresh,anchor,via),...tail]),k,'preserve');
        }
        // Two-elbow connector: useful when the new pin moved diagonally and
        // the stable remote trunk cannot be reached by a simple L shape.
        if(k<=3){
          const mx=Math.round((fresh.x+anchor.x)/24)*12;
          const my=Math.round((fresh.y+anchor.y)/24)*12;
          add(canonical([fresh,{x:mx,y:fresh.y},{x:mx,y:anchor.y},anchor,...tail]),k+2,'mid');
          add(canonical([fresh,{x:fresh.x,y:my},{x:anchor.x,y:my},anchor,...tail]),k+2,'mid');
        }
      }
      add(canonical(reanchorPath(old,fresh,final)||[]),4,'legacy');
    }
    return candidates;
  }

  /** A move of a DEVICE must not turn a genuine junction into a decorative
   * bend.  This routine works on the complete, pointer-down COPPER geometry,
   * but proposes only a small change to the three legs touching a junction.
   * It neither changes netlist topology nor edits any unrelated wire.
   *
   * Most positions need no work at all. If two outgoing legs now occupy the
   * same visible prefix, move the dot to their TRUE divergence, joining the
   * untouched third leg through the old shared copper. The result is included
   * in the preview, so mouse-up cannot suddenly relocate an invisible dot.
   */
  function reconcileComponentForks(active,basePlan){
    if(!basePlan?.valid||!basePlan.affected?.size)return basePlan;
    const incident=new Set();
    for(const index of basePlan.affected){
      const w=graph.wires[index];if(!w)continue;
      for(const ep of [w.from,w.to]){
        if(nodeById().get(ep.comp)?.type==='junction')incident.add(ep.comp);
      }
    }
    if(!incident.size)return basePlan;
    const paths=new Map(basePlan.paths),moves=new Map();
    const current=(w,i)=>paths.get(wireKey(w))||active.originRoutes?.[i]?.points;
    const {ids,endpointNet}=electricalNets();
    const physical=physicalObstacles();
    const pointDirection=(a,b)=>Math.abs(a.x-b.x)>.01?
      (b.x>a.x?'R':'L'):(b.y>a.y?'D':'U');
    for(const id of incident){
      const node=nodeById().get(id),edges=junctionEdges(id);
      if(!node||edges.length!==3||moves.has(id))continue;
      const centre=junctionCentre(node);
      const outgoing=edges.map(({w,index})=>{
        const path=current(w,index);
        if(!pathIsOrthogonal(path))return null;
        return w.from.comp===id?path:[...path].reverse();
      });
      if(outgoing.some(path=>!path))continue;
      // Do not change an already valid fork, even for a slightly shorter line.
      const seen=new Set(outgoing.map(path=>pointDirection(path[0],path[1])));
      const oldLegOverlap=outgoing.some((path,i)=>outgoing.some((other,j)=>
        j>i&&collinearOverlap(path,occupiedSegments(other,'own'))>.01));
      if(seen.size===3&&!oldLegOverlap)continue;
      let best=null;
      for(let a=0;a<3;a++)for(let b=a+1;b<3;b++){
        const overlap=sharedOutgoingFork(outgoing[a],outgoing[b]);
        // A junction should not spontaneously fly hundreds of pixels when a
        // gate moves. Larger moves remain an explicit junction gesture.
        if(!overlap||overlap.length>72||!withinWorkspace(overlap.point))continue;
        const first=splitPathAt(outgoing[a],overlap.point,10);
        const second=splitPathAt(outgoing[b],overlap.point,10);
        if(!first||!second||!sameRoute(first.before,second.before))continue;
        const other=3-a-b,third=compactPath([
          ...first.before.slice().reverse(),...outgoing[other].slice(1)]);
        const legs=[first.after,second.after,third],rewrites=new Map();
        if(legs.some(path=>!pathIsOrthogonal(path)))continue;
        const directions=new Set(legs.map(path=>pointDirection(path[0],path[1])));
        if(directions.size!==3)continue;
        if(legs.some((path,i)=>legs.some((other,j)=>j>i&&
          collinearOverlap(path,occupiedSegments(other,'own'))>.01)))continue;
        let good=true;
        for(let k=0;k<3;k++){
          const {w}=edges[k],candidate=compactPath(w.from.comp===id?
            (k===a?legs[0]:k===b?legs[1]:legs[2]):
            [...(k===a?legs[0]:k===b?legs[1]:legs[2])].reverse());
          const otherEndpoint=w.from.comp===id?w.to:w.from;
          const otherComp=nodeById().get(otherEndpoint.comp),otherPin=pinLookup(otherEndpoint);
          const anchor=otherComp&&otherPin&&getPinPoint(otherComp,otherPin);
          if(!pathIsOrthogonal(candidate)||!anchor||
            !sameXY(w.from.comp===id?candidate[0]:candidate.at(-1),overlap.point)||
            !sameXY(w.from.comp===id?candidate.at(-1):candidate[0],anchor)||
            !candidate.every(withinWorkspace)||
            pathHitsObstacles(candidate,physical,2)){
            good=false;break;
          }
          const from=w.from.comp===id?{...overlap.point,side:'any'}:
            getPinPoint(nodeById().get(w.from.comp),pinLookup(w.from));
          const to=w.to.comp===id?{...overlap.point,side:'any'}:
            getPinPoint(nodeById().get(w.to.comp),pinLookup(w.to));
          if(!respectsTerminalSides(candidate,from.side,to.side)){
            good=false;break;
          }
          rewrites.set(wireKey(w),candidate);
        }
        if(!good)continue;
        const ownNet=endpointNet({comp:id,pin:'out'});
        const stationary=graph.wires.flatMap((w,i)=>
          edges.some(e=>e.index===i)?[]:
          occupiedSegments(current(w,i)||[],ids[i]));
        if([...rewrites.values()].some(path=>
          unrelatedOverlap(path,stationary,ownNet)>.01))continue;
        if(graph.components.some(c=>c.type==='junction'&&c.id!==id&&
          Math.hypot(c.x+14-overlap.point.x,c.y+14-overlap.point.y)<10))continue;
        if(!best||overlap.length>best.distance)
          best={point:overlap.point,routes:rewrites,distance:overlap.length};
      }
      if(best){
        moves.set(id,{x:best.point.x-14,y:best.point.y-14});
        for(const [key,path] of best.routes)paths.set(key,path);
      }
    }
    if(!moves.size)return basePlan;
    const affected=new Set(basePlan.affected);
    for(const [id] of moves)for(const e of junctionEdges(id))affected.add(e.index);
    return {...basePlan,paths,affected,junctionMoves:moves};
  }

  /** Incremental component translation/rotation, shared by drag preview and
   * pointerup. Only wires incident to the moved group and stationary wires
   * newly blocked by its physical glyph may change. All other stored routes
   * remain byte-for-byte identical, regardless of circuit-wide congestion.
   */
  function planLocalComponentRoutes(active){
    const moved=new Set([active.id,...(active.activeFollowers||[]).map(f=>f.id)]);
    const old=active.originRoutes||[];
    const component=nodeById().get(active.id);
    if(!component)return {valid:false,reason:'missing-component'};
    const prior={...component,...active.origin};
    const beforeBody=componentObstacle(prior),afterBody=componentObstacle(component);
    const bodies=physicalObstacles();
    const {ids}=electricalNets();
    const affected=new Set();
    for(let i=0;i<graph.wires.length;i++){
      const w=graph.wires[i],previous=old[i]?.points;
      if(moved.has(w.from.comp)||moved.has(w.to.comp)){
        affected.add(i);continue;
      }
      if(!pathIsOrthogonal(previous)||!afterBody)continue;
      // A previously existing visual collision is not caused by this move;
      // it is warned about, but never an excuse to redraw an unrelated net.
      if(pathHitsObstacles(previous,[afterBody],2) &&
         (!beforeBody||!pathHitsObstacles(previous,[beforeBody],2)))affected.add(i);
    }
    const stationary=graph.wires.flatMap((w,i)=>affected.has(i)?[]:
      occupiedSegments(old[i]?.points||[],ids[i]));
    const arranged=new Map(),occupied=[...stationary];
    const nodes=nodeById();
    for(const i of [...affected].sort((a,b)=>a-b)){
      const wire=graph.wires[i],previous=old[i]?.points;
      const aComp=nodes.get(wire.from.comp),bComp=nodes.get(wire.to.comp),
        pa=aComp&&pinLookup(wire.from),pb=bComp&&pinLookup(wire.to);
      const start=aComp&&pa&&getPinPoint(aComp,pa),end=bComp&&pb&&getPinPoint(bComp,pb);
      if(!start||!end||sameXY(start,end))return {valid:false,reason:'collapsed-pin'};
      // A wire may terminate on its own junction; every other junction stays
      // a physical visual obstacle for a foreign electrical network.
      const obstacles=[...bodies,...foreignJunctionObstacles(new Set([
        ...moved,wire.from.comp,wire.to.comp]))];
      const safe=points=>pathIsOrthogonal(points)&&
        sameXY(points[0],start)&&sameXY(points.at(-1),end)&&
        points.every(withinWorkspace)&&
        respectsTerminalSides(points,start.side,end.side)&&
        !pathHitsObstacles(points,obstacles,2)&&
        unrelatedOverlap(points,occupied,ids[i])<0.01;
      let chosen=null,bestScore=Infinity;
      const junctionPeers=[wire.from,wire.to].filter(end=>
        nodes.get(end.comp)?.type==='junction').map(end=>({
          end,peers:junctionEdges(end.comp).filter(e=>e.index!==i)
        }));
      const consider=(raw,preserve=0)=>{
        if(!raw)return;
        const path=compactPath(raw);
        if(!safe(path))return;
        const length=pathDistance(path),turns=Math.max(0,path.length-2);
        const originalTurns=pathIsOrthogonal(previous)?Math.max(0,compactPath(previous).length-2):0;
        // Route quality dominates preservation of an obsolete endpoint stub.
        // The small anchor penalty only breaks ties between equally clean
        // routes, favoring the player's unchanged remote geometry.
        const metrics=routeInteractionMetrics(path,occupied,ids[i]);
        let forkPenalty=0;
        for(const {end,peers} of junctionPeers){
          const actual=wire.from.comp===end.comp?path:[...path].reverse();
          for(const leg of peers){
            const original=arranged.get(wireKey(leg.w))||old[leg.index]?.points;
            if(!pathIsOrthogonal(original))continue;
            const outgoing=leg.w.from.comp===end.comp?original:[...original].reverse();
            if(!sameXY(actual[0],outgoing[0]))continue;
            const a=actual[1],b=outgoing[1],origin=actual[0];
            if((a.x>origin.x+.01&&b.x>origin.x+.01)||
               (a.x<origin.x-.01&&b.x<origin.x-.01)||
               (a.y>origin.y+.01&&b.y>origin.y+.01)||
               (a.y<origin.y-.01&&b.y<origin.y-.01))forkPenalty+=650;
            forkPenalty+=collinearOverlap(actual,occupiedSegments(outgoing,'own'))*10;
          }
        }
        const score=length+turns*28+Math.max(0,turns-originalTurns)*12+
          metrics.clarity*.20+metrics.repeatedCrossings*48+preserve*3+forkPenalty;
        if(score<bestScore-0.01){chosen=path;bestScore=score;}
      };
      if(pathIsOrthogonal(previous)){
        const movedFrom=moved.has(wire.from.comp),movedTo=moved.has(wire.to.comp);
        for(const option of componentPinReconnectCandidates(previous,start,end,movedFrom,movedTo))
          consider(option.path,option.preserve);
        // If this device is connected to a stationary junction, proactively
        // try a free exit ray from the node. Otherwise independent reanchoring
        // can draw TWO legs along the same copper and leave a false black dot.
        const jointFrom=nodes.get(wire.from.comp)?.type==='junction';
        const jointTo=nodes.get(wire.to.comp)?.type==='junction';
        if(jointFrom!==jointTo){
          const junction=jointFrom?start:end,other=jointFrom?end:start;
          const occupiedRays=new Set();
          for(const edge of junctionEdges(jointFrom?wire.from.comp:wire.to.comp)){
            if(edge.index===i)continue;
            const leg=arranged.get(wireKey(edge.w))||old[edge.index]?.points;
            if(!pathIsOrthogonal(leg))continue;
            const oriented=edge.w.from.comp===(jointFrom?wire.from.comp:wire.to.comp)?
              leg:[...leg].reverse();
            const next=oriented[1];
            occupiedRays.add(Math.abs(next.x-junction.x)>.01?
              (next.x>junction.x?'R':'L'):(next.y>junction.y?'D':'U'));
          }
          for(const [dir,dx,dy] of [['R',1,0],['L',-1,0],['U',0,-1],['D',0,1]]){
            if(occupiedRays.has(dir))continue;
            for(const span of [24,48]){
              const lead={x:junction.x+span*dx,y:junction.y+span*dy};
              if(!withinWorkspace(lead))continue;
              const a=compactPath([junction,lead,{x:other.x,y:lead.y},other]);
              const b=compactPath([junction,lead,{x:lead.x,y:other.y},other]);
              for(const candidate of [a,b])consider(jointFrom?candidate:[...candidate].reverse(),1);
            }
          }
        }
        // Legacy candidate stays as a fallback ONLY if it is actually clean.
        // This may be appropriate for a carefully shaped manual detour.
        consider(reanchorPath(previous,start,end),6);
      }
      if(!chosen){
        // The route may legitimately run well outside a crowded gate array.
        // Never impose a constant detour-length multiplier here.
        const alternatives=[
          {clearance:4,preferSparse:true},
          {clearance:2,preferSparse:true},
          {clearance:0,preferSparse:true}
        ];
        for(const settings of alternatives){
          const routed=routeOrthogonal(start,end,obstacles,{...settings,
            occupied,net:ids[i],forbidForeignOverlap:true,adaptiveCrossings:true});
          if(routed.avoided&&safe(routed.points)){chosen=routed.points;break;}
        }
      }
      if(!chosen)return {valid:false,reason:'no-clear-route',affected};
      const path=compactPath(chosen);
      arranged.set(wireKey(wire),path);
      occupied.push(...occupiedSegments(path,ids[i]));
    }
    return reconcileComponentForks(active,{valid:true,affected,paths:arranged});
  }
  function applyLocalComponentRoutes(active,plan){
    if(!plan?.valid)return false;
    const paths=ensureEditorLayout();
    // Persist the original representation of every unrelated wire, even if
    // it was lazily generated before the drag. It must not be rerouted here.
    graph.wires.forEach((wire,i)=>{
      const key=wireKey(wire),previous=active.originRoutes?.[i]?.points;
      if(!Object.hasOwn(paths,key)&&pathIsOrthogonal(previous))
        paths[key]=deep(previous);
    });
    for(const [id,position] of plan.junctionMoves||[]){
      const node=nodeById().get(id);
      if(node?.type==='junction'){
        node.x=position.x;node.y=position.y;
      }
    }
    for(const [key,points] of plan.paths){
      paths[key]=deep(points);
      graph.editorLayout.manualPaths[key]=true;
    }
    return true;
  }
  const pathDistance=path=>path.slice(1).reduce((sum,p,i)=>sum+
    Math.abs(p.x-path[i].x)+Math.abs(p.y-path[i].y),0);
  const pathTurnCost=path=>Math.max(0,compactPath(path).length-2)*24;
  const normalizedPoint=p=>({x:Math.round(p.x*100)/100,y:Math.round(p.y*100)/100});
  // A foreign junction dot is a physical visual obstacle, not merely a zero-
  // sized component. Never run another net's new wire through its centre.
  const junctionLegObstacles=(movingId,otherId)=>[
    ...physicalObstacles(),
    ...foreignJunctionObstacles(new Set([movingId,otherId]))
  ];
  // Intentional node-on-node drags merge existing copper only within the SAME
  // already-connected electrical net.  A near miss on a foreign net can never
  // silently short two circuit signals.
  const nearestMergeNode=(id,point)=>{
    const radius=Math.min(34,Math.max(18,16*worldUnitsPerScreenPixel()));
    return graph.components.filter(c=>c.type==='junction'&&c.id!==id)
      .map(c=>({id:c.id,point:junctionCentre(c),distance:Math.hypot(
        junctionCentre(c).x-point.x,junctionCentre(c).y-point.y)}))
      .filter(hit=>hit.distance<=radius)
      .sort((a,b)=>a.distance-b.distance)[0]||null;
  };
  const safeLegPath=(points,from,to,obstacles,occupied,net)=>
    pathIsOrthogonal(points)&&sameXY(points[0],from)&&sameXY(points.at(-1),to)&&
    points.every(withinWorkspace)&&respectsTerminalSides(points,from.side,to.side)&&
    !pathHitsObstacles(points,obstacles,3)&&
    unrelatedOverlap(points,occupied,net)<0.01;
  function junctionMergePlan(id,targetId,baseLayouts){
    const byId=nodeById(),source=byId.get(id),target=byId.get(targetId);
    if(source?.type!=='junction'||target?.type!=='junction'||id===targetId)return null;
    const {ids,endpointNet}=electricalNets();
    const net=endpointNet({comp:id,pin:'out'});
    if(net!==endpointNet({comp:targetId,pin:'out'}))return null;
    const point=junctionCentre(target),incident=junctionEdges(id);
    const occupied=graph.wires.flatMap((w,i)=>incident.some(e=>e.index===i)?[]:
      occupiedSegments(baseLayouts[i]?.points||[],ids[i]));
    const routes=new Map(),previous=[];
    // Even when the two dots are on opposite sides of crowded circuitry, the
    // existing net already contains a physically routed connection between
    // them. It is a guaranteed topology-preserving fallback when A* cannot
    // reconstruct every branch directly to the surviving dot.
    const canonical=e=>`${e.comp}:${byId.get(e.comp)?.type==='junction'?'out':e.pin}`;
    const adjacency=new Map();
    graph.wires.forEach((wire,i)=>{
      if(ids[i]!==net||!pathIsOrthogonal(baseLayouts[i]?.points))return;
      const a=canonical(wire.from),b=canonical(wire.to),route=baseLayouts[i].points;
      if(!adjacency.has(a))adjacency.set(a,[]);
      if(!adjacency.has(b))adjacency.set(b,[]);
      adjacency.get(a).push({to:b,points:route,weight:pathDistance(route)});
      adjacency.get(b).push({to:a,points:[...route].reverse(),weight:pathDistance(route)});
    });
    const networkPath=()=>{
      const start=`${targetId}:out`,end=`${id}:out`;
      const costs=new Map([[start,0]]),previousLink=new Map(),queue=[start];
      while(queue.length){
        queue.sort((a,b)=>costs.get(a)-costs.get(b));
        const at=queue.shift();
        if(at===end)break;
        for(const step of adjacency.get(at)||[]){
          const cost=costs.get(at)+step.weight;
          if(cost>=(costs.get(step.to)??Infinity))continue;
          costs.set(step.to,cost);previousLink.set(step.to,{from:at,points:step.points});
          if(!queue.includes(step.to))queue.push(step.to);
        }
      }
      if(!costs.has(end))return null;
      const sections=[];let at=end;
      while(at!==start){const step=previousLink.get(at);if(!step)return null;
        sections.unshift(step.points);at=step.from;}
      const combined=compactPath(sections.flatMap((section,i)=>i?section.slice(1):section));
      return pathIsOrthogonal(combined)?combined:null;
    };
    let existingPath=null;
    for(const {w,index} of incident){
      const far=w.from.comp===id?w.to:w.from;
      if(far.comp===targetId)continue; // this connecting leg disappears
      const old=baseLayouts[index]?.points;
      if(!pathIsOrthogonal(old))return null;
      const from=w.from.comp===id?point:old[0];
      const to=w.to.comp===id?point:old.at(-1);
      if(sameXY(from,to))return null;
      const obstacles=[...physicalObstacles(),...foreignJunctionObstacles(new Set([id,targetId,far.comp]))];
      const conductors=[...occupied,...previous];
      const candidate=reanchorPath(old,from,to);
      let best=safeLegPath(candidate,from,to,obstacles,conductors,net)?candidate:null;
      if(!best){
        const farComp=byId.get(far.comp),farPin=pinLookup(far);
        const farPoint=farComp&&farPin?getPinPoint(farComp,farPin):null;
        if(!farPoint)return null;
        for(const clearance of [12,4]){
          const route=routeOrthogonal(
            w.from.comp===id?{...point,side:'any'}:farPoint,
            w.to.comp===id?{...point,side:'any'}:farPoint,
            obstacles,{occupied:conductors,net,clearance,preferSparse:true,
              forbidForeignOverlap:true,forceSearch:true});
          if(route.avoided&&safeLegPath(route.points,from,to,obstacles,conductors,net)){
            best=route.points;break;
          }
        }
      }
      if(!best){
        if(existingPath===null)existingPath=networkPath();
        if(existingPath){
          const outward=w.from.comp===id?old:[...old].reverse();
          const along=compactPath([...existingPath,...outward.slice(1)]);
          const via=w.from.comp===id?along:[...along].reverse();
          // This route uses ONLY wires that already belong to this net;
          // do not fabricate a new path across a foreign conductor or device.
          const nonElectricalObstacles=physicalObstacles();
          if(pathIsOrthogonal(via)&&via.length>=2&&
             sameXY(via[0],from)&&sameXY(via.at(-1),to)&&
             via.every(withinWorkspace)&&
             !pathHitsObstacles(via,nonElectricalObstacles,0)&&
             unrelatedOverlap(via,conductors,net)<0.01)best=via;
        }
      }
      if(!best)return null;
      routes.set(wireKey(w),best);
      previous.push(...occupiedSegments(best,net));
    }
    return {kind:'merge',mergeTargetId:targetId,point,paths:routes,score:0,snapWireIndex:-1};
  }
  /** Count unintended extra electrical-looking meetings between legs.
   * An actual fork touches ONCE at its dot. A second contact elsewhere paints
   * a false rectangle / apparent bypass even if the simulator ignores it.
   */
  const junctionLegIntersections=(paths,at)=>{
    let contacts=0,coincidence=0;
    for(let k=0;k<paths.length;k++)for(let q=k+1;q<paths.length;q++){
      const a=paths[k],b=paths[q];
      for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++){
        const p=a[i-1],r=a[i],u=b[j-1],v=b[j];
        const ah=Math.abs(p.y-r.y)<0.01,bh=Math.abs(u.y-v.y)<0.01;
        if(ah===bh){
          const axis=ah?'x':'y',fixed=ah?'y':'x';
          if(Math.abs(p[fixed]-u[fixed])>0.01)continue;
          const overlap=Math.max(0,Math.min(Math.max(p[axis],r[axis]),Math.max(u[axis],v[axis]))-
            Math.max(Math.min(p[axis],r[axis]),Math.min(u[axis],v[axis])));
          coincidence+=overlap;
          continue;
        }
        const h=ah?[p,r]:[u,v],vertical=ah?[u,v]:[p,r];
        const cross={x:vertical[0].x,y:h[0].y};
        const within=(value,x,y)=>value>=Math.min(x,y)-0.01&&value<=Math.max(x,y)+0.01;
        if(within(cross.x,h[0].x,h[1].x)&&
           within(cross.y,vertical[0].y,vertical[1].y)&&
           !sameXY(cross,at))contacts++;
      }
    }
    return {contacts,coincidence};
  };
  /** Classify the original visual trunk exactly once per drag gesture.
   * Routing candidates later in the same gesture only read this immutable
   * pair; a temporary elbow or an intermediate cursor point cannot replace it.
   * Prefer the original pair with the fewest turns (then longer continuity).
   */
  function snapshotJunctionTrunk(id,layouts){
    const edges=junctionEdges(id),node=nodeById().get(id);
    if(!node||edges.length<3)return null;
    const centre=junctionCentre(node);
    const outward=edges.map(({w,index})=>{
      const points=layouts[index]?.points;
      return pathIsOrthogonal(points)?(w.from.comp===id?points:[...points].reverse()):null;
    });
    if(outward.some(path=>!path))return null;
    const initial=junctionForkTrunks(outward,centre,centre,{snapDistance:0});
    if(!initial.length)return null;
    const ranked=initial.map(plan=>({pair:plan.pair,
      turns:Math.max(0,plan.trunk.length-2),length:pathDistance(plan.trunk)}))
      .sort((a,b)=>a.turns-b.turns||b.length-a.length);
    return [...ranked[0].pair];
  }
  const junctionOriginalCentre=active=>({
    x:active.origin.x+14,y:active.origin.y+14
  });
  const junctionHasVisibleFork=(id,point,plans,edges)=>{
    const directions=new Set(),paths=[];
    for(const {w} of edges){
      const route=plans.get(wireKey(w));
      if(!pathIsOrthogonal(route))return false;
      const outward=w.from.comp===id?route:[...route].reverse();
      const end=outward[1];
      if(!sameXY(outward[0],point)||!end)return false;
      const dx=end.x-point.x,dy=end.y-point.y;
      if(Math.abs(dx)+Math.abs(dy)<0.01)return false;
      directions.add(Math.abs(dx)>0.01?(dx>0?'right':'left'):(dy>0?'down':'up'));
      paths.push(outward);
    }
    // A circle is only a junction if at least three DISTINCT visible rays
    // leave it. A wire whose first stretch is shared with another wire has
    // its real fork farther away: move the dot or move the branch, never draw
    // an electrically meaningful dot on a decorative bend.
    if(directions.size<Math.min(3,edges.length)||paths.length!==edges.length)return false;
    // Existing perpendicular crossings elsewhere in the circuit are allowed;
    // we only reject *new* contacts in the candidate-plan validator below.
    // Coincident copper, however, means the real branching location is NOT
    // this dot and must be simplified or moved to the true divergence.
    const contacts=junctionLegIntersections(paths,point);
    return contacts.coincidence<0.1;
  };
  /** Model TWO opposite legs as a *single* main conductor, not as two
   * independent A* routes. This preserves the original trunk on an along-line
   * drag; on a free drag a short section of that trunk is REPLACED by a moved
   * section, rather than leaving the old rail behind to form a rectangle.
   * Every remaining branch is then locally attached to the new fork point.
   */
  function coherentJunctionPaths(id,desired,baseLayouts,preferredPair=null){
    const edges=junctionEdges(id),node=nodeById().get(id);
    if(edges.length<3||!node)return null;
    const old=junctionCentre(node),{ids}=electricalNets(),net=ids[edges[0].index];
    const outward=edges.map(({w,index})=>{
      const points=baseLayouts[index]?.points;
      if(!pathIsOrthogonal(points))return null;
      return w.from.comp===id?points:[...points].reverse();
    });
    if(outward.some(x=>!x))return null;
    const proposals=junctionForkTrunks(outward,old,desired,{
      snapDistance:16,shoulder:34,preferredPair
    });
    if(!proposals.length)return null;
    const originalMeets=junctionLegIntersections(outward,old);
    const edgeIndices=new Set(edges.map(e=>e.index));
    const stationary=graph.wires.flatMap((w,i)=>edgeIndices.has(i)?[]:
      occupiedSegments(baseLayouts[i]?.points||[],ids[i]));
    // Baseline readability is fixed throughout this gesture. Compute it once
    // per incident edge, not repeatedly for every branch candidate.
    const baselineAppearance=edges.map(({index})=>
      routeInteractionMetrics(baseLayouts[index]?.points||[],stationary,ids[index]));
    const localReadabilityDelta=(index,route)=>{
      const before=baselineAppearance[index];
      const after=routeInteractionMetrics(route,stationary,ids[edges[index].index]);
      // Keep the effect moderate: preserving the player's trunk and intended
      // destination is more important than cosmetic cleanup of old crossings.
      return Math.max(-220,Math.min(220,(after.score-before.score)*0.48));
    };
    const valid=(local,points,occupied,at)=>{
      const {w}=edges[local];
      const far=w.from.comp===id?w.to:w.from;
      const component=nodeById().get(far.comp),pin=component&&pinLookup(far);
      const end=component&&pin?getPinPoint(component,pin):null;
      if(!end)return false;
      const from=w.from.comp===id?{...at,side:'any'}:end;
      const to=w.from.comp===id?end:{...at,side:'any'};
      return safeLegPath(points,from,to,junctionLegObstacles(id,far.comp),occupied,ids[edges[local].index]);
    };
    let best=null;
    for(const proposal of proposals){
      const point=proposal.point,plans=new Map(),copper=[...stationary];
      // Reward retaining real trunk copper, not retaining obsolete bends
      // around the previous node. This keeps small moves locally stable.
      const originalTrunk=compactPath([
        ...outward[proposal.pair[0]].slice().reverse(),
        ...outward[proposal.pair[1]].slice(1)]);
      const preserved=collinearOverlap(proposal.trunk,
        occupiedSegments(originalTrunk,'same-trunk'));
      const trunkChange=pathDistance(originalTrunk)+pathDistance(proposal.trunk)-2*preserved;
      let validPlan=true,quality=proposal.deviation*10+trunkChange*1.3;
      for(const index of proposal.pair){
        const w=edges[index].w;
        const forward=proposal.paths.get(index);
        const candidate=w.from.comp===id?forward:[...forward].reverse();
        // A trunk-leg may share its NEW dot with its sibling but must not
        // accidentally gain a new contact with any other electrical network.
        if(!valid(index,candidate,copper,point)){validPlan=false;break;}
        plans.set(wireKey(w),candidate);
        quality+=routeClarityPenalty(candidate,copper,net)*0.12+
          localReadabilityDelta(index,candidate);
        copper.push(...occupiedSegments(candidate,net));
      }
      if(!validPlan)continue;
      for(let index=0;index<edges.length;index++){
        if(proposal.pair.includes(index))continue;
        const w=edges[index].w;
        let chosen=null;
        for(const candidate of junctionForkBranches(outward[index],point,proposal.axis)){
          const path=w.from.comp===id?candidate.points:[...candidate.points].reverse();
          if(!valid(index,path,copper,point))continue;
          const siblingPaths=edges.flatMap(({w},i)=>{
            const planned=plans.get(wireKey(w));
            return planned?[w.from.comp===id?planned:[...planned].reverse()]:[];
          });
          const withBranch=[...siblingPaths,candidate.points];
          const contacts=junctionLegIntersections(withBranch,point);
          if(contacts.coincidence>0.1||
             contacts.contacts>originalMeets.contacts)continue;
          const clutter=routeClarityPenalty(path,copper,net);
          const score=candidate.score+clutter*0.24+
            localReadabilityDelta(index,path);
          if(!chosen||score<chosen.score)chosen={path,score};
        }
        if(!chosen){validPlan=false;break;}
        plans.set(wireKey(w),chosen.path);
        quality+=chosen.score;
        copper.push(...occupiedSegments(chosen.path,net));
      }
      if(!validPlan||!junctionHasVisibleFork(id,point,plans,edges))continue;
      const outwardAfter=edges.map(({w})=>w.from.comp===id?
        plans.get(wireKey(w)):[...plans.get(wireKey(w))].reverse());
      const newMeets=junctionLegIntersections(outwardAfter,point);
      // A new second intersection of sibling legs creates a visual circuit
      // loop despite no new electrical node. Do not accept that outcome.
      if(newMeets.contacts>originalMeets.contacts||
         newMeets.coincidence>Math.max(8,originalMeets.coincidence+2))continue;
      // Restoring the original uninterrupted trunk is a semantic operation,
      // not an arbitrary route-length optimization. Once the user drags a
      // raised fork back onto its underlying straight conductor, prefer
      // REMOVING the obsolete dogleg even when that erases more old copper.
      // Otherwise the old-line-preservation score keeps U-shaped leftovers.
      if(proposal.kind==='restore-trunk'){
        const recovered=Math.max(0,proposal.originalLength-proposal.length);
        quality-=100+Math.min(600,recovered*2);
      }else if(proposal.kind==='slide-trunk'&&proposal.deviation>0&&
               proposal.deviation<=12){
        quality-=150;
      }
      quality+=Math.max(0,newMeets.coincidence-originalMeets.coincidence)*20;
      if(!best||quality<best.quality)
        best={point,paths:plans,quality,kind:proposal.kind};
    }
    return best;
  }

  /** LAST-RESORT fork reconstruction for otherwise safe drop positions.
   *
   * The fast trunk/branch algorithm must remain the default: it preserves the
   * player's geometry and gives a responsive slider-like drag.  However, it
   * assumes a fixed pair of opposing legs and that the old bends can be kept.
   * In an open area those assumptions are preferences, NOT electrical rules.
   *
   * On failure, reconstruct a small star centred at the exact cursor point.
   * Each leg receives a distinct compass exit; prefer the original trunk
   * classification but allow another one when no valid geometry exists.
   * Try old far-end corridors first; search for a new leg only as a fallback.
   * No live graph mutation, no new electrical net and no contacts/coincident
   * copper among legs away from the true junction are permitted.
   */
  function reconstructJunctionFork(id,at,baseLayouts,preferredPair=null){
    const edges=junctionEdges(id),originalNode=nodeById().get(id);
    if(!originalNode||edges.length<3||edges.length>4)return null;
    const old=junctionCentre(originalNode),{ids}=electricalNets();
    const originals=edges.map(({w,index})=>{
      const points=baseLayouts[index]?.points;
      return pathIsOrthogonal(points)?(w.from.comp===id?points:[...points].reverse()):null;
    });
    if(originals.some(path=>!path))return null;
    const edgeSet=new Set(edges.map(e=>e.index));
    const stationary=graph.wires.flatMap((w,i)=>edgeSet.has(i)?[]:
      occupiedSegments(baseLayouts[i]?.points||[],ids[i]));
    const oldContacts=junctionLegIntersections(originals,old);
    const directions=['left','right','top','bottom'];
    const ray=points=>{
      const a=points[0],b=points[1];
      if(!a||!b)return null;
      return Math.abs(a.x-b.x)>0.01?(b.x>a.x?'right':'left'):
        (b.y>a.y?'bottom':'top');
    };
    const exitSide=direction=>direction;
    const oldRays=originals.map(ray);
    const candidateDirections=[];
    const makeConfigurations=(prefix,free)=>{
      const i=prefix.length;
      if(i===edges.length){
        let cost=0;
        for(let k=0;k<i;k++)if(prefix[k]!==oldRays[k])cost+=80;
        if(preferredPair&&preferredPair.length===2){
          const [a,b]=preferredPair,aa=prefix[a],bb=prefix[b];
          const opposite=(aa==='left'&&bb==='right')||(aa==='right'&&bb==='left')||
            (aa==='top'&&bb==='bottom')||(aa==='bottom'&&bb==='top');
          if(!opposite)cost+=190;
        }
        candidateDirections.push({rays:prefix,cost});return;
      }
      for(const direction of free)makeConfigurations([...prefix,direction],
        free.filter(d=>d!==direction));
    };
    makeConfigurations([],directions);
    candidateDirections.sort((a,b)=>a.cost-b.cost);
    const localCache=new Map(),searchCache=new Map();
    const optionsFor=(i,direction,search=false)=>{
      const key=`${i}:${direction}`,cache=search?searchCache:localCache;
      if(cache.has(key))return cache.get(key);
      const {w,index}=edges[i],atStart=w.from.comp===id;
      const other=atStart?w.to:w.from;
      const component=nodeById().get(other.comp),pin=component&&pinLookup(other);
      const terminal=component&&pin?getPinPoint(component,pin):null;
      if(!terminal){cache.set(key,[]);return [];}
      const oldPath=originals[i],oldCopper=occupiedSegments(oldPath,'old-route');
      const obstacles=junctionLegObstacles(id,other.comp),paths=[],seen=new Set();
      const add=points=>{
        const out=compactPath(points);
        if(!pathIsOrthogonal(out)||!sameXY(out[0],at)||
           !sameXY(out.at(-1),terminal)||ray(out)!==direction)return;
        const key=JSON.stringify(out);
        if(seen.has(key))return;
        seen.add(key);
        const candidate=atStart?out:[...out].reverse();
        const start=atStart?{...at,side:'any'}:terminal;
        const end=atStart?terminal:{...at,side:'any'};
        if(!safeLegPath(candidate,start,end,obstacles,stationary,ids[index]))return;
        const retained=collinearOverlap(out,oldCopper);
        const change=pathDistance(out)+pathDistance(oldPath)-2*retained;
        const turns=Math.max(0,out.length-2),oldTurns=Math.max(0,oldPath.length-2);
        const clarity=routeClarityPenalty(candidate,stationary,ids[index]);
        paths.push({points:out,score:Math.max(0,change)*0.48+
          Math.max(0,turns-oldTurns)*42+turns*8+
          pathDistance(out)*0.07+clarity*0.18});
      };
      // Preserve a stable far-end suffix, allowing the first bend of a leg
      // to change sides.  Unlike the default branch planner, the first ray
      // may now be any unused direction if the original role is impossible.
      for(const candidate of junctionReanchorCandidates(oldPath,at,
        {maxAnchors:7,maxSpan:800}))add(candidate.points);
      if(sameXY(at,old))add(oldPath);
      // A moved fork can be far from its original wires. Keeping an obsolete
      // old bend is often worse than a fresh two- or three-turn connector.
      // These cheap orthogonal candidates also honor the far terminal's
      // required approach side (including rotated components), unlike an
      // arbitrary straight line to the end of the glyph.
      const dirs={left:{x:-1,y:0},right:{x:1,y:0},
        top:{x:0,y:-1},bottom:{x:0,y:1}};
      const departure=dirs[direction],arrival=dirs[terminal.side];
      if(departure){
        const distance=Math.abs(terminal.x-at.x)+Math.abs(terminal.y-at.y);
        for(const lead of [24,Math.max(42,Math.min(135,distance*0.30))]){
          const leadPoint={x:at.x+departure.x*lead,y:at.y+departure.y*lead};
          for(const endLead of [24,54]){
            const endPoint=arrival?
              {x:terminal.x+arrival.x*endLead,y:terminal.y+arrival.y*endLead}:
              terminal;
            add([at,leadPoint,{x:endPoint.x,y:leadPoint.y},endPoint,terminal]);
            add([at,leadPoint,{x:leadPoint.x,y:endPoint.y},endPoint,terminal]);
          }
        }
      }
      if(search){
        // Only the *failed* fast path pays for A*. For a large move it is
        // correct to route around a device, not manufacture a red failure.
        const routed=routeOrthogonal({...at,side:exitSide(direction)},terminal,
          obstacles,{occupied:stationary,net:ids[index],clearance:3,
            stubLength:22,preferSparse:true,forbidForeignOverlap:true});
        if(routed.avoided)add(routed.points);
        // Keep handcrafted remote bends when possible, even if the first
        // segment needs a genuine obstacle detour.
        for(let k=1;k<Math.min(oldPath.length,4);k++){
          const anchor=oldPath[k];
          if(sameXY(anchor,at)||sameXY(anchor,terminal))continue;
          const prefix=routeOrthogonal({...at,side:exitSide(direction)},
            {...anchor,side:'any'},obstacles,{occupied:stationary,
              net:ids[index],clearance:2,stubLength:20,preferSparse:true});
          if(prefix.avoided)add([...prefix.points,...oldPath.slice(k+1)]);
          // Bound costly A* searches; other configurations reuse this result.
          if(paths.length>=8)break;
        }
      }
      paths.sort((a,b)=>a.score-b.score);
      const shortlisted=paths.slice(0,search?7:5);
      cache.set(key,shortlisted);
      return shortlisted;
    };
    const solve=(config,expanded)=>{
      let states=[{legs:[],score:config.cost}];
      // A small beam searches combinations rather than greedily fixing one
      // branch that later blocks all others. This is LOCAL to one junction.
      for(let i=0;i<edges.length;i++){
        const options=optionsFor(i,config.rays[i],expanded);
        if(!options.length)return null;
        const next=[];
        for(const state of states)for(const option of options){
          const legs=[...state.legs,option.points];
          const meetings=junctionLegIntersections(legs,at);
          // A new meeting away from the dot is not a new true junction: it
          // would draw a misleading electrical loop. Never accept a fake dot.
          if(meetings.coincidence>0.1||meetings.contacts>oldContacts.contacts)continue;
          const siblingCopper=state.legs.flatMap(leg=>occupiedSegments(leg,id));
          const cramped=routeClarityPenalty(option.points,siblingCopper,id);
          next.push({legs,score:state.score+option.score+
            meetings.contacts*140+cramped*0.95});
        }
        if(!next.length)return null;
        next.sort((a,b)=>a.score-b.score);
        states=next.slice(0,8);
      }
      const winner=states[0],paths=new Map();
      edges.forEach(({w},i)=>paths.set(wireKey(w),
        w.from.comp===id?winner.legs[i]:[...winner.legs[i]].reverse()));
      return junctionHasVisibleFork(id,at,paths,edges)?
        {point:at,paths,quality:winner.score,kind:'rebuild-fork'}:null;
    };
    // Exhaust harmless old-corridor edits first; A* is only called when
    // there is no coherent geometry at all. Delaying it keeps preview brisk.
    for(const expanded of [false,true]){
      let best=null;
      for(const config of candidateDirections.slice(0,expanded?16:10)){
        const candidate=solve(config,expanded);
        if(candidate&&(!best||candidate.quality<best.quality))best=candidate;
        if(best&&best.quality<100&&!expanded)break;
      }
      if(best)return best;
    }
    return null;
  }

  /** Dragging an *existing* junction is a local geometry edit, not a request
   * to auto-route every wire from scratch. Preserve the old wire corridors,
   * including intentional crossings with independent nets. The ordinary
   * obstacle router is ONLY a fallback when no safe anchored edit exists.
   *
   * We compare how much of the original copper is actually changed (rather
   * than the congestion around it). This avoids repeated parallel legs,
   * gratuitous elbows, and A* zigzags after an otherwise harmless drag.
   */
  function movableJunctionPaths(id,at,baseLayouts){
    const edges=junctionEdges(id);
    if(!edges.length)return null;
    const {ids}=electricalNets();
    const edgeIndices=new Set(edges.map(e=>e.index));
    const stationary=graph.wires.flatMap((w,i)=>edgeIndices.has(i)?[]:
      occupiedSegments(baseLayouts[i]?.points||[],ids[i]));
    const plans=new Map(),alreadyPlanned=[];
    for(const {w,index} of edges){
      const original=baseLayouts[index]?.points;
      if(!pathIsOrthogonal(original))return null;
      const atStart=w.from.comp===id;
      const outward=atStart?original:[...original].reverse();
      const far=w.from.comp===id?w.to:w.from;
      const fixedComponent=nodeById().get(far.comp);
      const fixedPin=fixedComponent&&pinLookup(far);
      const fixed=fixedComponent&&fixedPin?getPinPoint(fixedComponent,fixedPin):outward.at(-1);
      if(!fixed||Math.abs(at.x-fixed.x)+Math.abs(at.y-fixed.y)<16)return null;
      const obstacles=junctionLegObstacles(id,far.comp);
      const occupied=[...stationary,...alreadyPlanned];
      const originalLength=pathDistance(original);
      const oldCopper=occupiedSegments(original,'original-path');
      const originalOverlap=collinearOverlap(original,stationary);
      const originalSiblingOverlap=collinearOverlap(original,alreadyPlanned);
      const candidates=[];
      const seen=new Set();
      const baselineAppearance=routeInteractionMetrics(original,stationary,ids[index]);
      const add=(outwards,kind,anchorDistance=0)=>{
        const route=compactPath(atStart?outwards:[...outwards].reverse());
        if(!pathIsOrthogonal(route)||!sameXY(route[0],atStart?at:fixed)||
           !sameXY(route.at(-1),atStart?fixed:at)||
           !route.every(withinWorkspace))return;
        const sig=JSON.stringify(route);
        if(seen.has(sig))return;
        seen.add(sig);
        // A perpendicular intersection is allowed and remains electrically
        // unconnected. Only component collisions and NEW different-net
        // coincident segments are disallowed.
        const farStart=atStart?{side:'any'}:fixed;
        const farEnd=atStart?fixed:{side:'any'};
        if(pathHitsObstacles(route,obstacles,3)||
           !respectsTerminalSides(route,farStart.side,farEnd.side)||
           unrelatedOverlap(route,occupied,ids[index])>0.01)return;
        const length=pathDistance(route);
        const shared=Math.min(originalLength,length,
          collinearOverlap(route,oldCopper));
        const change=originalLength+length-2*shared;
        const newOverlap=Math.max(0,collinearOverlap(route,stationary)-originalOverlap);
        const siblingRetrace=Math.max(0,
          collinearOverlap(route,alreadyPlanned)-originalSiblingOverlap);
        const addedTurns=Math.max(0,compactPath(route).length-compactPath(original).length);
        let tiny=0;
        for(let j=2;j<route.length;j++){
          const segment=Math.abs(route[j-1].x-route[j-2].x)+
            Math.abs(route[j-1].y-route[j-2].y);
          if(segment<15)tiny++;
        }
        // Minimize changed copper first, but strongly discourage a new leg
        // retracing a sibling branch of this very junction. That backtrack
        // is exactly the double copper / awkward kink users see when they
        // slide a fork along its existing trunk. Pre-existing overlap is
        // not charged, and ordinary perpendicular crossings cost nothing.
        const afterAppearance=routeInteractionMetrics(route,stationary,ids[index]);
        const visualDelta=Math.max(-160,Math.min(160,
          (afterAppearance.score-baselineAppearance.score)*0.35));
        const score=change*2.5+Math.max(0,length-originalLength)*0.48+
          addedTurns*85+tiny*13+newOverlap*0.35+visualDelta+
          siblingRetrace*20+(siblingRetrace>8?650:0)+anchorDistance*0.06;
        candidates.push({route,score,kind});
      };
      for(const option of junctionReanchorCandidates(outward,at)){
        const distance=pathDistance(outward.slice(0,option.preservedFrom+1));
        add(option.points,option.kind,distance);
      }
      candidates.sort((a,b)=>a.score-b.score);
      // Keep even a nearby parallel lane or an existing crossing if its
      // locally updated path is legal. Do NOT invoke global A* on crowding,
      // extra turns, or overlap with our OWN net.
      if(!candidates.length){
        // When a moved node really crosses a device, first route ONLY the
        // modified lead-in and keep the old far-end bends and crossings.
        // This is substantially more predictable than redrawing the full leg.
        let distance=0;
        for(let k=1;k<outward.length&&k<=6;k++){
          distance+=Math.abs(outward[k].x-outward[k-1].x)+
            Math.abs(outward[k].y-outward[k-1].y);
          if(distance>680&&k>2)break;
          const anchor=outward[k];
          if(sameXY(anchor,at)){
            add([at,...outward.slice(k+1)],'fixed-tail',distance);
            continue;
          }
          for(const clearance of [4,0]){
            const bridge=routeOrthogonal({...at,side:'any'},
              {...anchor,side:'any'},obstacles,{occupied,net:ids[index],
                clearance,forbidForeignOverlap:true,forceSearch:true});
            if(!bridge.avoided)continue;
            add([...bridge.points,...outward.slice(k+1)],'local-obstacle-detour',distance);
            if(candidates.length)break;
          }
          // A legal local detour is preferred to routes which change further
          // original corners. There is no reason to search the whole board.
          if(candidates.length)break;
        }
      }
      if(!candidates.length&&fixedComponent&&fixedPin){
        // Final fallback: full search is justified only when no local edit
        // fits the component and electrical clearance constraints.
        for(const clearance of [8,4,0]){
          const searched=routeOrthogonal({...at,side:'any'},
            {...fixed,side:fixed.side||'any'},obstacles,{occupied,
              net:ids[index],clearance,stubLength:Math.max(22,clearance+8),
              forbidForeignOverlap:true,preferSparse:true,forceSearch:true});
          if(searched.avoided){add(searched.points,'full-obstacle-detour');
            if(candidates.length)break;}
        }
      }
      candidates.sort((a,b)=>a.score-b.score);
      if(!candidates.length)return null;
      plans.set(wireKey(w),candidates[0].route);
      alreadyPlanned.push(...occupiedSegments(candidates[0].route,ids[index]));
    }
    return plans;
  }
  function junctionMoveCandidates(id,desired,baseLayouts,allowSnap=true){
    const all=[{point:desired,kind:'direct',index:-1}],seen=new Set();
    const add=(p,kind,index=-1,distanceLimit=29)=>{
      if(!p||Math.hypot(p.x-desired.x,p.y-desired.y)>distanceLimit)return;
      const point=normalizedPoint(p),key=`${point.x}:${point.y}:${kind}:${index}`;
      // Even if projection equals the mouse point, retain the *trunk*
      // interpretation: a direct position alone would show a dot without
      // rewriting the underlying edge into a genuine netlist branch.
      if(seen.has(key))return;
      seen.add(key);all.push({point,kind,index});
    };
    if(!allowSnap)return all;
    // Sliding on any incident segment is more predictable than shifting all
    // the bends of a carefully constructed circuit.  Larger tolerance makes
    // this work even when the user misses the thin 2px line.
    for(const {w,index} of junctionEdges(id)){
      const original=baseLayouts[index]?.points;
      if(!pathIsOrthogonal(original))continue;
      const outward=w.from.comp===id?original:[...original].reverse();
      const projection=projectToPath(desired,outward);
      if(projection&&projection.distance<=22&&
         pathDistance(outward.slice(0,projection.index+1).concat([projection.point]))<340&&
         !sameXY(projection.point,outward.at(-1))&&
         Math.hypot(projection.point.x-outward[0].x,
           projection.point.y-outward[0].y)>=18){
        add(projection.point,'slide',index,22);
      }
    }
    const {ids,endpointNet}=electricalNets();
    const net=endpointNet({comp:id,pin:'out'});
    for(const {w,index} of graph.wires.map((w,index)=>({w,index}))){
      if(ids[index]!==net)continue;
      const route=baseLayouts[index]?.points;
      if(!pathIsOrthogonal(route))continue;
      // Existing right-angle corners make natural, non-decorative forks.
      for(const p of route.slice(1,-1))
        add(p,'elbow',index,26);
      if(w.from.comp===id||w.to.comp===id)continue;
      const proj=projectToPath(desired,route);
      if(proj && splitPathAt(route,proj.point,18))
        add(proj.point,'trunk',index,15);
    }
    return all;
  }
  function junctionMovePlan(id,desired,baseLayouts,{snap=true,preferredPair=null}={}){
    const node=nodeById().get(id);
    if(!node||node.type!=='junction')return null;
    const {ids,endpointNet}=electricalNets();
    const ownNet=endpointNet({comp:id,pin:'out'});
    const candidates=junctionMoveCandidates(id,desired,baseLayouts,snap);
    let best=null;
    for(const candidate of candidates){
      const {point,kind,index}=candidate;
      const isExternalTap=index>=0&&
        graph.wires[index].from.comp!==id&&graph.wires[index].to.comp!==id&&
        (kind==='trunk'||kind==='elbow');
      if(isExternalTap){
        const target=graph.wires[index],neighbours=junctionEdges(id)
          .map(({w})=>w.from.comp===id?w.to:w.from);
        const first=neighbours.some(e=>sameEndpoint(e,target.from));
        const last=neighbours.some(e=>sameEndpoint(e,target.to));
        // Reuse an already-connected trunk; introducing a parallel A->J edge
        // would merely replace one doubled conductor with another.
        if(first===last||!splitPathAt(baseLayouts[index].points,point,18))continue;
        const other=first?target.to:target.from;
        if(graph.wires.some((w,i)=>i!==index&&
          ((w.from.comp===id&&sameEndpoint(w.to,other))||
           (w.to.comp===id&&sameEndpoint(w.from,other)))))continue;
      }
      if(!withinWorkspace(point))continue;
      if(graph.components.some(c=>c.type==='junction'&&c.id!==id&&
        Math.hypot(junctionCentre(c).x-point.x,junctionCentre(c).y-point.y)<19))continue;
      // A solid electrical dot on a *different net* would visually claim a
      // short circuit. Reject rather than silently attaching two signals.
      if(baseLayouts.some((layout,i)=>ids[i]!==ownNet &&
        projectToPath(point,layout?.points||[])?.distance<6))continue;
      if(graph.components.some(c=>c.type!=='junction'&&
        point.x>c.x-8&&point.x<c.x+dims(c).w+8&&
        point.y>c.y-8&&point.y<c.y+dims(c).h+8))continue;
      const structured=coherentJunctionPaths(id,point,baseLayouts,preferredPair);
      let plans=structured?.paths||movableJunctionPaths(id,point,baseLayouts);
      let rebuilt=null;
      // The fallback may itself find three distinct exit directions yet
      // accidentally introduce a second meeting of its legs. Do not reject
      // the cursor location before trying to reconstruct the *actual* fork.
      const cleanFallback=routes=>{
        if(!routes||!junctionHasVisibleFork(id,point,routes,junctionEdges(id)))return false;
        const edges=junctionEdges(id),old=junctionCentre(node),before=[],after=[];
        for(const {w,index} of edges){
          const original=baseLayouts[index]?.points,current=routes.get(wireKey(w));
          before.push(w.from.comp===id?original:[...original].reverse());
          after.push(w.from.comp===id?current:[...current].reverse());
        }
        const oldMeet=junctionLegIntersections(before,old),nextMeet=junctionLegIntersections(after,point);
        return nextMeet.contacts<=oldMeet.contacts&&
          nextMeet.coincidence<=Math.max(8,oldMeet.coincidence+2);
      };
      if(!structured&&!cleanFallback(plans)){
        rebuilt=reconstructJunctionFork(id,point,baseLayouts,preferredPair);
        plans=rebuilt?.paths;
      }
      if(!plans||!junctionHasVisibleFork(id,point,plans,junctionEdges(id)))continue;
      let total=0;
      for(const path of plans.values())total+=pathDistance(path)+pathTurnCost(path);
      // A junction placed exactly at an existing corner or same-net trunk
      // is preferred, but only when the extra geometry is comparable.
      const bonus=kind==='slide'?28:kind==='elbow'?22:kind==='trunk'?15:0;
      const deviation=Math.hypot(point.x-desired.x,point.y-desired.y)*12;
      const baselineTotal=junctionEdges(id).reduce((n,e)=>
        n+pathDistance(baseLayouts[e.index]?.points||[])+
        pathTurnCost(baseLayouts[e.index]?.points||[]),0);
      // Compare the CHANGES, not the absolute length of every leg.  Moving
      // the cursor should not teleport a joint across the circuit simply
      // because a remote layout would have shorter wires.
      // Trunk-based plans have much higher structural fidelity than three
      // independent re-anchors. Do not trade that away for a few pixels saved.
      const score=(total-baselineTotal)*0.32-bonus+deviation+
        (structured?-90:rebuilt?85+rebuilt.quality*0.10:60);
      if(!best||score<best.score-0.01)
        best={point,paths:plans,score,kind,snapWireIndex:(kind==='trunk'||(kind==='elbow'&&index>=0&&
        graph.wires[index].from.comp!==id&&graph.wires[index].to.comp!==id))?index:-1};
    }
    return best;
  }
  /** Snapping to a dense layout should not feel like a failed drag.
   * Only when the exact requested location is invalid, look for a safe point
   * in the nearest 12-unit ring (up to 36 on release). Never teleport a node
   * across a gate or across the canvas in the name of beautification.
   */
  function closestSafeJunctionMove(id,desired,baseLayouts,{
    snap=false,extended=false,preferredPair=null
  }={}){
    const collision=nearestMergeNode(id,desired);
    if(collision){
      // No fallback to a nearby empty position: it must either be a genuine
      // same-net merge or an explicitly invalid attempt.
      return junctionMergePlan(id,collision.id,baseLayouts);
    }
    const direct=junctionMovePlan(id,desired,baseLayouts,{snap,preferredPair});
    if(direct)return direct;
    // The user explicitly dropped ON a different signal's conductor.
    // A nearby arbitrary position would look like a merged copper joint,
    // so do not silently displace that request to the other side of a net.
    const {ids,endpointNet}=electricalNets();
    const ownNet=endpointNet({comp:id,pin:'out'});
    if(baseLayouts.some((layout,i)=>ids[i]!==ownNet&&
      (projectToPath(desired,layout?.points||[])?.distance??Infinity)<=7))return null;
    const rings=extended?[12,24,36]:[12];
    const directions=[[1,0],[-1,0],[0,1],[0,-1],
      [1,1],[1,-1],[-1,1],[-1,-1]];
    for(const radius of rings){
      let best=null;
      for(const [dx,dy] of directions){
        const point={x:desired.x+dx*radius,y:desired.y+dy*radius};
        if(!withinWorkspace(point))continue;
        const plan=junctionMovePlan(id,point,baseLayouts,{snap:false,preferredPair});
        if(!plan)continue;
        const distance=Math.hypot(point.x-desired.x,point.y-desired.y);
        const rank=distance+plan.score*0.005;
        if(!best||rank<best.rank)best={...plan,rank};
      }
      if(best){delete best.rank;return best;}
    }
    return null;
  }
  /** If two outgoing legs have the same geometric prefix, the dot belongs at
   * the point where they finally diverge, not at the beginning of a doubled
   * run. This only considers wires already incident to this junction.
   */
  function sharedOutgoingFork(left,right){
    if(!pathIsOrthogonal(left)||!pathIsOrthogonal(right)||
       !sameXY(left[0],right[0]))return null;
    let i=0,j=0,at={...left[0]},length=0;
    for(let step=0;step<left.length+right.length+4;step++){
      if(i>=left.length-1||j>=right.length-1)break;
      const a=left[i+1],b=right[j+1];
      const da={x:Math.sign(a.x-at.x),y:Math.sign(a.y-at.y)};
      const db={x:Math.sign(b.x-at.x),y:Math.sign(b.y-at.y)};
      if(da.x!==db.x||da.y!==db.y)break;
      const d=Math.min(Math.abs(a.x-at.x)+Math.abs(a.y-at.y),
                       Math.abs(b.x-at.x)+Math.abs(b.y-at.y));
      if(d<0.01)break;
      at={x:at.x+da.x*d,y:at.y+da.y*d};length+=d;
      if(sameXY(at,a))i++;
      if(sameXY(at,b))j++;
    }
    if(length<24||pathDistance(left)-length<26||pathDistance(right)-length<26)
      return null;
    return {point:at,length};
  }
  function absorbJunctionOverlaps(id,baseLayouts,dropPlan,preferredPair=null){
    if(!dropPlan||dropPlan.mergeTargetId)return dropPlan;
    const edges=junctionEdges(id),at=dropPlan.point;
    const candidates=[];
    const original=junctionCentre(nodeById().get(id));
    // Early consolidation is a distinct *small-gesture* operation: it should
    // recognize a real, pre-existing shared corridor, NEVER a temporary
    // overlap produced by reanchoring during an ordinary drag. Otherwise
    // moving a fork along its trunk snaps it back to its old location.
    if(Math.hypot(at.x-original.x,at.y-original.y)>24)return dropPlan;
    for(const layout of [baseLayouts]){
      for(let a=0;a<edges.length;a++)for(let b=a+1;b<edges.length;b++){
        const out=edge=>{
          const path=layout[edge.index]?.points;
          if(!pathIsOrthogonal(path))return null;
          return edge.w.from.comp===id?path:[...path].reverse();
        };
        const first=out(edges[a]),second=out(edges[b]);
        if(!first||!second)continue;
        const fork=sharedOutgoingFork(first,second);
        if(fork&&fork.length<=360)candidates.push({...fork,kind:'shared'});
        for(const near of nearParallelForkCandidates(first,second,{
          maxGap:23,minRun:48,maxLead:76,maxShift:400}))
          candidates.push({...near,length:near.run,kind:'near-parallel'});
      }
    }
    if(!candidates.length)return dropPlan;
    const before=[...dropPlan.paths.values()].reduce((n,p)=>n+pathDistance(p),0);
    const beforeTurns=[...dropPlan.paths.values()].reduce((n,p)=>n+Math.max(0,p.length-2),0);
    // A long near-parallel run should only collapse if doing so actually
    // SHORTENS the local tree.  Never move a user's dot a long way just to
    // remove an inconsequential 12-unit gap.
    let best=dropPlan,bestGain=0;
    for(const candidate of candidates.sort((a,b)=>b.length-a.length).slice(0,10)){
      // A visual tidying heuristic must not pull the dot away from the cursor.
      // The user can drag to the real branch separately when it is far away.
      if(Math.hypot(candidate.point.x-at.x,candidate.point.y-at.y)>18)continue;
      const refined=junctionMovePlan(id,candidate.point,baseLayouts,{snap:false,preferredPair});
      if(!refined)continue;
      const after=[...refined.paths.values()].reduce((n,p)=>n+pathDistance(p),0);
      const turns=[...refined.paths.values()].reduce((n,p)=>n+Math.max(0,p.length-2),0);
      const saving=before-after;
      if(candidate.kind==='near-parallel'&&
         (saving<Math.max(34,candidate.length*0.17)||turns>beforeTurns+1))continue;
      if(candidate.kind==='shared'&&saving< -12)continue;
      const gain=saving-(turns-beforeTurns)*10-
        Math.hypot(candidate.point.x-at.x,candidate.point.y-at.y)*0.04;
      if(gain>bestGain+4){bestGain=gain;best={...refined,kind:'absorbed-'+candidate.kind};}
    }
    return best;
  }
  /** Merge two already-connected junction components as one atomic netlist
   * rewrite.  Keeping a merely decorative pair of dots would break later
   * edits, undo and saved simulations.
   */
  function applyJunctionMerge(id,plan){
    const targetId=plan.mergeTargetId,source=nodeById().get(id),target=nodeById().get(targetId);
    if(source?.type!=='junction'||target?.type!=='junction')return false;
    const {endpointNet}=electricalNets();
    if(endpointNet({comp:id,pin:'out'})!==endpointNet({comp:targetId,pin:'out'}))return false;
    const oldPaths=ensureEditorLayout(),manual=graph.editorLayout.manualPaths;
    const nextPaths={},nextManual={},rewritten=[],seen=new Set();
    const normalize=e=>e.comp===id||e.comp===targetId?
      {comp:targetId,pin:'out'}:{...e};
    // Keep the target's original branches when both dots already share a
    // destination, then rehome the moving dot's remaining branches.
    const ordered=[...graph.wires.filter(w=>w.from.comp!==id&&w.to.comp!==id),
      ...graph.wires.filter(w=>w.from.comp===id||w.to.comp===id)];
    for(const wire of ordered){
      const from=normalize(wire.from),to=normalize(wire.to);
      if(sameEndpoint(from,to))continue;
      const newWire={from,to},key=wireKey(newWire);
      if(seen.has(key))continue;
      seen.add(key);rewritten.push(newWire);
      const oldKey=wireKey(wire),rewired=wire.from.comp===id||wire.to.comp===id;
      const route=rewired?plan.paths.get(oldKey):oldPaths[oldKey];
      if(rewired&&!pathIsOrthogonal(route))return false;
      if(pathIsOrthogonal(route))nextPaths[key]=compactPath(route);
      if(manual[oldKey]||plan.paths.has(oldKey))nextManual[key]=true;
    }
    graph.wires=rewritten;
    graph.components=graph.components.filter(c=>c.id!==id);
    graph.editorLayout.paths=nextPaths;
    graph.editorLayout.manualPaths=nextManual;
    // Never run the global dangling-junction cleanup here: it would silently
    // delete unrelated two-way markers elsewhere in the player's circuit.
    routeCache.clear();
    return true;
  }
  /** All connected edges are saved or reverted together; no half-moved net. */
  function applyJunctionMove(id,plan){
    const c=nodeById().get(id);
    if(!c||!plan)return false;
    c.x=plan.point.x-14;c.y=plan.point.y-14;
    const paths=ensureEditorLayout();
    for(const [key,points] of plan.paths){
      paths[key]=compactPath(points);
      graph.editorLayout.manualPaths[key]=true;
    }
    // Moving onto an existing conductor of the SAME net reuses the current
    // A->junction trunk. Replace A->X with junction->X, never create a second
    // A->junction edge and never materialise an unnecessary electrical cycle.
    if(plan.snapWireIndex>=0){
      const old=graph.wires[plan.snapWireIndex];
      if(old&&old.from.comp!==id&&old.to.comp!==id){
        const oldKey=wireKey(old),route=paths[oldKey];
        const halves=splitPathAt(route,plan.point,18);
        if(!halves)return false;
        const neighbours=junctionEdges(id).map(({w})=>
          w.from.comp===id?w.to:w.from);
        const first=neighbours.some(e=>sameEndpoint(e,old.from));
        const last=neighbours.some(e=>sameEndpoint(e,old.to));
        if(first===last)return false;
        const rewritten=first?
          {from:{comp:id,pin:'out'},to:{...old.to}}:
          {from:{...old.from},to:{comp:id,pin:'out'}};
        const newPath=first?halves.after:halves.before;
        graph.wires.splice(plan.snapWireIndex,1,rewritten);
        delete paths[oldKey];delete graph.editorLayout.manualPaths[oldKey];
        paths[wireKey(rewritten)]=newPath;
        graph.editorLayout.manualPaths[wireKey(rewritten)]=true;
      }
    }
    routeCache.clear();return true;
  }
  const nearbyParallelOnSameOrigin=(a,b,maxGap=16,minRun=54)=>{
    if(!pathIsOrthogonal(a)||!pathIsOrthogonal(b)||!sameXY(a[0],b[0]))
      return false;
    for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++){
      const u=a[i-1],v=a[i],p=b[j-1],q=b[j];
      const horizontal=Math.abs(u.y-v.y)<0.01;
      if(horizontal!==(Math.abs(p.y-q.y)<0.01))continue;
      const gap=horizontal?Math.abs(u.y-p.y):Math.abs(u.x-p.x);
      if(gap>maxGap||gap<0.01)continue;
      const lo=horizontal?Math.max(Math.min(u.x,v.x),Math.min(p.x,q.x)):
        Math.max(Math.min(u.y,v.y),Math.min(p.y,q.y));
      const hi=horizontal?Math.min(Math.max(u.x,v.x),Math.max(p.x,q.x)):
        Math.min(Math.max(u.y,v.y),Math.max(p.y,q.y));
      if(hi-lo>=minRun)return true;
    }
    return false;
  };
  /** Dragging a fork onto a cleaner elbow may expose another wire that still
   * leaves the SAME original terminal along the old trunk. Transfer ONLY that
   * genuine sibling branch to the moved fork. We keep every destination and
   * the pre-existing electrical net identical; distant circuits are untouched.
   */
  function transferSiblingFanoutsToJunction(id,maxChanges=4){
    const node=nodeById().get(id);
    if(!node||node.type!=='junction')return 0;
    const centre=junctionCentre(node),paths=ensureEditorLayout();
    const edges=junctionEdges(id);
    if(edges.length<2)return 0;
    const {ids,endpointNet}=electricalNets(),net=endpointNet({comp:id,pin:'out'});
    const anchors=[];
    for(const {w,index} of edges){
      const other=w.from.comp===id?w.to:w.from;
      if(!pinLookup(other))continue;
      const path=paths[wireKey(w)]||ensureRoutes()[index]?.points;
      if(!pathIsOrthogonal(path))continue;
      const oriented=w.from.comp===id?[...path].reverse():path;
      if(pathDistance(oriented)<56)continue;
      anchors.push({endpoint:other,path:oriented});
    }
    let replaced=0;
    for(const {endpoint:common,path:trunk} of anchors){
      if(replaced>=maxChanges)break;
      for(const w of [...graph.wires]){
        if(replaced>=maxChanges)break;
        if(w.from.comp===id||w.to.comp===id)continue;
        if(!sameEndpoint(w.from,common)&&!sameEndpoint(w.to,common))continue;
        const other=sameEndpoint(w.from,common)?w.to:w.from;
        if(other.comp===id||!pinLookup(other)||
           pinLookup(other).width!==pinInfo('junction','out')?.width)continue;
        const oldKey=wireKey(w),route=paths[oldKey];
        if(!pathIsOrthogonal(route)||route.length>7)continue;
        const oriented=sameEndpoint(w.from,common)?route:[...route].reverse();
        const prefix=sharedOutgoingFork(trunk,oriented);
        const directOverlap=prefix&&prefix.length>=24;
        const nearOther=projectToPath(centre,oriented);
        const closeAfterDrag=nearOther&&nearOther.distance<=25&&
          nearbyParallelOnSameOrigin(trunk,oriented);
        // Near lanes may merge only after the USER moves the junction close,
        // AND both already share this exact physical source pin and net.
        if(!directOverlap&&!closeAfterDrag)continue;
        const oldIndex=graph.wires.indexOf(w);
        if(oldIndex<0||ids[oldIndex]!==net)continue;
        const candidate={from:{comp:id,pin:'out'},to:{...other}};
        const candidateKey=wireKey(candidate);
        if(graph.wires.some(x=>wireKey(x)===candidateKey))continue;
        const otherComp=nodeById().get(other.comp),otherPin=pinLookup(other);
        const destination=otherComp&&otherPin&&getPinPoint(otherComp,otherPin);
        if(!destination)continue;
        const obstacles=physicalObstacles();
        const occupied=graph.wires.flatMap((edge,i)=>
          edge===w?[]:occupiedSegments(paths[wireKey(edge)]||[],ids[i]));
        // Rehoming a sibling is an optional visual clean-up, not a fresh
        // routing request. If a simple re-anchor cannot keep its old bends,
        // leave the original A->C conductor alone rather than producing a
        // surprising global-search detour during a junction drag.
        const oldOverlap=collinearOverlap(route,occupied);
        const originalCopper=occupiedSegments(oriented,'original-sibling');
        let proposed=null,bestScore=Infinity;
        for(const candidate of junctionReanchorCandidates(oriented,centre,
          {maxAnchors:6,maxSpan:520})){
          const path=candidate.points;
          if(!pathIsOrthogonal(path)||!sameXY(path[0],centre)||
             !sameXY(path.at(-1),destination)||
             !path.every(withinWorkspace)||
             pathHitsObstacles(path,obstacles,4)||
             unrelatedOverlap(path,occupied,net)>0.01||
             pathDistance(path)>pathDistance(route)*1.19+35||
             path.length>route.length+1)continue;
          const overlap=collinearOverlap(path,occupied);
          if(overlap>oldOverlap+12)continue;
          const shared=collinearOverlap(path,originalCopper);
          const edit=pathDistance(path)+pathDistance(route)-2*shared;
          const score=edit+Math.max(0,overlap-oldOverlap)*12+
            Math.max(0,path.length-route.length)*70;
          if(score<bestScore){bestScore=score;proposed=path;}
        }
        if(!proposed)continue;
        // Replacing A->C with J->C cannot disconnect A: A->J is still present.
        // Both are already in the SAME net, no automatic net union is made.
        graph.wires.splice(oldIndex,1,candidate);
        delete paths[oldKey];delete graph.editorLayout.manualPaths[oldKey];
        paths[candidateKey]=proposed;graph.editorLayout.manualPaths[candidateKey]=true;
        replaced++;
      }
    }
    if(replaced)routeCache.clear();
    return replaced;
  }
  /** Use the very same validated graph for preview AND commit.
   *
   * Pointer events only update the desired point. We coalesce rapid moves into
   * one planning task per snapped grid point, cache its completed result, and
   * render the resulting paths rather than an unrelated reanchored ghost.
   * A preview is a complete, private graph transaction: even the sibling-wire
   * transfers and junction merges visible on release are already included.
   */
  const junctionPreviewKey=p=>`${p.x.toFixed(2)}:${p.y.toFixed(2)}`;
  const sameRoute=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&
    a.every((p,i)=>sameXY(p,b[i]));
  function clearJunctionDragVisual(){
    if(junctionDragRaf){cancelAnimationFrame(junctionDragRaf);junctionDragRaf=0;}
    junctionDragLayer.replaceChildren();
    for(const layer of [wiresLayer,compsLayer])
      for(const element of layer.children)element.style.opacity='';
  }
  function prepareJunctionDrag(active,desired){
    const key=junctionPreviewKey(desired);
    const start=junctionOriginalCentre(active);
    // A drag is a pure proposal from the pointer-DOWN graph, not a series of
    // committed moves. Returning to the start MUST restore exact geometry,
    // including handmade bends and junction topology, without normalization.
    if(sameXY(start,desired))return {key,valid:true,desired,point:start,
      unchanged:true,graph:active.originGraph,
      layouts:active.originRoutes,didMerge:false,transferred:0,
      topologyChanged:false};
    const cached=active.previewCache.get(key);
    if(cached){active.previewCache.delete(key);active.previewCache.set(key,cached);return cached;}
    // The solver still reads the *real* unmodified netlist, including its
    // original occupied copper and all other nets.
    const wanted=closestSafeJunctionMove(active.id,desired,active.originRoutes,
      {snap:true,extended:true,preferredPair:active.originTrunkPair});
    const plan=wanted&&absorbJunctionOverlaps(active.id,active.originRoutes,
      wanted,active.originTrunkPair);
    let result={key,valid:false,desired,point:desired,
      foreignNode:Boolean(nearestMergeNode(active.id,desired)),paths:[],graph:null};
    if(plan){
      // Save both the netlist and route cache while we apply exactly the same
      // postprocessing that used to happen only after pointerup. This shadow
      // transaction is synchronous and NEVER touches undo, simulation or save.
      const currentGraph=graph,cache=new Map(routeCache);
      try{
        graph=deep(active.originGraph);
        routeCache.clear();
        // Preserve the geometry that the player saw at drag start, including
        // automatically routed wires not previously serialized in paths.
        const stored=ensureEditorLayout();
        graph.wires.forEach((wire,i)=>{
          const source=active.originRoutes[i]?.points;
          if(pathIsOrthogonal(source))stored[wireKey(wire)]=deep(source);
        });
        const didMerge=Boolean(plan.mergeTargetId);
        const applied=didMerge?applyJunctionMerge(active.id,plan):
          applyJunctionMove(active.id,plan);
        if(applied){
          const transferred=didMerge?0:transferSiblingFanoutsToJunction(active.id);
          const normalized=normalizeLocalCopper([
            ...plan.paths.keys(),
            ...graph.wires.filter(w=>w.from.comp===active.id||w.to.comp===active.id)
              .map(wireKey)
          ],{createForks:false,maxChanges:1});
          // Materialize the exact paths that the editor will draw AFTER the
          // graph changes. This includes any unavoidable reanchoring.
          const layouts=ensureRoutes();
          const valid=layouts.length===graph.wires.length&&
            layouts.every((layout,i)=>{
              const wire=graph.wires[i],ends=wireEndpoints(wire);
              return pathIsOrthogonal(layout.points)&&ends&&
                sameXY(layout.points[0],ends.a)&&
                sameXY(layout.points.at(-1),ends.b);
            });
          if(valid){
            const surviving=graph.components.find(c=>c.id===
              (didMerge?plan.mergeTargetId:active.id));
            result={key,valid:true,desired,
              point:surviving?junctionCentre(surviving):plan.point,
              graph:deep(graph),layouts:layouts.map(x=>({points:deep(x.points)})),
              didMerge,mergeTargetId:plan.mergeTargetId||null,
              transferred,topologyChanged:didMerge||plan.snapWireIndex>=0||
                transferred>0||normalized.topology};
          }
        }
      } finally {
        graph=currentGraph;
        routeCache.clear();
        for(const [k,v] of cache)routeCache.set(k,v);
      }
    }
    active.previewCache.set(key,result);
    // Bounded cache avoids retaining hundreds of shadow graphs on very long
    // drags, but preserves revisited grid cells for instant backtracking.
    if(active.previewCache.size>36)active.previewCache.delete(active.previewCache.keys().next().value);
    return result;
  }
  function drawJunctionDragVisual(){
    const active=drag;
    if(!active||active.kind!=='junction'||!active.moved||!active.desiredPoint)return;
    const preview=active.previewResult;
    const current=preview?.key===junctionPreviewKey(active.desiredPoint);
    junctionDragLayer.replaceChildren();
    for(const layer of [wiresLayer,compsLayer])
      for(const element of layer.children)element.style.opacity='';
    if(!current){
      // A new grid cell is pending the *real* router. Show the pointer as
      // pending, never invent copper that will vanish after release.
      svgEl('circle',{cx:active.desiredPoint.x,cy:active.desiredPoint.y,r:6.1,
        class:'ce-junction-drag-dot is-pending'},junctionDragLayer);
      return;
    }
    const point=preview.point;
    if(!preview.valid){
      svgEl('circle',{cx:point.x,cy:point.y,r:15,
        class:'ce-junction-invalid-target'},junctionDragLayer);
      svgEl('circle',{cx:point.x,cy:point.y,r:6.1,
        class:'ce-junction-drag-dot is-invalid'},junctionDragLayer);
      return;
    }
    // The preview is a diff between the previously visible graph and the
    // exact post-commit graph. This also covers merges and sibling rewires,
    // not just edges directly incident to the moving node.
    const before=new Map(active.originGraph.wires.map((w,i)=>
      [wireKey(w),{index:i,points:active.originRoutes[i]?.points}]));
    const after=new Map(preview.graph.wires.map((w,i)=>
      [wireKey(w),{index:i,points:preview.layouts[i]?.points}]));
    const hidden=new Set();
    for(const [key,old] of before){
      const next=after.get(key);
      if(!next||!sameRoute(old.points,next.points))hidden.add(old.index);
    }
    for(const element of wiresLayer.children)
      if(hidden.has(Number(element.dataset.wire)))element.style.opacity='.12';
    for(const element of compsLayer.children)
      if(element.dataset.component===active.id)element.style.opacity='.18';
    for(const [key,route] of after){
      const old=before.get(key);
      if(old&&sameRoute(old.points,route.points))continue;
      if(!pathIsOrthogonal(route.points))continue;
      svgEl('path',{d:pointsToPath(route.points),
        class:'ce-wire ce-wire--preview ce-junction-drag-wire',
        'data-preview-wire-key':key},junctionDragLayer);
    }
    if(preview.didMerge)svgEl('circle',{cx:point.x,cy:point.y,r:18,
      class:'ce-junction-merge-target'},junctionDragLayer);
    svgEl('circle',{cx:point.x,cy:point.y,r:6.1,
      class:'ce-junction-drag-dot'},junctionDragLayer);
  }
  function queueJunctionDragVisual(){
    if(junctionDragRaf)return;
    junctionDragRaf=requestAnimationFrame(()=>{
      junctionDragRaf=0;
      const active=drag;
      if(disposed||active?.kind!=='junction'||!active.moved||!active.desiredPoint)return;
      const key=junctionPreviewKey(active.desiredPoint);
      if(active.previewResult?.key!==key){
        // Coalesce arbitrary pointer event bursts into one exact solve for
        // the newest grid cell PER FRAME. The old fixed 32ms delay made the
        // pointer feel sticky even on a fast machine.
        active.previewResult=prepareJunctionDrag(active,active.desiredPoint);
        active.lastJunctionSolve=performance.now();
      }
      drawJunctionDragVisual();
    });
  }
  const junctionDragDesired=(pointer,active)=>{
    const original=junctionOriginalCentre(active);
    const limit=(axis,value)=>{
      const start=axis==='X'?original.x:original.y;
      const min=workspace[`min${axis}`]+COMPONENT_PADDING+14;
      const max=workspace[`max${axis}`]-COMPONENT_PADDING-14;
      const snapped=start+Math.round((value-start)/GRID_STEP)*GRID_STEP;
      return Math.max(min,Math.min(max,snapped));
    };
    return {x:limit('X',pointer.x-active.offsetX),
      y:limit('Y',pointer.y-active.offsetY)};
  };
  const beginGesture=(e,kind,extra={})=>{
    drag={kind,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,moved:false,
      startPanX:panX,startPanY:panY,...extra};
    svg.setPointerCapture(e.pointerId);
  };
  // Pure geometry validation for a wire SEGMENT drag. The persisted copper
  // is never changed until the complete route is valid and the pointer lifts.
  function repairDraggedTerminalLeads(raw,sourceSide,targetSide){
    const list=[raw];
    const vector=side=>side==='right'?{x:1,y:0}:side==='left'?{x:-1,y:0}:
      side==='top'?{x:0,y:-1}:side==='bottom'?{x:0,y:1}:null;
    const fixStart=(path,side)=>{
      const axis=vector(side);
      if(!axis||path.length<3)return [];
      const first=path[0],second=path[1];
      if(Math.abs(first.x-second.x)>0.01?axis.x*(second.x-first.x)>0:
        axis.y*(second.y-first.y)>0)return [path];
      const results=[];
      for(const k of [2,3]){
        if(k>=path.length)continue;
        const anchor=path[k];
        for(const length of [18,30,42]){
          const lead={x:first.x+axis.x*length,y:first.y+axis.y*length};
          const firstCorner={x:lead.x,y:anchor.y};
          const secondCorner={x:anchor.x,y:lead.y};
          for(const corner of [firstCorner,secondCorner]){
            const clean=compactPath([first,lead,corner,anchor,...path.slice(k+1)]);
            if(pathIsOrthogonal(clean)&&sameXY(clean[0],first)&&
               sameXY(clean.at(-1),path.at(-1)))results.push(clean);
          }
        }
      }
      return results;
    };
    const startFixed=fixStart(raw,sourceSide);
    for(const candidate of startFixed){
      const reversed=fixStart([...candidate].reverse(),targetSide);
      for(const r of reversed)list.push([...r].reverse());
    }
    // Deduplicate before expensive obstacle verification.
    const seen=new Set();
    return list.filter(p=>{const key=pointsToPath(p);if(seen.has(key))return false;
      seen.add(key);return true;});
  }
  function segmentDragProposal(active,worldPoint){
    const wire=graph.wires[active.index];
    if(!wire)return {valid:false,points:null,delta:null};
    const delta=eqAxisDelta(active.originPath,active.segment,active.startWorld,worldPoint);
    if(delta===active.previewDelta && active.previewProposal)return active.previewProposal;
    const shifted=shiftSegment(active.originPath,active.segment,delta);
    const terminals=wireEndpoints(wire);
    const occupied=(active.originalRoutes||[]).flatMap((route,i)=>
      i===active.index?[]:occupiedSegments(route,active.networkIds[i]));
    const obstacleShapes=physicalObstacles();
    // A drag is a request to relocate a particular line segment, NOT an
    // invitation to re-optimize it back into its old position. In particular,
    // a terminal-lead repair must retain a visible run on the dragged lane.
    const oldA=active.originPath[active.segment],oldB=active.originPath[active.segment+1];
    const horizontal=Math.abs(oldA.y-oldB.y)<0.01;
    const fixed=horizontal?'y':'x',vary=horizontal?'x':'y';
    const lane=oldA[fixed]+delta;
    const oldLength=Math.abs(oldB[vary]-oldA[vary]);
    const keptLane=points=>delta===0||points?.slice(1).some((next,i)=>{
      const first=points[i];
      if(Math.abs(first[fixed]-lane)>0.01||Math.abs(next[fixed]-lane)>0.01)return false;
      const amount=Math.max(0,Math.min(Math.max(first[vary],next[vary]),Math.max(oldA[vary],oldB[vary]))-
        Math.max(Math.min(first[vary],next[vary]),Math.min(oldA[vary],oldB[vary])));
      return amount>=Math.min(12,oldLength*.20);
    });
    const validPath=points=>pathIsOrthogonal(points)&&terminals&&keptLane(points)&&
      sameXY(points[0],terminals.a)&&sameXY(points.at(-1),terminals.b)&&
      respectsTerminalSides(points,terminals.a.side,terminals.b.side)&&
      points.every(withinWorkspace)&&
      !pathHitsObstacles(points,obstacleShapes,4)&&
      unrelatedOverlap(points,occupied,active.networkIds[active.index])<0.01;
    let points=shifted;
    if(!validPath(points)&&pathIsOrthogonal(shifted)&&terminals){
      // First/last segment drags often create a temporary 90-degree pin
      // approach. This is repairable geometry, NOT an electrical error.
      const options=repairDraggedTerminalLeads(shifted,terminals.a.side,terminals.b.side);
      const workable=options.filter(validPath);
      if(workable.length){
        workable.sort((a,b)=>pathDistance(a)+Math.max(0,a.length-2)*22-
          (pathDistance(b)+Math.max(0,b.length-2)*22));
        points=workable[0];
      }
    }
    const proposal={valid:Boolean(validPath(points)),points,delta};
    active.previewDelta=delta;active.previewProposal=proposal;
    return proposal;
  }
  function clearWireDragVisual(){
    if(wireDragRaf){cancelAnimationFrame(wireDragRaf);wireDragRaf=0;}
    wireDragLayer.replaceChildren();
    for(const el of wiresLayer.querySelectorAll('[data-wire]'))el.style.opacity='';
  }
  function drawWireDragVisual(active,worldPoint){
    const proposal=segmentDragProposal(active,worldPoint);
    wireDragLayer.replaceChildren();
    if(proposal.points&&pathIsOrthogonal(proposal.points)&&proposal.delta!==0){
      for(const el of wiresLayer.querySelectorAll('[data-wire]')){
        if(Number(el.dataset.wire)===active.index)el.style.opacity='.18';
      }
      svgEl('path',{d:pointsToPath(proposal.points),
        class:`ce-wire ce-wire--segment-drag ${proposal.valid?'':'is-invalid'}`},wireDragLayer);
    } else {
      for(const el of wiresLayer.querySelectorAll('[data-wire]'))el.style.opacity='';
    }
    return proposal;
  }
  function queueWireDragVisual(){
    if(typeof requestAnimationFrame!=='function'){
      if(drag?.kind==='wire'&&drag.moved&&drag.pendingWorld)
        drawWireDragVisual(drag,drag.pendingWorld);
      return;
    }
    if(wireDragRaf)return;
    wireDragRaf=requestAnimationFrame(()=>{
      wireDragRaf=0;
      if(!disposed&&drag?.kind==='wire'&&drag.moved&&drag.pendingWorld)
        drawWireDragVisual(drag,drag.pendingWorld);
    });
  }
  // Component drags keep their original routes frozen, but full-canvas SVG
  // rebuilds and local searches are limited to one task per animation frame.
  function clearComponentDragVisual(active=null){
    if(componentDragRaf){cancelAnimationFrame(componentDragRaf);componentDragRaf=0;}
    if(active?.kind==='component')for(const id of active.lastPreviewJunctions||[]){
      const c=nodeById().get(id);
      const el=[...compsLayer.children].find(x=>x.dataset.component===id);
      if(c&&el)el.setAttribute('transform',`translate(${c.x} ${c.y})`);
    }
    componentDragLayer.replaceChildren();
    for(const el of wiresLayer.querySelectorAll('[data-wire]'))el.style.opacity='';
  }
  function drawComponentDragVisual(active){
    // Translation is a transform on the existing symbol group. Full symbol,
    // grid, wire-hit, pin and label trees are NOT recreated per pointer frame.
    const moved=new Set([active.id,...(active.followers||[]).map(f=>f.id),
      ...(active.previewPlan?.junctionMoves?.keys()||[]),
      ...(active.lastPreviewJunctions||[])]);
    for(const el of compsLayer.children){
      if(!moved.has(el.dataset.component))continue;
      const c=nodeById().get(el.dataset.component);
      const pos=active.previewPlan?.junctionMoves?.get(el.dataset.component)||c;
      if(pos)el.setAttribute('transform',`translate(${pos.x} ${pos.y})`);
    }
    active.lastPreviewJunctions=new Set(active.previewPlan?.junctionMoves?.keys()||[]);
    const moving=new Set([active.id,...(active.activeFollowers||[]).map(f=>f.id)]);
    const affected=active.previewPlan?.affected||new Set();
    const changed=new Set();
    graph.wires.forEach((w,i)=>{
      if(moving.has(w.from.comp)||moving.has(w.to.comp)||affected.has(i))changed.add(i);
    });
    for(const el of wiresLayer.querySelectorAll('[data-wire]'))
      el.style.opacity=changed.has(Number(el.dataset.wire))?
        (active.previewPlan?.valid?'0':'.35'):'';
    componentDragLayer.replaceChildren();
    if(active.previewPlan?.valid){
      for(const [key,path] of active.previewPlan.paths){
        if(pathIsOrthogonal(path))svgEl('path',{d:pointsToPath(path),
          class:'ce-wire ce-wire--component-drag',
          'data-preview-wire-key':key},componentDragLayer);
      }
    }else{
      const c=nodeById().get(active.id);
      if(c){const {w,h}=dims(c);
        svgEl('circle',{cx:c.x+w/2,cy:c.y+h/2,r:12,
          class:'ce-component-drag-invalid'},componentDragLayer);
      }
    }
  }
  function updateComponentDrag(active,p){
    const c=nodeById().get(active.id);
    if(!c)return;
    // Snap DISPLACEMENT, not absolute coordinates: imported components are
    // often off the 12-unit lattice.  Releasing where the gesture began must
    // recover the exact original position, not drift onto a nearby grid cell.
    const targetX=active.origin.x+Math.round((p.x-active.dx-active.origin.x)/GRID_STEP)*GRID_STEP;
    const targetY=active.origin.y+Math.round((p.y-active.dy-active.origin.y)/GRID_STEP)*GRID_STEP;
    const {w,h}=dims(c);
    c.x=Math.max(workspace.minX+COMPONENT_PADDING,Math.min(workspace.maxX-w-COMPONENT_PADDING,targetX));
    c.y=Math.max(workspace.minY+COMPONENT_PADDING,Math.min(workspace.maxY-h-COMPONENT_PADDING,targetY));
    const offset={x:c.x-active.origin.x,y:c.y-active.origin.y};
    const safe=followersCanMove(active.followers||[],offset,c.id,active.originRoutes);
    active.activeFollowers=safe?active.followers:[];
    for(const f of active.followers||[]){
      const joint=nodeById().get(f.id);if(!joint)continue;
      joint.x=f.origin.x+(safe?offset.x:0);
      joint.y=f.origin.y+(safe?offset.y:0);
    }
    const key=`${c.x}:${c.y}:${active.activeFollowers.map(f=>f.id).join(',')}`;
    if(key!==active.previewKey){
      active.previewKey=key;
      active.previewPlan=planLocalComponentRoutes(active);
    }
    drawComponentDragVisual(active);
  }
  function queueComponentDragFrame(){
    if(typeof requestAnimationFrame!=='function'){
      if(drag?.kind==='component'&&drag.moved&&drag.pendingWorld)
        updateComponentDrag(drag,drag.pendingWorld);
      return;
    }
    if(componentDragRaf)return;
    componentDragRaf=requestAnimationFrame(()=>{
      componentDragRaf=0;
      if(!disposed&&drag?.kind==='component'&&drag.moved&&drag.pendingWorld)
        updateComponentDrag(drag,drag.pendingWorld);
    });
  }
  svg.addEventListener("pointerdown",e=>{
    if(submitting || e.button!==0)return;
    closeContextMenu();
    pointerWorld=toWorld(e);
    const line=e.target.closest?.("[data-wire]");
    const component=e.target.closest?.("[data-component]");
    if(tapWireKey){
      const index=graph.wires.findIndex(w=>wireKey(w)===tapWireKey);
      const hit=index>=0?wireSnapAt(pointerWorld,index):null;
      if(hit)branchFromWire(index,hit.point);
      else status("请靠近选中的导线指定接点位置，按 Esc 可取消。","info");
      return;
    }
    let snapped=wireStart?wiringSnapAt(pointerWorld,e.target,e.altKey):
      {pin:e.altKey?null:pinSnapAt(pointerWorld,PIN_START_SNAP_PX,e.target),wire:null};
    // The visible *validated* tap takes precedence over invisible, 17px-wide
    // wire hit paths when the user clicks its green marker. Two conductors can
    // overlap in hit area without sharing a net. Never silently switch from
    // the wire shown in the preview to a different electrical conductor.
    const visibleTap=wireStart&&!e.altKey&&displayedWireCandidate&&
      displayedWireCandidate.changeSerial===changeSerial&&
      displayedWireCandidate.from===endpointId(wireStart)&&
      displayedWireCandidate.draftKey===JSON.stringify(draftPoints)&&
      graph.wires[displayedWireCandidate.index]&&
      wireKey(graph.wires[displayedWireCandidate.index])===displayedWireCandidate.wireKey&&
      Math.hypot(pointerWorld.x-displayedWireCandidate.target.x,
        pointerWorld.y-displayedWireCandidate.target.y)<=12*worldUnitsPerScreenPixel()
      ?displayedWireCandidate:null;
    if(visibleTap && !snapped.pin?.explicit){
      snapped={pin:null,wire:{index:visibleTap.index,point:{...visibleTap.target},
        distance:Math.hypot(pointerWorld.x-visibleTap.target.x,
          pointerWorld.y-visibleTap.target.y)}};
    }
    // Do not let a nearby pin belonging to another component steal a drag.
    const pin=snapped.pin&&(!component || wireStart ||
      snapped.pin.endpoint.comp===component.dataset.component)?snapped.pin:null;
    if(pin){
      const tapped=nodeById().get(pin.endpoint.comp);
      // A quick click still starts a wire. A press followed by movement
      // relocates the real junction and all incident copper instead.
      if(!wireStart&&!selectedPalette&&tapped?.type==='junction'){
        const p=toWorld(e),centre=junctionCentre(tapped);
        const baseRoutes=ensureRoutes().map(layout=>({points:layout.points.map(q=>({...q}))}));
        intent('SELECT',{kind:'component',id:tapped.id});
        const netMap=electricalNets().endpointNet;
        beginGesture(e,'junction',{id:tapped.id,
          origin:{x:tapped.x,y:tapped.y},originGraph:deep(graph),
          originLayout:deep(graph.editorLayout),originRoutes:baseRoutes,
          originTrunkPair:snapshotJunctionTrunk(tapped.id,baseRoutes),
          offsetX:p.x-centre.x,offsetY:p.y-centre.y,
          net:netMap({comp:tapped.id,pin:'out'}),
          netOf:otherId=>netMap({comp:otherId,pin:'out'}),
          previewMergeTargetId:null,previewForeignNode:false,
          previewCache:new Map(),previewResult:null,lastJunctionSolve:-Infinity});
        render();return;
      }
      handlePin(pin.endpoint);return;
    }
    // While drawing, a click on blank canvas COMMITs a bend instead of
    // cancelling the unfinished line. The topology is unchanged until finish.
    if(wireStart){
      if(snapped.wire){
        const index=snapped.wire.index;
        if(graph.wires[index]){
          // The last green target might still be on-screen while a costly hover
          // computation for the new pointer position is waiting for its frame.
          // Reuse the EXACT rendered route only if it refers to this conductor
          // AND its projected tap; never silently connect a different net.
          const previous=displayedWireCandidate;
          const unit=worldUnitsPerScreenPixel();
          const sameVisible=previous&&previous.index===index&&
            previous.wireKey===wireKey(graph.wires[index])&&
            previous.changeSerial===changeSerial&&
            previous.from===endpointId(wireStart)&&
            previous.draftKey===JSON.stringify(draftPoints)&&
            Math.hypot(previous.target.x-snapped.wire.point.x,
              previous.target.y-snapped.wire.point.y)<=12*unit&&
            Math.hypot(previous.target.x-pointerWorld.x,
              previous.target.y-pointerWorld.y)<=12*unit;
          const chosen=sameVisible?previous.target:snapped.wire.point;
          const proposal=sameVisible?
            {route:previous.route,verdict:{ok:true}}:
            draftProposalFor(chosen,'any',null,graph.wires[index],true);
          if(proposal.verdict?.ok){
            branchFromWire(index,chosen,wireStart,proposal.route);
          }else{
            // A previous green preview for another wire is not a promise that
            // the currently clicked net is safe. Force the actual target to be
            // painted immediately, including its red conflict indication.
            hoverWire={index,point:{...chosen}};hoverEndpoint=null;
            captureWireFailure('click-proposal',index,chosen,proposal.route,proposal.verdict);
            showRejectedWireCandidate(proposal.route,proposal.verdict,chosen);
            status(proposal.verdict?.message||'该接点需要调整引线后才能连接。','error');
          }
        }
      }else if(line){
        status("附近线路较密集，请靠近目标导线的直线段再连接。","info");
      }else if(component){
        status("请点击元件的接线端子；若要绕开元件，请在空白位置固定转折点。","info");
      }else commitCorner({
        x:Math.max(workspace.minX+COMPONENT_PADDING,Math.min(workspace.maxX-COMPONENT_PADDING,pointerWorld.x)),
        y:Math.max(workspace.minY+COMPONENT_PADDING,Math.min(workspace.maxY-COMPONENT_PADDING,pointerWorld.y))
      });
      return;
    }
    if(component){
      const id=component.dataset.component,c=nodeById().get(id);
      if(!c)return;
      intent("SELECT",{kind:"component",id});
      const p=toWorld(e);
      const baseRoutes=ensureRoutes().map(layout=>({points:layout.points.map(q=>({...q}))}));
      beginGesture(e,"component",{id,dx:p.x-c.x,dy:p.y-c.y,
        origin:{x:c.x,y:c.y,rotation:c.rotation||0},originLayout:deep(graph.editorLayout),
        originRoutes:baseRoutes,
        followers:componentFollowerCandidates(id,baseRoutes),activeFollowers:[]});
      render();return;
    }
    if(line){
      const index=Number(line.dataset.wire),point=toWorld(e);
      if(e.shiftKey){branchFromWire(index,point);return;}
      const layout=getWireLayout(graph.wires[index],index);
      const projected=projectToPath(point,layout.points);
      intent("SELECT",{kind:"wire",index});
      if(projected){beginGesture(e,"wire",{index,segment:projected.index,
        startWorld:point,originPath:layout.points.map(p=>({...p})),
        originLayout:deep(graph.editorLayout),
        // Snapshot the OTHER conductors for consistent clearance decisions.
        originalRoutes:ensureRoutes().map(layout=>deep(layout.points)),
        networkIds:electricalNetIds(),previewDelta:null,
        previewPath:null,previewValid:false});}
      render();return;
    }
    const effect=intent("EMPTY");
    beginGesture(e,effect&&effect.type==="place"?"place-or-pan":"pan");
    render();
  });
  svg.addEventListener("pointermove",e=>{
    pointerWorld=toWorld(e);
    if(!drag){
      if(wireStart){
        const snapped=wiringSnapAt(pointerWorld,e.target,e.altKey);
        hoverEndpoint=null;hoverWire=null;
        if(snapped.pin){
          const {endpoint,point,side}=snapped.pin;
          if(!(endpoint.comp===wireStart.comp&&endpoint.pin===wireStart.pin))
            hoverEndpoint={endpoint,point,side};
        }else if(snapped.wire){
          hoverWire={index:snapped.wire.index,point:snapped.wire.point};
        }
      }
      if(wireStart||tapWireKey)queuePreview();
      return;
    }
    if(drag.pointerId!==e.pointerId)return;
    if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>6)drag.moved=true;
    if(drag.kind==="component"){
      if(!drag.moved)return;
      drag.pendingWorld=pointerWorld;
      queueComponentDragFrame();
    }else if(drag.kind==="junction"){
      if(!drag.moved)return;
      const current=nodeById().get(drag.id);
      if(!current)return;
      const desired=junctionDragDesired(pointerWorld,drag);
      drag.desiredPoint=desired;
      queueJunctionDragVisual();
    }else if(drag.kind==="wire"){
      if(!drag.moved)return;
      const w=graph.wires[drag.index];if(!w)return;
      // Never insert the candidate into editorLayout while the mouse is down.
      // Failed/cancelled drags must preserve paths AND manualPaths byte-for-byte.
      drag.pendingWorld=pointerWorld;
      queueWireDragVisual();
    }else if(drag.moved){
      const matrix=svg.getScreenCTM();
      const scaleX=matrix?.a||1,scaleY=matrix?.d||1;
      // Incremental deltas prevent a "stuck edge": after hitting a limit,
      // even a tiny reverse mouse move immediately pans back toward the page.
      panX+=(e.clientX-(drag.lastPanX??drag.startX))/scaleX;
      panY+=(e.clientY-(drag.lastPanY??drag.startY))/scaleY;
      drag.lastPanX=e.clientX;drag.lastPanY=e.clientY;
      setWorldTransform();
    }
  });
  function eqAxisDelta(points,index,start,end){
    const a=points[index],b=points[index+1];
    const delta=Math.abs(a.y-b.y)<0.01?end.y-start.y:end.x-start.x;
    return Math.round(delta/12)*12;
  }
  const finishGesture=(e,cancel=false)=>{
    if(!drag || drag.pointerId!==e.pointerId)return;
    const active=drag;
    // A pointerup can occur before the queued animation frame. Flush that
    // final position synchronously so the saved path matches the last cursor.
    if(active.kind==='component'&&componentDragRaf){
      cancelAnimationFrame(componentDragRaf);componentDragRaf=0;
    }
    if(active.kind==='component'&&active.moved&&!cancel)
      updateComponentDrag(active,toWorld(e));
    if(active.kind==='wire'&&active.moved&&!cancel)
      drawWireDragVisual(active,toWorld(e));
    drag=null;
    if(active.kind==='junction')clearJunctionDragVisual();
    if(active.kind==='wire')clearWireDragVisual();
    if(active.kind==='component')clearComponentDragVisual(active);
    if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(active.kind==="component"){
      const c=nodeById().get(active.id);
      if(active.moved){
        const plan=!cancel&&(active.previewPlan?.valid?active.previewPlan:
          planLocalComponentRoutes(active));
        if(cancel||!plan?.valid){
          if(c){c.x=active.origin.x;c.y=active.origin.y;}
          for(const f of active.followers||[]){
            const joint=nodeById().get(f.id);
            if(joint){joint.x=f.origin.x;joint.y=f.origin.y;}
          }
          graph.editorLayout=active.originLayout;
          routeCache.clear();
          if(!cancel)status('该落点暂未找到不穿过元件的安全线路，已恢复原布局。可稍作调整或留出通道。','error');
        }else{
          const returned=Boolean(c&&sameXY(c,active.origin))&&
            (active.followers||[]).every(f=>{
              const node=nodeById().get(f.id);
              return node&&sameXY(node,f.origin);
            });
          if(returned){
            // No path updates, no new history entry, and no route reserialization.
            graph.editorLayout=active.originLayout;
            status('元件已回到原位置，原有手工布线完整保留。','info');
          }else{
            applyLocalComponentRoutes(active,plan);
            // The committed geometry is the exact candidate that was drawn.
            // Never move a junction in a second, post-preview tidy pass.
            markGeometryChanged();
            status(`元件已移动，仅更新 ${plan.affected.size} 条受影响的导线，其余线路保持不变。`,'success');
          }
        }
        render();
      }else if(!cancel && c?.type==="input")toggleInput(c);
    }else if(active.kind==="junction"){
      const comp=nodeById().get(active.id);
      if(cancel||!active.moved){
        if(cancel){graph=active.originGraph;routeCache.clear();render();}
        else if(comp)handlePin({comp:comp.id,pin:'out'});
      }else{
        // The exact graph displayed by the last complete preview is the
        // graph we commit. Never run a second, different route search here.
        const wanted=junctionDragDesired(toWorld(e),active);
        const prepared=active.previewResult?.key===junctionPreviewKey(wanted)?
          active.previewResult:prepareJunctionDrag(active,wanted);
        if(prepared.valid){
          if(prepared.unchanged){
            // Never register a no-op history entry or reserialize the layout.
            // After any number of intermediate pointer positions the true
            // graph is still the graph captured on pointer-down.
            status('汇流节点已回到原位置，线路保持不变。','info');
            render();return;
          }
          graph=prepared.graph;
          routeCache.clear();
          if(prepared.topologyChanged)markChanged({resetState:false});
          else markGeometryChanged();
          if(prepared.didMerge)
            intent('SELECT',{kind:'component',id:prepared.mergeTargetId});
          status(prepared.didMerge?'同一电气网络中的两个汇流节点已合并，原有分支保持连通。':
            prepared.transferred?`汇流节点已移动，${prepared.transferred} 条同源分支已接到节点；其他网络未改变。`:
            '汇流节点已移动；预览线路已原样应用，电气连接保持不变。','success');
          if(prepared.topologyChanged)scheduleSim();
        }else{
          graph=active.originGraph;routeCache.clear();
          const touching=nearestMergeNode(active.id,wanted);
          status(touching?
            '这两个节点不属于同一个已连通的电气网络，无法自动合并，以免造成信号短路。':
            '目标位置附近没有安全落点；已恢复原汇流节点。','error');
        }
        render();
      }
    }else if(active.kind==="wire"){
      if(active.moved){
        const wire=graph.wires[active.index];
        // Proposal was computed against the unchanged pointer-down graph.
        // There is nothing to roll back: no saved geometry was ever touched.
        const proposal=active.previewProposal;
        if(!cancel&&wire&&proposal?.valid&&proposal.delta!==0){
          const oldKey=wireKey(wire);
          insertWirePath(wire,proposal.points);
          // Dragging a *segment* should never silently split other conductors or
          // move a junction that the user did not touch. Explicit junction
          // drags and new automatic wires own those topology changes.
          const normalized={topology:false};
          if(normalized.topology){
            // The previous selected wire index may now point at a completely
            // different conductor after replacing 2 edges with 3.
            intent('RESET');markChanged({resetState:false});scheduleSim();
          }else markGeometryChanged();
          status('已调整导线折线；电气连接没有改变。','success');
        }else if(!cancel&&!proposal?.valid){
          status('新线路会穿过元件或与其他电气网络重叠；原线路已完整保留。','error');
        }
        render();
      }
    }else if(active.kind==="place-or-pan" && !active.moved && !cancel && selectedPalette){
      addComponent(selectedPalette,toWorld(e));
    }
  };
  svg.addEventListener("pointerup",e=>finishGesture(e));
  svg.addEventListener("pointercancel",e=>finishGesture(e,true));
  svg.addEventListener("pointerleave",()=>{pointerWorld=null;hoverEndpoint=null;hoverWire=null;tapPreview=null;renderPreview();});
  svg.addEventListener("contextmenu",e=>{
    e.preventDefault();
    closeContextMenu();
    if(submitting)return;

    // Keep the existing right-click-to-cancel semantics while placing parts,
    // drawing a wire or choosing a junction location.
    if(wireStart||tapWireKey||selectedPalette){
      tapWireKey=null;tapPreview=null;hoverEndpoint=null;hoverWire=null;
      intent("CANCEL");draftPoints=[];
      status("已取消当前接线或接点操作。");render();
      return;
    }

    const component=e.target.closest?.("[data-component]");
    if(component && nodeById().has(component.dataset.component)){
      const id=component.dataset.component;
      intent("SELECT",{kind:"component",id});
      render();
      showContextMenu(e,{kind:"component",id});
      return;
    }

    // Reuse the existing pixel-aware wire snapper. At an ambiguous crossing
    // it returns null, so right-click cannot short two unrelated nets.
    const point=toWorld(e),hit=wireSnapAt(point);
    if(hit && graph.wires[hit.index]){
      const index=hit.index;
      const key=wireKey(graph.wires[index]);
      intent("SELECT",{kind:"wire",index});
      render();
      showContextMenu(e,{kind:"wire",key,point:{x:point.x,y:point.y}});
    }
  });
  svg.addEventListener("wheel",e=>{
    closeContextMenu();e.preventDefault();changeZoom(zoom+(e.deltaY<0?.08:-.08),e);
  },{passive:false});
  const onKey=e=>{
    if(disposed || submitting)return;
    if(e.target.closest?.("input,textarea,select,[contenteditable=true]"))return;
    const switchTarget=e.target.closest?.('[data-component].ce-input-component');
    if(switchTarget && (e.key==="Enter" || e.key===" ") && !wireStart){
      const component=nodeById().get(switchTarget.dataset.component);
      if(component){e.preventDefault();toggleInput(component);return;}
    }
    // Shortcut edits must not commit a half-moved graph. Undo/redo during a
    // gesture cancels that gesture; rotation/deletion wait for pointer release.
    if(drag && ((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase()))){
      e.preventDefault();
      if(drag.kind==='junction'){
        const active=drag;drag=null;clearJunctionDragVisual();
        if(svg.hasPointerCapture(active.pointerId))svg.releasePointerCapture(active.pointerId);
        render();
      }else if(drag.kind==='wire'||drag.kind==='component'){
        finishGesture({pointerId:drag.pointerId},true);
      }
      return;
    }
    if(drag && (e.key==='Delete'||e.key==='Backspace'||e.key.toLowerCase()==='r')){
      e.preventDefault();return;
    }
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){
      e.preventDefault();restoreHistory(e.shiftKey?"redo":"undo");return;
    }
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){
      e.preventDefault();restoreHistory("redo");return;
    }
    if((e.key===" "||e.code==="Space")&&wireStart){
      e.preventDefault();directionBtn.click();return;
    }
    if(e.key==="Escape"){
      if(drag?.kind==='wire'||drag?.kind==='component'){
        finishGesture({pointerId:drag.pointerId},true);
        status('已取消拖动，原有线路保持不变。','info');
        e.preventDefault();return;
      }
      if(drag?.kind==='junction'){
        const active=drag;drag=null;clearJunctionDragVisual();
        if(svg.hasPointerCapture(active.pointerId))svg.releasePointerCapture(active.pointerId);
        status('已取消本次汇流节点拖动；原有导线保持不变。');
        render();e.preventDefault();return;
      }
      if(contextMenu){
        e.preventDefault();closeContextMenu();return;
      }
      if(tapWireKey){
        tapWireKey=null;tapPreview=null;stage.dataset.mode="select";
        toolHint.textContent="接线编辑";status("已退出添加接点模式，线路没有改变。");render();e.preventDefault();return;
      }
      const modal=host.querySelector(".ce-modal");
      if(modal){modal.remove();e.preventDefault();return;}
      const effect=intent("ESCAPE");
      status(effect==="wire-cancel"?"已取消未完成的连线。":effect==="cancel-placement"?"已退出道具放置模式。":"已取消选择。");
      render();e.preventDefault();
    }
    if((e.key==="Delete"||e.key==="Backspace") && selected){e.preventDefault();deleteSelected();}
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==="f"&&!wireStart){
      e.preventDefault();fitCircuit();return;
    }
    if(e.key.toLowerCase()==="r" && selected?.kind==="component"){
      e.preventDefault();rotateSelected();
    }
  };
  window.addEventListener("keydown",onKey);
  function arrangePorts(){
    let iy=150,oy=150;
    graph.components.forEach(c=>{
      if(c.type==="input"){c.x=80;c.y=iy;iy+=130;}
      else if(c.type==="output"){c.x=1340;c.y=oy;oy+=130;}
    });
  }
  if(!saved)arrangePorts();
  try{
    const records=await api("GET","/api/circuit/results/mine");
    if(signal?.aborted)return;
    const bestRow=(records.results||[]).find(r=>r.levelId===levelId);
    best=bestRow||null;
    bestText.textContent=best?`最佳记录：${best.bestPassedCount}/${best.totalCount} ${best.unit}`:"最佳记录：尚无提交";
  }catch(_){bestText.textContent="最佳记录：尚无提交";}
  // When reopening a saved circuit entirely outside the default viewport,
  // bring it into view immediately instead of presenting an empty canvas.
  const appearsOnDefaultView=graph.components.some(c=>{
    const box=dims(c);
    return c.x<VIEW_WIDTH&&c.x+box.w>0&&c.y<VIEW_HEIGHT&&c.y+box.h>0;
  });
  if(graph.components.length&&!appearsOnDefaultView)fitCircuit();
  render();committedGraph=deep(graph);scheduleSim();
  const onAbort=()=>dispose();
  signal?.addEventListener("abort",onAbort,{once:true});
  function dispose(){if(disposed)return;disposed=true;++simEpoch;++simGeneration;clearTimeout(simTimer);
    closeContextMenu();
    host.removeEventListener("pointerdown",onContextPointerDown,true);
    window.removeEventListener("resize",onContextViewportChange);
    if(previewRaf&&typeof cancelAnimationFrame==="function")cancelAnimationFrame(previewRaf);
    clearJunctionDragVisual();clearWireDragVisual();clearComponentDragVisual();
    window.removeEventListener("keydown",onKey);signal?.removeEventListener("abort",onAbort);}
  return {dispose, canLeave};
};
